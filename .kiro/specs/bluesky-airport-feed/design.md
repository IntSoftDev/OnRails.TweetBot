# Design Document: Bluesky Airport Feed

## Overview

The Bluesky Airport Feed feature extends the OnRails Auto-Tweet system by implementing a custom Bluesky feed generator that provides travelers with a dedicated, algorithm-free stream of London airport rail status updates. This design leverages the Bluesky AT Protocol Feed Generator API to create a custom feed that automatically surfaces posts tagged with #AirportTravel, separating airport-focused content from general commuter rail updates.

### Key Design Goals

1. **Separation of Concerns**: Provide airport travelers with a dedicated feed without requiring them to follow the main OnRails account
2. **Real-Time Updates**: Index new airport posts within 30 seconds of publication
3. **Performance**: Serve feed requests within 500ms with support for 100+ concurrent users
4. **Reliability**: Handle API failures gracefully with automatic reconnection and retry logic
5. **Discoverability**: Make the feed easily searchable and subscribable within the Bluesky ecosystem

### Integration Points

- **BlueskyPublisher**: Existing service that posts airport status updates (already includes #AirportTravel hashtag)
- **Bluesky Firehose**: Real-time stream of all Bluesky posts for indexing
- **Bluesky Feed Registry**: Platform service for publishing and discovering custom feeds
- **Azure Infrastructure**: Deployment target for the feed generator service

## Architecture

### System Components

The feed generator architecture consists of four primary components:

```
┌─────────────────────────────────────────────────────────────┐
│                    Bluesky Ecosystem                         │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   Firehose   │    │ Feed Registry│    │ Bluesky API  │  │
│  └──────┬───────┘    └──────┬───────┘    └──────┬───────┘  │
└─────────┼──────────────────┼──────────────────┼────────────┘
          │                  │                  │
          │ Subscribe        │ Publish          │ Query
          │                  │                  │
┌─────────▼──────────────────▼──────────────────▼────────────┐
│              Feed Generator Service (Azure)                 │
│  ┌──────────────────────────────────────────────────────┐  │
│  │  HTTP API Layer                                       │  │
│  │  - /xrpc/app.bsky.feed.getFeedSkeleton               │  │
│  │  - /xrpc/app.bsky.feed.describeFeedGenerator         │  │
│  │  - /health, /ready                                    │  │
│  └────────────────┬─────────────────────────────────────┘  │
│                   │                                          │
│  ┌────────────────▼─────────────────────────────────────┐  │
│  │  Feed Generator Core                                  │  │
│  │  - Post filtering (#AirportTravel)                    │  │
│  │  - Pagination (cursor-based)                          │  │
│  │  - Feed metadata management                           │  │
│  └────────────────┬─────────────────────────────────────┘  │
│                   │                                          │
│  ┌────────────────▼─────────────────────────────────────┐  │
│  │  Firehose Subscriber                                  │  │
│  │  - Real-time post indexing                            │  │
│  │  - Connection management                              │  │
│  │  - Reconnection logic                                 │  │
│  └────────────────┬─────────────────────────────────────┘  │
│                   │                                          │
│  ┌────────────────▼─────────────────────────────────────┐  │
│  │  Post Index (Database/Cache)                          │  │
│  │  - Post URIs + timestamps                             │  │
│  │  - Indexed by timestamp                               │  │
│  │  - LRU eviction (1000 posts max)                      │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

**HTTP API Layer**
- Exposes AT Protocol Feed Generator endpoints
- Handles request validation and error responses
- Implements health check endpoints for monitoring
- Manages HTTPS/TLS termination

**Feed Generator Core**
- Implements getFeedSkeleton logic (filtering, pagination)
- Manages feed metadata (display name, description, avatar)
- Authenticates with Bluesky using service account credentials
- Enforces pagination limits (50 posts per request)

**Firehose Subscriber**
- Maintains WebSocket connection to Bluesky firehose
- Filters incoming posts for #AirportTravel hashtag
- Filters posts by OnRails account DID
- Handles connection failures with exponential backoff
- Indexes matching posts in real-time

**Post Index**
- Stores Post URIs with timestamps for quick retrieval
- Supports cursor-based pagination queries
- Implements LRU eviction to maintain 1000 post limit
- Provides fast lookups for feed generation
- Persists to database for durability across restarts

### Technology Stack

- **Runtime**: Node.js 18+ (TypeScript)
- **Web Framework**: Express.js or Azure Functions HTTP trigger
- **Database**: Azure Table Storage or Cosmos DB (for post index)
- **Cache**: In-memory LRU cache with database backing
- **Deployment**: Azure Web App or Azure Container Instance
- **Monitoring**: Azure Application Insights
- **Configuration**: Azure App Configuration / Key Vault

### Deployment Architecture

The feed generator will be deployed as a standalone web service separate from the existing timer function:

```
┌─────────────────────────────────────────────────────────┐
│  Azure Resource Group: onrails-production               │
│                                                          │
│  ┌────────────────────────────────────────────────┐    │
│  │  Existing: Azure Timer Function                │    │
│  │  - airportStatusTrigger (6am, 12pm, 6pm)       │    │
│  │  - BlueskyPublisher service                    │    │
│  └────────────────────────────────────────────────┘    │
│                                                          │
│  ┌────────────────────────────────────────────────┐    │
│  │  New: Feed Generator Web App                   │    │
│  │  - HTTPS endpoint (feed-generator.onrails.app) │    │
│  │  - Always-on (required for firehose)           │    │
│  │  - Auto-scaling enabled                        │    │
│  └────────────────────────────────────────────────┘    │
│                                                          │
│  ┌────────────────────────────────────────────────┐    │
│  │  New: Azure Table Storage                      │    │
│  │  - Post index storage                          │    │
│  │  - Partition key: date                         │    │
│  │  - Row key: timestamp + post ID                │    │
│  └────────────────────────────────────────────────┘    │
│                                                          │
│  ┌────────────────────────────────────────────────┐    │
│  │  Shared: Azure Key Vault                       │    │
│  │  - Feed generator private key                  │    │
│  │  - Service account credentials                 │    │
│  └────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

## Local Development Setup

The feed generator can run entirely locally for development and testing without requiring Azure deployment or a public HTTPS endpoint. This section describes how to set up and run the feed generator on your local machine.

### Running Locally with Express.js

The feed generator will run as a standalone Express.js server on `localhost:3000` during development:

```bash
# Install dependencies
npm install

# Start the feed generator in development mode
npm run dev:feed-generator
```

The development server includes:
- Hot reload support via `nodemon` or `ts-node-dev`
- Automatic restart on file changes
- Detailed console logging for debugging
- CORS enabled for local testing

### Local Configuration

Local configuration follows the same pattern as the existing Azure Timer Function, using `local.settings.json` for environment-specific settings:

**local.settings.json** (add to existing file):
```json
{
  "IsEncrypted": false,
  "Values": {
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    
    // Existing Bluesky configuration
    "Bluesky__Handle": "onrails.bsky.social",
    "Bluesky__AppPassword": "your-app-password",
    
    // Feed Generator configuration
    "Bluesky__FeedGenerator__ServiceDID": "did:web:localhost:3000",
    "Bluesky__FeedGenerator__PrivateKey": "your-local-private-key",
    "Bluesky__FeedGenerator__DisplayName": "London Airport Rail Status (Local)",
    "Bluesky__FeedGenerator__Description": "Local development feed for airport rail updates",
    "Bluesky__FeedGenerator__Hostname": "localhost:3000",
    "Bluesky__FeedGenerator__OnRailsAccountDID": "did:plc:your-account-did",
    
    // Local storage configuration
    "Bluesky__FeedGenerator__DatabaseUrl": "UseDevelopmentStorage=true",
    "Bluesky__FeedGenerator__UseInMemoryIndex": "true"
  }
}
```

**Configuration Notes**:
- `UseDevelopmentStorage=true` uses Azure Storage Emulator (if installed)
- `UseInMemoryIndex=true` enables in-memory fallback (no emulator required)
- Service DID uses `did:web:localhost:3000` for local testing
- Display name includes "(Local)" to distinguish from production feed

### Storage Options for Local Development

The feed generator supports multiple storage backends for the post index:

**Option 1: In-Memory Index (Simplest)**
- No external dependencies required
- Data lost on restart (acceptable for development)
- Enable with `UseInMemoryIndex=true` in local.settings.json
- Automatically rebuilds index from Bluesky history on startup

**Option 2: Azure Storage Emulator**
- Persistent storage across restarts
- Requires Azure Storage Emulator installation
- Use `UseDevelopmentStorage=true` for connection string
- Provides realistic production-like behavior

**Option 3: Azure Table Storage (Cloud)**
- Connect to real Azure Table Storage for testing
- Use full connection string in `DatabaseUrl`
- Useful for testing production data locally
- Requires Azure account and credentials

### NPM Scripts for Local Development

Add these scripts to `package.json`:

```json
{
  "scripts": {
    "dev:feed-generator": "ts-node-dev --respawn --transpile-only src/feed-generator/server.ts",
    "build:feed-generator": "tsc -p tsconfig.feed-generator.json",
    "start:feed-generator": "node dist/feed-generator/server.js",
    "test:feed-generator": "jest --config jest.feed-generator.config.js",
    "test:feed-generator:watch": "jest --config jest.feed-generator.config.js --watch"
  }
}
```

**Script Descriptions**:
- `dev:feed-generator`: Start development server with hot reload
- `build:feed-generator`: Compile TypeScript to JavaScript
- `start:feed-generator`: Run compiled production build locally
- `test:feed-generator`: Run feed generator tests
- `test:feed-generator:watch`: Run tests in watch mode for TDD

### Local Testing Without Public Endpoint

The feed generator can be tested locally without requiring a public HTTPS endpoint:

**Basic Testing (No Firehose)**:
- Feed generator API endpoints work on `localhost:3000`
- Use curl or Postman to test endpoints directly
- Mock firehose events for post indexing tests
- Seed index with test data for feed generation tests

```bash
# Test health endpoint
curl http://localhost:3000/health

# Test feed skeleton endpoint
curl http://localhost:3000/xrpc/app.bsky.feed.getFeedSkeleton?feed=at://did:web:localhost:3000/app.bsky.feed.generator/airport

# Test feed metadata endpoint
curl http://localhost:3000/xrpc/app.bsky.feed.describeFeedGenerator
```

**Mock Firehose Mode (Optional)**:
- Enable with `Bluesky__FeedGenerator__MockFirehose=true`
- Generates synthetic firehose events for testing
- Simulates post creation without real Bluesky connection
- Useful for testing indexing logic in isolation

### Testing with Real Firehose (Optional)

If you want to test with the real Bluesky firehose locally:

**Option 1: Direct Firehose Connection**
- Firehose WebSocket connection works from localhost
- No public endpoint required for receiving events
- Posts are indexed in real-time as they're published
- Only works if OnRails account is actively posting

**Option 2: Using ngrok for Full Integration**
- Install ngrok: `npm install -g ngrok`
- Start feed generator: `npm run dev:feed-generator`
- Expose local server: `ngrok http 3000`
- Update `Hostname` in local.settings.json to ngrok URL
- Allows testing feed discovery and subscription from Bluesky app

**ngrok Example**:
```bash
# Terminal 1: Start feed generator
npm run dev:feed-generator

# Terminal 2: Expose with ngrok
ngrok http 3000

# Update local.settings.json with ngrok URL
# "Hostname": "abc123.ngrok.io"
```

### Development vs Production Differences

**Local Development**:
- Runs on `localhost:3000` (no HTTPS required)
- Can start/stop as needed (no always-on requirement)
- Uses in-memory or emulator storage
- Mock firehose mode available
- Detailed console logging enabled
- CORS enabled for browser testing
- No authentication required for endpoints

**Production Deployment**:
- Runs on Azure Web App with custom domain
- Always-on requirement (for firehose connection)
- Uses Azure Table Storage or Cosmos DB
- Real firehose connection required
- Structured logging to Application Insights
- CORS configured for Bluesky domains only
- Optional authentication for admin endpoints

### Hot Reload Support

The development server automatically restarts when files change:

**Watched Files**:
- All TypeScript files in `src/feed-generator/`
- Configuration files (`local.settings.json`)
- Shared services used by feed generator

**Excluded from Watch**:
- Test files (`*.test.ts`, `*.spec.ts`)
- Build output (`dist/`)
- Node modules (`node_modules/`)

**Configuration** (nodemon.json):
```json
{
  "watch": ["src/feed-generator", "src/services", "local.settings.json"],
  "ext": "ts,json",
  "ignore": ["**/*.test.ts", "**/*.spec.ts", "dist/**"],
  "exec": "ts-node src/feed-generator/server.ts"
}
```

### Debugging in VS Code

Add this launch configuration to `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "Debug Feed Generator",
      "runtimeArgs": ["-r", "ts-node/register"],
      "args": ["${workspaceFolder}/src/feed-generator/server.ts"],
      "env": {
        "NODE_ENV": "development"
      },
      "console": "integratedTerminal",
      "internalConsoleOptions": "neverOpen",
      "skipFiles": ["<node_internals>/**"]
    }
  ]
}
```

This allows setting breakpoints and stepping through code in VS Code.

### Local Testing Workflow

Recommended workflow for local development:

1. **Start Development Server**:
   ```bash
   npm run dev:feed-generator
   ```

2. **Verify Server is Running**:
   ```bash
   curl http://localhost:3000/health
   # Expected: {"status": "healthy"}
   ```

3. **Seed Test Data** (if using in-memory index):
   ```bash
   curl -X POST http://localhost:3000/admin/seed-test-data
   ```

4. **Test Feed Generation**:
   ```bash
   curl http://localhost:3000/xrpc/app.bsky.feed.getFeedSkeleton?feed=at://did:web:localhost:3000/app.bsky.feed.generator/airport
   ```

5. **Run Tests**:
   ```bash
   npm run test:feed-generator
   ```

6. **Make Changes**: Edit code, server auto-restarts

7. **Verify Changes**: Re-run curl commands or tests

### Environment Variables Reference

Complete list of environment variables for local development:

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `Bluesky__FeedGenerator__ServiceDID` | Yes | - | Service DID (use `did:web:localhost:3000` locally) |
| `Bluesky__FeedGenerator__PrivateKey` | Yes | - | Private key for signing (generate for local use) |
| `Bluesky__FeedGenerator__DisplayName` | Yes | - | Feed display name |
| `Bluesky__FeedGenerator__Description` | Yes | - | Feed description |
| `Bluesky__FeedGenerator__Hostname` | Yes | - | Public hostname (`localhost:3000` or ngrok URL) |
| `Bluesky__FeedGenerator__OnRailsAccountDID` | Yes | - | OnRails account DID to filter posts |
| `Bluesky__FeedGenerator__DatabaseUrl` | No | `UseDevelopmentStorage=true` | Storage connection string |
| `Bluesky__FeedGenerator__UseInMemoryIndex` | No | `false` | Enable in-memory index |
| `Bluesky__FeedGenerator__MockFirehose` | No | `false` | Enable mock firehose mode |
| `Bluesky__FeedGenerator__MaxPostsPerRequest` | No | `50` | Maximum posts per feed request |
| `Bluesky__FeedGenerator__MaxIndexSize` | No | `1000` | Maximum posts in index |
| `Bluesky__FeedGenerator__CacheTtlSeconds` | No | `60` | Cache TTL for feed pages |
| `Bluesky__FeedGenerator__LogLevel` | No | `debug` | Logging level (debug, info, warn, error) |

### Troubleshooting Local Development

**Server won't start**:
- Check port 3000 is not already in use: `lsof -i :3000`
- Verify Node.js version: `node --version` (requires 18+)
- Check local.settings.json syntax (must be valid JSON)

**Firehose connection fails**:
- Verify internet connection
- Check Bluesky API status
- Try mock firehose mode: `MockFirehose=true`

**Storage errors**:
- If using emulator, verify it's running
- Try in-memory mode: `UseInMemoryIndex=true`
- Check connection string format

**Hot reload not working**:
- Verify nodemon is installed: `npm list nodemon`
- Check file is in watched directory
- Restart development server manually

## Components and Interfaces

### FeedGeneratorService

Primary service implementing the AT Protocol Feed Generator API.

```typescript
interface IFeedGeneratorService {
  /**
   * Get feed skeleton for the airport feed.
   * Returns a list of post URIs matching the feed criteria.
   * 
   * @param cursor - Optional pagination cursor
   * @param limit - Maximum posts to return (default 50, max 50)
   * @returns Feed skeleton with post URIs and next cursor
   */
  getFeedSkeleton(cursor?: string, limit?: number): Promise<FeedSkeleton>
  
  /**
   * Get feed metadata for discovery and display.
   * 
   * @returns Feed metadata including display name, description, avatar
   */
  describeFeedGenerator(): Promise<FeedMetadata>
  
  /**
   * Initialize the feed generator service.
   * Authenticates with Bluesky and starts firehose subscription.
   */
  initialize(): Promise<void>
  
  /**
   * Shutdown the feed generator service gracefully.
   * Closes firehose connection and flushes index.
   */
  shutdown(): Promise<void>
}

interface FeedSkeleton {
  feed: Array<{ post: string }> // Array of post URIs
  cursor?: string // Pagination cursor for next page
}

interface FeedMetadata {
  did: string // Service DID
  feeds: Array<{
    uri: string // Feed URI
    displayName: string
    description: string
    avatar?: string // Avatar image URL
  }>
}
```

### FirehoseSubscriber

Manages real-time connection to Bluesky firehose for post indexing.

```typescript
interface IFirehoseSubscriber {
  /**
   * Connect to Bluesky firehose and start receiving posts.
   * Filters for posts from OnRails account containing #AirportTravel.
   */
  connect(): Promise<void>
  
  /**
   * Disconnect from firehose.
   */
  disconnect(): Promise<void>
  
  /**
   * Check if currently connected to firehose.
   */
  isConnected(): boolean
  
  /**
   * Register callback for when new airport posts are detected.
   * 
   * @param callback - Function to call with new post URI and timestamp
   */
  onAirportPost(callback: (postUri: string, timestamp: Date) => void): void
  
  /**
   * Register callback for connection status changes.
   * 
   * @param callback - Function to call with connection status
   */
  onConnectionChange(callback: (connected: boolean) => void): void
}
```

### PostIndexManager

Manages the persistent index of airport posts for fast feed generation.

```typescript
interface IPostIndexManager {
  /**
   * Add a new post to the index.
   * 
   * @param postUri - AT Protocol post URI
   * @param timestamp - Post creation timestamp
   */
  addPost(postUri: string, timestamp: Date): Promise<void>
  
  /**
   * Query posts for feed generation with pagination.
   * 
   * @param cursor - Optional cursor for pagination (timestamp-based)
   * @param limit - Maximum posts to return
   * @returns Array of post URIs and optional next cursor
   */
  queryPosts(cursor?: string, limit?: number): Promise<{
    posts: string[]
    nextCursor?: string
  }>
  
  /**
   * Get the total number of posts in the index.
   */
  getIndexSize(): Promise<number>
  
  /**
   * Rebuild index from Bluesky history.
   * Used on startup if index is empty.
   * 
   * @param accountDid - DID of OnRails account
   * @param maxPosts - Maximum posts to fetch (default 1000)
   */
  rebuildIndex(accountDid: string, maxPosts?: number): Promise<void>
  
  /**
   * Evict oldest posts when index exceeds size limit.
   */
  evictOldPosts(): Promise<void>
}
```

### BlueskyAuthenticator

Handles authentication with Bluesky API using service account credentials.

```typescript
interface IBlueskyAuthenticator {
  /**
   * Authenticate with Bluesky and obtain access token.
   * 
   * @returns Access JWT token
   */
  authenticate(): Promise<string>
  
  /**
   * Get current access token, refreshing if expired.
   */
  getAccessToken(): Promise<string>
  
  /**
   * Check if current token is valid.
   */
  isTokenValid(): boolean
  
  /**
   * Refresh access token before expiration.
   */
  refreshToken(): Promise<string>
}
```

### FeedPublisher

Handles one-time publishing of the feed to Bluesky Feed Registry.

```typescript
interface IFeedPublisher {
  /**
   * Publish feed to Bluesky Feed Registry.
   * Creates feed generator record with metadata.
   * 
   * @param metadata - Feed display name, description, avatar
   * @returns Feed URI
   */
  publishFeed(metadata: FeedMetadata): Promise<string>
  
  /**
   * Update feed metadata after initial publication.
   * 
   * @param feedUri - Existing feed URI
   * @param metadata - Updated metadata
   */
  updateFeedMetadata(feedUri: string, metadata: FeedMetadata): Promise<void>
  
  /**
   * Verify feed is discoverable in Bluesky search.
   * 
   * @param feedUri - Feed URI to verify
   */
  verifyFeedDiscoverable(feedUri: string): Promise<boolean>
}
```

### ConfigurationService Extension

Extends existing ConfigurationService with feed generator settings.

```typescript
interface IConfigurationService {
  // ... existing methods ...
  
  /**
   * Get feed generator service DID.
   * Config key: Bluesky:FeedGenerator:ServiceDID
   */
  getFeedGeneratorServiceDID(): string
  
  /**
   * Get feed generator private key.
   * Config key: Bluesky:FeedGenerator:PrivateKey
   */
  getFeedGeneratorPrivateKey(): string
  
  /**
   * Get feed display name.
   * Config key: Bluesky:FeedGenerator:DisplayName
   * Default: "London Airport Rail Status"
   */
  getFeedDisplayName(): string
  
  /**
   * Get feed description.
   * Config key: Bluesky:FeedGenerator:Description
   */
  getFeedDescription(): string
  
  /**
   * Get feed avatar URL.
   * Config key: Bluesky:FeedGenerator:AvatarUrl
   */
  getFeedAvatarUrl(): string | undefined
  
  /**
   * Get feed generator hostname.
   * Config key: Bluesky:FeedGenerator:Hostname
   */
  getFeedGeneratorHostname(): string
  
  /**
   * Get database connection string for post index.
   * Config key: Bluesky:FeedGenerator:DatabaseUrl
   */
  getFeedGeneratorDatabaseUrl(): string
}
```

## Data Models

### Post Index Entry

Stored in Azure Table Storage for persistence and fast queries.

```typescript
interface PostIndexEntry {
  /**
   * Partition key: Date in YYYY-MM-DD format
   * Enables efficient querying by date range
   */
  partitionKey: string
  
  /**
   * Row key: ISO timestamp + post ID
   * Format: "2024-01-15T14:30:00.000Z_abc123"
   * Ensures uniqueness and chronological ordering
   */
  rowKey: string
  
  /**
   * Full AT Protocol post URI
   * Format: "at://{did}/app.bsky.feed.post/{postId}"
   */
  postUri: string
  
  /**
   * Post creation timestamp
   */
  timestamp: Date
  
  /**
   * Post author DID (always OnRails account)
   */
  authorDid: string
  
  /**
   * Post text content (for debugging/verification)
   */
  text: string
  
  /**
   * Whether post contains #AirportTravel hashtag
   */
  isAirportPost: boolean
}
```

### Feed Configuration

```typescript
interface FeedConfiguration {
  /**
   * Service DID for feed generator
   */
  serviceDid: string
  
  /**
   * Private key for signing requests
   */
  privateKey: string
  
  /**
   * Feed display name
   */
  displayName: string
  
  /**
   * Feed description
   */
  description: string
  
  /**
   * Optional avatar image URL
   */
  avatarUrl?: string
  
  /**
   * Public hostname for feed generator
   */
  hostname: string
  
  /**
   * OnRails account DID to filter posts
   */
  onRailsAccountDid: string
  
  /**
   * Database connection string
   */
  databaseUrl: string
  
  /**
   * Maximum posts to return per request
   */
  maxPostsPerRequest: number // Default: 50
  
  /**
   * Maximum posts to keep in index
   */
  maxIndexSize: number // Default: 1000
  
  /**
   * Firehose reconnection settings
   */
  firehoseReconnectDelay: number // Default: 5000ms
  firehoseMaxReconnectDelay: number // Default: 60000ms
  
  /**
   * Cache TTL for feed pages
   */
  cacheTtlSeconds: number // Default: 60
}
```

### Pagination Cursor

Cursor format for stateless pagination:

```typescript
interface PaginationCursor {
  /**
   * Timestamp of last post in previous page
   * ISO 8601 format
   */
  timestamp: string
  
  /**
   * Post ID of last post in previous page
   * Used to handle posts with identical timestamps
   */
  postId: string
}

// Cursor encoding: Base64(JSON.stringify(cursor))
// Example: "eyJ0aW1lc3RhbXAiOiIyMDI0LTAxLTE1VDE0OjMwOjAwLjAwMFoiLCJwb3N0SWQiOiJhYmMxMjMifQ=="
```

### Firehose Event

Structure of events received from Bluesky firehose:

```typescript
interface FirehoseEvent {
  /**
   * Event type (commit, handle, etc.)
   */
  $type: string
  
  /**
   * Repository DID (post author)
   */
  repo: string
  
  /**
   * Commit data
   */
  commit?: {
    /**
     * Operations in this commit
     */
    ops: Array<{
      /**
       * Operation type (create, update, delete)
       */
      action: 'create' | 'update' | 'delete'
      
      /**
       * Record path (e.g., "app.bsky.feed.post/abc123")
       */
      path: string
      
      /**
       * Record CID
       */
      cid: string
    }>
    
    /**
     * Blocks containing record data
     */
    blocks: Uint8Array
  }
}

interface PostRecord {
  /**
   * Record type (always "app.bsky.feed.post")
   */
  $type: string
  
  /**
   * Post text content
   */
  text: string
  
  /**
   * Post creation timestamp
   */
  createdAt: string
  
  /**
   * Optional facets (links, mentions, hashtags)
   */
  facets?: Array<{
    index: {
      byteStart: number
      byteEnd: number
    }
    features: Array<{
      $type: string
      tag?: string // For hashtags
      uri?: string // For links
      did?: string // For mentions
    }>
  }>
}
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Feed Skeleton Structure Validity

*For any* getFeedSkeleton request, the returned Feed_Skeleton must contain a `feed` array where each element has a `post` field containing a valid AT Protocol post URI.

**Validates: Requirements 1.3**

### Property 2: Maximum Posts Per Request Limit

*For any* getFeedSkeleton request, regardless of the number of posts in the index, the returned feed array must contain at most 50 posts.

**Validates: Requirements 1.5**

### Property 3: Cursor-Based Pagination Correctness

*For any* getFeedSkeleton request with a cursor parameter, all returned posts must have timestamps strictly before the cursor timestamp, and the posts must be in reverse chronological order.

**Validates: Requirements 1.4, 1.6**

### Property 4: Hashtag Filtering Completeness

*For any* set of posts in the index, the getFeedSkeleton response must include all and only those posts that contain the #AirportTravel hashtag.

**Validates: Requirements 2.1, 2.3, 2.4**

### Property 5: Reverse Chronological Ordering

*For any* getFeedSkeleton response, the posts must be ordered by timestamp in descending order (newest first), such that for any two adjacent posts, the first post's timestamp is greater than or equal to the second post's timestamp.

**Validates: Requirements 2.5**

### Property 6: DID Filtering Exclusivity

*For any* post from an account DID other than the OnRails account DID, that post must not appear in the getFeedSkeleton response, even if it contains #AirportTravel.

**Validates: Requirements 2.6**

### Property 7: Post Indexing on Detection

*For any* firehose event containing a post with #AirportTravel from the OnRails account, calling addPost followed by queryPosts must result in that post's URI appearing in the query results.

**Validates: Requirements 5.3**

### Property 8: Index Size Limiting with LRU Eviction

*For any* sequence of addPost operations that would exceed 1000 posts, the index size must remain at or below 1000, and the oldest posts (by timestamp) must be evicted first.

**Validates: Requirements 7.5, 7.6**

### Property 9: Error Resilience in Feed Generation

*For any* getFeedSkeleton request, if the underlying data source returns an error for a subset of posts, the Feed_Generator must return a valid Feed_Skeleton with the successfully retrieved posts rather than failing completely.

**Validates: Requirements 8.1**

### Property 10: Individual Post Indexing Failure Isolation

*For any* sequence of post indexing operations, if one post fails to index, subsequent posts must still be indexed successfully, and the Feed_Generator must continue operating normally.

**Validates: Requirements 8.7**

### Property 11: Airport Post Hashtag Inclusion

*For any* airport status summary formatted by AirportTweetFormatter, the resulting post text must contain the hashtag #AirportTravel.

**Validates: Requirements 10.1, 10.4**

### Property 12: Missing Configuration Error Handling

*For any* required configuration key that is missing or empty, calling the corresponding configuration getter method must throw a configuration exception with a descriptive error message indicating which key is missing.

**Validates: Requirements 12.9**

### Property 13: Feed Page Caching Behavior

*For any* getFeedSkeleton request without a cursor, if the same request is made within 60 seconds, the second request must return the same result set (allowing for cache hits).

**Validates: Requirements 14.3**

## Error Handling

### Error Categories

The feed generator must handle four categories of errors:

1. **Client Errors (4xx)**: Invalid requests from feed consumers
2. **Server Errors (5xx)**: Internal failures in the feed generator
3. **Upstream Errors**: Failures from Bluesky API or firehose
4. **Infrastructure Errors**: Database, cache, or network failures

### Error Handling Strategies

**Client Errors**
- Invalid cursor format: Return HTTP 400 with error message
- Invalid limit parameter: Return HTTP 400 with error message
- Missing required parameters: Return HTTP 400 with error message
- Log error with request details for debugging

**Server Errors**
- Unexpected exceptions: Return HTTP 500 with generic error message
- Log full stack trace and context
- Continue serving other requests (don't crash)

**Upstream Errors**
- Bluesky API errors: Log error, retry with exponential backoff (3 attempts)
- Firehose disconnection: Log error, reconnect with exponential backoff (max 60s delay)
- Authentication failures: Log error, retry authentication (3 attempts)
- If all retries fail, return HTTP 503 (Service Unavailable)

**Infrastructure Errors**
- Database unavailable: Return HTTP 503 with retry-after header
- Cache unavailable: Fall back to database queries (degraded performance)
- Network timeouts: Return partial results if available, otherwise HTTP 504

### Error Response Format

All error responses follow a consistent JSON structure:

```json
{
  "error": {
    "code": "InvalidCursor",
    "message": "The provided cursor is invalid or expired",
    "details": {
      "cursor": "invalid-cursor-value"
    }
  }
}
```

### Retry Logic

**Exponential Backoff Configuration**
- Initial delay: 1 second
- Maximum delay: 60 seconds
- Backoff multiplier: 2
- Maximum attempts: 3

**Retry Conditions**
- Network timeouts: Retry
- HTTP 429 (Rate Limit): Retry with backoff
- HTTP 500-503: Retry
- HTTP 400-404: Do not retry (client error)
- Authentication failures: Retry with new token

### Circuit Breaker

Implement circuit breaker pattern for Bluesky API calls:
- **Closed**: Normal operation, all requests pass through
- **Open**: After 5 consecutive failures, stop making requests for 60 seconds
- **Half-Open**: After timeout, allow one test request
- If test succeeds, close circuit; if fails, reopen for another 60 seconds

### Graceful Degradation

When components fail, the system degrades gracefully:

1. **Cache failure**: Serve from database (slower but functional)
2. **Database failure**: Return HTTP 503, but keep firehose running to rebuild index when database recovers
3. **Firehose failure**: Continue serving existing index, attempt reconnection
4. **Authentication failure**: Return HTTP 503, retry authentication in background

### Logging Requirements

All errors must be logged with:
- Timestamp (ISO 8601)
- Error category and code
- Error message and stack trace
- Request context (endpoint, parameters, user agent)
- Correlation ID for request tracing
- Retry attempt number (if applicable)

## Testing Strategy

### Dual Testing Approach

The Bluesky Airport Feed feature requires both unit testing and property-based testing for comprehensive coverage:

**Unit Tests**: Verify specific examples, edge cases, and error conditions
- Specific endpoint responses (e.g., /health returns 200)
- Configuration retrieval with specific keys
- Error responses for specific failure scenarios
- Feed metadata content validation
- Integration points between components

**Property Tests**: Verify universal properties across all inputs
- Feed skeleton structure for any request
- Pagination correctness for any cursor
- Hashtag filtering for any set of posts
- Ordering guarantees for any result set
- Index size limiting for any sequence of additions
- Error resilience for any failure scenario

Both approaches are complementary and necessary. Unit tests catch concrete bugs in specific scenarios, while property tests verify general correctness across the input space.

### Property-Based Testing Configuration

**Library Selection**: Use `fast-check` (already in package.json) for TypeScript property-based testing

**Test Configuration**:
- Minimum 100 iterations per property test (due to randomization)
- Each property test must reference its design document property
- Tag format: `// Feature: bluesky-airport-feed, Property {number}: {property_text}`

**Example Property Test Structure**:

```typescript
import fc from 'fast-check'

describe('Feed Generator Properties', () => {
  it('Property 2: Maximum Posts Per Request Limit', () => {
    // Feature: bluesky-airport-feed, Property 2: Maximum Posts Per Request Limit
    fc.assert(
      fc.property(
        fc.array(fc.string(), { minLength: 0, maxLength: 200 }), // Generate 0-200 posts
        (posts) => {
          const result = feedGenerator.getFeedSkeleton(undefined, 50)
          expect(result.feed.length).toBeLessThanOrEqual(50)
        }
      ),
      { numRuns: 100 }
    )
  })
})
```

### Test Coverage Requirements

**Unit Test Coverage**:
- All HTTP endpoints (getFeedSkeleton, describeFeedGenerator, health checks)
- Configuration service methods (all getters with specific keys)
- Error handling paths (4xx, 5xx, upstream failures)
- Feed metadata validation
- Authentication token lifecycle
- Post index CRUD operations

**Property Test Coverage**:
- Feed skeleton structure (Property 1)
- Maximum posts limit (Property 2)
- Pagination correctness (Property 3)
- Hashtag filtering (Property 4)
- Chronological ordering (Property 5)
- DID filtering (Property 6)
- Post indexing (Property 7)
- Index size limiting (Property 8)
- Error resilience (Property 9)
- Failure isolation (Property 10)
- Hashtag inclusion (Property 11)
- Configuration errors (Property 12)
- Cache behavior (Property 13)

**Integration Test Coverage**:
- End-to-end feed generation flow
- Firehose subscription and post detection
- Database persistence and retrieval
- Cache hit/miss behavior
- Authentication with Bluesky API (using test credentials)
- Feed publishing to registry (using test environment)

### Test Data Generators

Property tests require custom generators for domain objects:

```typescript
// Generator for AT Protocol post URIs
const postUriArb = fc.tuple(
  fc.hexaString({ minLength: 32, maxLength: 32 }), // DID
  fc.hexaString({ minLength: 13, maxLength: 13 })  // Post ID
).map(([did, postId]) => `at://did:plc:${did}/app.bsky.feed.post/${postId}`)

// Generator for posts with/without #AirportTravel
const postArb = fc.record({
  uri: postUriArb,
  text: fc.oneof(
    fc.constant('#AirportTravel ').chain(prefix => 
      fc.string().map(s => prefix + s)
    ),
    fc.string().filter(s => !s.includes('#AirportTravel'))
  ),
  timestamp: fc.date(),
  authorDid: fc.string()
})

// Generator for pagination cursors
const cursorArb = fc.record({
  timestamp: fc.date().map(d => d.toISOString()),
  postId: fc.hexaString({ minLength: 13, maxLength: 13 })
}).map(c => Buffer.from(JSON.stringify(c)).toString('base64'))
```

### Mocking Strategy

**External Dependencies to Mock**:
- Bluesky API (authentication, feed publishing)
- Bluesky Firehose (WebSocket connection)
- Azure Table Storage (post index)
- Azure Key Vault (configuration secrets)

**Mocking Approach**:
- Use Jest mocks for external HTTP calls
- Use in-memory implementations for database in unit tests
- Use test doubles for firehose events
- Use mock configuration service with test values

**Integration Test Environment**:
- Use Bluesky test environment (if available)
- Use Azure Storage Emulator for local testing
- Use test service account credentials
- Use separate test feed (not production feed)

### Test Execution

**Local Development**:
```bash
npm test                    # Run all tests
npm run test:watch          # Watch mode for TDD
npm run test:coverage       # Generate coverage report
```

**CI/CD Pipeline**:
- Run all tests on every pull request
- Require 80% code coverage for new code
- Run integration tests in staging environment
- Block deployment if tests fail

### Performance Testing

While not part of unit/property tests, performance requirements must be validated:

**Load Testing**:
- Simulate 100 concurrent users requesting feeds
- Measure response times (target: <500ms for first page)
- Measure cache hit rate (target: >80%)
- Measure database query times (target: <100ms)

**Stress Testing**:
- Test with 1000+ posts in index
- Test with rapid post indexing (multiple posts per second)
- Test firehose reconnection under load
- Test database failover scenarios

**Tools**:
- Apache JMeter or Artillery for load testing
- Azure Application Insights for production monitoring
- Custom scripts for firehose simulation

