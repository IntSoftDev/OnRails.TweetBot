# Tasks: Bluesky Airport Feed

## Phase 1: Project Setup and Configuration

- [ ] 1.1 Create feed generator project structure
  - [ ] 1.1.1 Create `src/feed-generator/` directory
  - [ ] 1.1.2 Create `src/feed-generator/server.ts` entry point
  - [ ] 1.1.3 Create `src/feed-generator/routes/` directory for HTTP endpoints
  - [ ] 1.1.4 Create `src/feed-generator/services/` directory for business logic
  - [ ] 1.1.5 Create `src/feed-generator/models/` directory for data models

- [ ] 1.2 Configure TypeScript for feed generator
  - [ ] 1.2.1 Create `tsconfig.feed-generator.json` extending base config
  - [ ] 1.2.2 Set output directory to `dist/feed-generator`
  - [ ] 1.2.3 Configure module resolution for Express.js

- [ ] 1.3 Install required dependencies
  - [ ] 1.3.1 Install Express.js and types (`express`, `@types/express`)
  - [ ] 1.3.2 Install AT Protocol SDK (`@atproto/api`, `@atproto/xrpc-server`)
  - [ ] 1.3.3 Install Azure Storage SDK (`@azure/data-tables`)
  - [ ] 1.3.4 Install development tools (`ts-node-dev`, `nodemon`)
  - [ ] 1.3.5 Install testing libraries (already have `fast-check`, add `supertest`)

- [ ] 1.4 Add NPM scripts for local development
  - [ ] 1.4.1 Add `dev:feed-generator` script with ts-node-dev
  - [ ] 1.4.2 Add `build:feed-generator` script for TypeScript compilation
  - [ ] 1.4.3 Add `start:feed-generator` script for production mode
  - [ ] 1.4.4 Add `test:feed-generator` script for running tests
  - [ ] 1.4.5 Add `test:feed-generator:watch` script for TDD workflow

- [ ] 1.5 Configure local development settings
  - [ ] 1.5.1 Add feed generator configuration to `local.settings.json`
  - [ ] 1.5.2 Set `ServiceDID` to `did:web:localhost:3000`
  - [ ] 1.5.3 Configure in-memory index with `UseInMemoryIndex=true`
  - [ ] 1.5.4 Set display name to include "(Local)" suffix
  - [ ] 1.5.5 Add mock firehose configuration option

- [ ] 1.6 Create VS Code debug configuration
  - [ ] 1.6.1 Add launch configuration to `.vscode/launch.json`
  - [ ] 1.6.2 Configure TypeScript source maps for debugging
  - [ ] 1.6.3 Set environment variables for development mode

- [ ] 1.7 Create nodemon configuration
  - [ ] 1.7.1 Create `nodemon.json` for hot reload
  - [ ] 1.7.2 Configure watch paths for feed generator files
  - [ ] 1.7.3 Exclude test files and build output from watch

## Phase 2: Configuration Service Extension

- [ ] 2.1 Extend ConfigurationService interface
  - [ ] 2.1.1 Add `getFeedGeneratorServiceDID()` method
  - [ ] 2.1.2 Add `getFeedGeneratorPrivateKey()` method
  - [ ] 2.1.3 Add `getFeedDisplayName()` method with default value
  - [ ] 2.1.4 Add `getFeedDescription()` method
  - [ ] 2.1.5 Add `getFeedAvatarUrl()` method (optional)
  - [ ] 2.1.6 Add `getFeedGeneratorHostname()` method
  - [ ] 2.1.7 Add `getFeedGeneratorDatabaseUrl()` method
  - [ ] 2.1.8 Add `getOnRailsAccountDID()` method

- [ ] 2.2 Implement configuration getters
  - [ ] 2.2.1 Implement service DID retrieval with key `Bluesky:FeedGenerator:ServiceDID`
  - [ ] 2.2.2 Implement private key retrieval with key `Bluesky:FeedGenerator:PrivateKey`
  - [ ] 2.2.3 Implement display name retrieval with default "London Airport Rail Status"
  - [ ] 2.2.4 Implement description retrieval with key `Bluesky:FeedGenerator:Description`
  - [ ] 2.2.5 Implement avatar URL retrieval (optional, return undefined if not set)
  - [ ] 2.2.6 Implement hostname retrieval with key `Bluesky:FeedGenerator:Hostname`
  - [ ] 2.2.7 Implement database URL retrieval with key `Bluesky:FeedGenerator:DatabaseUrl`
  - [ ] 2.2.8 Implement OnRails DID retrieval with key `Bluesky:AccountDID`

- [ ] 2.3 Add configuration validation
  - [ ] 2.3.1 Throw descriptive error when required config is missing
  - [ ] 2.3.2 Validate DID format (starts with "did:")
  - [ ] 2.3.3 Validate hostname format (no protocol prefix)
  - [ ] 2.3.4 Add configuration validation on startup

- [ ] 2.4 Write unit tests for configuration service
  - [ ] 2.4.1 Test successful retrieval of all configuration values
  - [ ] 2.4.2 Test error thrown when required config is missing
  - [ ] 2.4.3 Test default values for optional configuration
  - [ ] 2.4.4 Test configuration validation logic

## Phase 3: Data Models and Interfaces

- [ ] 3.1 Define core data models
  - [ ] 3.1.1 Create `PostIndexEntry` interface in `src/feed-generator/models/PostIndexEntry.ts`
  - [ ] 3.1.2 Create `FeedSkeleton` interface in `src/feed-generator/models/FeedSkeleton.ts`
  - [ ] 3.1.3 Create `FeedMetadata` interface in `src/feed-generator/models/FeedMetadata.ts`
  - [ ] 3.1.4 Create `PaginationCursor` interface in `src/feed-generator/models/PaginationCursor.ts`
  - [ ] 3.1.5 Create `FeedConfiguration` interface in `src/feed-generator/models/FeedConfiguration.ts`

- [ ] 3.2 Define service interfaces
  - [ ] 3.2.1 Create `IFeedGeneratorService` interface
  - [ ] 3.2.2 Create `IFirehoseSubscriber` interface
  - [ ] 3.2.3 Create `IPostIndexManager` interface
  - [ ] 3.2.4 Create `IBlueskyAuthenticator` interface
  - [ ] 3.2.5 Create `IFeedPublisher` interface

- [ ] 3.3 Create utility types
  - [ ] 3.3.1 Create cursor encoding/decoding utilities
  - [ ] 3.3.2 Create AT Protocol URI validation utilities
  - [ ] 3.3.3 Create timestamp formatting utilities

## Phase 4: Post Index Manager Implementation

- [ ] 4.1 Create in-memory post index implementation
  - [ ] 4.1.1 Create `InMemoryPostIndexManager` class
  - [ ] 4.1.2 Implement `addPost()` method with LRU eviction
  - [ ] 4.1.3 Implement `queryPosts()` method with cursor-based pagination
  - [ ] 4.1.4 Implement `getIndexSize()` method
  - [ ] 4.1.5 Implement `evictOldPosts()` method (keep max 1000 posts)
  - [ ] 4.1.6 Implement `rebuildIndex()` method (placeholder for now)

- [ ] 4.2 Create Azure Table Storage post index implementation
  - [ ] 4.2.1 Create `AzureTablePostIndexManager` class
  - [ ] 4.2.2 Implement `addPost()` method with partition key = date, row key = timestamp+postId
  - [ ] 4.2.3 Implement `queryPosts()` method using table queries
  - [ ] 4.2.4 Implement `getIndexSize()` method (query count)
  - [ ] 4.2.5 Implement `evictOldPosts()` method with batch deletion
  - [ ] 4.2.6 Implement connection handling and error recovery

- [ ] 4.3 Create post index factory
  - [ ] 4.3.1 Create `PostIndexManagerFactory` class
  - [ ] 4.3.2 Check `UseInMemoryIndex` configuration flag
  - [ ] 4.3.3 Return `InMemoryPostIndexManager` if flag is true
  - [ ] 4.3.4 Return `AzureTablePostIndexManager` if flag is false
  - [ ] 4.3.5 Handle Azure Storage Emulator connection string

- [ ] 4.4 Write unit tests for post index manager
  - [ ] 4.4.1 Test adding posts to index
  - [ ] 4.4.2 Test querying posts with pagination
  - [ ] 4.4.3 Test LRU eviction when exceeding 1000 posts
  - [ ] 4.4.4 Test cursor-based pagination correctness
  - [ ] 4.4.5 Test index size tracking

- [ ] 4.5 Write property tests for post index manager
  - [ ] 4.5.1 Property 7: Post indexing on detection (addPost then queryPosts returns post)
  - [ ] 4.5.2 Property 8: Index size limiting with LRU eviction (max 1000 posts)
  - [ ] 4.5.3 Property 3: Cursor-based pagination correctness (posts before cursor timestamp)

## Phase 5: Bluesky Authenticator Implementation

- [ ] 5.1 Create BlueskyAuthenticator service
  - [ ] 5.1.1 Create `BlueskyAuthenticator` class implementing `IBlueskyAuthenticator`
  - [ ] 5.1.2 Implement `authenticate()` method using AT Protocol SDK
  - [ ] 5.1.3 Implement `getAccessToken()` method with automatic refresh
  - [ ] 5.1.4 Implement `isTokenValid()` method checking expiration
  - [ ] 5.1.5 Implement `refreshToken()` method
  - [ ] 5.1.6 Add token caching to avoid unnecessary authentication calls

- [ ] 5.2 Add authentication error handling
  - [ ] 5.2.1 Implement exponential backoff for authentication failures
  - [ ] 5.2.2 Retry authentication up to 3 times
  - [ ] 5.2.3 Log authentication attempts and results
  - [ ] 5.2.4 Throw descriptive error after max retries

- [ ] 5.3 Write unit tests for authenticator
  - [ ] 5.3.1 Test successful authentication
  - [ ] 5.3.2 Test token refresh before expiration
  - [ ] 5.3.3 Test retry logic on authentication failure
  - [ ] 5.3.4 Test token caching behavior

- [ ] 5.4 Write property tests for authenticator
  - [ ] 5.4.1 Property 12: Missing configuration error handling (throw on missing credentials)

## Phase 6: Firehose Subscriber Implementation

- [ ] 6.1 Create FirehoseSubscriber service
  - [ ] 6.1.1 Create `FirehoseSubscriber` class implementing `IFirehoseSubscriber`
  - [ ] 6.1.2 Implement `connect()` method using AT Protocol WebSocket
  - [ ] 6.1.3 Implement `disconnect()` method with cleanup
  - [ ] 6.1.4 Implement `isConnected()` method
  - [ ] 6.1.5 Implement `onAirportPost()` callback registration
  - [ ] 6.1.6 Implement `onConnectionChange()` callback registration

- [ ] 6.2 Implement post filtering logic
  - [ ] 6.2.1 Filter firehose events for post creation operations
  - [ ] 6.2.2 Parse post records from firehose blocks
  - [ ] 6.2.3 Check post author DID matches OnRails account
  - [ ] 6.2.4 Check post text contains #AirportTravel hashtag
  - [ ] 6.2.5 Extract post URI and timestamp from matching posts
  - [ ] 6.2.6 Call registered callbacks with post data

- [ ] 6.3 Implement connection management
  - [ ] 6.3.1 Handle WebSocket connection errors
  - [ ] 6.3.2 Implement exponential backoff for reconnection (max 60s delay)
  - [ ] 6.3.3 Log connection status changes
  - [ ] 6.3.4 Reconnect automatically on disconnection
  - [ ] 6.3.5 Handle graceful shutdown

- [ ] 6.4 Create mock firehose for testing
  - [ ] 6.4.1 Create `MockFirehoseSubscriber` class
  - [ ] 6.4.2 Generate synthetic firehose events
  - [ ] 6.4.3 Support enabling via `MockFirehose` configuration flag
  - [ ] 6.4.4 Emit test events at configurable intervals

- [ ] 6.5 Write unit tests for firehose subscriber
  - [ ] 6.5.1 Test connection establishment
  - [ ] 6.5.2 Test post filtering logic (DID and hashtag)
  - [ ] 6.5.3 Test callback invocation on matching posts
  - [ ] 6.5.4 Test reconnection on disconnection
  - [ ] 6.5.5 Test graceful shutdown

- [ ] 6.6 Write property tests for firehose subscriber
  - [ ] 6.6.1 Property 4: Hashtag filtering completeness (only #AirportTravel posts)
  - [ ] 6.6.2 Property 6: DID filtering exclusivity (only OnRails account posts)

## Phase 7: Feed Generator Core Service

- [ ] 7.1 Create FeedGeneratorService
  - [ ] 7.1.1 Create `FeedGeneratorService` class implementing `IFeedGeneratorService`
  - [ ] 7.1.2 Inject dependencies (PostIndexManager, BlueskyAuthenticator, FirehoseSubscriber)
  - [ ] 7.1.3 Implement `initialize()` method (authenticate, start firehose, rebuild index if empty)
  - [ ] 7.1.4 Implement `shutdown()` method (disconnect firehose, flush index)

- [ ] 7.2 Implement getFeedSkeleton method
  - [ ] 7.2.1 Validate cursor parameter format
  - [ ] 7.2.2 Validate limit parameter (default 50, max 50)
  - [ ] 7.2.3 Query post index with cursor and limit
  - [ ] 7.2.4 Build FeedSkeleton response with post URIs
  - [ ] 7.2.5 Generate next cursor if more posts available
  - [ ] 7.2.6 Return FeedSkeleton with feed array and cursor

- [ ] 7.3 Implement describeFeedGenerator method
  - [ ] 7.3.1 Retrieve feed metadata from configuration
  - [ ] 7.3.2 Build FeedMetadata response with display name, description, avatar
  - [ ] 7.3.3 Include service DID and feed URI
  - [ ] 7.3.4 Return FeedMetadata response

- [ ] 7.4 Implement post indexing integration
  - [ ] 7.4.1 Register callback with FirehoseSubscriber
  - [ ] 7.4.2 On new airport post, call PostIndexManager.addPost()
  - [ ] 7.4.3 Log successful indexing operations
  - [ ] 7.4.4 Handle indexing errors without crashing

- [ ] 7.5 Add caching for feed pages
  - [ ] 7.5.1 Implement in-memory cache for first page (no cursor)
  - [ ] 7.5.2 Set cache TTL to 60 seconds
  - [ ] 7.5.3 Return cached result if available and not expired
  - [ ] 7.5.4 Invalidate cache on new post indexing

- [ ] 7.6 Write unit tests for feed generator service
  - [ ] 7.6.1 Test getFeedSkeleton with no cursor (first page)
  - [ ] 7.6.2 Test getFeedSkeleton with cursor (pagination)
  - [ ] 7.6.3 Test describeFeedGenerator response
  - [ ] 7.6.4 Test initialization and shutdown
  - [ ] 7.6.5 Test post indexing callback

- [ ] 7.7 Write property tests for feed generator service
  - [ ] 7.7.1 Property 1: Feed skeleton structure validity (valid post URIs)
  - [ ] 7.7.2 Property 2: Maximum posts per request limit (max 50)
  - [ ] 7.7.3 Property 5: Reverse chronological ordering (newest first)
  - [ ] 7.7.4 Property 9: Error resilience in feed generation (partial results on error)
  - [ ] 7.7.5 Property 13: Feed page caching behavior (same result within 60s)

## Phase 8: HTTP API Layer

- [ ] 8.1 Create Express.js server
  - [ ] 8.1.1 Create `server.ts` with Express app initialization
  - [ ] 8.1.2 Configure JSON body parser middleware
  - [ ] 8.1.3 Configure CORS middleware (allow all origins for local dev)
  - [ ] 8.1.4 Configure error handling middleware
  - [ ] 8.1.5 Configure request logging middleware

- [ ] 8.2 Implement getFeedSkeleton endpoint
  - [ ] 8.2.1 Create route handler for `/xrpc/app.bsky.feed.getFeedSkeleton`
  - [ ] 8.2.2 Extract `feed`, `cursor`, and `limit` query parameters
  - [ ] 8.2.3 Call FeedGeneratorService.getFeedSkeleton()
  - [ ] 8.2.4 Return JSON response with FeedSkeleton
  - [ ] 8.2.5 Handle errors and return appropriate HTTP status codes

- [ ] 8.3 Implement describeFeedGenerator endpoint
  - [ ] 8.3.1 Create route handler for `/xrpc/app.bsky.feed.describeFeedGenerator`
  - [ ] 8.3.2 Call FeedGeneratorService.describeFeedGenerator()
  - [ ] 8.3.3 Return JSON response with FeedMetadata
  - [ ] 8.3.4 Handle errors and return appropriate HTTP status codes

- [ ] 8.4 Implement health check endpoints
  - [ ] 8.4.1 Create `/health` endpoint returning HTTP 200 with status
  - [ ] 8.4.2 Create `/ready` endpoint checking firehose connection
  - [ ] 8.4.3 Return HTTP 503 if not ready (firehose disconnected)

- [ ] 8.5 Implement admin endpoints for local testing
  - [ ] 8.5.1 Create `/admin/seed-test-data` endpoint (POST)
  - [ ] 8.5.2 Generate test posts and add to index
  - [ ] 8.5.3 Only enable in development mode
  - [ ] 8.5.4 Return count of seeded posts

- [ ] 8.6 Add error handling middleware
  - [ ] 8.6.1 Catch all unhandled errors
  - [ ] 8.6.2 Log error with full context
  - [ ] 8.6.3 Return JSON error response with consistent format
  - [ ] 8.6.4 Map error types to HTTP status codes (400, 500, 503, 504)

- [ ] 8.7 Write integration tests for HTTP endpoints
  - [ ] 8.7.1 Test GET /xrpc/app.bsky.feed.getFeedSkeleton
  - [ ] 8.7.2 Test GET /xrpc/app.bsky.feed.describeFeedGenerator
  - [ ] 8.7.3 Test GET /health
  - [ ] 8.7.4 Test GET /ready
  - [ ] 8.7.5 Test error responses (400, 500, 503)

## Phase 9: Feed Publisher Implementation

- [ ] 9.1 Create FeedPublisher service
  - [ ] 9.1.1 Create `FeedPublisher` class implementing `IFeedPublisher`
  - [ ] 9.1.2 Inject BlueskyAuthenticator dependency
  - [ ] 9.1.3 Implement `publishFeed()` method using AT Protocol SDK
  - [ ] 9.1.4 Implement `updateFeedMetadata()` method
  - [ ] 9.1.5 Implement `verifyFeedDiscoverable()` method

- [ ] 9.2 Implement feed publishing logic
  - [ ] 9.2.1 Create feed generator record with metadata
  - [ ] 9.2.2 Sign record with service private key
  - [ ] 9.2.3 Submit record to Bluesky API
  - [ ] 9.2.4 Extract and return feed URI from response
  - [ ] 9.2.5 Log successful publication

- [ ] 9.3 Create CLI script for one-time feed publishing
  - [ ] 9.3.1 Create `scripts/publish-feed.ts`
  - [ ] 9.3.2 Load configuration from local.settings.json or environment
  - [ ] 9.3.3 Initialize FeedPublisher and dependencies
  - [ ] 9.3.4 Call publishFeed() with metadata
  - [ ] 9.3.5 Print feed URI to console
  - [ ] 9.3.6 Add npm script `publish:feed` to run script

- [ ] 9.4 Write unit tests for feed publisher
  - [ ] 9.4.1 Test successful feed publication
  - [ ] 9.4.2 Test feed metadata update
  - [ ] 9.4.3 Test error handling on API failure
  - [ ] 9.4.4 Test feed URI extraction

## Phase 10: Error Handling and Resilience

- [ ] 10.1 Implement circuit breaker for Bluesky API
  - [ ] 10.1.1 Create `CircuitBreaker` utility class
  - [ ] 10.1.2 Track consecutive failures (threshold: 5)
  - [ ] 10.1.3 Open circuit after threshold, block requests for 60s
  - [ ] 10.1.4 Allow test request in half-open state
  - [ ] 10.1.5 Close circuit on successful test request

- [ ] 10.2 Implement retry logic with exponential backoff
  - [ ] 10.2.1 Create `RetryPolicy` utility class
  - [ ] 10.2.2 Configure initial delay (1s), max delay (60s), multiplier (2)
  - [ ] 10.2.3 Retry on network timeouts and 5xx errors
  - [ ] 10.2.4 Do not retry on 4xx errors
  - [ ] 10.2.5 Log retry attempts with attempt number

- [ ] 10.3 Implement graceful degradation
  - [ ] 10.3.1 On cache failure, fall back to database queries
  - [ ] 10.3.2 On database failure, return HTTP 503 but keep firehose running
  - [ ] 10.3.3 On firehose failure, continue serving existing index
  - [ ] 10.3.4 On authentication failure, return HTTP 503 and retry in background

- [ ] 10.4 Add comprehensive error logging
  - [ ] 10.4.1 Log all errors with timestamp, category, code, message
  - [ ] 10.4.2 Include request context (endpoint, parameters, user agent)
  - [ ] 10.4.3 Generate correlation ID for request tracing
  - [ ] 10.4.4 Log retry attempt numbers
  - [ ] 10.4.5 Log stack traces for unexpected errors

- [ ] 10.5 Write property tests for error handling
  - [ ] 10.5.1 Property 10: Individual post indexing failure isolation (continue on error)

## Phase 11: Integration with BlueskyPublisher

- [ ] 11.1 Verify AirportTweetFormatter includes #AirportTravel
  - [ ] 11.1.1 Review AirportTweetFormatter.formatAirportStatusSummary()
  - [ ] 11.1.2 Confirm #AirportTravel is included in formatted text
  - [ ] 11.1.3 Add unit test verifying hashtag presence

- [ ] 11.2 Write property test for hashtag inclusion
  - [ ] 11.2.1 Property 11: Airport post hashtag inclusion (all airport posts have #AirportTravel)

- [ ] 11.3 Test end-to-end flow
  - [ ] 11.3.1 Trigger airport status update via timer function
  - [ ] 11.3.2 Verify post is published to Bluesky with #AirportTravel
  - [ ] 11.3.3 Verify firehose subscriber detects the post
  - [ ] 11.3.4 Verify post is indexed in feed generator
  - [ ] 11.3.5 Verify post appears in getFeedSkeleton response

## Phase 12: Local Development Testing

- [ ] 12.1 Test local server startup
  - [ ] 12.1.1 Run `npm run dev:feed-generator`
  - [ ] 12.1.2 Verify server starts on localhost:3000
  - [ ] 12.1.3 Verify health endpoint returns 200
  - [ ] 12.1.4 Verify no errors in console logs

- [ ] 12.2 Test in-memory index
  - [ ] 12.2.1 Seed test data via admin endpoint
  - [ ] 12.2.2 Query getFeedSkeleton endpoint
  - [ ] 12.2.3 Verify posts are returned in correct order
  - [ ] 12.2.4 Test pagination with cursor

- [ ] 12.3 Test mock firehose mode
  - [ ] 12.3.1 Enable MockFirehose in local.settings.json
  - [ ] 12.3.2 Verify synthetic events are generated
  - [ ] 12.3.3 Verify posts are indexed automatically
  - [ ] 12.3.4 Verify feed updates with new posts

- [ ] 12.4 Test hot reload
  - [ ] 12.4.1 Make code change in feed generator service
  - [ ] 12.4.2 Verify server restarts automatically
  - [ ] 12.4.3 Verify changes are reflected without manual restart

- [ ] 12.5 Test VS Code debugging
  - [ ] 12.5.1 Set breakpoint in getFeedSkeleton handler
  - [ ] 12.5.2 Start debugger with "Debug Feed Generator" configuration
  - [ ] 12.5.3 Make request to endpoint
  - [ ] 12.5.4 Verify breakpoint is hit and variables are inspectable

## Phase 13: Azure Deployment Preparation

- [ ] 13.1 Create Azure resources
  - [ ] 13.1.1 Create Azure Web App for feed generator
  - [ ] 13.1.2 Configure custom domain (feed-generator.onrails.app)
  - [ ] 13.1.3 Enable HTTPS with TLS certificate
  - [ ] 13.1.4 Create Azure Table Storage account for post index
  - [ ] 13.1.5 Configure always-on setting for Web App

- [ ] 13.2 Configure Azure App Settings
  - [ ] 13.2.1 Add all feed generator configuration keys
  - [ ] 13.2.2 Set ServiceDID to production DID
  - [ ] 13.2.3 Set Hostname to production domain
  - [ ] 13.2.4 Set DatabaseUrl to Azure Table Storage connection string
  - [ ] 13.2.5 Disable UseInMemoryIndex and MockFirehose

- [ ] 13.3 Store secrets in Azure Key Vault
  - [ ] 13.3.1 Store feed generator private key in Key Vault
  - [ ] 13.3.2 Store database connection string in Key Vault
  - [ ] 13.3.3 Configure Web App to reference Key Vault secrets
  - [ ] 13.3.4 Grant Web App managed identity access to Key Vault

- [ ] 13.4 Create deployment pipeline
  - [ ] 13.4.1 Create GitHub Actions workflow for feed generator
  - [ ] 13.4.2 Build TypeScript on push to main branch
  - [ ] 13.4.3 Run tests before deployment
  - [ ] 13.4.4 Deploy to Azure Web App on successful build
  - [ ] 13.4.5 Run smoke tests after deployment

- [ ] 13.5 Configure monitoring
  - [ ] 13.5.1 Enable Azure Application Insights
  - [ ] 13.5.2 Configure custom metrics (request count, response time, index size)
  - [ ] 13.5.3 Create alerts for error rate threshold
  - [ ] 13.5.4 Create alerts for response time threshold
  - [ ] 13.5.5 Configure log retention policy

## Phase 14: Production Feed Publishing

- [ ] 14.1 Generate production service DID
  - [ ] 14.1.1 Create service account on Bluesky
  - [ ] 14.1.2 Generate DID and private key
  - [ ] 14.1.3 Store credentials in Azure Key Vault
  - [ ] 14.1.4 Update configuration with production DID

- [ ] 14.2 Publish feed to Bluesky
  - [ ] 14.2.1 Run `npm run publish:feed` with production config
  - [ ] 14.2.2 Verify feed URI is returned
  - [ ] 14.2.3 Store feed URI in configuration
  - [ ] 14.2.4 Verify feed is discoverable in Bluesky search

- [ ] 14.3 Test feed in Bluesky app
  - [ ] 14.3.1 Search for "London Airport Rail Status" in Bluesky
  - [ ] 14.3.2 Subscribe to the feed
  - [ ] 14.3.3 Verify feed appears in custom feeds list
  - [ ] 14.3.4 Verify feed displays airport posts correctly
  - [ ] 14.3.5 Test pagination by scrolling through feed

- [ ] 14.4 Verify real-time updates
  - [ ] 14.4.1 Wait for next scheduled airport status update (6am, 12pm, or 6pm)
  - [ ] 14.4.2 Verify post is published to Bluesky with #AirportTravel
  - [ ] 14.4.3 Verify post appears in feed within 30 seconds
  - [ ] 14.4.4 Verify feed ordering is correct (newest first)

## Phase 15: Documentation and Handoff

- [ ] 15.1 Create operational documentation
  - [ ] 15.1.1 Document local development setup process
  - [ ] 15.1.2 Document deployment process
  - [ ] 15.1.3 Document configuration management
  - [ ] 15.1.4 Document monitoring and alerting
  - [ ] 15.1.5 Document troubleshooting common issues

- [ ] 15.2 Create user documentation
  - [ ] 15.2.1 Write guide for subscribing to the feed
  - [ ] 15.2.2 Create promotional post announcing the feed
  - [ ] 15.2.3 Add feed link to OnRails profile description

- [ ] 15.3 Create runbook for operations
  - [ ] 15.3.1 Document how to restart feed generator
  - [ ] 15.3.2 Document how to rebuild post index
  - [ ] 15.3.3 Document how to update feed metadata
  - [ ] 15.3.4 Document how to investigate feed issues
  - [ ] 15.3.5 Document how to scale feed generator

- [ ] 15.4 Final verification
  - [ ] 15.4.1 Run all tests and verify 100% pass rate
  - [ ] 15.4.2 Verify all configuration is documented
  - [ ] 15.4.3 Verify all secrets are stored securely
  - [ ] 15.4.4 Verify monitoring is working correctly
  - [ ] 15.4.5 Verify feed is publicly accessible and functional
