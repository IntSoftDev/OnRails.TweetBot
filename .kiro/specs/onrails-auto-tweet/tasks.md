# Implementation Plan: OnRails Auto-Tweet

## Overview

This implementation plan breaks down the OnRails Auto-Tweet service into discrete coding tasks. The service is an Azure Timer Function written in TypeScript that monitors train delays and posts automated tweets. The implementation follows a modular architecture with five core components: Configuration Service, Delay Monitor, State Manager, Tweet Publisher, and OAuth Authenticator.

The plan includes property-based tests using fast-check to validate 23 correctness properties across all components, targeting 90% code coverage.

## Tasks

- [x] 1. Set up project structure and dependencies
  - Initialize Azure Functions TypeScript project with timer trigger
  - Install dependencies: @azure/functions, axios, fast-check, jest, @types/node
  - Configure TypeScript with strict mode and ES2020 target
  - Set up Jest configuration for unit and property-based tests
  - Create directory structure: src/, src/services/, src/models/, src/utils/, tests/
  - _Requirements: 1.1, 6.11_

- [ ] 2. Implement core data models and interfaces
  - [ ] 2.1 Create TypeScript interfaces for data models
    - Define DelayInfo interface with stationCode, destination, delayedCount, disruptionType, timestamp
    - Define DelayState interface with delayedCount, lastChecked
    - Define OnRailsApiResponse and DelayedTrain interfaces
    - Define TwitterApiRequest interface
    - Define Configuration interface with nested onRails and twitter sections
    - Define service interfaces: IConfigurationService, IDelayMonitor, IStateManager, ITweetPublisher, IOAuthAuthenticator
    - _Requirements: 2.1, 3.3, 4.1, 5.1, 6.1_

  - [ ]* 2.2 Write property test for data model invariants
    - **Property: DelayInfo Invariants** - Validate stationCode is 3 uppercase letters, destination is "LON", delayedCount >= 1, disruptionType is valid enum value, timestamp not in future
    - **Validates: Requirements 3.3, 3.5**

- [ ] 3. Implement Configuration Service
  - [ ] 3.1 Create ConfigurationService class
    - Implement getOnRailsBaseUrl(), getOnRailsAccessToken(), getStationCodes(), getNumRows(), getPollingSchedule()
    - Implement getTwitterConsumerKey(), getTwitterConsumerSecret(), getTwitterAccessToken(), getTwitterAccessTokenSecret()
    - Implement getStationHashtags(), getIOSAppLink(), getAndroidAppLink()
    - Read from process.env with support for Azure Key Vault references
    - Implement configuration caching after first load
    - Parse comma-separated station codes list
    - Parse JSON for station hashtag mappings
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.12, 9.4, 10.3, 10.4_

  - [ ] 3.2 Implement configuration validation and error handling
    - Throw ConfigurationError when required values are missing
    - Include descriptive error message with missing key name
    - Validate CRON expression format
    - Validate station codes are non-empty array
    - Validate numRows is positive integer
    - _Requirements: 6.10, 7.4_

  - [ ]* 3.3 Write property test for missing configuration detection
    - **Property 19: Missing Configuration Error** - For any required configuration key that is missing or empty, ConfigurationService should throw ConfigurationError with descriptive message
    - **Validates: Requirements 6.10**

  - [ ]* 3.4 Write unit tests for Configuration Service
    - Test loading all required configuration keys
    - Test Azure Key Vault reference format handling
    - Test missing required configuration throws error
    - Test empty station codes list throws error
    - Test JSON parsing for hashtag mappings
    - _Requirements: 6.1-6.13_

- [ ] 4. Implement OAuth 1.0a Authenticator
  - [ ] 4.1 Create OAuthAuthenticator class
    - Implement generateAuthHeader(method, url, params) method
    - Generate OAuth parameters: oauth_consumer_key, oauth_token, oauth_signature_method, oauth_timestamp, oauth_nonce, oauth_version
    - Create signature base string with URL encoding
    - Sort parameters alphabetically for signature
    - Create signing key from consumer secret and access token secret
    - Generate HMAC-SHA1 signature using crypto module
    - Return formatted Authorization header value
    - _Requirements: 4.12_

  - [ ]* 4.2 Write property test for OAuth header generation
    - **Property 16: OAuth 1.0a Authentication** - For any Twitter API request, Authorization header should include all required OAuth 1.0a parameters
    - **Validates: Requirements 4.12**

  - [ ]* 4.3 Write unit tests for OAuth Authenticator
    - Test OAuth signature generation with known inputs
    - Test OAuth header includes all required parameters
    - Test special characters in parameters are properly encoded
    - Test parameter sorting for signature base string
    - _Requirements: 4.12_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Implement Delay Monitor
  - [ ] 6.1 Create DelayMonitor class with API integration
    - Implement checkDelays(stationCode) method returning Promise<DelayInfo | null>
    - Construct API URL using format: {baseUrl}/delays/{stationCode}/to/LON/{numRows}?accessToken={token}&expand=true
    - Make HTTP GET request using axios with Accept: application/json header
    - Set 10-second timeout for all requests
    - Parse JSON response and extract delayedTrains array
    - Return null if delayedTrains is null, undefined, or empty
    - _Requirements: 2.1, 2.2, 2.3, 2.6, 2.7, 3.1, 3.2, 3.6_

  - [ ] 6.2 Implement delay detection and disruption type classification
    - Count delayed trains from delayedTrains.length
    - Analyze message field to determine disruption type
    - Set disruptionType to 'cancellations' if any message contains "cancel" (case-insensitive)
    - Set disruptionType to 'delays' otherwise
    - Create DelayInfo object with stationCode, destination "LON", delayedCount, disruptionType, current timestamp
    - _Requirements: 3.3, 3.4, 3.5_

  - [ ] 6.3 Implement error handling for API failures
    - Catch HTTP non-200 responses, log station code and status code, return null
    - Catch JSON parsing errors, log station code and first 120 chars of response, return null
    - Catch network timeouts, log timeout error, return null
    - Use structured logging with appropriate levels (Error for failures)
    - _Requirements: 2.4, 2.5, 7.1, 7.2_

  - [ ]* 6.4 Write property test for API URL construction
    - **Property 1: API URL Construction Format** - For any station code, base URL, access token, and number of rows, constructed URL should match expected format
    - **Validates: Requirements 2.1**

  - [ ]* 6.5 Write property test for Accept header inclusion
    - **Property 4: Accept Header Inclusion** - For any API request to OnRails, request should include Accept: application/json header
    - **Validates: Requirements 2.6**

  - [ ]* 6.6 Write property test for delay detection from non-empty array
    - **Property 5: Delay Detection from Non-Empty Array** - For any API response where delayedTrains contains one or more entries, delay monitor should detect delays and return non-null DelayInfo
    - **Validates: Requirements 3.1**

  - [ ]* 6.7 Write property test for station code and count extraction
    - **Property 6: Station Code and Count Extraction** - For any API response with delays, extracted DelayInfo should contain correct station code and count should equal delayedTrains.length
    - **Validates: Requirements 3.3**

  - [ ]* 6.8 Write property test for disruption type classification
    - **Property 7: Disruption Type Classification** - For any delayed train message, if message contains "cancel" (case-insensitive), disruption type should be 'cancellations', otherwise 'delays'
    - **Validates: Requirements 3.5**

  - [ ]* 6.9 Write property test for JSON response parsing
    - **Property 3: JSON Response Parsing** - For any valid JSON response containing delayedTrains array, delay monitor should successfully extract array without errors
    - **Validates: Requirements 2.3**

  - [ ]* 6.10 Write property test for HTTP request failure logging
    - **Property 20: HTTP Request Failure Logging** - For any HTTP request to OnRails API that fails, system should log station code, HTTP status code, and error message
    - **Validates: Requirements 7.1**

  - [ ]* 6.11 Write property test for JSON parsing failure logging
    - **Property 21: JSON Parsing Failure Logging** - For any API response that fails JSON parsing, system should log station code and first 120 characters of response body
    - **Validates: Requirements 7.2**

  - [ ]* 6.12 Write unit tests for Delay Monitor
    - Test parsing valid API response with delays
    - Test parsing valid API response with no delays
    - Test empty delayedTrains array returns null
    - Test null delayedTrains field returns null
    - Test malformed JSON response logs error and returns null
    - Test network timeout logs error and returns null
    - Test HTTP 404 logs error and returns null
    - _Requirements: 2.3, 2.4, 2.5, 3.1, 3.2_

- [ ] 7. Implement State Manager
  - [ ] 7.1 Create StateManager class with in-memory storage
    - Implement getPreviousState(stationCode) returning DelayState | null
    - Implement updateState(stationCode, state) to store DelayState
    - Implement hasStateChanged(stationCode, currentInfo) returning boolean
    - Use Map<string, DelayState> for in-memory storage
    - Initialize with empty map on cold start
    - _Requirements: 5.1, 5.6, 5.7_

  - [ ] 7.2 Implement state change detection logic
    - Return true if no previous state exists (first check)
    - Return true if previous had delays, current has none (resolution)
    - Return true if previous had no delays, current has delays (new delays)
    - Return true if delay count has changed (increase or decrease)
    - Return false if delay count is unchanged
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [ ]* 7.3 Write property test for state change detection
    - **Property 17: State Change Detection** - For any station with previous delay state, tweet should be posted if and only if current delay count differs from previous delay count
    - **Validates: Requirements 5.2, 5.3**

  - [ ]* 7.4 Write property test for state update after tweet
    - **Property 18: State Update After Tweet** - For any station where tweet is posted, delay state should be updated to reflect current delay count
    - **Validates: Requirements 8.6**

  - [ ]* 7.5 Write unit tests for State Manager
    - Test first check with no previous state returns true
    - Test unchanged delay count returns false
    - Test increased delay count returns true
    - Test decreased delay count returns true
    - Test transition from delays to no delays returns true
    - Test transition from no delays to delays returns true
    - Test cold start with empty state
    - _Requirements: 5.1-5.7_

- [ ] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Implement Tweet Publisher
  - [ ] 9.1 Create TweetPublisher class with formatting logic
    - Implement postDelayTweet(delayInfo) returning Promise<boolean>
    - Implement postResolutionTweet(stationCode) returning Promise<boolean>
    - Format delay tweets: "🚨 Train {disruption_type} detected: {stationCode} → LON ({count} {disruption_type})"
    - Format resolution tweets: "✅ Delays resolved: {stationCode} → LON (service restored)"
    - Retrieve hashtags from configuration for station code
    - Retrieve iOS and Android app links from configuration
    - Append hashtags on new line
    - Append iOS link with "iOS: " prefix
    - Append Android link with "Android: " prefix
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 8.2, 8.3, 8.4, 9.2, 9.3, 10.1, 10.2_

  - [ ] 9.2 Implement character limit handling and truncation
    - Check total tweet length does not exceed 280 characters
    - If exceeds, truncate in priority order: keep emoji and core message, keep station code and count, truncate hashtags (keep first 2), truncate app links (keep iOS only), abbreviate words
    - Ensure truncated version preserves station code, delay count, and emoji
    - _Requirements: 4.6, 4.7, 8.5_

  - [ ] 9.3 Implement Twitter API integration
    - Use OAuth authenticator to generate Authorization header
    - Make POST request to https://api.twitter.com/2/tweets
    - Send request body with JSON: { "text": "{tweet_content}" }
    - Set Content-Type: application/json header
    - Return true on successful post (HTTP 200/201)
    - Return false on any error
    - _Requirements: 4.10, 4.11, 4.12_

  - [ ] 9.4 Implement error handling for Twitter API failures
    - Catch HTTP 4xx errors, log error details, return false
    - Catch HTTP 5xx errors, log server error details, return false
    - Catch OAuth authentication errors, log failure, return false
    - Catch network errors, log error, return false
    - Use structured logging with Error level for failures
    - _Requirements: 4.9, 7.3_

  - [ ]* 9.5 Write property test for delay tweet format
    - **Property 9: Delay Tweet Format** - For any DelayInfo object, formatted delay tweet should match pattern with correct disruption type
    - **Validates: Requirements 4.3**

  - [ ]* 9.6 Write property test for resolution tweet format
    - **Property 10: Resolution Tweet Format** - For any station code, formatted resolution tweet should match expected pattern
    - **Validates: Requirements 8.2**

  - [ ]* 9.7 Write property test for hashtags inclusion
    - **Property 11: Hashtags Included in All Tweets** - For any station code with configured hashtags, all tweets should include all configured hashtags
    - **Validates: Requirements 4.4, 8.3, 9.2**

  - [ ]* 9.8 Write property test for app links inclusion
    - **Property 12: App Links Included in All Tweets** - For any tweet, if iOS and Android app links are configured, both should be included
    - **Validates: Requirements 4.5, 8.4, 10.1, 10.2**

  - [ ]* 9.9 Write property test for tweet character limit
    - **Property 13: Tweet Character Limit** - For any generated tweet, total character count should not exceed 280 characters
    - **Validates: Requirements 4.6, 8.5**

  - [ ]* 9.10 Write property test for truncation preserves essential information
    - **Property 14: Truncation Preserves Essential Information** - For any tweet exceeding 280 characters before truncation, truncated version should contain station code, delay count, and emoji
    - **Validates: Requirements 4.7**

  - [ ]* 9.11 Write property test for Twitter API endpoint usage
    - **Property 15: Twitter API Endpoint Usage** - For any tweet posting request, HTTP request should be made to POST https://api.twitter.com/2/tweets
    - **Validates: Requirements 4.11**

  - [ ]* 9.12 Write unit tests for Tweet Publisher
    - Test format delay tweet with all components
    - Test format resolution tweet
    - Test station with no hashtags configured
    - Test station with multiple hashtags
    - Test missing app links
    - Test very long content requiring truncation
    - Test successful tweet post returns true
    - Test HTTP 429 rate limit error returns false
    - _Requirements: 4.1-4.12, 8.2-8.5_

- [ ] 10. Implement Timer Function orchestration
  - [ ] 10.1 Create Azure Timer Function entry point
    - Create index.ts with timer trigger function
    - Configure CRON expression from configuration: "0 */5 * * * *"
    - Set function timeout to 60 seconds in function.json
    - Initialize all service instances (ConfigurationService, DelayMonitor, StateManager, TweetPublisher, OAuthAuthenticator)
    - Inject dependencies into services
    - _Requirements: 1.1, 1.4, 6.8_

  - [ ] 10.2 Implement main orchestration loop
    - Load configuration at function start
    - Get list of station codes from configuration
    - Iterate through each station code
    - For each station: call DelayMonitor.checkDelays()
    - For each station: call StateManager.hasStateChanged()
    - If state changed and delays detected: call TweetPublisher.postDelayTweet()
    - If state changed and no delays (resolution): call TweetPublisher.postResolutionTweet()
    - After successful tweet: call StateManager.updateState()
    - Continue processing remaining stations on individual failures
    - _Requirements: 1.2, 2.2, 3.6, 5.1, 5.4, 5.5, 8.6_

  - [ ] 10.3 Implement error handling and logging
    - Wrap entire function in try-catch block
    - Catch and log all exceptions with Error level
    - Continue with next scheduled execution on failure
    - Log execution summary at end: stations checked, delays detected, tweets posted
    - Use structured logging with Information level for summary
    - _Requirements: 1.3, 7.5, 7.6_

  - [ ]* 10.4 Write property test for all configured stations polled
    - **Property 2: All Configured Stations Polled** - For any list of configured station codes, delay monitor should poll OnRails API for each station exactly once per execution
    - **Validates: Requirements 1.2**

  - [ ]* 10.5 Write property test for independent station processing
    - **Property 8: Independent Station Processing** - For any list of stations where one or more encounter errors, errors should not prevent processing of remaining stations
    - **Validates: Requirements 2.4, 2.5, 3.6, 4.9, 7.3**

  - [ ]* 10.6 Write property test for configuration error logging
    - **Property 22: Configuration Error Logging** - For any missing required configuration value, system should log missing key name and fail function execution
    - **Validates: Requirements 7.4**

  - [ ]* 10.7 Write property test for structured logging levels
    - **Property 23: Structured Logging Levels** - For any logged event, system should use appropriate log levels: Information for normal operations, Warning for recoverable issues, Error for failures
    - **Validates: Requirements 7.5**

  - [ ]* 10.8 Write integration tests for end-to-end flow
    - Test end-to-end flow with mocked OnRails and Twitter APIs
    - Test multiple stations with mixed results (some succeed, some fail)
    - Test state persistence across multiple function executions
    - Test first execution with no previous state
    - Test configuration loading from environment variables
    - _Requirements: 1.1-1.4, 2.1-2.7, 3.1-3.6, 4.1-4.12, 5.1-5.7_

- [ ] 11. Create Azure Functions configuration files
  - [ ] 11.1 Create function.json for timer trigger
    - Configure timer trigger with schedule binding
    - Set schedule to use configuration value or default "0 */5 * * * *"
    - Set function timeout to 60 seconds
    - Configure bindings for Azure Functions runtime
    - _Requirements: 1.1, 1.4_

  - [ ] 11.2 Create host.json for function app settings
    - Configure logging settings for Application Insights
    - Set function timeout at host level
    - Configure HTTP client settings (timeout, retry)
    - _Requirements: 7.5_

  - [ ] 11.3 Create local.settings.json template
    - Include all required configuration keys with placeholder values
    - Add comments explaining each configuration key
    - Include example Azure Key Vault reference format
    - Document station hashtag JSON format
    - Mark as template (not to be committed with real values)
    - _Requirements: 6.1-6.13_

  - [ ] 11.4 Create README with deployment instructions
    - Document required Azure resources (Function App, Key Vault)
    - Document configuration keys and their purposes
    - Provide example values for testing
    - Include deployment steps using Azure CLI or Portal
    - Document how to configure Key Vault references
    - Include troubleshooting section
    - _Requirements: 6.11, 6.12, 6.13_

- [ ] 12. Final checkpoint - Ensure all tests pass and coverage meets target
  - Run all unit tests and property-based tests
  - Verify 90% code coverage target is met
  - Run property tests with 100 iterations
  - Ensure all 23 correctness properties pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Property-based tests use fast-check with minimum 100 iterations
- All property tests are tagged with property number and validated requirements
- Target 90% code coverage across all components
- OAuth 1.0a implementation uses Node.js crypto module for HMAC-SHA1
- State management is in-memory and resets on function cold starts
- All sensitive credentials stored in Azure Key Vault or Application Settings
- Independent error handling ensures one station failure doesn't affect others
