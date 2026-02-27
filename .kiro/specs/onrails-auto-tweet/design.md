# Design Document: OnRails Auto-Tweet

## Overview

The OnRails Auto-Tweet service is an Azure Timer Function that monitors train delays and automatically posts notifications to Twitter/X. The system polls the OnRails API every 5 minutes, detects delays or cancellations for configured stations, and publishes tweets with relevant information including hashtags and mobile app links.

The design follows a modular architecture with clear separation of concerns:
- **Timer Trigger**: Orchestrates the monitoring workflow on a schedule
- **Configuration Service**: Manages application settings and credentials
- **Delay Monitor**: Polls the OnRails API and detects delay conditions
- **State Manager**: Tracks delay states to prevent duplicate tweets
- **Tweet Publisher**: Formats and posts tweets to Twitter/X using OAuth 1.0a

The system is designed to be resilient, continuing operation even when individual station checks or tweet posts fail. All sensitive credentials are stored securely in Azure Key Vault or Application Settings.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    Timer[Azure Timer Trigger<br/>Every 5 minutes]
    Config[Configuration Service]
    Monitor[Delay Monitor]
    State[State Manager]
    Publisher[Tweet Publisher]
    OnRails[OnRails API]
    Twitter[Twitter API v2]
    KeyVault[Azure Key Vault]
    
    Timer --> Monitor
    Monitor --> Config
    Monitor --> OnRails
    Monitor --> State
    Monitor --> Publisher
    Publisher --> Config
    Publisher --> Twitter
    Publisher --> State
    Config --> KeyVault
    
    style Timer fill:#e1f5ff
    style Config fill:#fff4e1
    style Monitor fill:#e8f5e9
    style State fill:#f3e5f5
    style Publisher fill:#ffe0b2
```

### Component Interaction Flow

```mermaid
sequenceDiagram
    participant Timer
    participant Config
    participant Monitor
    participant State
    participant Publisher
    participant OnRails
    participant Twitter
    
    Timer->>Config: Load configuration
    Config-->>Timer: Settings loaded
    
    loop For each station
        Timer->>Monitor: Check delays(stationCode)
        Monitor->>OnRails: GET /delays/{station}/to/LON
        OnRails-->>Monitor: Delayed trains data
        Monitor->>State: Get previous state
        State-->>Monitor: Previous delay count
        
        alt Delay condition changed
            Monitor->>Publisher: Post tweet(delayInfo)
            Publisher->>Twitter: POST /2/tweets
            Twitter-->>Publisher: Tweet posted
            Publisher->>State: Update state
        else No change
            Monitor->>Monitor: Skip tweet
        end
    end
```

### Deployment Architecture

The function runs in Azure Functions with the following infrastructure:
- **Runtime**: Azure Functions (Consumption or Premium plan)
- **Trigger**: Timer trigger with CRON expression `0 */5 * * * *` (every 5 minutes)
- **Configuration**: Azure Application Settings with Key Vault references
- **Secrets**: Stored in Azure Key Vault
- **Logging**: Azure Application Insights for monitoring and diagnostics

## Components and Interfaces

### 1. Timer Function (Entry Point)

**Responsibility**: Orchestrates the delay monitoring workflow on a scheduled basis.

**Interface**:
```typescript
async function run(context: Context, timer: Timer): Promise<void>
```

**Behavior**:
- Triggered every 5 minutes via CRON expression
- Loads configuration from Configuration Service
- Iterates through all configured station codes
- For each station:
  - Calls Delay Monitor to check for delays
  - If delays detected and state changed, calls Tweet Publisher
  - Updates state via State Manager
- Logs execution summary
- Completes within 60 seconds

**Error Handling**:
- Catches and logs all exceptions
- Continues processing remaining stations on individual failures
- Logs final summary even if some stations failed

### 2. Configuration Service

**Responsibility**: Manages application settings and provides access to configuration values and secrets.

**Interface**:
```typescript
interface IConfigurationService {
  getOnRailsBaseUrl(): string
  getOnRailsAccessToken(): string
  getStationCodes(): string[]
  getNumRows(): number
  getPollingSchedule(): string
  
  getTwitterConsumerKey(): string
  getTwitterConsumerSecret(): string
  getTwitterAccessToken(): string
  getTwitterAccessTokenSecret(): string
  
  getStationHashtags(stationCode: string): string[]
  getIOSAppLink(): string
  getAndroidAppLink(): string
}
```

**Implementation Details**:
- Reads from `process.env` or Azure Functions configuration context
- Supports Azure Key Vault references (format: `@Microsoft.KeyVault(...)`)
- Throws `ConfigurationError` when required values are missing
- Caches configuration values after first load
- Parses comma-separated lists for station codes
- Parses JSON for station hashtag mappings

**Configuration Keys**:
- `OnRails:BaseUrl` - OnRails API base URL
- `OnRails:AccessToken` - OnRails API access token
- `OnRails:StationCodes` - Comma-separated station codes (e.g., "CLJ,BTN,RDG,GTW,HXX")
- `OnRails:NumRows` - Number of rows to query (default: 10)
- `OnRails:PollingSchedule` - CRON expression (default: "0 */5 * * * *")
- `OnRails:StationHashtags` - JSON mapping of station codes to hashtags
- `OnRails:iOSAppLink` - iOS app link
- `OnRails:AndroidAppLink` - Android app link
- `Twitter:ConsumerKey` - OAuth 1.0a Consumer Key
- `Twitter:ConsumerSecret` - OAuth 1.0a Consumer Secret
- `Twitter:AccessToken` - OAuth 1.0a Access Token
- `Twitter:AccessTokenSecret` - OAuth 1.0a Access Token Secret

### 3. Delay Monitor

**Responsibility**: Polls the OnRails API and detects delay conditions for configured stations.

**Interface**:
```typescript
interface IDelayMonitor {
  checkDelays(stationCode: string): Promise<DelayInfo | null>
}

interface DelayInfo {
  stationCode: string
  destination: string
  delayedCount: number
  disruptionType: 'delays' | 'cancellations'
  timestamp: Date
}
```

**Behavior**:
- Constructs API URL: `{baseUrl}/delays/{stationCode}/to/LON/{numRows}?accessToken={token}&expand=true`
- Makes HTTP GET request with `Accept: application/json` header
- Parses JSON response and extracts `delayedTrains` array
- Determines disruption type by analyzing message field:
  - If message contains "cancel" (case-insensitive) → 'cancellations'
  - Otherwise → 'delays'
- Returns `DelayInfo` if delays detected, `null` if no delays
- Handles HTTP errors gracefully (logs and returns null)
- Handles malformed JSON gracefully (logs and returns null)
- Times out requests after 10 seconds

**Error Handling**:
- HTTP non-200: Log error with status code, return null
- JSON parse error: Log error with first 120 chars of response, return null
- Network timeout: Log timeout error, return null
- All errors are non-fatal to allow processing other stations

### 4. State Manager

**Responsibility**: Tracks delay states for each station to prevent duplicate tweets.

**Interface**:
```typescript
interface IStateManager {
  getPreviousState(stationCode: string): DelayState | null
  updateState(stationCode: string, state: DelayState): void
  hasStateChanged(stationCode: string, currentInfo: DelayInfo | null): boolean
}

interface DelayState {
  delayedCount: number
  lastChecked: Date
}
```

**Behavior**:
- Stores state in-memory using a Map<string, DelayState>
- On function cold start, all states are unknown (empty map)
- `hasStateChanged` returns true if:
  - No previous state exists (first check)
  - Previous state had delays, current has none (resolution)
  - Previous state had no delays, current has delays (new delays)
  - Delay count has changed (increase or decrease)
- `hasStateChanged` returns false if delay count is unchanged

**State Transitions**:
- Unknown → Delays: Post tweet
- Unknown → No delays: No tweet
- Delays → More delays: Post tweet
- Delays → Fewer delays: Post tweet
- Delays → No delays: Post resolution tweet
- No delays → Delays: Post tweet
- No delays → No delays: No tweet

### 5. Tweet Publisher

**Responsibility**: Formats and posts tweets to Twitter/X using OAuth 1.0a authentication.

**Interface**:
```typescript
interface ITweetPublisher {
  postDelayTweet(delayInfo: DelayInfo): Promise<boolean>
  postResolutionTweet(stationCode: string): Promise<boolean>
}
```

**Tweet Formatting**:

**Delay Tweet Format**:
```
🚨 Train {disruption_type} detected: {stationCode} → LON ({count} {disruption_type})
{hashtags}
iOS: {iOSLink}
Android: {androidLink}
```

**Resolution Tweet Format**:
```
✅ Delays resolved: {stationCode} → LON (service restored)
{hashtags}
iOS: {iOSLink}
Android: {androidLink}
```

**Character Limit Handling**:
- Maximum tweet length: 280 characters
- Priority order for truncation:
  1. Keep emoji and core message
  2. Keep station code and count
  3. Truncate hashtags if needed (keep first 2)
  4. Truncate app links if needed (keep iOS only)
  5. Abbreviate words if still too long (e.g., "detected" → "det.")

**Twitter API Integration**:
- Endpoint: `POST https://api.twitter.com/2/tweets`
- Authentication: OAuth 1.0a User Context
- Request body: `{ "text": "{tweet_content}" }`
- OAuth signature includes: Consumer Key, Consumer Secret, Access Token, Access Token Secret
- Uses HMAC-SHA1 signature method
- Includes timestamp and nonce in OAuth header

**Error Handling**:
- HTTP 4xx/5xx: Log error details, return false
- Network errors: Log error, return false
- OAuth errors: Log authentication failure, return false
- All errors are non-fatal to allow processing other stations

### 6. OAuth 1.0a Authenticator

**Responsibility**: Generates OAuth 1.0a signatures for Twitter API requests.

**Interface**:
```typescript
interface IOAuthAuthenticator {
  generateAuthHeader(
    method: string,
    url: string,
    params: Record<string, string>
  ): string
}
```

**Behavior**:
- Generates OAuth parameters:
  - `oauth_consumer_key`: From configuration
  - `oauth_token`: From configuration (Access Token)
  - `oauth_signature_method`: "HMAC-SHA1"
  - `oauth_timestamp`: Current Unix timestamp
  - `oauth_nonce`: Random string (UUID or base64 random bytes)
  - `oauth_version`: "1.0"
- Creates signature base string:
  - Format: `{METHOD}&{URL}&{PARAMS}`
  - URL-encode each component
  - Sort parameters alphabetically
- Creates signing key: `{ConsumerSecret}&{AccessTokenSecret}`
- Generates HMAC-SHA1 signature
- Returns Authorization header value

## Data Models

### DelayInfo

Represents delay information for a station.

```typescript
interface DelayInfo {
  stationCode: string        // Three-letter station code (e.g., "CLJ")
  destination: string        // Destination code (always "LON")
  delayedCount: number       // Number of delayed/cancelled trains
  disruptionType: 'delays' | 'cancellations'  // Type of disruption
  timestamp: Date            // When the delay was detected
}
```

**Invariants**:
- `stationCode` must be 3 uppercase letters
- `destination` must be "LON"
- `delayedCount` must be >= 1
- `disruptionType` must be either 'delays' or 'cancellations'
- `timestamp` must not be in the future

### DelayState

Represents the stored state for a station.

```typescript
interface DelayState {
  delayedCount: number       // Number of delays in last check (0 = no delays)
  lastChecked: Date          // Timestamp of last check
}
```

**Invariants**:
- `delayedCount` must be >= 0
- `lastChecked` must not be in the future

### OnRailsApiResponse

Represents the response from the OnRails API.

```typescript
interface OnRailsApiResponse {
  delayedTrains: DelayedTrain[]
}

interface DelayedTrain {
  message: string            // Delay/cancellation message
  // Other fields exist but are not used
}
```

**Parsing Rules**:
- If `delayedTrains` is null, undefined, or empty array → No delays
- If `delayedTrains` has entries → Delays detected
- Count = `delayedTrains.length`
- Disruption type determined by checking if any message contains "cancel" (case-insensitive)

### TwitterApiRequest

Represents the request body for Twitter API v2.

```typescript
interface TwitterApiRequest {
  text: string               // Tweet content (max 280 characters)
}
```

**Constraints**:
- `text` must not exceed 280 characters
- `text` must not be empty

### Configuration

Represents all application configuration.

```typescript
interface Configuration {
  onRails: {
    baseUrl: string
    accessToken: string
    stationCodes: string[]
    numRows: number
    pollingSchedule: string
    stationHashtags: Record<string, string[]>
    iOSAppLink: string
    androidAppLink: string
  }
  twitter: {
    consumerKey: string
    consumerSecret: string
    accessToken: string
    accessTokenSecret: string
  }
}
```

**Validation Rules**:
- All required fields must be non-empty strings
- `stationCodes` must be an array with at least one element
- `numRows` must be a positive integer
- `pollingSchedule` must be a valid CRON expression
- `stationHashtags` keys must match station codes


## Correctness Properties

A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.

### Property 1: API URL Construction Format

*For any* station code, base URL, access token, and number of rows, the constructed API URL should match the format `{baseUrl}/delays/{stationCode}/to/LON/{numRows}?accessToken={token}&expand=true`

**Validates: Requirements 2.1**

### Property 2: All Configured Stations Polled

*For any* list of configured station codes, the delay monitor should poll the OnRails API for each station exactly once per execution

**Validates: Requirements 1.2**

### Property 3: JSON Response Parsing

*For any* valid JSON response containing a `delayedTrains` array, the delay monitor should successfully extract the array without errors

**Validates: Requirements 2.3**

### Property 4: Accept Header Inclusion

*For any* API request to OnRails, the request should include the header `Accept: application/json`

**Validates: Requirements 2.6**

### Property 5: Delay Detection from Non-Empty Array

*For any* API response where the `delayedTrains` array contains one or more entries, the delay monitor should detect delays and return a non-null DelayInfo object

**Validates: Requirements 3.1**

### Property 6: Station Code and Count Extraction

*For any* API response with delays detected, the extracted DelayInfo should contain the correct station code and the count should equal the length of the `delayedTrains` array

**Validates: Requirements 3.3**

### Property 7: Disruption Type Classification

*For any* delayed train message, if the message contains "cancel" (case-insensitive), the disruption type should be 'cancellations', otherwise it should be 'delays'

**Validates: Requirements 3.5**

### Property 8: Independent Station Processing

*For any* list of stations where one or more stations encounter errors (API failures, parsing errors, or Twitter API failures), the errors should not prevent processing of the remaining stations

**Validates: Requirements 2.4, 2.5, 3.6, 4.9, 7.3**

### Property 9: Delay Tweet Format

*For any* DelayInfo object, the formatted delay tweet should match the pattern "🚨 Train {disruption_type} detected: {stationCode} → LON ({count} {disruption_type})" where disruption_type is either "delays" or "cancellations"

**Validates: Requirements 4.3**

### Property 10: Resolution Tweet Format

*For any* station code, the formatted resolution tweet should match the pattern "✅ Delays resolved: {stationCode} → LON (service restored)"

**Validates: Requirements 8.2**

### Property 11: Hashtags Included in All Tweets

*For any* station code with configured hashtags, all tweets (delay and resolution) should include all configured hashtags for that station

**Validates: Requirements 4.4, 8.3, 9.2**

### Property 12: App Links Included in All Tweets

*For any* tweet (delay or resolution), if iOS and Android app links are configured, both links should be included in the tweet content

**Validates: Requirements 4.5, 8.4, 10.1, 10.2**

### Property 13: Tweet Character Limit

*For any* generated tweet (delay or resolution), the total character count should not exceed 280 characters

**Validates: Requirements 4.6, 8.5**

### Property 14: Truncation Preserves Essential Information

*For any* tweet content that would exceed 280 characters before truncation, the truncated version should still contain the station code, delay count (for delay tweets), and at least the emoji indicator

**Validates: Requirements 4.7**

### Property 15: Twitter API Endpoint Usage

*For any* tweet posting request, the HTTP request should be made to the endpoint `POST https://api.twitter.com/2/tweets`

**Validates: Requirements 4.11**

### Property 16: OAuth 1.0a Authentication

*For any* Twitter API request, the Authorization header should include all required OAuth 1.0a parameters: oauth_consumer_key, oauth_token, oauth_signature_method, oauth_timestamp, oauth_nonce, oauth_version, and oauth_signature

**Validates: Requirements 4.12**

### Property 17: State Change Detection

*For any* station with a previous delay state, a tweet should be posted if and only if the current delay count differs from the previous delay count

**Validates: Requirements 5.2, 5.3**

### Property 18: State Update After Tweet

*For any* station where a tweet is posted (delay or resolution), the delay state should be updated to reflect the current delay count

**Validates: Requirements 8.6**

### Property 19: Missing Configuration Error

*For any* required configuration key that is missing or empty, the configuration service should throw a ConfigurationError with a descriptive message indicating which key is missing

**Validates: Requirements 6.10**

### Property 20: HTTP Request Failure Logging

*For any* HTTP request to OnRails API that fails, the system should log the station code, HTTP status code, and error message

**Validates: Requirements 7.1**

### Property 21: JSON Parsing Failure Logging

*For any* API response that fails JSON parsing, the system should log the station code and the first 120 characters of the response body

**Validates: Requirements 7.2**

### Property 22: Configuration Error Logging

*For any* missing required configuration value, the system should log the missing key name and fail the function execution

**Validates: Requirements 7.4**

### Property 23: Structured Logging Levels

*For any* logged event, the system should use appropriate log levels: Information for normal operations, Warning for recoverable issues, and Error for failures

**Validates: Requirements 7.5**

## Error Handling

The system implements comprehensive error handling to ensure resilience and continued operation:

### HTTP Request Failures

- **Timeout**: All HTTP requests have a 10-second timeout
- **Non-200 Status**: Log error with station code and status code, continue processing
- **Network Errors**: Log error details, continue processing
- **Retry Strategy**: No automatic retries (next scheduled execution will retry)

### JSON Parsing Failures

- **Malformed JSON**: Log error with station code and first 120 characters of response
- **Missing Fields**: Treat as no delays detected
- **Type Mismatches**: Log error and skip station

### Twitter API Failures

- **Authentication Errors**: Log OAuth failure details, skip tweet posting
- **Rate Limiting**: Log rate limit error, skip tweet posting (will retry next execution)
- **4xx Errors**: Log client error details, skip tweet posting
- **5xx Errors**: Log server error details, skip tweet posting

### Configuration Errors

- **Missing Required Config**: Throw ConfigurationError, fail function execution
- **Invalid Format**: Throw ConfigurationError with details, fail function execution
- **Key Vault Access Errors**: Propagate Azure SDK exception, fail function execution

### State Management Errors

- **State Corruption**: Reset state for affected station, allow tweet posting
- **Memory Pressure**: No special handling (Azure Functions manages memory)

### General Error Handling Strategy

1. **Fail Fast**: Configuration errors fail immediately at startup
2. **Fail Gracefully**: Individual station failures don't affect others
3. **Log Everything**: All errors logged with context (station code, error details)
4. **No Silent Failures**: Every error path includes logging
5. **Idempotency**: Safe to retry any operation (state prevents duplicate tweets)

## Testing Strategy

The testing strategy employs both unit tests and property-based tests to ensure comprehensive coverage and correctness.

### Property-Based Testing

Property-based tests validate universal properties across many generated inputs using a PBT library (fast-check for TypeScript/JavaScript, Hypothesis for Python, or equivalent).

**Configuration**:
- Minimum 100 iterations per property test
- Each test tagged with: `Feature: onrails-auto-tweet, Property {N}: {property description}`
- Random input generation for: station codes, delay counts, messages, URLs, timestamps

**Property Test Coverage**:
- URL construction (Property 1)
- Station polling completeness (Property 2)
- JSON parsing (Property 3)
- Error handling (Properties 4, 9)
- Delay detection (Properties 6, 7, 8)
- Tweet formatting (Properties 10, 11, 12, 13)
- Character limits (Properties 14, 15)
- API integration (Properties 16, 17)
- State management (Properties 18, 19)
- Configuration validation (Property 20)

### Unit Testing

Unit tests focus on specific examples, edge cases, and integration points.

**Test Categories**:

1. **Configuration Service**
   - Example: Load all required configuration keys
   - Example: Azure Key Vault reference resolution
   - Edge case: Missing required configuration
   - Edge case: Empty station codes list

2. **Delay Monitor**
   - Example: Parse valid API response with delays
   - Example: Parse valid API response with no delays
   - Edge case: Empty delayedTrains array
   - Edge case: Null delayedTrains field
   - Edge case: Malformed JSON response
   - Edge case: Network timeout

3. **Tweet Publisher**
   - Example: Format delay tweet with all components
   - Example: Format resolution tweet
   - Edge case: Station with no hashtags configured
   - Edge case: Station with multiple hashtags
   - Edge case: Missing app links
   - Edge case: Very long station names requiring truncation

4. **State Manager**
   - Example: First check (no previous state)
   - Example: Unchanged delay count
   - Example: Increased delay count
   - Example: Decreased delay count
   - Edge case: Transition from delays to no delays
   - Edge case: Transition from no delays to delays
   - Edge case: Cold start (empty state)

5. **OAuth Authenticator**
   - Example: Generate valid OAuth signature
   - Example: Generate OAuth header with all parameters
   - Edge case: Special characters in parameters
   - Edge case: Very long parameter values

6. **Integration Tests**
   - Example: End-to-end flow with mock APIs
   - Example: Multiple stations with mixed results
   - Example: State persistence across executions

### Test Doubles

**Mocks**:
- HTTP client for OnRails API
- HTTP client for Twitter API
- Azure Key Vault client
- Logger

**Stubs**:
- Configuration values
- Current timestamp (for deterministic tests)
- Random number generator (for OAuth nonce)

### Testing Tools

- **Test Framework**: Jest (TypeScript) or pytest (Python)
- **Property Testing**: fast-check (TypeScript) or Hypothesis (Python)
- **HTTP Mocking**: nock (TypeScript) or responses (Python)
- **Assertion Library**: Built-in framework assertions
- **Coverage Target**: 90% code coverage minimum

### Continuous Integration

- Run all tests on every commit
- Run property tests with 100 iterations in CI
- Run property tests with 1000 iterations nightly
- Fail build on any test failure
- Fail build if coverage drops below 90%
