# Implementation Plan: Airport Rail Status

## Overview

This implementation plan converts the airport rail status feature design into actionable coding tasks. The feature extends the existing OnRails Auto-Tweet system to provide scheduled status updates for London's three major airports (Heathrow, Gatwick, Stansted) at 6am, 12pm, and 6pm daily.

The implementation reuses existing components (DelayMonitor, TweetPublisher, ConfigurationService) while adding new components for scheduling, aggregation, and formatting. All code will be written in TypeScript for Azure Functions.

## Tasks

- [x] 1. Extend configuration service with airport route support
  - [x] 1.1 Add AirportRoute interface to data models
    - Create `src/models/AirportRoute.ts` with interface definition
    - Add validation for airport names (Heathrow, Gatwick, Stansted)
    - Add validation for station codes (3 uppercase letters)
    - _Requirements: 7.1_
  
  - [ ]* 1.2 Write property test for AirportRoute validation
    - **Property 1: Configuration Separation**
    - **Validates: Requirements 7.1, 7.2**
  
  - [x] 1.3 Add getAirportRoutes() method to ConfigurationService
    - Read AIRPORT_ROUTES from environment variables
    - Parse JSON array into AirportRoute objects
    - Cache parsed routes after first load
    - Throw ConfigurationError if missing or invalid
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 7.1_
  
  - [x] 1.4 Add getAirportSchedule() method to ConfigurationService
    - Read AIRPORT_SCHEDULE from environment variables
    - Default to "0 0 6,12,18 * * *" if not provided
    - Return CRON expression string
    - _Requirements: 2.1, 2.2, 2.3_
  
  - [ ]* 1.5 Write unit tests for configuration extensions
    - Test parsing valid airport routes
    - Test error handling for invalid routes
    - Test default schedule value
    - Test caching behavior
    - _Requirements: 7.1_

- [x] 2. Implement airport status data models
  - [x] 2.1 Create AirportStatus interface
    - Create `src/models/AirportStatus.ts`
    - Define airport, statusLevel, averageDelay, totalRoutes, delayedRoutes fields
    - Add type constraints for statusLevel enum
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  
  - [x] 2.2 Create AirportStatusSummary interface
    - Create `src/models/AirportStatusSummary.ts`
    - Define airports array and timestamp fields
    - _Requirements: 4.5_
  
  - [ ]* 2.3 Write property test for status level classification
    - **Property 7: Status Level Classification**
    - **Validates: Requirements 4.2, 4.3, 4.4**

- [x] 3. Implement Airport Status Aggregator
  - [x] 3.1 Create AirportStatusAggregator service
    - Create `src/services/AirportStatusAggregator.ts`
    - Implement aggregateStatus() method
    - Group delay data by airport (Heathrow, Gatwick, Stansted)
    - Calculate average delay per airport
    - Count total routes and delayed routes per airport
    - _Requirements: 4.1, 4.5_
  
  - [x] 3.2 Implement status level determination logic
    - Good Service: average delay < 5 minutes
    - Minor Delays: average delay 5-15 minutes
    - Severe Delays: average delay > 15 minutes
    - Handle null delays (no delays) as 0 minutes
    - _Requirements: 4.2, 4.3, 4.4_
  
  - [ ]* 3.3 Write property test for airport status aggregation
    - **Property 6: Airport Status Aggregation**
    - **Validates: Requirements 4.1, 4.5**
  
  - [ ]* 3.4 Write property test for trend summary exclusion
    - **Property 8: Trend Summary Exclusion**
    - **Validates: Requirements 4.6, 5.5**
  
  - [ ]* 3.5 Write unit tests for aggregator
    - Test aggregation with all Good Service
    - Test aggregation with mixed statuses
    - Test aggregation with all routes failed (null)
    - Test average delay calculation
    - Test route counting
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement Airport Tweet Formatter
  - [x] 5.1 Create AirportTweetFormatter service
    - Create `src/services/AirportTweetFormatter.ts`
    - Implement formatStatusTweet() method
    - Generate tweet text with emoji indicators (✅ ⚠️ 🚫)
    - Include status for all three airports
    - _Requirements: 5.2_
  
  - [x] 5.2 Implement hashtag logic
    - Always include #LondonTrains
    - Include #TrainDelays if any airport has delays
    - Include #HeathrowExpress if Heathrow has delays
    - Include #Gatwick if Gatwick has delays
    - Include #Stansted if Stansted has delays
    - Never include operator @mentions
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_
  
  - [x] 5.3 Implement app links inclusion
    - Read iOS and Android app links from configuration
    - Include both links in tweet text
    - _Requirements: 5.3_
  
  - [x] 5.4 Implement character limit handling
    - Ensure tweet text does not exceed 240 characters
    - Implement truncation priority: status > hashtags > app links
    - _Requirements: 5.1_
  
  - [ ]* 5.5 Write property test for tweet character limit
    - **Property 9: Tweet Character Limit**
    - **Validates: Requirements 5.1**
  
  - [ ]* 5.6 Write property test for airport status inclusion
    - **Property 10: Airport Status Inclusion**
    - **Validates: Requirements 5.2**
  
  - [ ]* 5.7 Write property test for app links inclusion
    - **Property 11: App Links Inclusion**
    - **Validates: Requirements 5.3**
  
  - [ ]* 5.8 Write property test for no reply threads
    - **Property 12: No Reply Threads**
    - **Validates: Requirements 5.4**
  
  - [ ]* 5.9 Write property test for conditional airport hashtags
    - **Property 13: Conditional Airport Hashtags**
    - **Validates: Requirements 6.1, 6.2, 6.3**
  
  - [ ]* 5.10 Write property test for conditional delay hashtag
    - **Property 14: Conditional Delay Hashtag**
    - **Validates: Requirements 6.4**
  
  - [ ]* 5.11 Write property test for universal London Trains hashtag
    - **Property 15: Universal London Trains Hashtag**
    - **Validates: Requirements 6.5**
  
  - [ ]* 5.12 Write property test for no operator mentions
    - **Property 16: No Operator Mentions**
    - **Validates: Requirements 6.6**
  
  - [ ]* 5.13 Write unit tests for formatter
    - Test tweet with all Good Service
    - Test tweet with mixed statuses
    - Test tweet with all Severe Delays
    - Test hashtag inclusion logic
    - Test character limit truncation
    - Test app links inclusion
    - _Requirements: 5.1, 5.2, 5.3, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [x] 6. Implement Airport Status Scheduler
  - [x] 6.1 Create airportStatusTrigger Azure Function
    - Create `src/airportStatusTrigger.ts`
    - Define timer trigger with CRON expression from configuration
    - Implement orchestration logic
    - _Requirements: 2.1, 2.2, 2.3_
  
  - [x] 6.2 Implement route querying logic
    - Load airport routes from ConfigurationService
    - Query each route via DelayMonitor.checkRoute()
    - Collect delay data for all 12 routes
    - Handle individual route failures gracefully
    - _Requirements: 1.7, 3.1, 3.2, 3.3, 3.4, 3.5_
  
  - [x] 6.3 Implement aggregation and formatting flow
    - Pass collected delay data to AirportStatusAggregator
    - Pass aggregated summary to AirportTweetFormatter
    - Pass formatted tweet to TweetPublisher
    - _Requirements: 8.1, 8.2, 8.3, 8.4_
  
  - [x] 6.4 Implement error handling
    - Log individual route failures
    - Continue processing on partial failures
    - Log aggregation failures
    - Log tweet publishing failures
    - Ensure scheduler independence from commuter polling
    - _Requirements: 3.5, 8.5, 2.4_
  
  - [ ]* 6.5 Write property test for API call count
    - **Property 1: API Call Count**
    - **Validates: Requirements 1.7**
  
  - [ ]* 6.6 Write property test for scheduler independence
    - **Property 2: Scheduler Independence**
    - **Validates: Requirements 2.4, 7.3, 7.4**
  
  - [ ]* 6.7 Write property test for API URL format
    - **Property 3: API URL Format**
    - **Validates: Requirements 3.1, 3.2, 3.3**
  
  - [ ]* 6.8 Write property test for API response parsing
    - **Property 4: API Response Parsing**
    - **Validates: Requirements 3.4**
  
  - [ ]* 6.9 Write property test for error handling continuity
    - **Property 5: Error Handling Continuity**
    - **Validates: Requirements 3.5, 8.5**
  
  - [ ]* 6.10 Write property test for complete data collection
    - **Property 18: Complete Data Collection**
    - **Validates: Requirements 8.1**
  
  - [ ]* 6.11 Write property test for aggregation after collection
    - **Property 19: Aggregation After Collection**
    - **Validates: Requirements 8.2**
  
  - [ ]* 6.12 Write property test for formatting after aggregation
    - **Property 20: Formatting After Aggregation**
    - **Validates: Requirements 8.3**
  
  - [ ]* 6.13 Write property test for publishing after formatting
    - **Property 21: Publishing After Formatting**
    - **Validates: Requirements 8.4**
  
  - [ ]* 6.14 Write unit tests for scheduler
    - Test scheduled execution at 6am, 12pm, 6pm
    - Test querying all 12 routes
    - Test handling mixed success/failure routes
    - Test handling all routes failed
    - Test error logging
    - _Requirements: 2.1, 2.2, 2.3, 1.7, 3.5, 8.1, 8.2, 8.3, 8.4, 8.5_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Configure Azure Function deployment
  - [x] 8.1 Create function.json for timer trigger
    - Create `src/airportStatusTrigger/function.json`
    - Configure timer trigger with schedule from configuration
    - Set direction to "in" for timer binding
    - _Requirements: 2.1, 2.2, 2.3_
  
  - [x] 8.2 Update local.settings.json with airport configuration
    - Add AIRPORT_ROUTES with 12 airport routes
    - Add AIRPORT_SCHEDULE with CRON expression "0 0 6,12,18 * * *"
    - Ensure existing FIXED_ROUTES and STATION_ROUTES remain unchanged
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 7.1, 7.2, 7.3_
  
  - [ ]* 8.3 Write property test for configuration separation
    - **Property 17: Configuration Separation**
    - **Validates: Requirements 7.1, 7.2**

- [x] 9. Integration and wiring
  - [x] 9.1 Wire scheduler to existing services
    - Import ConfigurationService, DelayMonitor, TweetPublisher
    - Import new AirportStatusAggregator, AirportTweetFormatter
    - Ensure all dependencies are properly injected
    - _Requirements: 8.1, 8.2, 8.3, 8.4_
  
  - [x] 9.2 Export airportStatusTrigger function
    - Add export to main index.ts or appropriate entry point
    - Ensure function is discoverable by Azure Functions runtime
    - _Requirements: 2.1, 2.2, 2.3_
  
  - [ ]* 9.3 Write integration tests
    - Test end-to-end scheduled update with mock APIs
    - Test airport update doesn't affect commuter polling
    - Test failed airport update doesn't block next scheduled update
    - Verify 12 API calls made per execution
    - Verify tweet posted after successful aggregation
    - _Requirements: 1.7, 2.4, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Property tests use fast-check with minimum 100 iterations
- All code written in TypeScript for Azure Functions
- Reuses existing DelayMonitor, TweetPublisher, ConfigurationService
- New components: AirportStatusScheduler, AirportStatusAggregator, AirportTweetFormatter
- Configuration stored in AIRPORT_ROUTES and AIRPORT_SCHEDULE environment variables
- Scheduler operates independently from existing 2-minute commuter route polling
