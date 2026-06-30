# Design Document: Proxy API Improvements

## Overview

This design covers three server-side improvements to the On Rails proxy API and the corresponding client-side (KMP SDK) changes:

1. **Nearby Services Endpoint** — A new Azure Function HTTP trigger that accepts GPS coordinates and returns real-time train services from nearby stations in a single response, replacing the current client-side approach of multiple individual API calls.
2. **OJP Planner API Postcode Investigation** — A structured investigation to determine whether the National Rail OJP Planner API accepts UK postcodes as origin/destination parameters.
3. **Auth Middleware** — A shared authentication middleware applied to all proxy API endpoints (real-time, planner, and nearby services), with a grace period mechanism for safe rollout.
4. **Client KMP SDK Changes** — A new `NearbyServicesClient` in the shared KMP layer and centralised API key header injection in the HTTP client layer.

The existing codebase is an Azure Functions v4 project (TypeScript/Node.js) using `@azure/functions`, `axios` for HTTP, and `fast-check` for property-based testing. Currently, only timer-triggered functions exist (`timerTrigger`, `airportStatusTrigger`). This design introduces the project's first HTTP-triggered Azure Functions.

## Architecture

The proxy API runs as an Azure Functions app. The new HTTP endpoints are registered via `app.http()` alongside the existing `app.timer()` registrations.

```mermaid
graph TD
    subgraph "Azure Functions App"
        MW[Auth Middleware]
        NS[Nearby Services Endpoint<br/>GET /api/nearby]
        RT[Real-Time API Endpoints<br/>GET /api/delays/:origin/to/:dest/:rows]
        PP[Planner Proxy<br/>GET /api/planner]
        TT[Timer Triggers<br/>timerTrigger, airportStatusTrigger]
    end

    subgraph "Data Sources"
        SD[Station Dataset<br/>stations.json]
        ORA[OnRails Upstream API]
        OJP[OJP Planner API]
    end

    subgraph "KMP SDK (iOS & Android)"
        HC[HTTP Client Layer<br/>API Key Header]
        NSC[Nearby Services Client]
        RTC[Real-Time Client]
        PC[Planner Client]
    end

    HC -->|API Key header| MW
    NSC --> HC
    RTC --> HC
    PC --> HC

    MW --> NS
    MW --> RT
    MW --> PP

    NS --> SD
    NS --> ORA
    RT --> ORA
    PP --> OJP
```

### Request Flow — Nearby Services

```mermaid
sequenceDiagram
    participant App as iOS/Android App
    participant HC as HTTP Client Layer
    participant MW as Auth Middleware
    participant NS as Nearby Services Handler
    participant SD as Station Dataset
    participant API as OnRails Upstream API

    App->>HC: getNearbyServices(lat, lng, destination?)
    HC->>MW: GET /api/nearby?lat=X&lng=Y&destination=Z<br/>Header: x-api-key
    MW->>MW: Validate API key
    MW->>NS: Forward request
    NS->>SD: Find stations within 3 miles (Haversine)
    SD-->>NS: Up to 5 nearest stations
    loop For each nearby station
        NS->>API: GET /delays/{crs}/...
        API-->>NS: Services data
    end
    NS->>NS: Filter by destination (if provided)
    NS-->>App: JSON { generatedAt, stations: [...] }
```

## Components and Interfaces

### Server-Side Components

#### 1. Auth Middleware (`src/middleware/authMiddleware.ts`)

A single shared middleware function applied to all HTTP-triggered endpoints. Uses Azure Functions v4 middleware pattern.

```typescript
interface AuthMiddlewareConfig {
  /** The expected API key value (from environment) */
  apiKey: string
  /** Header name to read the key from */
  headerName: string
  /** Whether grace period is active (log-only mode for real-time endpoints) */
  gracePeriodActive: boolean
  /** Paths that are in grace period (real-time endpoints only) */
  gracePeriodPaths: string[]
}
```

- Reads `x-api-key` header from incoming requests
- Returns 401 if header missing, 403 if key invalid
- During grace period: logs unauthenticated requests to real-time endpoints but allows them through
- Logs failed attempts with request path and timestamp (never logs the submitted key value)
- Returns 500 with generic message on internal validation errors

#### 2. Station Dataset Service (`src/services/StationDatasetService.ts`)

Loads and queries the UK station dataset.

```typescript
interface Station {
  stationName: string
  crsCode: string
  latitude: number
  longitude: number
}

interface NearbyStation {
  stationName: string
  crsCode: string
  distanceMiles: number
}

interface IStationDatasetService {
  /** Find stations within radius, sorted by distance, capped at maxResults */
  findNearbyStations(
    lat: number,
    lng: number,
    radiusMiles?: number,  // default 3
    maxResults?: number     // default 5
  ): NearbyStation[]
}
```

- Loads station data from a bundled JSON file (`src/data/stations.json`) at startup
- Uses Haversine formula for distance calculation
- Returns stations sorted by distance ascending, capped at 5

#### 3. Haversine Distance Utility (`src/utils/haversine.ts`)

Pure function for geographic distance calculation.

```typescript
/**
 * Calculate distance between two GPS coordinates in miles.
 * Uses the Haversine formula to account for Earth's curvature.
 */
function haversineDistanceMiles(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number
```

#### 4. Nearby Services Handler (`src/nearbyServicesTrigger.ts`)

Azure Function HTTP trigger registered at `GET /api/nearby`.

```typescript
// Query parameters
interface NearbyServicesQuery {
  lat: string   // required, numeric
  lng: string   // required, numeric
  destination?: string  // optional, valid CRS code
}

// Response format
interface NearbyServicesResponse {
  generatedAt: string  // ISO 8601
  stations: NearbyStationResponse[]
}

interface NearbyStationResponse {
  stationName: string
  crsCode: string
  distanceMiles: number  // rounded to 1 decimal place
  services: ServiceResponse[]
}

interface ServiceResponse {
  // Matches existing Real-Time API response fields
  serviceId: string
  scheduledTime: string
  estimatedTime: string
  platform?: string
  destination: string
  origin: string
  operatorCode: string
  isCancelled: boolean
}
```

- Validates `lat`/`lng` as required numeric parameters (400 on invalid)
- Validates optional `destination` as 3-letter uppercase alpha CRS code (400 on invalid)
- Calls `StationDatasetService.findNearbyStations()` for nearest stations
- Calls upstream OnRails API for services at each station (parallel requests via `Promise.all`)
- Filters services by destination calling points when `destination` param provided
- Returns stations ordered by distance, nearest first

#### 5. CRS Code Validator (`src/utils/crsValidator.ts`)

```typescript
/** Returns true if the string is a valid 3-letter uppercase CRS code */
function isValidCrsCode(code: string): boolean
```

### Client-Side Components (KMP SDK)

#### 6. Nearby Services Client

New KMP shared module that calls the Nearby Services Endpoint and maps the response to existing domain models.

#### 7. HTTP Client Layer — Centralised API Key Header

The existing per-endpoint API key header logic on the Planner client is removed. Instead, the shared HTTP client configuration adds `x-api-key` as a default header on all outgoing proxy API requests. The key value is read from build-time secrets / app configuration.

### OJP Planner API Postcode Investigation

This is a research deliverable, not a code component. The investigation will:

1. Make test requests to the OJP Planner API with postcodes in origin and destination positions
2. Test at least 3 postcode formats: `"SW1A 1AA"`, `"SW1A1AA"`, `"B1 1BB"`
3. Document HTTP status codes, response bodies, and error messages
4. Produce a written summary with a recommendation

The findings will be documented in `docs/ojp-postcode-investigation.md`.

## Data Models

### Station Dataset (`src/data/stations.json`)

A JSON array of UK National Rail stations. Source: publicly available National Rail station data.

```json
[
  {
    "stationName": "London Waterloo",
    "crsCode": "WAT",
    "latitude": 51.5031,
    "longitude": -0.1132
  }
]
```

The dataset is bundled with the Azure Functions deployment. It is static and updated manually when station data changes.

### Nearby Services Response Model

```typescript
interface NearbyServicesResponse {
  generatedAt: string  // ISO 8601 timestamp
  stations: Array<{
    stationName: string
    crsCode: string
    distanceMiles: number  // rounded to 1 decimal place
    services: Array<{
      serviceId: string
      scheduledTime: string
      estimatedTime: string
      platform?: string
      destination: string
      origin: string
      operatorCode: string
      isCancelled: boolean
    }>
  }>
}
```

### Auth Middleware Configuration

New environment variables:

| Variable | Description | Example |
|---|---|---|
| `PROXY_API_KEY` | The shared API key for all endpoints | `(secret)` |
| `AUTH_GRACE_PERIOD` | Whether grace period is active | `"true"` / `"false"` |

These are added to `local.settings.json` and Azure Function App Settings.

### Updated Configuration Model

The existing `Configuration` interface gains a new section:

```typescript
interface Configuration {
  // ... existing fields ...
  
  /** Proxy API authentication */
  auth: {
    /** API key for client authentication */
    apiKey: string
    /** Header name for the API key */
    headerName: string  // default: "x-api-key"
    /** Whether grace period is active for real-time endpoints */
    gracePeriodActive: boolean
  }
}
```

