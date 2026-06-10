# Requirements Document

## Introduction

The Bluesky Airport Feed feature extends the existing OnRails Auto-Tweet system to create and maintain a custom Bluesky feed specifically for London airport rail status updates. This feed provides travelers with a dedicated, algorithm-free stream of airport rail status posts, making it easier to monitor service conditions for Heathrow, Gatwick, and Stansted airports without following the main account that also posts commuter updates.

The system integrates with the Bluesky AT Protocol Feed Generator API to create, publish, and maintain a custom feed that automatically includes all airport status posts tagged with #AirportTravel.

## Glossary

- **Feed_Generator**: The service that implements the Bluesky AT Protocol Feed Generator API to create and maintain custom feeds
- **Feed_Skeleton**: The data structure returned by the feed generator containing a list of post URIs to display in the feed
- **AT_Protocol**: The Authenticated Transfer Protocol used by Bluesky for decentralized social networking
- **DID**: Decentralized Identifier, a unique identifier for Bluesky accounts and services
- **Feed_URI**: A unique identifier for a custom feed in the format `at://{did}/app.bsky.feed.generator/{feedName}`
- **Post_URI**: A unique identifier for a Bluesky post in the format `at://{did}/app.bsky.feed.post/{postId}`
- **BlueskyPublisher**: The existing service that posts airport status updates to Bluesky
- **Feed_Registry**: The Bluesky service where custom feeds are published and made discoverable
- **Cursor**: A pagination token used to retrieve the next page of feed results
- **Airport_Post**: A Bluesky post containing airport rail status information, identified by the #AirportTravel hashtag

## Requirements

### Requirement 1: Feed Generator Service Implementation

**User Story:** As a system operator, I want to implement a Feed Generator service, so that I can create and maintain custom Bluesky feeds.

#### Acceptance Criteria

1. THE Feed_Generator SHALL implement the AT Protocol Feed Generator API specification
2. THE Feed_Generator SHALL expose an HTTP endpoint at `/xrpc/app.bsky.feed.getFeedSkeleton`
3. WHEN a getFeedSkeleton request is received, THE Feed_Generator SHALL return a Feed_Skeleton containing Post_URIs
4. THE Feed_Generator SHALL support pagination using cursor-based navigation
5. THE Feed_Generator SHALL return a maximum of 50 posts per request
6. WHEN a cursor parameter is provided, THE Feed_Generator SHALL return posts starting after that cursor position
7. THE Feed_Generator SHALL authenticate with Bluesky using a service account DID and private key
8. THE Feed_Generator SHALL respond to requests within 5 seconds

### Requirement 2: Airport Post Filtering

**User Story:** As a traveler, I want the feed to show only airport rail status posts, so that I can focus on airport-related updates without seeing commuter rail posts.

#### Acceptance Criteria

1. THE Feed_Generator SHALL filter posts to include only those containing the hashtag #AirportTravel
2. THE Feed_Generator SHALL retrieve posts from the Bluesky firehose or query API
3. WHEN a post contains #AirportTravel, THE Feed_Generator SHALL include its Post_URI in the Feed_Skeleton
4. WHEN a post does not contain #AirportTravel, THE Feed_Generator SHALL exclude it from the Feed_Skeleton
5. THE Feed_Generator SHALL maintain posts in reverse chronological order (newest first)
6. THE Feed_Generator SHALL index posts from the OnRails account DID only

### Requirement 3: Feed Metadata Configuration

**User Story:** As a Bluesky user, I want the feed to have descriptive metadata, so that I can understand what the feed provides before subscribing.

#### Acceptance Criteria

1. THE Feed_Generator SHALL define feed metadata including display name, description, and avatar
2. THE Feed_Generator SHALL set the display name to "London Airport Rail Status"
3. THE Feed_Generator SHALL set the description to "Real-time rail status updates for Heathrow, Gatwick, and Stansted airports. Posted at 6am, 12pm, and 6pm daily."
4. THE Feed_Generator SHALL include an avatar image representing airport/rail themes
5. THE Feed_Generator SHALL expose feed metadata via the `/xrpc/app.bsky.feed.describeFeedGenerator` endpoint
6. THE Feed_Generator SHALL include the feed URI in the metadata response

### Requirement 4: Feed Publishing and Registration

**User Story:** As a system operator, I want to publish the feed to Bluesky, so that users can discover and subscribe to it.

#### Acceptance Criteria

1. THE System SHALL publish the feed to the Feed_Registry using the Bluesky API
2. THE System SHALL create a feed generator record with the feed metadata
3. THE System SHALL use the service account DID as the feed creator
4. WHEN the feed is published, THE System SHALL receive a Feed_URI
5. THE System SHALL store the Feed_URI in configuration for future reference
6. THE Feed_Generator SHALL be discoverable in Bluesky feed search
7. THE System SHALL support updating feed metadata after initial publication

### Requirement 5: Real-Time Feed Updates

**User Story:** As a traveler, I want the feed to update immediately when new airport status posts are published, so that I have the most current information.

#### Acceptance Criteria

1. WHEN the BlueskyPublisher posts an airport status update, THE Feed_Generator SHALL index the new post within 30 seconds
2. THE Feed_Generator SHALL subscribe to the Bluesky firehose for real-time post notifications
3. WHEN a new post with #AirportTravel is detected, THE Feed_Generator SHALL add it to the feed index
4. THE Feed_Generator SHALL maintain an in-memory or database index of Airport_Posts
5. THE Feed_Generator SHALL handle firehose reconnections gracefully
6. WHEN the firehose connection is lost, THE Feed_Generator SHALL reconnect within 60 seconds

### Requirement 6: Feed Generator Authentication

**User Story:** As a system operator, I want the feed generator to authenticate securely with Bluesky, so that it can access the API and publish feeds.

#### Acceptance Criteria

1. THE Feed_Generator SHALL authenticate using a service account with a DID and private key
2. THE Feed_Generator SHALL retrieve the service DID from configuration with key `Bluesky:FeedGenerator:ServiceDID`
3. THE Feed_Generator SHALL retrieve the private key from configuration with key `Bluesky:FeedGenerator:PrivateKey`
4. THE Feed_Generator SHALL create and sign authentication tokens using the private key
5. WHEN authentication fails, THE Feed_Generator SHALL log the error and retry with exponential backoff
6. THE Feed_Generator SHALL refresh authentication tokens before expiration
7. THE System SHALL store the private key securely in Azure Key Vault

### Requirement 7: Post Index Management

**User Story:** As a system operator, I want the feed generator to maintain an efficient index of airport posts, so that feed requests are served quickly.

#### Acceptance Criteria

1. THE Feed_Generator SHALL maintain an index of Airport_Posts with Post_URI and timestamp
2. THE Feed_Generator SHALL store the index in a persistent database or cache
3. WHEN a getFeedSkeleton request is received, THE Feed_Generator SHALL query the index for matching posts
4. THE Feed_Generator SHALL support cursor-based pagination using timestamp or post ID cursors
5. THE Feed_Generator SHALL limit the index to the most recent 1000 Airport_Posts
6. WHEN the index exceeds 1000 posts, THE Feed_Generator SHALL remove the oldest posts
7. THE Feed_Generator SHALL rebuild the index from Bluesky history on startup if the index is empty

### Requirement 8: Error Handling and Resilience

**User Story:** As a system operator, I want the feed generator to handle errors gracefully, so that temporary failures do not break the feed.

#### Acceptance Criteria

1. WHEN the Bluesky API returns an error, THE Feed_Generator SHALL log the error and return a partial Feed_Skeleton if possible
2. WHEN the firehose connection fails, THE Feed_Generator SHALL log the error and attempt to reconnect
3. WHEN the database or cache is unavailable, THE Feed_Generator SHALL return an error response with HTTP 503
4. WHEN authentication fails, THE Feed_Generator SHALL retry authentication up to 3 times with exponential backoff
5. WHEN a getFeedSkeleton request times out, THE Feed_Generator SHALL return the posts collected so far
6. THE Feed_Generator SHALL log all errors with context including request parameters and error details
7. THE Feed_Generator SHALL continue operating even if individual post indexing fails

### Requirement 9: Feed Generator Deployment

**User Story:** As a system operator, I want to deploy the feed generator as a web service, so that it can serve feed requests continuously.

#### Acceptance Criteria

1. THE Feed_Generator SHALL be deployed as an Azure Web App or Azure Container Instance
2. THE Feed_Generator SHALL expose HTTP endpoints on port 443 (HTTPS)
3. THE Feed_Generator SHALL use a public DNS hostname for the feed generator service
4. THE Feed_Generator SHALL include health check endpoints at `/health` and `/ready`
5. WHEN the health check endpoint is called, THE Feed_Generator SHALL return HTTP 200 if operational
6. THE Feed_Generator SHALL support horizontal scaling if deployed as multiple instances
7. THE Feed_Generator SHALL use HTTPS with a valid TLS certificate

### Requirement 10: Integration with Existing BlueskyPublisher

**User Story:** As a system operator, I want the existing BlueskyPublisher to tag airport posts appropriately, so that the feed generator can identify them.

#### Acceptance Criteria

1. THE BlueskyPublisher SHALL include the hashtag #AirportTravel in all airport status posts
2. THE BlueskyPublisher SHALL continue to post airport status updates at 6am, 12pm, and 6pm daily
3. THE BlueskyPublisher SHALL not require modifications to post content format beyond hashtag inclusion
4. WHEN posting airport status updates, THE BlueskyPublisher SHALL ensure #AirportTravel is present in the post text
5. THE BlueskyPublisher SHALL verify that #AirportTravel is already included by the AirportTweetFormatter

### Requirement 11: Feed Discovery and Subscription

**User Story:** As a Bluesky user, I want to discover and subscribe to the airport feed, so that I can see airport status updates in my feed.

#### Acceptance Criteria

1. THE Feed_Generator SHALL be searchable in Bluesky using keywords "airport", "rail", "Heathrow", "Gatwick", "Stansted"
2. WHEN a user searches for the feed, THE Feed_Generator SHALL appear in search results with its display name and description
3. WHEN a user subscribes to the feed, THE Feed_Generator SHALL appear in their custom feeds list
4. THE Feed_Generator SHALL support pinning to the user's home timeline
5. THE Feed_Generator SHALL display the feed avatar in the Bluesky UI
6. THE Feed_Generator SHALL include a link to the OnRails account in the feed description

### Requirement 12: Configuration Management

**User Story:** As a system operator, I want to configure the feed generator settings without modifying code, so that I can easily update configuration and maintain security.

#### Acceptance Criteria

1. THE Configuration_Service SHALL retrieve the feed generator service DID from application settings with key `Bluesky:FeedGenerator:ServiceDID`
2. THE Configuration_Service SHALL retrieve the feed generator private key from application settings with key `Bluesky:FeedGenerator:PrivateKey`
3. THE Configuration_Service SHALL retrieve the feed display name from application settings with key `Bluesky:FeedGenerator:DisplayName`
4. THE Configuration_Service SHALL retrieve the feed description from application settings with key `Bluesky:FeedGenerator:Description`
5. THE Configuration_Service SHALL retrieve the feed avatar URL from application settings with key `Bluesky:FeedGenerator:AvatarUrl`
6. THE Configuration_Service SHALL retrieve the OnRails account DID from application settings with key `Bluesky:AccountDID`
7. THE Configuration_Service SHALL retrieve the feed generator hostname from application settings with key `Bluesky:FeedGenerator:Hostname`
8. THE Configuration_Service SHALL retrieve the database connection string from application settings with key `Bluesky:FeedGenerator:DatabaseUrl`
9. WHEN a required configuration value is missing, THE Configuration_Service SHALL throw a configuration exception with a descriptive error message
10. THE System SHALL store all sensitive credentials (private keys, connection strings) securely in Azure Key Vault

### Requirement 13: Monitoring and Logging

**User Story:** As a system operator, I want comprehensive logging and monitoring, so that I can diagnose issues and track feed performance.

#### Acceptance Criteria

1. THE Feed_Generator SHALL log all getFeedSkeleton requests with request parameters and response time
2. THE Feed_Generator SHALL log all post indexing operations with Post_URI and timestamp
3. THE Feed_Generator SHALL log firehose connection status changes (connected, disconnected, reconnecting)
4. THE Feed_Generator SHALL log authentication attempts and results
5. THE Feed_Generator SHALL log errors with full context including stack traces
6. THE Feed_Generator SHALL expose metrics including request count, response time, index size, and error rate
7. THE Feed_Generator SHALL integrate with Azure Application Insights for monitoring and alerting
8. THE Feed_Generator SHALL log a summary of feed activity every hour including posts indexed and requests served

### Requirement 14: Feed Performance

**User Story:** As a Bluesky user, I want the feed to load quickly, so that I can access airport status updates without delay.

#### Acceptance Criteria

1. THE Feed_Generator SHALL respond to getFeedSkeleton requests within 500 milliseconds for the first page
2. THE Feed_Generator SHALL respond to paginated requests within 300 milliseconds
3. THE Feed_Generator SHALL cache frequently accessed feed pages for up to 60 seconds
4. THE Feed_Generator SHALL use database indexes on timestamp and Post_URI fields
5. THE Feed_Generator SHALL limit database queries to retrieve only the requested page of results
6. WHEN the cache is hit, THE Feed_Generator SHALL respond within 50 milliseconds
7. THE Feed_Generator SHALL handle at least 100 concurrent requests without degradation
