# Requirements Document

## Introduction

On Rails as a Service is a centrally hosted MCP (Model Context Protocol) server platform deployed on Azure that exposes On Rails train data to multiple consumer types. The platform serves as a single gateway for delay information, departure boards, journey planning, and airport rail status. First-party consumers (iOS/Android apps, existing tweet service) connect via an HTTP `/chat` endpoint with server-side intent matching. Third-party AI consumers (Kiro, Claude Desktop, custom chatbots) connect via the MCP protocol using SSE or Streamable HTTP transport. The server holds all upstream On Rails API keys, enforces per-client authentication and rate limiting, and provides a central caching layer.

## Glossary

- **MCP_Server**: The centrally hosted Azure-based server that exposes On Rails train data as MCP tools and an HTTP chat endpoint
- **MCP_Protocol**: The Model Context Protocol, a standard for AI tool invocation using SSE or Streamable HTTP transport
- **Intent_Matcher**: A server-side pattern matching engine that maps natural language queries to MCP tool calls without requiring an LLM
- **Chat_Endpoint**: An HTTP POST `/chat` endpoint that accepts natural language queries from first-party apps and returns formatted responses
- **On_Rails_API**: The upstream third-party API providing real-time UK train delay, departure, and journey planning data
- **CRS_Code**: A three-letter Computer Reservation System code uniquely identifying a UK railway station (e.g., "PAD" for London Paddington)
- **Client_API_Key**: An authentication token issued to consumers, scoped to specific MCP tools they are permitted to invoke
- **Upstream_API_Key**: A license key for the On Rails API, held server-side and never exposed to clients
- **First_Party_Consumer**: iOS app, Android app, or the existing tweet service that connects via the Chat Endpoint
- **Third_Party_Consumer**: External AI applications (Kiro, Claude Desktop, custom chatbots) that connect via MCP Protocol
- **Station_Search_Index**: An in-memory index of UK station names and aliases used for fuzzy matching to CRS codes
- **Rate_Limiter**: A per-client request throttling mechanism that enforces configurable request limits per time window
- **Response_Cache**: A server-side cache layer that stores On Rails API responses to reduce upstream calls and improve latency
- **Tool_Scope**: The set of MCP tools a Client API Key is authorised to invoke (e.g., delays+departures or journey planner)
- **BYOK**: Bring Your Own Key — a model where third-party developers supply their own upstream On Rails API keys for journey planner access

## Requirements

### Requirement 1: MCP Tool — Get Delays

**User Story:** As a consumer, I want to check delays on a specific rail route, so that I can inform users about current disruptions.

#### Acceptance Criteria

1. WHEN a consumer invokes `get_delays` with valid origin and destination CRS codes, THE MCP_Server SHALL query the On_Rails_API and return an array of delayed trains including service ID, scheduled time, estimated time, delay minutes, and disruption type (delays or cancellations)
2. WHEN a consumer invokes `get_delays` with a CRS code that does not exist, THE MCP_Server SHALL return an error response indicating the station code is invalid
3. WHEN the On_Rails_API returns an empty `delayedTrains` array, THE MCP_Server SHALL return a response indicating no current delays on the requested route
4. IF the On_Rails_API is unreachable or returns a non-200 status, THEN THE MCP_Server SHALL return an error response with a descriptive message and log the upstream failure
5. THE MCP_Server SHALL validate that origin and destination parameters are exactly 3 uppercase alphabetic characters before calling the On_Rails_API

### Requirement 2: MCP Tool — Get Departures

**User Story:** As a consumer, I want to retrieve upcoming departures between two stations, so that I can display departure board information.

#### Acceptance Criteria

1. WHEN a consumer invokes `get_departures` with valid origin and destination CRS codes, THE MCP_Server SHALL query the On_Rails_API and return an array of upcoming departures including scheduled time, estimated time, platform, operator, and calling points
2. WHEN a consumer invokes `get_departures` with an invalid CRS code, THE MCP_Server SHALL return an error response indicating the station code is invalid
3. IF the On_Rails_API is unreachable or returns a non-200 status, THEN THE MCP_Server SHALL return an error response with a descriptive message and log the upstream failure
4. THE MCP_Server SHALL validate that origin and destination parameters are exactly 3 uppercase alphabetic characters before calling the On_Rails_API

### Requirement 3: MCP Tool — Get Airport Status

**User Story:** As a consumer, I want to check the aggregated rail status for a London airport, so that I can inform travellers about rail disruptions affecting their airport journey.

#### Acceptance Criteria

1. WHEN a consumer invokes `get_airport_status` with a valid airport name (Heathrow, Gatwick, or Stansted), THE MCP_Server SHALL query delay data across all configured routes for that airport and return an aggregated AirportStatus including status level, average delay, total routes, and delayed routes
2. WHEN a consumer invokes `get_airport_status` with an airport name that is not Heathrow, Gatwick, or Stansted, THE MCP_Server SHALL return an error response listing the valid airport names
3. THE MCP_Server SHALL determine status level as "Good Service" when average delay is less than 5 minutes, "Minor Delays" when average delay is between 5 and 15 minutes inclusive, and "Severe Delays" when average delay exceeds 15 minutes
4. IF any upstream route query fails, THEN THE MCP_Server SHALL still return results for the routes that succeeded and indicate which routes had errors

### Requirement 4: MCP Tool — Plan Journey

**User Story:** As a consumer, I want to plan a journey between two stations at a given time, so that I can provide route and timing recommendations.

#### Acceptance Criteria

1. WHEN a consumer invokes `plan_journey` with valid origin and destination CRS codes, THE MCP_Server SHALL query the On_Rails_API journey planner and return journey options including departure time, arrival time, duration, changes, and calling points
2. WHEN a consumer invokes `plan_journey` with an optional time parameter, THE MCP_Server SHALL use that time as the desired departure time for the journey query
3. WHEN a consumer invokes `plan_journey` without a time parameter, THE MCP_Server SHALL default to the current server time
4. WHEN a consumer invokes `plan_journey` with an invalid CRS code, THE MCP_Server SHALL return an error response indicating the station code is invalid
5. THE MCP_Server SHALL require a Client_API_Key with journey planner scope to invoke `plan_journey`, and reject requests with keys that lack this scope
6. IF the On_Rails_API journey planner is unreachable or returns a non-200 status, THEN THE MCP_Server SHALL return an error response with a descriptive message and log the upstream failure

### Requirement 5: MCP Tool — Search Station

**User Story:** As a consumer, I want to search for a station by name or partial name, so that I can resolve human-readable station names to CRS codes for use in other tools.

#### Acceptance Criteria

1. WHEN a consumer invokes `search_station` with a query string, THE MCP_Server SHALL perform a fuzzy match against the Station_Search_Index and return up to 10 matching stations with their names and CRS codes, ordered by relevance
2. WHEN a consumer invokes `search_station` with a query that matches no stations, THE MCP_Server SHALL return an empty results array
3. WHEN a consumer invokes `search_station` with a query that exactly matches a CRS code (3 uppercase letters), THE MCP_Server SHALL return that station as the first result
4. THE MCP_Server SHALL match against common station name abbreviations and aliases (e.g., "Kings Cross" matching "London Kings Cross", "Paddy" matching "London Paddington")
5. WHEN a consumer invokes `search_station` with an empty or whitespace-only query, THE MCP_Server SHALL return an error response indicating the query must be non-empty

### Requirement 6: Chat Endpoint for First-Party Consumers

**User Story:** As a first-party app developer, I want to send natural language queries to an HTTP endpoint and receive formatted responses, so that the mobile SDK remains a thin HTTP client.

#### Acceptance Criteria

1. WHEN a first-party consumer sends an HTTP POST to `/chat` with a JSON body containing a `query` string and a valid Client_API_Key, THE Chat_Endpoint SHALL return a JSON response with the tool result formatted as human-readable text
2. WHEN the Intent_Matcher identifies a matching pattern for the query, THE Chat_Endpoint SHALL invoke the corresponding MCP tool and return the result without using an LLM
3. WHEN the Intent_Matcher cannot identify a matching pattern and an LLM fallback is configured, THE Chat_Endpoint SHALL forward the query to the LLM for intent resolution
4. WHEN the Intent_Matcher cannot identify a matching pattern and no LLM fallback is configured, THE Chat_Endpoint SHALL return a response indicating the query was not understood, along with example queries the user can try
5. WHEN a first-party consumer sends a request without a valid Client_API_Key, THE Chat_Endpoint SHALL return HTTP 401 with an error message indicating authentication is required
6. THE Chat_Endpoint SHALL accept and respond with `Content-Type: application/json`

### Requirement 7: Intent Matcher

**User Story:** As a platform operator, I want natural language queries to be resolved to MCP tool calls via pattern matching, so that common queries are handled without LLM costs or latency.

#### Acceptance Criteria

1. THE Intent_Matcher SHALL map natural language queries to one of the five MCP tools (get_delays, get_departures, get_airport_status, plan_journey, search_station) by matching against a configurable set of patterns
2. WHEN a query contains station names or CRS codes alongside delay-related keywords (e.g., "delays from Reading to London"), THE Intent_Matcher SHALL resolve the query to a `get_delays` tool call with the extracted origin and destination parameters
3. WHEN a query contains station names alongside departure-related keywords (e.g., "next trains from Paddington to Reading"), THE Intent_Matcher SHALL resolve the query to a `get_departures` tool call with the extracted parameters
4. WHEN a query contains an airport name alongside status-related keywords (e.g., "Heathrow rail status"), THE Intent_Matcher SHALL resolve the query to a `get_airport_status` tool call with the extracted airport parameter
5. WHEN a query contains journey-related keywords and station names (e.g., "how do I get from Bristol to London at 9am"), THE Intent_Matcher SHALL resolve the query to a `plan_journey` tool call with the extracted parameters
6. THE Intent_Matcher SHALL use the Station_Search_Index to resolve station names in queries to CRS codes before invoking MCP tools
7. WHEN a query matches multiple patterns with equal confidence, THE Intent_Matcher SHALL select the most specific match based on the number of extracted parameters

### Requirement 8: MCP Protocol Transport

**User Story:** As a third-party AI developer, I want to connect to the On Rails MCP server using standard MCP protocol transports, so that my AI application can invoke train data tools natively.

#### Acceptance Criteria

1. THE MCP_Server SHALL expose MCP tools via Streamable HTTP transport at a configurable endpoint path
2. THE MCP_Server SHALL expose MCP tools via Server-Sent Events (SSE) transport as a fallback for clients that do not support Streamable HTTP
3. WHEN a third-party consumer connects via MCP Protocol, THE MCP_Server SHALL return a tool manifest listing all tools the consumer's Client_API_Key is authorised to access
4. WHEN a third-party consumer invokes an MCP tool via the protocol, THE MCP_Server SHALL validate the Client_API_Key, check tool scope, execute the tool, and return the result in MCP protocol format
5. IF a third-party consumer invokes a tool outside their Client_API_Key scope, THEN THE MCP_Server SHALL return an MCP error response indicating insufficient permissions

### Requirement 9: Client Authentication and API Key Management

**User Story:** As a platform operator, I want to issue scoped API keys to consumers, so that I can control access to specific tools and enforce usage limits.

#### Acceptance Criteria

1. THE MCP_Server SHALL authenticate every request (Chat Endpoint and MCP Protocol) using a Client_API_Key provided in the `Authorization` header
2. WHEN a request arrives without a Client_API_Key or with an invalid key, THE MCP_Server SHALL reject the request with HTTP 401 and a descriptive error message
3. THE MCP_Server SHALL associate each Client_API_Key with a Tool_Scope defining which MCP tools the key is authorised to invoke
4. WHEN a consumer attempts to invoke a tool outside their Tool_Scope, THE MCP_Server SHALL reject the request with HTTP 403 and a message indicating the tool is not available for the provided key
5. THE MCP_Server SHALL support at least two scope tiers: a delays-and-departures scope (get_delays, get_departures, get_airport_status, search_station) and a journey planner scope (plan_journey)
6. THE MCP_Server SHALL store Client_API_Key configurations in a persistent store that can be updated without redeploying the server

### Requirement 10: Upstream API Key Management

**User Story:** As a platform operator, I want the server to securely manage upstream On Rails API keys, so that license keys are never exposed to client devices.

#### Acceptance Criteria

1. THE MCP_Server SHALL store Upstream_API_Keys in Azure Key Vault or equivalent secure configuration and retrieve them at runtime
2. THE MCP_Server SHALL use the appropriate Upstream_API_Key for each On_Rails_API call based on the API endpoint (delays/departures key vs journey planner key)
3. THE MCP_Server SHALL never include Upstream_API_Keys in responses to consumers, log output, or error messages
4. WHERE a third-party developer provides their own upstream key via BYOK, THE MCP_Server SHALL use the developer-provided key for journey planner requests made with that developer's Client_API_Key

### Requirement 11: Rate Limiting

**User Story:** As a platform operator, I want to enforce per-client rate limits, so that no single consumer can exhaust upstream API quotas or degrade service for others.

#### Acceptance Criteria

1. THE Rate_Limiter SHALL enforce a configurable maximum number of requests per Client_API_Key per time window (e.g., 100 requests per minute)
2. WHEN a consumer exceeds their rate limit, THE Rate_Limiter SHALL reject the request with HTTP 429 and include a `Retry-After` header indicating when the consumer can retry
3. THE Rate_Limiter SHALL track request counts per Client_API_Key independently, so that one consumer's usage does not affect another's limits
4. THE Rate_Limiter SHALL also enforce a global rate limit across all consumers to protect upstream On_Rails_API quotas

### Requirement 12: Response Caching

**User Story:** As a platform operator, I want to cache upstream API responses, so that repeated queries for the same route within a short window do not generate redundant upstream calls.

#### Acceptance Criteria

1. THE Response_Cache SHALL cache On_Rails_API responses keyed by the combination of API endpoint, origin, and destination
2. WHEN a cached response exists and is within the configurable TTL (time-to-live), THE MCP_Server SHALL return the cached response instead of calling the On_Rails_API
3. WHEN a cached response has expired beyond the TTL, THE MCP_Server SHALL call the On_Rails_API, cache the new response, and return the fresh data
4. THE Response_Cache SHALL use a configurable TTL with a default of 60 seconds for delay and departure data, and 300 seconds for journey planner data
5. THE MCP_Server SHALL include a `cached` boolean field in tool responses indicating whether the result was served from cache

### Requirement 13: CRS Code Validation and Station Data

**User Story:** As a platform operator, I want all station-related inputs validated against a known station dataset, so that invalid codes are rejected before making upstream API calls.

#### Acceptance Criteria

1. THE MCP_Server SHALL maintain a Station_Search_Index containing all valid UK CRS codes, station names, and common aliases
2. WHEN any MCP tool receives a CRS code parameter, THE MCP_Server SHALL validate the code against the Station_Search_Index before calling the On_Rails_API
3. WHEN a CRS code is not found in the Station_Search_Index, THE MCP_Server SHALL return an error response suggesting the consumer use `search_station` to find the correct code
4. THE Station_Search_Index SHALL be loadable from a static data file and refreshable without redeploying the server

### Requirement 14: Error Handling and Resilience

**User Story:** As a platform operator, I want the server to handle upstream failures gracefully, so that partial data is still returned and consumers receive actionable error information.

#### Acceptance Criteria

1. IF the On_Rails_API returns an HTTP error status, THEN THE MCP_Server SHALL return a structured error response containing the error type, a human-readable message, and the upstream status code
2. IF the On_Rails_API request times out (configurable, default 10 seconds), THEN THE MCP_Server SHALL return a timeout error response and log the timeout event
3. IF the On_Rails_API returns malformed JSON, THEN THE MCP_Server SHALL return a parse error response and log the raw response body (truncated to 200 characters)
4. WHEN multiple upstream calls are required for a single tool invocation (e.g., airport status across routes), THE MCP_Server SHALL execute the calls concurrently and return partial results for routes that succeeded alongside error indicators for routes that failed

### Requirement 15: Observability and Logging

**User Story:** As a platform operator, I want structured logging and metrics for all requests, so that I can monitor service health, debug issues, and track usage patterns.

#### Acceptance Criteria

1. THE MCP_Server SHALL log every incoming request with a unique request ID, Client_API_Key identifier (not the full key), tool invoked, and timestamp
2. THE MCP_Server SHALL log every upstream On_Rails_API call with request ID, endpoint, response status, and latency in milliseconds
3. THE MCP_Server SHALL log rate limit events including the Client_API_Key identifier and the limit that was exceeded
4. IF an error occurs during request processing, THEN THE MCP_Server SHALL log the error with the request ID, error type, and stack trace
5. THE MCP_Server SHALL never log full Client_API_Keys, Upstream_API_Keys, or other secrets in any log output

### Requirement 16: Tweet Service Integration

**User Story:** As the existing tweet service operator, I want the tweet service to call the MCP server for delay data instead of calling the On Rails API directly, so that all consumers use a single data path.

#### Acceptance Criteria

1. WHEN the existing tweet service needs delay data, THE MCP_Server SHALL provide the same delay information currently returned by the On_Rails_API via the `get_delays` tool
2. THE MCP_Server SHALL return delay data in a format compatible with the existing DelayInfo and TrainDelay models used by the tweet service
3. THE MCP_Server SHALL issue a dedicated Client_API_Key for the tweet service with delays-and-departures scope

### Requirement 17: Response Formatting

**User Story:** As a first-party app developer, I want tool results formatted as human-readable text, so that the mobile app can display responses directly without client-side formatting logic.

#### Acceptance Criteria

1. WHEN the Chat_Endpoint returns a tool result, THE MCP_Server SHALL format the result as a concise, human-readable text summary suitable for display in a mobile app
2. THE MCP_Server SHALL format delay information including the number of delayed trains, disruption type, and individual train details with scheduled and estimated times
3. THE MCP_Server SHALL format departure information as a departure board listing with scheduled time, estimated time, platform, and destination
4. THE MCP_Server SHALL format airport status as a summary including status level, average delay, and the number of affected routes
5. THE MCP_Server SHALL format journey plans as a step-by-step itinerary with departure time, arrival time, duration, and any changes required

### Requirement 18: Tool Response Serialisation

**User Story:** As a developer integrating with the MCP server, I want tool responses to follow a consistent JSON schema, so that I can reliably parse responses across all tools.

#### Acceptance Criteria

1. THE MCP_Server SHALL return all tool responses as JSON objects containing a `success` boolean, a `data` field with the tool-specific result, and an optional `error` field
2. THE MCP_Server SHALL include a `metadata` object in every tool response containing `requestId`, `cached`, `timestamp`, and `toolName`
3. FOR ALL valid tool response objects, serialising to JSON then deserialising SHALL produce an equivalent object (round-trip property)
4. THE MCP_Server SHALL return consistent error response objects containing `success: false`, an `error` object with `code` and `message` fields, and the `metadata` object
