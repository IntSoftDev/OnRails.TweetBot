# Requirements Document

## Introduction

This feature adds scheduled airport rail status updates to the existing Twitter/X bot. The bot will post trend-based status summaries for three London airports (Heathrow, Gatwick, Stansted) three times daily at 6am, 12pm, and 6pm. This operates independently from the existing 2-minute commuter route polling system.

## Glossary

- **Airport_Status_Monitor**: The component responsible for polling OnRails API for airport rail routes
- **Status_Aggregator**: The component that aggregates delay data across routes to determine overall airport status
- **Airport_Tweet_Scheduler**: The component that triggers airport status updates at scheduled times
- **Tweet_Formatter**: The component that formats airport status data into tweet text
- **OnRails_API**: The external API service that provides train delay information
- **Airport_Route**: A specific origin-destination pair for airport rail service (e.g., PAD to HXX)
- **Status_Level**: One of three states: Good Service, Minor Delays, or Severe Delays
- **Trend_Summary**: An aggregated view of delays across all routes for an airport, not individual train details

## Requirements

### Requirement 1: Airport Route Coverage

**User Story:** As a London airport traveler, I want to see status updates for Heathrow, Gatwick, and Stansted rail services, so that I can plan my journey to the airport.

#### Acceptance Criteria

1. THE Airport_Status_Monitor SHALL query Heathrow Express routes (PAD to HXX and HXX to PAD)
2. THE Airport_Status_Monitor SHALL query Gatwick Express route (VIC to GTW and GTW to VIC)
3. THE Airport_Status_Monitor SHALL query Brighton to Gatwick route (BTN to GTW and GTW to BTN)
4. THE Airport_Status_Monitor SHALL query London Bridge to Gatwick route (LBG to GTW and GTW to LBG)
5. THE Airport_Status_Monitor SHALL query St Pancras to Gatwick route (STP to GTW and GTW to STP)
6. THE Airport_Status_Monitor SHALL query Stansted Express routes (LST to SSD and SSD to LST)
7. THE Airport_Status_Monitor SHALL make exactly 12 API calls per status update cycle

### Requirement 2: Scheduled Status Updates

**User Story:** As a traveler, I want to receive airport rail status updates at key travel times, so that I can check status before my journey.

#### Acceptance Criteria

1. THE Airport_Tweet_Scheduler SHALL trigger status updates at 6:00 AM local time
2. THE Airport_Tweet_Scheduler SHALL trigger status updates at 12:00 PM local time
3. THE Airport_Tweet_Scheduler SHALL trigger status updates at 6:00 PM local time
4. THE Airport_Tweet_Scheduler SHALL operate independently from the existing 2-minute commuter route polling

### Requirement 3: OnRails API Integration

**User Story:** As the system, I want to retrieve delay data from OnRails API, so that I can determine current airport rail status.

#### Acceptance Criteria

1. WHEN querying route status, THE Airport_Status_Monitor SHALL call the OnRails API endpoint at https://onrails.azurewebsites.net/delays/{from}/to/{to}/{minutes}
2. THE Airport_Status_Monitor SHALL include the access token as a query parameter
3. THE Airport_Status_Monitor SHALL query delays for the next 120 minutes
4. WHEN the API returns delay data, THE Airport_Status_Monitor SHALL parse the response into structured delay information
5. IF the API call fails, THEN THE Airport_Status_Monitor SHALL log the error and continue with remaining routes

### Requirement 4: Status Aggregation

**User Story:** As a traveler, I want to see an overall status for each airport, so that I can quickly understand if there are service issues.

#### Acceptance Criteria

1. WHEN delay data is received for all routes, THE Status_Aggregator SHALL calculate overall status per airport
2. THE Status_Aggregator SHALL determine Status_Level as Good Service when average delays are less than 5 minutes
3. THE Status_Aggregator SHALL determine Status_Level as Minor Delays when average delays are between 5 and 15 minutes
4. THE Status_Aggregator SHALL determine Status_Level as Severe Delays when average delays exceed 15 minutes
5. THE Status_Aggregator SHALL aggregate delays across all routes for each airport into a Trend_Summary
6. THE Status_Aggregator SHALL NOT include individual train details in the Trend_Summary

### Requirement 5: Tweet Message Formatting

**User Story:** As a traveler, I want concise status updates with relevant links, so that I can quickly understand airport rail conditions.

#### Acceptance Criteria

1. THE Tweet_Formatter SHALL generate tweet text with a maximum length of 240 characters
2. THE Tweet_Formatter SHALL include Trend_Summary for each airport in the tweet text
3. THE Tweet_Formatter SHALL include app links in the main tweet text
4. THE Tweet_Formatter SHALL NOT create reply threads for airport status updates
5. THE Tweet_Formatter SHALL focus on trends rather than individual train details

### Requirement 6: Dynamic Hashtag Strategy

**User Story:** As a traveler searching for airport rail updates, I want relevant hashtags on status tweets, so that I can find updates easily.

#### Acceptance Criteria

1. WHEN Heathrow has delays, THE Tweet_Formatter SHALL include #HeathrowExpress hashtag
2. WHEN Gatwick has delays, THE Tweet_Formatter SHALL include #Gatwick hashtag
3. WHEN Stansted has delays, THE Tweet_Formatter SHALL include #Stansted hashtag
4. WHEN any airport has delays, THE Tweet_Formatter SHALL include #TrainDelays hashtag
5. THE Tweet_Formatter SHALL always include #LondonTrains hashtag
6. THE Tweet_Formatter SHALL NOT include operator @mentions in tweets

### Requirement 7: Configuration Separation

**User Story:** As a system maintainer, I want airport routes separated from commuter routes, so that the two polling systems operate independently.

#### Acceptance Criteria

1. THE Airport_Status_Monitor SHALL use a separate configuration for airport routes
2. THE Airport_Status_Monitor SHALL NOT use the FIXED_ROUTES configuration
3. THE Airport_Status_Monitor SHALL NOT interfere with the existing STATION_ROUTES polling
4. WHEN airport routes are removed from FIXED_ROUTES, THE existing commuter route polling SHALL continue unchanged

### Requirement 8: Tweet Publishing

**User Story:** As the system, I want to publish formatted airport status tweets, so that followers receive timely updates.

#### Acceptance Criteria

1. WHEN a scheduled update time occurs, THE Airport_Status_Monitor SHALL collect delay data for all airport routes
2. WHEN delay data collection completes, THE Status_Aggregator SHALL generate Trend_Summary for each airport
3. WHEN Trend_Summary is generated, THE Tweet_Formatter SHALL create tweet text with hashtags
4. WHEN tweet text is formatted, THE TweetPublisher SHALL post the tweet to Twitter/X
5. IF tweet publishing fails, THEN THE system SHALL log the error and retry at the next scheduled time
