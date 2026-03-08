# Design Document: Airport Rail Status

## Overview

The Airport Rail Status feature extends the existing OnRails Auto-Tweet system to provide scheduled status updates for London's three major airports: Heathrow, Gatwick, and Stansted. Unlike the existing 2-minute polling system for commuter routes, this feature posts trend-based status summaries three times daily at 6am, 12pm, and 6pm.

The design integrates with the existing architecture while maintaining clear separation:
- **Reuses existing services**: DelayMonitor (for API calls), TweetPublisher (for posting), ConfigurationService (for settings)
- **New components**: AirportStatusScheduler (triggers updates), AirportStatusAggregator (calculates overall status), AirportTweetFormatter (formats airport-specific tweets)
- **Independent operation**: Separate scheduling mechanism from the 2-minute commuter route timer
- **Trend-focused**: Aggregates delays across all routes per airport rather than individual train details

The system queries 12 airport routes (4 for Heathrow, 6 for Gatwick, 2 for Stansted), aggregates delays to determine overall airport status (Good Service, Minor Delays, or Severe Delays), and posts a single tweet with hashtags and app links.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    Scheduler[Airport Status Scheduler<br/>6am, 12pm, 6pm]
    Config[Configuration Service]
    Monitor[Delay Monitor<br/>Reused]
    Aggregator[Airport Status Aggregator<br/>New]
    Formatter[Airport Tweet Formatter<br/>New]
    Publisher[Tweet Publisher<br/>Reused]
    OnRails[OnRails API]
    Twitter[Twitter API v2]
    
    Scheduler --> Config
    Scheduler --> Monitor
    Monitor --> OnRails
    Scheduler --> Aggregator
    Aggregator --> Formatter
    Formatter --> Publisher
    Publisher --> Config
    Publisher --> Twitter
    
    style Scheduler fill:#e1f5ff
    style Aggregator fill:#e8f5e9
    style Formatter fill:#fff4e1
    style Monitor fill:#f3e5f5
    style Publisher fill:#ffe0b2
```

### Component Interaction Flow

```mermaid
sequenceDiagram
    participant Scheduler as Airport Scheduler
    participant Config
    participant Monitor as Delay Monitor
    participant Aggregator
    participant Formatter
    participant Publisher as Tweet Publisher
    participant OnRails
    participant Twitter
    
    Scheduler->>Config: Get airport routes
    Config-->>Scheduler: 12 routes
    
    loop For each airport route
        Scheduler->>Monitor: checkRoute(origin, destination)
        Monitor->>OnRails: GET /delays/{from}/to/{to}/120
        OnRails-->>Monitor: Delay data
        Monitor-->>Scheduler: DelayInfo or null
    end
    
    Scheduler->>Aggregator: aggregateAirportStatus(routeDelays)
    Aggregator-->>Scheduler: AirportStatusSummary
    
    Scheduler->>Formatter: formatAirportStatusTweet(summary)
    Formatter-->>Scheduler: Tweet content
    
    Scheduler->>Publisher: postTweet(content)
    Publisher->>Twitter: POST /2/tweets
    Twitter-->>Publisher: Tweet posted
```

### Deployment Architecture

The feature integrates into the existing Azure Functions deployment:
- **Runtime**: Azure Functions (same as existing system)
- **Trigger**: New timer trigger with CRON expression for 6am, 12pm, 6pm
- **Configuration**: Extends existing Azure Application Settings
- **Secrets**: Uses existing Key Vault for OnRails and Twitter credentials
- **Logging**: Uses existing Azure Application Insights

## Components and Interfaces

### 1. Airport Status Scheduler (New Component)

**Responsibility**: Orchestrates airport status updates at scheduled times (6am, 12pm, 6pm).

**Interface**:
```typescript
async function airportStatusTrigger(context: Context, timer: Timer): Promise<void>
```

**Behavior**:
- Triggered at 6:00 AM, 12:00 PM, and 6:00 PM local time
- Loads airport route configuration from Configuration Service
- Queries all 12 airport routes via Delay Monitor
- Collects delay data for each route
- Passes collected data to Airport Status Aggregator
- Receives aggregated status summary
- Passes summary to Airport Tweet Formatter
- Posts formatted tweet via Tweet Publisher
- Logs execution summary
- Completes within 60 seconds

**Error Handling**:
- If individual route queries fail, logs error and continues with remaining routes
- If aggregation fails, logs error and skips tweet posting
- If tweet posting fails, logs error (will retry at next scheduled time)
- All errors are non-fatal to prevent blocking future scheduled executions

### 2. Configuration Service (Extended)

**Responsibility**: Extends existing configuration service to support airport routes.

**New Interface Methods**:
```typescript
interface IConfigurationService {
  // Existing methods...
  
  getAirportRoutes(): AirportRoute[]
  getAirportSchedule(): string  // CRON expression for 6am, 12pm, 6pm
}

interface AirportRoute {
  airport: 'Heathrow' | 'Gatwick' | 'Stansted'
  origin: string      // Three-letter station code
  destination: string // Three-letter station code
  routeName: string   // Human-readable name (e.g., "Heathrow Express")
}
```

**Implementation Details**:
- Reads `AIRPORT_ROUTES` from environment (JSON array)
- Reads `AIRPORT_SCHEDULE` from environment (CRON expression, default: "0 0 6,12,18 * * *")
- Validates airport route format
- Caches parsed airport routes after first load
- Airport routes are separate from `STATION_ROUTES` and `FIXED_ROUTES`

**Configuration Keys**:
- `AIRPORT_ROUTES` - JSON array of airport routes
- `AIRPORT_SCHEDULE` - CRON expression for scheduled updates

**Example Configuration**:
```json
{
  "AIRPORT_ROUTES": [
    {"airport": "Heathrow", "origin": "PAD", "destination": "HXX", "routeName": "Heathrow Express"},
    {"airport": "Heathrow", "origin": "HXX", "destination": "PAD", "routeName": "Heathrow Express"},
    {"airport": "Gatwick", "origin": "VIC", "destination": "GTW", "routeName": "Gatwick Express"},
    {"airport": "Gatwick", "origin": "GTW", "destination": "VIC", "routeName": "Gatwick Express"},
    {"airport": "Gatwick", "origin": "BTN", "destination": "GTW", "routeName": "Brighton-Gatwick"},
    {"airport": "Gatwick", "origin": "GTW", "destination": "BTN", "routeName": "Gatwick-Brighton"},
    {"airport": "Gatwick", "origin": "LBG", "destination": "GTW", "routeName": "London Bridge-Gatwick"},
    {"airport": "Gatwick", "origin": "GTW", "destination": "LBG", "routeName": "Gatwick-London Bridge"},
    {"airport": "Gatwick", "origin": "STP", "destination": "GTW", "routeName": "St Pancras-Gatwick"},
    {"airport": "Gatwick", "origin": "GTW", "destination": "STP", "routeName": "Gatwick-St Pancras"},
    {"airport": "Stansted", "origin": "LST", "destination": "SSD", "routeName": "Stansted Express"},
    {"airport": "Stansted", "origin": "SSD", "destination": "LST", "routeName": "Stansted Express"}
  ],
  "AIRPORT_SCHEDULE": "0 0 6,12,18 * * *"
}
```

### 3. Delay Monitor (Reused)

**Responsibility**: Polls the OnRails API for delay information (existing component, no changes needed).

**Interface** (existing):
```typescript
interface IDelayMonitor {
  checkRoute(originCode: string, destinationCode: string): Promise<DelayInfo | null>
}
```

**Usage**:
- Airport scheduler calls `checkRoute()` for each of the 12 airport routes
- Uses 120 minutes as the query window (next 2 hours)
- Returns `DelayInfo` if delays detected, `null` if no delays
- Handles API errors gracefully (returns null)

### 4. Airport Status Aggregator (New Component)

**Responsibility**: Aggregates delay data across routes to determine overall airport status.

**Interface**:
```typescript
interface IAirportStatusAggregator {
  aggregateStatus(routeDelays: Map<AirportRoute, DelayInfo | null>): AirportStatusSummary
}

interface AirportStatusSummary {
  airports: AirportStatus[]
  timestamp: Date
}

interface AirportStatus {
  airport: 'Heathrow' | 'Gatwick' | 'Stansted'
  statusLevel: 'Good Service' | 'Minor Delays' | 'Severe Delays'
  averageDelay: number  // Average delay in minutes across all routes
  totalRoutes: number   // Total routes checked
  delayedRoutes: number // Routes with delays
}
```

**Behavior**:
- Groups delay data by airport (Heathrow, Gatwick, Stansted)
- For each airport:
  - Calculates average delay across all routes
  - Counts total routes and delayed routes
  - Determines status level based on average delay:
    - Good Service: average delay < 5 minutes
    - Minor Delays: average delay 5-15 minutes
    - Severe Delays: average delay > 15 minutes
- Returns aggregated summary for all three airports

**Aggregation Logic**:
- Routes with no delays (null) count as 0 minutes delay
- Routes with delays contribute their average delay to the airport average
- If all routes return null (API errors), status defaults to "Good Service" with note

### 5. Airport Tweet Formatter (New Component)

**Responsibility**: Formats airport status summaries into tweet content with hashtags.

**Interface**:
```typescript
interface IAirportTweetFormatter {
  formatStatusTweet(summary: AirportStatusSummary): string
}
```

**Tweet Format**:
```
🛫 London Airport Rail Status

✅ Heathrow: Good Service
⚠️ Gatwick: Minor Delays (avg 8 mins)
🚫 Stansted: Severe Delays (avg 22 mins)

#LondonTrains #TrainDelays #HeathrowExpress #Gatwick

Track live with the On Rails app
iOS: {iOSLink}
Android: {androidLink}
```

**Formatting Rules**:
- Use emoji indicators: ✅ (Good), ⚠️ (Minor), 🚫 (Severe)
- Include average delay for Minor/Severe status
- Omit delay time for Good Service
- Include dynamic hashtags based on which airports have delays
- Always include #LondonTrains
- Include #TrainDelays if any airport has delays
- Include airport-specific hashtags (#HeathrowExpress, #Gatwick, #Stansted) only if that airport has delays
- Include app links in all tweets
- Maximum 240 characters (leaving buffer for Twitter's link shortening)

**Hashtag Strategy**:
- Base hashtags: #LondonTrains (always)
- Conditional: #TrainDelays (if any delays)
- Airport-specific: #HeathrowExpress, #Gatwick, #Stansted (only if that airport has delays)
- No operator @mentions

**Character Limit Handling**:
- Priority order for truncation:
  1. Keep status emoji and airport names
  2. Keep status levels
  3. Truncate average delay details if needed
  4. Truncate hashtags (keep #LondonTrains and #TrainDelays)
  5. Truncate app links (keep iOS only)

### 6. Tweet Publisher (Reused)

**Responsibility**: Posts tweets to Twitter/X (existing component, no changes needed).

**Interface** (existing):
```typescript
interface ITweetPublisher {
  postTweet(content: string): Promise<boolean>
}
```

**Usage**:
- Airport scheduler calls `postTweet()` with formatted content
- Handles OAuth 1.0a authentication
- Returns true if successful, false if error
- Logs all errors

## Data Models

### AirportRoute

Represents a single airport rail route configuration.

```typescript
interface AirportRoute {
  airport: 'Heathrow' | 'Gatwick' | 'Stansted'
  origin: string      // Three-letter station code (e.g., "PAD")
  destination: string // Three-letter station code (e.g., "HXX")
  routeName: string   // Human-readable name (e.g., "Heathrow Express")
}
```

**Invariants**:
- `airport` must be one of: "Heathrow", "Gatwick", "Stansted"
- `origin` must be 3 uppercase letters
- `destination` must be 3 uppercase letters
- `routeName` must be non-empty string

### AirportStatusSummary

Represents aggregated status for all airports.

```typescript
interface AirportStatusSummary {
  airports: AirportStatus[]  // Status for each airport
  timestamp: Date            // When the status was calculated
}
```

**Invariants**:
- `airports` must contain exactly 3 entries (Heathrow, Gatwick, Stansted)
- `timestamp` must not be in the future

### AirportStatus

Represents status for a single airport.

```typescript
interface AirportStatus {
  airport: 'Heathrow' | 'Gatwick' | 'Stansted'
  statusLevel: 'Good Service' | 'Minor Delays' | 'Severe Delays'
  averageDelay: number  // Average delay in minutes across all routes
  totalRoutes: number   // Total routes checked
  delayedRoutes: number // Routes with delays
}
```

**Invariants**:
- `airport` must be one of: "Heathrow", "Gatwick", "Stansted"
- `statusLevel` must be one of: "Good Service", "Minor Delays", "Severe Delays"
- `averageDelay` must be >= 0
- `totalRoutes` must be > 0
- `delayedRoutes` must be >= 0 and <= totalRoutes
- Status level must match average delay:
  - "Good Service" ↔ averageDelay < 5
  - "Minor Delays" ↔ 5 <= averageDelay <= 15
  - "Severe Delays" ↔ averageDelay > 15

### DelayInfo (Existing, Reused)

Represents delay information for a route (existing model, no changes).

```typescript
interface DelayInfo {
  stationCode: string
  destination: string
  delayedCount: number
  disruptionType: 'delays' | 'cancellations'
  timestamp: Date
  originName?: string
  trains?: TrainDelay[]
}
```

**Usage in Airport Feature**:
- Returned by DelayMonitor for each airport route
- Used by Aggregator to calculate average delays
- Individual train details not used in airport status tweets


## Correctness Properties

A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.

### Property 1: API Call Count

*For any* airport status update execution, the system should make exactly 12 API calls (one for each configured airport route)

**Validates: Requirements 1.7**

### Property 2: Scheduler Independence

*For any* execution of the airport status scheduler, the commuter route polling state and execution should remain unaffected

**Validates: Requirements 2.4, 7.3, 7.4**

### Property 3: API URL Format

*For any* airport route query, the constructed API URL should match the format `{baseUrl}/delays/{origin}/to/{destination}/120?accessToken={token}&expand=true`

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 4: API Response Parsing

*For any* valid OnRails API response containing delay data, the Airport_Status_Monitor should successfully parse it into structured DelayInfo without errors

**Validates: Requirements 3.4**

### Property 5: Error Handling Continuity

*For any* airport route where the API call fails, the system should log the error and continue processing the remaining routes

**Validates: Requirements 3.5, 8.5**

### Property 6: Airport Status Aggregation

*For any* set of route delay data grouped by airport, the Status_Aggregator should calculate an overall status for each airport (Heathrow, Gatwick, Stansted)

**Validates: Requirements 4.1, 4.5**

### Property 7: Status Level Classification

*For any* airport with calculated average delay, the status level should be "Good Service" when average < 5 minutes, "Minor Delays" when 5 <= average <= 15 minutes, and "Severe Delays" when average > 15 minutes

**Validates: Requirements 4.2, 4.3, 4.4**

### Property 8: Trend Summary Exclusion

*For any* aggregated airport status summary, individual train details should not be present in the Trend_Summary

**Validates: Requirements 4.6, 5.5**

### Property 9: Tweet Character Limit

*For any* airport status summary, the formatted tweet text should not exceed 240 characters

**Validates: Requirements 5.1**

### Property 10: Airport Status Inclusion

*For any* airport status summary containing three airports, the formatted tweet should include status information for all three airports (Heathrow, Gatwick, Stansted)

**Validates: Requirements 5.2**

### Property 11: App Links Inclusion

*For any* formatted airport status tweet, both iOS and Android app links should be present in the tweet text

**Validates: Requirements 5.3**

### Property 12: No Reply Threads

*For any* airport status tweet posting, the system should post a single standalone tweet without creating a reply thread

**Validates: Requirements 5.4**

### Property 13: Conditional Airport Hashtags

*For any* airport status summary, the formatted tweet should include the airport-specific hashtag (#HeathrowExpress, #Gatwick, or #Stansted) if and only if that airport has delays (Minor or Severe status)

**Validates: Requirements 6.1, 6.2, 6.3**

### Property 14: Conditional Delay Hashtag

*For any* airport status summary where at least one airport has delays (Minor or Severe status), the formatted tweet should include the #TrainDelays hashtag

**Validates: Requirements 6.4**

### Property 15: Universal London Trains Hashtag

*For any* formatted airport status tweet, the #LondonTrains hashtag should always be present

**Validates: Requirements 6.5**

### Property 16: No Operator Mentions

*For any* formatted airport status tweet, the text should not contain any operator @mentions (e.g., @GWRHelp, @SW_Help)

**Validates: Requirements 6.6**

### Property 17: Configuration Separation

*For any* airport status update execution, the system should read airport routes from AIRPORT_ROUTES configuration and should not read from FIXED_ROUTES or STATION_ROUTES configurations

**Validates: Requirements 7.1, 7.2**

### Property 18: Complete Data Collection

*For any* scheduled airport status update trigger, the system should attempt to collect delay data for all 12 configured airport routes before aggregation

**Validates: Requirements 8.1**

### Property 19: Aggregation After Collection

*For any* completed delay data collection, the Status_Aggregator should generate a Trend_Summary containing status for all three airports

**Validates: Requirements 8.2**

### Property 20: Formatting After Aggregation

*For any* generated Trend_Summary, the Tweet_Formatter should create tweet text that includes hashtags based on the delay status

**Validates: Requirements 8.3**

### Property 21: Publishing After Formatting

*For any* formatted tweet text, the TweetPublisher should attempt to post the tweet to Twitter/X

**Validates: Requirements 8.4**

## Error Handling

The airport status feature implements comprehensive error handling to ensure resilience:

### API Request Failures

- **Individual Route Failures**: If a single route query fails, log the error and continue with remaining routes
- **Timeout**: All HTTP requests have a 10-second timeout (inherited from DelayMonitor)
- **Non-200 Status**: Log error with route details and status code, treat as no delays for that route
- **Network Errors**: Log error details, treat as no delays for that route
- **Retry Strategy**: No immediate retries; next scheduled execution (6am/12pm/6pm) will retry

### Aggregation Failures

- **Missing Data**: If some routes fail, aggregate with available data
- **All Routes Failed**: If all routes for an airport fail, default to "Good Service" with a note in logs
- **Invalid Data**: Log error and skip that route in aggregation

### Tweet Formatting Failures

- **Character Limit Exceeded**: Truncate following priority order (status > hashtags > app links)
- **Missing Configuration**: Log warning and proceed with available data
- **Invalid Status Data**: Log error and skip tweet posting

### Tweet Publishing Failures

- **Twitter API Errors**: Log error details (status code, error message)
- **Authentication Errors**: Log OAuth failure details
- **Rate Limiting**: Log rate limit error, skip posting (will retry at next scheduled time)
- **Network Errors**: Log error, skip posting (will retry at next scheduled time)

### Configuration Errors

- **Missing AIRPORT_ROUTES**: Throw ConfigurationError, fail function execution
- **Invalid Route Format**: Throw ConfigurationError with details, fail function execution
- **Missing Credentials**: Propagate error from existing ConfigurationService

### General Error Handling Strategy

1. **Fail Fast**: Configuration errors fail immediately at startup
2. **Fail Gracefully**: Individual route failures don't prevent aggregation
3. **Log Everything**: All errors logged with context (route, airport, error details)
4. **No Silent Failures**: Every error path includes logging
5. **Scheduled Retry**: Failed operations retry at next scheduled time (6am/12pm/6pm)
6. **Independence**: Airport status failures don't affect commuter route polling

## Testing Strategy

The testing strategy employs both unit tests and property-based tests to ensure comprehensive coverage and correctness.

### Property-Based Testing

Property-based tests validate universal properties across many generated inputs using fast-check (TypeScript).

**Configuration**:
- Minimum 100 iterations per property test
- Each test tagged with: `Feature: airport-rail-status, Property {N}: {property description}`
- Random input generation for: airport routes, delay data, status summaries, timestamps

**Property Test Coverage**:
- API call count (Property 1)
- Scheduler independence (Property 2)
- URL construction (Property 3)
- Response parsing (Property 4)
- Error handling (Property 5)
- Status aggregation (Properties 6, 7)
- Trend summary content (Property 8)
- Tweet formatting (Properties 9, 10, 11, 12)
- Hashtag logic (Properties 13, 14, 15, 16)
- Configuration separation (Property 17)
- Execution flow (Properties 18, 19, 20, 21)

### Unit Testing

Unit tests focus on specific examples, edge cases, and integration points.

**Test Categories**:

1. **Configuration Service Extensions**
   - Example: Load airport routes from configuration
   - Example: Parse AIRPORT_SCHEDULE CRON expression
   - Edge case: Empty airport routes array
   - Edge case: Invalid airport route format
   - Edge case: Missing airport field in route

2. **Airport Status Scheduler**
   - Example: Execute scheduled update at 6am
   - Example: Query all 12 airport routes
   - Example: Handle mixed success/failure routes
   - Edge case: All routes fail
   - Edge case: Configuration missing

3. **Airport Status Aggregator**
   - Example: Aggregate delays for Heathrow (2 routes)
   - Example: Aggregate delays for Gatwick (6 routes)
   - Example: Aggregate delays for Stansted (2 routes)
   - Example: Calculate average delay across routes
   - Example: Determine Good Service status (avg < 5)
   - Example: Determine Minor Delays status (avg 5-15)
   - Example: Determine Severe Delays status (avg > 15)
   - Edge case: All routes return null (no delays)
   - Edge case: Mixed delays and no delays
   - Edge case: One airport has delays, others don't

4. **Airport Tweet Formatter**
   - Example: Format tweet with all Good Service
   - Example: Format tweet with mixed statuses
   - Example: Format tweet with all Severe Delays
   - Example: Include #HeathrowExpress when Heathrow has delays
   - Example: Include #Gatwick when Gatwick has delays
   - Example: Include #Stansted when Stansted has delays
   - Example: Include #TrainDelays when any airport has delays
   - Example: Always include #LondonTrains
   - Example: Include app links in all tweets
   - Edge case: Tweet exceeds 240 characters (truncation)
   - Edge case: Very long airport names
   - Edge case: Missing app links configuration
   - Edge case: No hashtags needed (all Good Service)

5. **Integration Tests**
   - Example: End-to-end scheduled update with mock APIs
   - Example: Airport update doesn't affect commuter polling state
   - Example: Failed airport update doesn't block next scheduled update
   - Example: Verify 12 API calls made per execution
   - Example: Verify tweet posted after successful aggregation

### Test Doubles

**Mocks**:
- HTTP client for OnRails API (reuse existing mocks)
- HTTP client for Twitter API (reuse existing mocks)
- Timer trigger (for scheduled execution)
- Logger

**Stubs**:
- Airport route configuration
- Current timestamp (for deterministic tests)
- CRON schedule configuration

### Testing Tools

- **Test Framework**: Jest (TypeScript)
- **Property Testing**: fast-check (TypeScript)
- **HTTP Mocking**: nock (TypeScript)
- **Assertion Library**: Jest built-in assertions
- **Coverage Target**: 90% code coverage minimum

### Continuous Integration

- Run all tests on every commit
- Run property tests with 100 iterations in CI
- Run property tests with 1000 iterations nightly
- Fail build on any test failure
- Fail build if coverage drops below 90%
- Verify airport tests don't break existing commuter route tests
