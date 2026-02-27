# Requirements Document

## Introduction

The OnRails Auto-Tweet service is an Azure Timer Function that monitors train delays from the OnRails API and automatically posts tweets when delays are detected. This service replaces the existing bash script polling mechanism with a cloud-native solution that integrates with Twitter/X API for automated notifications.

## Glossary

- **OnRails_API**: The web service at https://onrails.azurewebsites.net that provides train delay information
- **Timer_Function**: An Azure Function triggered on a schedule using a CRON expression
- **Delay_Monitor**: The component responsible for polling the OnRails API and detecting delays
- **Tweet_Publisher**: The component responsible for posting tweets to Twitter/X
- **Station_Code**: A three-letter code identifying a train station (e.g., CLJ, BTN, RDG, GTW, HXX)
- **Delay_State**: The current delay condition for a station, used to prevent duplicate tweets
- **Configuration_Service**: The component that manages application settings and API credentials

## Requirements

### Requirement 1: Timer-Based Execution

**User Story:** As a system operator, I want the delay monitoring to run automatically on a schedule, so that I don't need to manually trigger checks or maintain a running script.

#### Acceptance Criteria

1. THE Timer_Function SHALL execute every 5 minutes using a CRON trigger expression
2. WHEN the Timer_Function executes, THE Delay_Monitor SHALL poll the OnRails API for all configured stations
3. WHEN the Timer_Function fails, THE System SHALL log the error and continue with the next scheduled execution
4. THE Timer_Function SHALL complete execution within 60 seconds to avoid overlapping runs

### Requirement 2: OnRails API Integration

**User Story:** As a delay monitoring service, I want to query the OnRails API for train delays, so that I can detect when trains are delayed.

#### Acceptance Criteria

1. WHEN querying for delays, THE Delay_Monitor SHALL use the endpoint format: `{baseUrl}/delays/{stationCode}/to/LON/{numRows}?accessToken={token}&expand=true`
2. THE Delay_Monitor SHALL query delays for stations: CLJ, BTN, RDG, GTW, and HXX
3. WHEN the API returns HTTP 200, THE Delay_Monitor SHALL parse the JSON response and extract the `delayedTrains` array
4. WHEN the API returns a non-200 status code, THE Delay_Monitor SHALL log the error and continue with the next station
5. WHEN the API response is empty or malformed, THE Delay_Monitor SHALL log the error and continue with the next station
6. THE Delay_Monitor SHALL include the header `Accept: application/json` in all API requests
7. THE Delay_Monitor SHALL retrieve the base URL and access token from the Configuration_Service

### Requirement 3: Delay Detection

**User Story:** As a delay monitoring service, I want to identify when trains are delayed, so that I can notify users about service disruptions.

#### Acceptance Criteria

1. WHEN the `delayedTrains` array contains one or more entries, THE Delay_Monitor SHALL consider the station to have delays
2. WHEN the `delayedTrains` array is empty or null, THE Delay_Monitor SHALL consider the station to have no delays
3. WHEN delays are detected, THE Delay_Monitor SHALL extract the station code and count of delayed trains
4. THE Delay_Monitor SHALL extract delay information from each train entry including delay reason (delay or cancellation)
5. THE Delay_Monitor SHALL parse the API response to determine if trains are delayed or cancelled based on the message field
6. THE Delay_Monitor SHALL process each configured station independently

### Requirement 4: Tweet Publishing

**User Story:** As a train passenger, I want to receive tweets about train delays, so that I can plan my journey accordingly.

#### Acceptance Criteria

1. WHEN delays are detected for a station, THE Tweet_Publisher SHALL post a tweet containing the station code, destination, count of delayed trains, and disruption type (delay or cancellation)
2. THE Tweet_Publisher SHALL format tweets to include whether trains are delayed or cancelled based on the API message data
3. THE Tweet_Publisher SHALL format tweets as: "🚨 Train {disruption_type} detected: {stationCode} → LON ({count} {disruption_type})" where disruption_type is "delays" or "cancellations"
4. THE Tweet_Publisher SHALL include relevant train operator hashtags based on the station code
4. THE Tweet_Publisher SHALL include links to OnRails iOS and Android mobile apps in the tweet
5. THE Tweet_Publisher SHALL ensure the complete tweet does not exceed 280 characters
6. WHEN the tweet content exceeds 280 characters, THE Tweet_Publisher SHALL truncate or abbreviate content to fit within the limit while preserving essential information
7. WHEN the tweet is successfully posted, THE Tweet_Publisher SHALL log the success
8. WHEN the Twitter API returns an error, THE Tweet_Publisher SHALL log the error and continue processing other stations
9. THE Tweet_Publisher SHALL retrieve Twitter API credentials from the Configuration_Service
10. THE Tweet_Publisher SHALL use the Twitter API v2 POST /2/tweets endpoint for posting tweets
11. THE Tweet_Publisher SHALL authenticate using OAuth 1.0a User Context with Consumer Key, Consumer Secret, Access Token, and Access Token Secret

### Requirement 5: Duplicate Tweet Prevention

**User Story:** As a Twitter follower, I want to avoid receiving duplicate tweets about the same delay condition, so that my feed is not spammed with repetitive notifications.

#### Acceptance Criteria

1. WHEN delays are detected for a station, THE System SHALL check if the delay condition has changed since the last check
2. WHEN the delay count for a station is the same as the previous check, THE Tweet_Publisher SHALL NOT post a new tweet
3. WHEN the delay count for a station has increased or decreased, THE Tweet_Publisher SHALL post a new tweet
4. WHEN a station transitions from no delays to having delays, THE Tweet_Publisher SHALL post a tweet
5. WHEN a station transitions from having delays to no delays, THE Tweet_Publisher SHALL post a tweet indicating resolution
6. THE System SHALL store the Delay_State for each station in memory between function executions
7. WHEN the function restarts, THE System SHALL initialize all Delay_States as unknown and allow the first detection to post tweets

### Requirement 6: Configuration Management

**User Story:** As a system administrator, I want to configure API credentials and monitoring parameters without modifying code, so that I can easily update settings and maintain security.

#### Acceptance Criteria

1. THE Configuration_Service SHALL retrieve the OnRails API base URL from application settings with key `OnRails:BaseUrl`
2. THE Configuration_Service SHALL retrieve the OnRails access token from application settings with key `OnRails:AccessToken`
3. THE Configuration_Service SHALL retrieve the Twitter OAuth 1.0a Consumer Key from application settings with key `Twitter:ConsumerKey`
4. THE Configuration_Service SHALL retrieve the Twitter OAuth 1.0a Consumer Secret from application settings with key `Twitter:ConsumerSecret`
5. THE Configuration_Service SHALL retrieve the Twitter OAuth 1.0a Access Token from application settings with key `Twitter:AccessToken`
6. THE Configuration_Service SHALL retrieve the Twitter OAuth 1.0a Access Token Secret from application settings with key `Twitter:AccessTokenSecret`
7. THE Configuration_Service SHALL retrieve the list of station codes from application settings with key `OnRails:StationCodes`
8. THE Configuration_Service SHALL retrieve the polling interval CRON expression from application settings with key `OnRails:PollingSchedule`
9. THE Configuration_Service SHALL retrieve the number of rows to query from application settings with key `OnRails:NumRows`
10. WHEN a required configuration value is missing, THE Configuration_Service SHALL throw a configuration exception with a descriptive error message
11. THE System SHALL store all sensitive credentials (API tokens, secrets, access tokens) securely in Azure Key Vault or Azure Function Application Settings
12. THE Configuration_Service SHALL support retrieving secrets from Azure Key Vault using Key Vault references in application settings
13. THE System SHALL NOT store sensitive credentials in source code, configuration files committed to version control, or plain text

### Requirement 7: Error Handling and Logging

**User Story:** As a system operator, I want comprehensive error logging and graceful error handling, so that I can diagnose issues and ensure the service continues operating despite individual failures.

#### Acceptance Criteria

1. WHEN an HTTP request fails, THE System SHALL log the station code, HTTP status code, and error message
2. WHEN JSON parsing fails, THE System SHALL log the station code and the first 120 characters of the response body
3. WHEN the Twitter API fails, THE System SHALL log the error details and continue processing other stations
4. WHEN a configuration value is missing, THE System SHALL log the missing key and fail the function execution
5. THE System SHALL use structured logging with appropriate log levels (Information, Warning, Error)
6. WHEN the function completes successfully, THE System SHALL log a summary of stations checked, delays detected, and tweets posted

### Requirement 8: Delay Resolution Notifications

**User Story:** As a train passenger, I want to be notified when delays are resolved, so that I know when service has returned to normal.

#### Acceptance Criteria

1. WHEN a station previously had delays and now has zero delays, THE Tweet_Publisher SHALL post a resolution tweet
2. THE Tweet_Publisher SHALL format resolution tweets as: "✅ Delays resolved: {stationCode} → LON (service restored)"
3. THE Tweet_Publisher SHALL include relevant train operator hashtags in resolution tweets
4. THE Tweet_Publisher SHALL include links to OnRails iOS and Android mobile apps in resolution tweets
5. THE Tweet_Publisher SHALL ensure resolution tweets do not exceed 280 characters
6. WHEN posting a resolution tweet, THE System SHALL update the Delay_State to reflect no delays

### Requirement 9: Train Operator Hashtag Mapping

**User Story:** As a social media user, I want tweets to include relevant train operator hashtags, so that I can filter and search for delays affecting specific operators.

#### Acceptance Criteria

1. THE Tweet_Publisher SHALL maintain a mapping of station codes to train operator hashtags
2. THE Tweet_Publisher SHALL include the appropriate operator hashtag(s) for each station in all tweets
3. WHEN a station is served by multiple operators, THE Tweet_Publisher SHALL include all relevant hashtags
4. THE Configuration_Service SHALL allow the hashtag mapping to be configured via application settings with key `OnRails:StationHashtags`
5. WHEN no hashtag mapping exists for a station, THE Tweet_Publisher SHALL post the tweet without operator hashtags

### Requirement 10: Mobile App Link Integration

**User Story:** As a train passenger, I want easy access to the OnRails mobile apps, so that I can get more detailed delay information on my device.

#### Acceptance Criteria

1. THE Tweet_Publisher SHALL include a link to the OnRails iOS app in all tweets
2. THE Tweet_Publisher SHALL include a link to the OnRails Android app in all tweets
3. THE Configuration_Service SHALL retrieve the iOS app link from application settings with key `OnRails:iOSAppLink`
4. THE Configuration_Service SHALL retrieve the Android app link from application settings with key `OnRails:AndroidAppLink`
5. WHEN app links are not configured, THE Tweet_Publisher SHALL post tweets without app links
