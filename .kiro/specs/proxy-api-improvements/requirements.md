# Requirements Document

## Introduction

The On Rails proxy API serves as the backend for the iOS and Android apps, providing endpoints for real-time train services and journey planning. This specification covers three improvement areas: (1) a new server-side nearby services endpoint that replaces the current client-side brute-force approach of making multiple API calls for nearby stations, (2) an investigation into whether the OJP Planner API from National Rail accepts postcodes as origin/destination parameters, and (3) extending the existing API key/header authentication enforcement from the planner proxy to the real-time API endpoints. Additionally, this specification covers the client-side (KMP SDK) changes required to consume the new nearby services endpoint and to include API key authentication headers on all proxy API calls.

Currently, the apps determine nearby services by obtaining the user's GPS location on-device, finding the nearest stations from a local dataset, and then querying the proxy API separately for services at each station. This is inefficient — it results in multiple network calls and places unnecessary logic on the client. The new nearby services endpoint accepts GPS coordinates and returns services from nearby stations in a single call, with distance to each station included.

The planner proxy already enforces API key authentication via headers, ensuring only authorised clients (the iOS and Android apps) can call it. The real-time API endpoints currently lack this enforcement, creating an inconsistent security posture that must be addressed.

## Glossary

- **Proxy_API**: The On Rails server-side API that acts as an intermediary between the iOS/Android apps and upstream train data APIs, providing endpoints for real-time services and journey planning
- **Nearby_Services_Endpoint**: A new Proxy_API endpoint that accepts GPS coordinates and returns real-time train services from stations near the user's location, with distance to each station included
- **Real_Time_API**: The existing Proxy_API endpoints that return live departure, arrival, delay, and cancellation data for individual stations
- **Planner_Proxy**: The existing Proxy_API endpoint that proxies journey planning requests to the OJP Planner API from National Rail, with API key authentication already enforced
- **OJP_Planner_API**: The National Rail journey planner API (Open Journey Planner) used by the Planner_Proxy to provide journey planning results
- **CRS_Code**: A three-letter Computer Reservation System code uniquely identifying a UK railway station (e.g., "EUS" for London Euston)
- **Station_Dataset**: The server-side dataset of UK railway stations containing names, CRS codes, and geographic coordinates (latitude/longitude) used for nearest station calculations
- **API_Key**: A secret key included in request headers by authorised clients (iOS and Android apps) to authenticate with the Proxy_API
- **Auth_Middleware**: The server-side middleware component that validates API key headers on incoming requests before routing to endpoint handlers
- **GPS_Coordinates**: A latitude/longitude pair representing the user's geographic location, sent by the app to the Nearby_Services_Endpoint
- **Postcode**: A UK postal code (e.g., "SW1A 1AA") that may be usable as an origin or destination in the OJP_Planner_API instead of a CRS_Code
- **KMP_SDK**: The Kotlin Multiplatform shared networking and data layer used by both the iOS and Android On Rails apps, containing HTTP client logic and API service classes
- **Nearby_Services_Client**: The KMP_SDK component responsible for calling the Nearby_Services_Endpoint and mapping the response into domain models for the app UI
- **HTTP_Client_Layer**: The shared HTTP client configuration in the KMP_SDK through which all Proxy_API requests are made, responsible for base URL, headers, and serialisation

## Requirements

### Requirement 1: Nearby Services Endpoint

**User Story:** As a commuter, I want to get train services from stations near me in a single API call, so that the app loads nearby services faster and with less battery and data usage.

#### Acceptance Criteria

1. THE Proxy_API SHALL expose a Nearby_Services_Endpoint that accepts an HTTP GET request with required query parameters `lat` (latitude) and `lng` (longitude) as GPS_Coordinates
2. THE Nearby_Services_Endpoint SHALL accept an optional `destination` query parameter containing a CRS_Code to filter services heading to that destination on direct routes
3. WHEN the Nearby_Services_Endpoint receives valid GPS_Coordinates, THE Nearby_Services_Endpoint SHALL identify the nearest stations from the Station_Dataset using geographic distance calculation
4. WHEN the Nearby_Services_Endpoint identifies nearby stations, THE Nearby_Services_Endpoint SHALL query the Real_Time_API for live services at each identified station and return the combined results in a single response
5. THE Nearby_Services_Endpoint SHALL return a JSON response containing an array of station objects, each including the station name, CRS_Code, distance from the provided GPS_Coordinates in miles, and an array of services at that station
6. THE Nearby_Services_Endpoint SHALL order stations in the response by distance from the provided GPS_Coordinates, nearest first
7. WHEN the `destination` parameter is provided, THE Nearby_Services_Endpoint SHALL filter the returned services to include only those with the specified destination CRS_Code on their direct calling points
8. WHEN the `destination` parameter is provided and no services at any nearby station have the specified destination on a direct route, THE Nearby_Services_Endpoint SHALL return an empty services array for each station (the planner API fallback for indirect routes is a future enhancement)
9. IF the `lat` or `lng` parameter is missing or not a valid numeric value, THEN THE Nearby_Services_Endpoint SHALL return HTTP 400 with a JSON error body describing the invalid parameter
10. IF the `destination` parameter is provided and is not a valid CRS_Code, THEN THE Nearby_Services_Endpoint SHALL return HTTP 400 with a JSON error body indicating the invalid destination code

### Requirement 2: Nearby Station Discovery

**User Story:** As a product owner, I want the server to determine which stations are near the user, so that the client does not need to bundle a station dataset or perform distance calculations locally for this feature.

#### Acceptance Criteria

1. THE Nearby_Services_Endpoint SHALL use the Station_Dataset containing all UK National Rail stations with their geographic coordinates to calculate distances from the provided GPS_Coordinates
2. THE Nearby_Services_Endpoint SHALL return stations within a default radius of 3 miles from the provided GPS_Coordinates
3. THE Nearby_Services_Endpoint SHALL return a maximum of 5 nearby stations, selecting the 5 closest when more than 5 stations fall within the radius
4. IF no stations are found within the default radius, THEN THE Nearby_Services_Endpoint SHALL return HTTP 200 with an empty stations array
5. THE Nearby_Services_Endpoint SHALL calculate distance using the Haversine formula to account for the curvature of the Earth

### Requirement 3: Nearby Services Response Format

**User Story:** As a mobile app developer, I want a well-structured response from the nearby services endpoint, so that I can render station and service information efficiently in the app.

#### Acceptance Criteria

1. THE Nearby_Services_Endpoint SHALL return each station object with fields: `stationName` (string), `crsCode` (string), `distanceMiles` (number, rounded to one decimal place), and `services` (array)
2. THE Nearby_Services_Endpoint SHALL return each service object within the `services` array with fields matching the existing Real_Time_API response format, including scheduled time, estimated time, platform, destination, origin, operator code, and service ID
3. WHEN a nearby station has no current services, THE Nearby_Services_Endpoint SHALL include the station in the response with an empty `services` array
4. THE Nearby_Services_Endpoint SHALL include a top-level `generatedAt` ISO 8601 timestamp in the response indicating when the data was assembled

### Requirement 4: OJP Planner API Postcode Support Investigation

**User Story:** As a product owner, I want to determine whether the OJP Planner API accepts UK postcodes as origin or destination parameters, so that I can decide whether to offer postcode-based journey planning to users.

> **Note:** This is a research/investigation requirement. The outcome is a documented finding, not a code deliverable. If postcodes are supported, a follow-up feature spec will define the implementation.

#### Acceptance Criteria

1. THE investigation SHALL test whether the OJP_Planner_API accepts a UK Postcode as the origin parameter in a journey planning request
2. THE investigation SHALL test whether the OJP_Planner_API accepts a UK Postcode as the destination parameter in a journey planning request
3. THE investigation SHALL test at least 3 different Postcode formats (e.g., "SW1A 1AA", "SW1A1AA", "B1 1BB") to determine whether the OJP_Planner_API requires a specific format
4. THE investigation SHALL document the OJP_Planner_API response for each test case, including whether the request succeeded, the HTTP status code, and any error messages returned
5. THE investigation SHALL produce a written summary documenting: whether postcodes are supported, which parameter positions accept postcodes (origin, destination, or both), any format requirements, and a recommendation on whether to proceed with a postcode-based journey planning feature
6. IF the OJP_Planner_API does not accept postcodes, THEN THE investigation SHALL document any alternative approaches (e.g., geocoding a postcode to coordinates and finding the nearest station CRS_Code)

### Requirement 5: API Key Authentication for Real-Time Endpoints

**User Story:** As a product owner, I want all proxy API endpoints protected by API key authentication, so that only the authorised iOS and Android apps can access train data and the API is not open to unauthorised consumers.

#### Acceptance Criteria

1. THE Auth_Middleware SHALL validate the presence of an API_Key in the request headers for all Real_Time_API endpoints, using the same header name and validation logic already implemented for the Planner_Proxy
2. WHEN a request to a Real_Time_API endpoint includes a valid API_Key in the header, THE Auth_Middleware SHALL allow the request to proceed to the endpoint handler
3. WHEN a request to a Real_Time_API endpoint is missing the API_Key header, THE Auth_Middleware SHALL return HTTP 401 with a JSON error body containing a message indicating authentication is required
4. WHEN a request to a Real_Time_API endpoint includes an invalid API_Key, THE Auth_Middleware SHALL return HTTP 403 with a JSON error body containing a message indicating the key is not authorised
5. THE Auth_Middleware SHALL apply the same API_Key validation to the new Nearby_Services_Endpoint
6. THE Auth_Middleware SHALL use the same API_Key value and header name as the existing Planner_Proxy authentication, so that the iOS and Android apps use a single key for all Proxy_API endpoints

### Requirement 6: Auth Middleware Consistency

**User Story:** As a developer, I want a single shared authentication middleware applied to all proxy endpoints, so that auth logic is maintained in one place and cannot drift between endpoints.

#### Acceptance Criteria

1. THE Proxy_API SHALL implement the Auth_Middleware as a single shared component that is applied to all endpoints (Real_Time_API, Planner_Proxy, and Nearby_Services_Endpoint) rather than duplicating validation logic per endpoint
2. WHEN a new endpoint is added to the Proxy_API, THE Auth_Middleware SHALL be applied to the new endpoint by default without requiring additional authentication code in the endpoint handler
3. THE Auth_Middleware SHALL log failed authentication attempts (missing key, invalid key) with the request path and timestamp, without logging the submitted key value
4. IF the Auth_Middleware encounters an internal error during key validation, THEN THE Auth_Middleware SHALL return HTTP 500 with a generic error message and log the internal error details server-side


### Requirement 7: Client Nearby Services Integration

**User Story:** As a commuter using the iOS or Android app, I want the app to fetch nearby station services in a single network call via the new server endpoint, so that the app loads faster and uses less data than the current approach of making multiple individual station API calls.

#### Acceptance Criteria

1. THE KMP_SDK SHALL replace the existing client-side logic that finds nearest stations from a local dataset and makes multiple individual Real_Time_API calls with a single call to the Nearby_Services_Endpoint
2. WHEN the user requests nearby services, THE Nearby_Services_Client SHALL send the user's GPS_Coordinates as `lat` and `lng` query parameters to the Nearby_Services_Endpoint
3. WHEN the user has a destination station selected, THE Nearby_Services_Client SHALL include the destination CRS_Code as the `destination` query parameter in the request to the Nearby_Services_Endpoint
4. WHEN the Nearby_Services_Endpoint returns a successful response, THE Nearby_Services_Client SHALL map the JSON response into domain model objects matching the existing app UI data structures for station and service display
5. IF the Nearby_Services_Endpoint returns an HTTP error status, THEN THE Nearby_Services_Client SHALL propagate a typed error to the UI layer with the error message from the response body
6. THE Nearby_Services_Client SHALL reside in the KMP_SDK shared layer so that both the iOS and Android apps use the same implementation without platform-specific networking code for this feature

### Requirement 8: Client API Key Authentication for All Proxy Endpoints

**User Story:** As a product owner, I want the iOS and Android apps to include the API key in request headers for all proxy API calls, so that the apps remain authorised when the server enforces authentication on real-time endpoints.

#### Acceptance Criteria

1. THE HTTP_Client_Layer SHALL include the API_Key as a default header on all outgoing requests to the Proxy_API, using the same header name already used for Planner_Proxy requests
2. THE HTTP_Client_Layer SHALL apply the API_Key header in a single shared configuration point so that all Proxy_API requests (Real_Time_API, Planner_Proxy, and Nearby_Services_Endpoint) automatically include the header without per-endpoint code
3. WHEN the API_Key header is already included on Planner_Proxy requests by endpoint-specific code, THE KMP_SDK SHALL remove the endpoint-specific header logic and rely on the shared HTTP_Client_Layer default header instead
4. THE HTTP_Client_Layer SHALL read the API_Key value from the existing app configuration or build-time secrets mechanism, not from a hardcoded string in source code

### Requirement 9: Client and Server Deployment Coordination

**User Story:** As a product owner, I want the client app update and server-side auth enforcement to be coordinated, so that existing app users are not locked out of the API when authentication is enabled on real-time endpoints.

#### Acceptance Criteria

1. THE Proxy_API SHALL support a grace period during which the Auth_Middleware logs requests missing a valid API_Key on Real_Time_API endpoints but allows the requests to proceed, rather than returning HTTP 401 or 403
2. WHEN the grace period is active, THE Auth_Middleware SHALL log each unauthenticated request to Real_Time_API endpoints with the request path and timestamp so that the proportion of unauthenticated traffic can be monitored
3. THE grace period SHALL remain active until the app versions containing the HTTP_Client_Layer API_Key header changes (Requirement 8) have been released on both the iOS App Store and Google Play Store and a sufficient adoption window has passed
4. WHEN the grace period ends, THE Auth_Middleware SHALL enforce full authentication on Real_Time_API endpoints as specified in Requirement 5, returning HTTP 401 or 403 for unauthenticated or unauthorised requests
