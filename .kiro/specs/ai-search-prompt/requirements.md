# Requirements Document

## Introduction

The AI Search Prompt is a natural language search feature for the On Rails iOS and Android native apps. Users type free-form queries about train services (e.g., "Departures from Euston", "Delays at Gatwick Airport") and the app sends the query to a thin server-side proxy (Azure Function) called the AI Search Proxy. The proxy forwards the query to an LLM API (e.g., GPT-4o-mini or Claude Haiku) along with function/tool definitions for three train APIs (departures/arrivals, planner, delays and cancellations). The LLM classifies intent and extracts parameters via its function calling capability. The departures/arrivals API operates on a single station only with a type parameter (departures or arrivals) — any query specifying both an origin and a destination (e.g., "Next train from Euston to Glasgow") is always routed to the planner API. The delays API also covers cancellations. The proxy executes the function call the LLM returns against the appropriate train API and sends the result back to the app. The interaction model is single query → single response with no multi-turn conversation or server-side state. If a query is ambiguous (e.g., multiple stations match), the response includes disambiguation options the user can tap to fire a new single query. The feature is available to subscribed users (existing £1.50/month journey planner subscription) with a limited free tier for non-subscribers. Nearest station resolution and location permissions are handled by the existing OnRails KMP SDK.

## Glossary

- **Search_Prompt**: The native UI component (text field and results area) where users type natural language train queries
- **Query_Processor**: The client-side module that prepares a user query for submission to the AI_Search_Proxy, attaching location context and subscription credentials. Uses the OnRails_SDK to obtain the nearest station from device GPS
- **AI_Search_Proxy**: A thin Azure Function that receives a natural language query with location context, calls an LLM API with function/tool definitions for three train APIs (departures/arrivals, planner, delays and cancellations), executes the function call the LLM returns against the appropriate API, and returns the result to the app. The departures/arrivals API is single-station only with a type parameter; any query with both an origin and destination is routed to the planner. Maintains no server-side state between requests
- **LLM_API**: An external large language model API (e.g., GPT-4o-mini or Claude Haiku) called by the AI_Search_Proxy with function/tool definitions to classify intent and extract parameters from natural language queries
- **Function_Definition**: A structured schema describing a train API operation (departures/arrivals, planner, or delays and cancellations) provided to the LLM_API so it can select and parameterise the correct API call via function calling
- **Intent**: The classified purpose of a query — one of departures, arrivals, journey_plan, or delays_and_cancellations — determined by the LLM_API via function calling
- **OnRails_SDK**: The existing Kotlin Multiplatform SDK integrated into the iOS and Android apps that provides nearest station resolution from GPS coordinates and handles device location permission flows. This is pre-existing capability and not built as part of this feature
- **Station_Dataset**: A bundled dataset of UK railway stations with names, CRS codes, aliases, and geographic coordinates used for local station autocomplete in the app
- **CRS_Code**: A three-letter Computer Reservation System code uniquely identifying a UK railway station
- **Location_Context**: A JSON object containing the user's nearest station CRS code (obtained via the OnRails_SDK), attached to AI_Search_Proxy requests
- **Query_Suggestion**: A pre-defined example query displayed to users to illustrate supported search patterns
- **Search_History**: A locally persisted list of the user's recent queries for quick re-use
- **Disambiguation_Response**: A response from the AI_Search_Proxy containing candidate station matches when a station name in the query is ambiguous, presented as tappable options that each fire a new single query
- **Subscription_Gate**: The enforcement mechanism within the AI_Search_Proxy that validates whether a user has an active journey planner subscription or remaining free-tier queries before processing a request
- **Free_Tier**: A limited allowance of AI search queries per day (3–5) available to non-subscribed users, enforced by the AI_Search_Proxy
- **KMP_Query_Pre_Processor**: A future-phase Kotlin Multiplatform module within the OnRails_SDK that performs local rule-based pattern matching on common query types (departures, arrivals, delays at a single station) and resolves station names to CRS codes using the local Station_Dataset, allowing confident matches to bypass the LLM_API call entirely
- **Pre_Parsed_Request**: A structured request format sent from the app to the AI_Search_Proxy containing a resolved intent, station CRS_Code, and parameters, indicating the query has already been parsed on-device and does not require LLM processing
- **Feature_Flag**: A configuration toggle in the KMP shared layer that controls whether the AI search experience (Search_Prompt, "or" divider, and related UI) is visible and functional. Supports per-environment, per-user, and per-device evaluation with remote configuration and a local fallback of disabled

## Requirements

### Requirement 1: Search Prompt UI

**User Story:** As a commuter, I want a simple search bar in the app, so that I can quickly type questions about train services in plain English and see results in one place without losing access to the existing station search.

#### Acceptance Criteria

1. THE Search_Prompt SHALL be placed on the Search tab (one of four bottom tabs: Dashboard, Nearby, Search, Planner), positioned above the existing From/To station text fields, with a visual "or" divider separating the AI search area from the station fields
2. THE Search_Prompt SHALL coexist with the existing station search fields — the existing flow (From/To text fields, station search select screen with search all, nearby, favourites, and history buttons) SHALL remain fully functional and unmodified
3. THE Search_Prompt SHALL display a text input field with placeholder text showing an example query (e.g., "Try 'Departures from Euston'")
4. WHEN the user taps the Search_Prompt text field, THE Search_Prompt SHALL expand to show the text input with a keyboard, recent Search_History entries, and Query_Suggestions
5. WHEN the user submits a query by tapping the search button or pressing return, THE Search_Prompt SHALL send the query to the Query_Processor for submission
6. WHILE the AI_Search_Proxy request is in progress, THE Search_Prompt SHALL display a loading indicator and disable the submit action
7. WHEN the AI_Search_Proxy returns a successful response, THE Search_Prompt SHALL display the formatted result inline on the Search tab below the AI search field, replacing and pushing down the station fields while results are visible
8. IF the AI_Search_Proxy returns an error response, THEN THE Search_Prompt SHALL display a user-friendly error message describing the issue and suggest the user rephrase the query
9. THE Search_Prompt SHALL present a single query input and results area without any chat interface, message bubbles, or conversation thread
10. WHEN AI search results are displayed, THE Search_Prompt SHALL show a clear (✕) button in the search field that, when tapped, clears the query text and results and restores the default Search tab layout with the AI search field and station fields both visible

### Requirement 2: Query Submission to AI Search Proxy

**User Story:** As a commuter, I want my search query sent to the server with my location context, so that I receive accurate train information relevant to where I am.

#### Acceptance Criteria

1. WHEN the user submits a query, THE Query_Processor SHALL send an HTTP POST request to the AI_Search_Proxy with a JSON body containing the `query` string and the user's subscription token in the Authorization header
2. WHEN device location is available via the OnRails_SDK, THE Query_Processor SHALL include a Location_Context object in the request body containing the nearest station CRS_Code as resolved by the OnRails_SDK
3. WHEN device location is unavailable or denied (as reported by the OnRails_SDK), THE Query_Processor SHALL send the request without Location_Context
4. WHEN the user taps a Disambiguation_Response option, THE Query_Processor SHALL submit a new query with the selected station name substituted into the original query text
5. IF the AI_Search_Proxy returns HTTP 401, THEN THE Query_Processor SHALL prompt the user to re-authenticate or display a session-expired message
6. IF the AI_Search_Proxy returns HTTP 429, THEN THE Query_Processor SHALL display a message indicating the user has reached the query limit and show upgrade options for non-subscribers or a retry interval for subscribers
7. IF the AI_Search_Proxy request times out after 15 seconds, THEN THE Query_Processor SHALL cancel the request and display a timeout error message to the user

### Requirement 3: AI Search Proxy

**User Story:** As a commuter, I want the server to understand my natural language train queries and return structured results, so that I get accurate information without needing to fill in forms or know station codes.

#### Acceptance Criteria

1. THE AI_Search_Proxy SHALL be implemented as an Azure Function that accepts HTTP POST requests with a JSON body containing a `query` string and an optional `location_context` object
2. WHEN a query is received, THE AI_Search_Proxy SHALL call the LLM_API with the query text, the location_context (if provided), and the three Function_Definitions for departures/arrivals, planner, and delays and cancellations
3. WHEN the LLM_API returns a function call, THE AI_Search_Proxy SHALL execute the specified function call against the corresponding train API with the parameters the LLM extracted
4. WHEN the train API returns a response, THE AI_Search_Proxy SHALL return the result to the app in a structured JSON format containing a `result_type` field (departures, arrivals, journey_plan, delays_and_cancellations, disambiguation, or error) and a `data` array
5. THE AI_Search_Proxy SHALL maintain no server-side session state between requests — each request is independent
6. WHEN a Location_Context is provided and the query references a relative origin (e.g., "from here", "nearest station", or omits an origin), THE AI_Search_Proxy SHALL include the nearest station CRS_Code from the Location_Context in the LLM_API prompt so the LLM can use it as the origin parameter
7. IF the LLM_API does not return a function call (e.g., the query is not train-related or is too vague), THEN THE AI_Search_Proxy SHALL return a structured response asking the user to rephrase the query with a specific example
8. IF an upstream train API (departures/arrivals, planner, or delays and cancellations) returns an error, THEN THE AI_Search_Proxy SHALL return a structured error response with a user-friendly message indicating the specific service is temporarily unavailable
9. THE AI_Search_Proxy SHALL enforce a maximum LLM_API response timeout of 10 seconds and return a timeout error to the app if exceeded

### Requirement 4: LLM Function Definitions

**User Story:** As a product owner, I want the LLM to understand the three train APIs via structured function definitions, so that it can accurately classify intent and extract parameters from natural language queries.

#### Acceptance Criteria

1. THE AI_Search_Proxy SHALL provide a Function_Definition for the departures and arrivals API that accepts parameters: station CRS_Code (required), type (required, one of "departures" or "arrivals"), and requested time (optional, defaults to now). This function retrieves services departing from or arriving at a single station and does not accept a destination or origin filter parameter
2. THE AI_Search_Proxy SHALL provide a Function_Definition for the planner API that accepts parameters: origin CRS_Code (required), destination CRS_Code (required), requested date (optional, defaults to today), and requested time (optional, defaults to now). The planner function is used for any query involving both an origin and a destination station
3. THE AI_Search_Proxy SHALL provide a Function_Definition for the delays and cancellations API that accepts parameters: station CRS_Code (required) and destination CRS_Code (optional). The delays function retrieves current delays and cancellations affecting services at a station
4. THE AI_Search_Proxy SHALL include descriptive parameter descriptions in each Function_Definition so the LLM_API can correctly map natural language terms to CRS codes and time expressions
5. THE Function_Definitions SHALL instruct the LLM_API that any query specifying both an origin and a destination station (e.g., "Next train from Euston to Glasgow") must use the planner function, because the departures and arrivals API operates on a single station only and cannot filter by destination or origin
6. WHEN the LLM_API returns a function call with parameters, THE AI_Search_Proxy SHALL validate that all required parameters are present and are valid CRS codes before executing the API call
7. IF the LLM_API returns a function call with an invalid or missing required parameter, THEN THE AI_Search_Proxy SHALL return an error response to the app without calling the train API

### Requirement 5: Disambiguation Handling

**User Story:** As a commuter, I want to be shown options when my query matches multiple stations, so that I can pick the right one without retyping my search.

#### Acceptance Criteria

1. WHEN the LLM_API returns a function call containing an ambiguous station name that maps to multiple CRS codes, THE AI_Search_Proxy SHALL return a Disambiguation_Response containing up to 5 candidate station names and their CRS codes
2. THE Disambiguation_Response SHALL indicate which parameter is ambiguous (origin or destination) and include the original query text so the app can construct a follow-up query
3. WHEN the user taps a disambiguation option, THE Search_Prompt SHALL display the selected station name in the search field and automatically submit a new query with the resolved station name
4. THE Disambiguation_Response SHALL be presented as tappable list items in the results area, not as a chat message or dialog

### Requirement 6: Station Dataset for Local Autocomplete

**User Story:** As a commuter, I want station name suggestions as I type, so that I can quickly find the correct station without knowing exact names or codes.

#### Acceptance Criteria

1. THE Station_Dataset SHALL be bundled with the app binary and contain all UK National Rail stations with name, CRS_Code, and common aliases
2. WHEN the user types in the Search_Prompt, THE Search_Prompt SHALL display autocomplete suggestions from the Station_Dataset matching the typed text by station name, alias, or CRS_Code
3. WHEN the user selects an autocomplete suggestion, THE Search_Prompt SHALL insert the station name into the query text at the cursor position
4. WHEN a new version of the Station_Dataset is available from the server, THE app SHALL download and replace the bundled dataset on next app launch without requiring an app update
5. IF the Station_Dataset download fails, THEN THE app SHALL continue using the previously bundled or cached dataset

### Requirement 7: Query Suggestions and Examples

**User Story:** As a new user, I want to see example queries, so that I understand what kinds of questions the search feature can answer.

#### Acceptance Criteria

1. WHEN the user focuses the Search_Prompt without typing, THE Search_Prompt SHALL display a list of Query_Suggestions covering each supported intent (departures, arrivals, journey planning, and delays and cancellations)
2. THE Search_Prompt SHALL display at least one Query_Suggestion per intent category: one for departures (e.g., "Departures from Euston"), one for arrivals (e.g., "Arrivals at Paddington"), one for journey planning (e.g., "Next train from Euston to Glasgow"), and one for delays and cancellations (e.g., "Delays and cancellations at Gatwick Airport")
3. WHEN the user taps a Query_Suggestion, THE Search_Prompt SHALL populate the text field with the suggestion text and submit the query automatically
4. WHERE the user's nearest station is known via the OnRails_SDK, THE Search_Prompt SHALL personalise Query_Suggestions to include the user's nearest station name (e.g., "Next train from [nearest station] to London")

### Requirement 8: Search History

**User Story:** As a regular commuter, I want to see my recent searches, so that I can quickly repeat common queries without retyping them.

#### Acceptance Criteria

1. WHEN the user submits a query that returns a successful response, THE Search_Prompt SHALL save the query text to the Search_History on the device
2. THE Search_History SHALL store up to 20 recent queries, removing the oldest entry when the limit is exceeded
3. WHEN the user focuses the Search_Prompt, THE Search_Prompt SHALL display Search_History entries above Query_Suggestions, ordered by most recent first
4. WHEN the user taps a Search_History entry, THE Search_Prompt SHALL populate the text field with the history entry text and submit the query automatically
5. THE Search_Prompt SHALL provide a mechanism for the user to clear all Search_History entries or remove individual entries

### Requirement 9: Results Display

**User Story:** As a commuter, I want search results displayed clearly inline on the Search tab, so that I can quickly find the train information I need without navigating away.

#### Acceptance Criteria

1. THE Search_Prompt SHALL display all AI search results inline on the Search tab below the AI search field, replacing and pushing down the station fields while visible — AI results SHALL NOT navigate to the existing live services screen used by the traditional From/To search flow
2. WHEN the AI_Search_Proxy returns a departures result, THE Search_Prompt SHALL display the departures as a list showing scheduled time, estimated time, platform number, and destination for each service
3. WHEN the AI_Search_Proxy returns an arrivals result, THE Search_Prompt SHALL display the arrivals as a list showing scheduled time, estimated time, origin station, and platform number for each arriving service
4. WHEN the AI_Search_Proxy returns a journey plan result, THE Search_Prompt SHALL display journey options as cards showing departure time, arrival time, duration, number of changes, and a summary of calling points
5. WHEN the AI_Search_Proxy returns a delays and cancellations result, THE Search_Prompt SHALL display delayed and cancelled services as a list showing the service description, scheduled time, estimated time (or cancellation status), and delay or cancellation reason where available
6. THE Search_Prompt SHALL adapt the inline results layout based on the result_type: list format for departures, arrivals, and delays and cancellations; card format for journey plans
7. WHEN the user taps a specific result item (e.g., a journey option or a departure), THE Search_Prompt SHALL navigate to a detail screen for that item
8. WHEN the AI_Search_Proxy returns a text-only message (e.g., "No delays or cancellations found"), THE Search_Prompt SHALL display the text in the results area
9. WHEN results are displayed, THE Search_Prompt SHALL include a timestamp indicating when the data was retrieved
10. WHEN results are displayed, THE Search_Prompt SHALL provide a refresh button that re-submits the same query to get updated data

### Requirement 10: Subscription and Free Tier Enforcement

**User Story:** As a product owner, I want AI search gated behind the existing subscription with a limited free tier, so that the feature generates revenue while letting non-subscribers try it.

#### Acceptance Criteria

1. WHEN a request is received, THE AI_Search_Proxy SHALL validate the user's subscription status from the Authorization token before processing the query
2. WHILE the user has an active journey planner subscription, THE AI_Search_Proxy SHALL process all queries without a daily limit
3. WHILE the user does not have an active subscription, THE AI_Search_Proxy SHALL allow up to 5 free queries per calendar day per user
4. WHEN a non-subscribed user exceeds the daily free query limit, THE AI_Search_Proxy SHALL return HTTP 429 with a JSON body containing a message indicating the limit is reached and a prompt to subscribe
5. WHEN the app receives a subscription-limit HTTP 429 response, THE Search_Prompt SHALL display the limit message and a button or link to the subscription purchase flow
6. THE AI_Search_Proxy SHALL track free-tier usage by user identifier without storing query content or personal data

### Requirement 11: Offline and Connectivity Handling

**User Story:** As a commuter, I want the app to handle poor connectivity gracefully, so that I am not left with a blank screen when underground or in a signal dead zone.

#### Acceptance Criteria

1. WHEN the device has no network connectivity and the user submits a query, THE Query_Processor SHALL display a message indicating that an internet connection is required for live train data
2. WHEN the device loses connectivity while a request is in progress, THE Query_Processor SHALL cancel the request after the 15-second timeout and display a connectivity error message
3. WHEN the device regains connectivity after a failed query, THE Search_Prompt SHALL offer to retry the last failed query automatically
4. WHILE the device is offline, THE Search_Prompt SHALL still allow the user to browse Search_History entries and use Station_Dataset autocomplete

### Requirement 12: Accessibility

**User Story:** As a user with accessibility needs, I want the search feature to work with assistive technologies, so that I can search for train information regardless of ability.

#### Acceptance Criteria

1. THE Search_Prompt SHALL support VoiceOver on iOS and TalkBack on Android, with all interactive elements labelled with descriptive accessibility labels
2. THE Search_Prompt SHALL support Dynamic Type on iOS and font scaling on Android, adjusting layout to accommodate larger text sizes without truncation of critical information
3. WHEN search results are displayed, THE Search_Prompt SHALL announce the result summary to screen reader users via an accessibility announcement
4. THE Search_Prompt SHALL maintain a minimum touch target size of 44x44 points on iOS and 48x48 dp on Android for all interactive elements
5. THE Search_Prompt SHALL ensure all text meets WCAG 2.1 AA contrast ratio requirements (minimum 4.5:1 for normal text, 3:1 for large text)
6. WHEN a Disambiguation_Response is displayed, THE Search_Prompt SHALL announce the number of options and allow screen reader users to navigate and select options using standard gestures

### Requirement 13: Feature Flag for AI Search

**User Story:** As a product owner, I want the AI search feature behind a feature flag, so that the team can test it in development and staging environments while keeping it hidden in production until it is ready for launch.

#### Acceptance Criteria

1. THE OnRails_SDK SHALL include a Feature_Flag module in the KMP shared layer that controls the visibility and availability of the AI search experience on both iOS and Android
2. WHEN the Feature_Flag for AI search is disabled, THE Search tab SHALL display only the existing From/To station search fields with no Search_Prompt, no "or" divider, and no AI search-related UI elements — matching the current production layout exactly
3. WHEN the Feature_Flag for AI search is enabled, THE Search tab SHALL display the full AI search experience including the Search_Prompt, the "or" divider, Query_Suggestions, Search_History, and inline results as specified in Requirements 1 through 12
4. THE Feature_Flag SHALL be configurable per environment (development, staging, production) so that the AI search feature can be enabled in development and staging while remaining disabled in production
5. THE Feature_Flag SHALL support per-user or per-device override so that specific test accounts or devices can access the AI search feature in production for beta testing purposes
6. THE Feature_Flag SHALL read its value from a remote configuration source (e.g., Firebase Remote Config or a server-side configuration endpoint) so that the flag can be toggled without requiring an app release
7. IF the remote configuration source is unavailable or returns an error, THEN THE Feature_Flag SHALL default to disabled, hiding the AI search experience
8. WHEN the remote configuration source provides an updated flag value, THE Feature_Flag module SHALL apply the new value on the next app launch or foreground event without requiring an app restart
9. THE Feature_Flag module SHALL evaluate flag values in the following priority order: per-user or per-device override (highest), environment-level setting, remote default, local fallback of disabled (lowest)

### Requirement 14: KMP Query Pre-Processor (Future Phase — Not Part of Initial Implementation)

**User Story:** As a product owner, I want a local on-device query pre-processor in the OnRails KMP SDK that handles common, predictable query patterns without calling the LLM, so that latency and LLM costs are reduced as the user base scales beyond 5,000 users.

> **Note:** This requirement describes a future optimisation phase (Phase 3 in the scalability roadmap). The initial implementation (Phase 1, up to ~5,000 users) uses the LLM-only path via the AI_Search_Proxy for all queries. This requirement should be implemented only when usage patterns and cost data justify the investment.

#### Acceptance Criteria

1. WHERE the KMP_Query_Pre_Processor is enabled, THE OnRails_SDK SHALL include a KMP_Query_Pre_Processor module that performs rule-based pattern matching on the user's query text before sending the query to the AI_Search_Proxy
2. WHERE the KMP_Query_Pre_Processor is enabled, THE KMP_Query_Pre_Processor SHALL recognise common single-station query patterns including "departures from [station]", "arrivals at [station]", and "delays at [station]" (and common natural language variations of these patterns)
3. WHERE the KMP_Query_Pre_Processor is enabled, THE KMP_Query_Pre_Processor SHALL extract station names from matched query patterns and resolve them to CRS codes using the local Station_Dataset already bundled in the OnRails_SDK
4. WHERE the KMP_Query_Pre_Processor is enabled, WHEN the KMP_Query_Pre_Processor matches a query pattern and resolves the station to a single CRS_Code with high confidence, THE Query_Processor SHALL send a pre-parsed structured request to the AI_Search_Proxy containing the resolved intent, CRS_Code, and parameters — bypassing the LLM_API call
5. WHERE the KMP_Query_Pre_Processor is enabled, WHEN the KMP_Query_Pre_Processor cannot confidently parse the query (e.g., ambiguous station name, unrecognised pattern, multi-station query, or complex natural language), THE Query_Processor SHALL fall back to sending the raw query text to the AI_Search_Proxy for full LLM processing
6. WHERE the KMP_Query_Pre_Processor is enabled, THE AI_Search_Proxy SHALL accept two request formats: a raw query (processed via the LLM_API as in Requirement 3) and a pre-parsed structured request containing `intent`, `station_crs`, and optional parameters (executed directly against the train API without calling the LLM_API)
7. WHERE the KMP_Query_Pre_Processor is enabled, THE AI_Search_Proxy SHALL validate all parameters in a pre-parsed structured request (valid CRS_Code, valid intent) before executing the train API call, and return an error response if validation fails
8. WHERE the KMP_Query_Pre_Processor is enabled, IF the station name in the query matches multiple stations in the Station_Dataset, THEN THE KMP_Query_Pre_Processor SHALL decline to parse the query and fall back to the LLM path so that disambiguation is handled server-side
