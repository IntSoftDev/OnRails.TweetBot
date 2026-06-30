# Requirements Document

## Introduction

Home and work stations are designated stations that personalise the On Rails experience across the iOS and Android apps. A user sets one station as "home" and one as "work", and the apps use these designations to surface a commute card on the Dashboard showing journey options between home and work via the Planner API, and to provide home/work context to the AI Search feature.

Android currently implements home and work stations as special types of favourites on the Dashboard. iOS does not yet support home or work stations. This specification formalises the feature across both platforms using the KMP (Kotlin Multiplatform) shared layer, brings iOS to parity with Android for Phase 1 features, replaces the single-station favourites approach with a Planner API-powered commute card, migrates existing Android users from the favourites-based implementation, and integrates home/work CRS codes into the AI Search context.

Phase 1 delivers: KMP shared layer for home/work storage, independence from favourites, setting home/work via UI, the Dashboard commute card (Planner API journey between home and work with time-of-day direction switching), onboarding/discovery, Android migration, local data persistence, and AI Search context integration. Phase 2 (future) adds: context-aware location-based auto-switching, widget integration, nearby services to home/work, route association, cross-device sync, and iOS parity for Phase 2 features.

## Glossary

- **Home_Station**: A single station designated by the user as their home station, stored as a CRS_Code in the KMP_Layer. Each user may have at most one Home_Station at a time
- **Work_Station**: A single station designated by the user as their work station, stored as a CRS_Code in the KMP_Layer. Each user may have at most one Work_Station at a time
- **Station_Designation**: The assignment of a station as either Home_Station or Work_Station. A station designation is independent of the Favourites_System — a station can be designated as home or work without being a favourite, and vice versa
- **Favourites_System**: The existing system in the iOS and Android apps that allows users to save stations for quick access. Favourites are displayed in the favourites list and on the Dashboard
- **Dashboard**: The main screen of the app (first tab) that displays the user's favourite stations, saved routes, and contextual service information
- **KMP_Layer**: The Kotlin Multiplatform shared code layer used by both the iOS and Android apps for business logic, data persistence, and API communication
- **OnRails_SDK**: The existing Kotlin Multiplatform SDK integrated into the iOS and Android apps that provides station data, nearest station resolution from GPS coordinates, and device location permission flows
- **Designation_Store**: The component within the KMP_Layer that persists Home_Station and Work_Station CRS codes locally on the device
- **Commute_Card**: A Dashboard UI component displayed when both Home_Station and Work_Station are set, showing journey options between the two stations via the Planner_API. The direction (Home→Work or Work→Home) is determined by simple time-of-day rules
- **Planner_API**: The existing journey planner API (accessed via the Planner_Proxy) that accepts origin and destination CRS codes and returns journey options including departure time, arrival time, duration, and number of changes
- **Direction_Rule**: A simple time-of-day rule that determines the Commute_Card direction: 05:00–12:00 = Home→Work, 15:00–23:59 = Work→Home, 12:00–15:00 = last shown direction
- **CRS_Code**: A three-letter Computer Reservation System code uniquely identifying a UK railway station
- **Station_Picker**: The existing UI screen for searching and selecting a station by name, CRS code, nearby stations, or favourites
- **Onboarding_Prompt**: A UI prompt shown to users to encourage them to set their Home_Station and Work_Station
- **AI_Search_Proxy**: The server-side Azure Function (defined in the ai-search-prompt spec) that processes natural language train queries via an LLM
- **Query_Processor**: The client-side module (defined in the ai-search-prompt spec) that prepares a user query for submission to the AI_Search_Proxy, attaching location context and subscription credentials
- **Location_Context**: A JSON object containing contextual information sent to the AI_Search_Proxy, including nearest station CRS code and (with this feature) home and work station CRS codes
- **Feature_Gate**: The client-side and server-side mechanism (defined in the subscription-tiers spec) that checks a user's active tier and enables or disables features accordingly
- **Nearby_Services_Endpoint**: The server-side Proxy_API endpoint (defined in the proxy-api-improvements spec) that accepts GPS coordinates and returns real-time train services from nearby stations, with optional destination filtering
- **Widget**: The iOS and Android home screen widget that displays upcoming train services for the user's saved stations or routes
- **Context_Engine**: A future-phase component within the KMP_Layer that determines which station (Home_Station or Work_Station) to surface as the destination based on time of day and the user's current location, with location-based override rules

## Requirements

### Requirement 1: Home and Work Station Designation

**User Story:** As a commuter, I want to set one station as my home and one as my work station, so that the app can show me commute journeys and understand "home" and "work" in AI Search queries.

#### Acceptance Criteria

1. THE Designation_Store SHALL allow the user to designate exactly one station as the Home_Station and exactly one station as the Work_Station at any time
2. WHEN the user sets a Home_Station, THE Designation_Store SHALL store the selected station's CRS_Code as the active Home_Station, replacing any previously set Home_Station
3. WHEN the user sets a Work_Station, THE Designation_Store SHALL store the selected station's CRS_Code as the active Work_Station, replacing any previously set Work_Station
4. THE Designation_Store SHALL allow the user to set the same station as both Home_Station and Work_Station (no restriction preventing this)
5. THE Designation_Store SHALL allow the user to clear the Home_Station or Work_Station designation without setting a replacement, leaving the designation empty
6. WHEN the user sets or clears a Home_Station or Work_Station, THE Designation_Store SHALL persist the change locally on the device immediately
7. THE Designation_Store SHALL be implemented in the KMP_Layer so that designation logic is shared between the iOS and Android apps

### Requirement 2: Home/Work Designation Independence from Favourites

**User Story:** As a commuter, I want my home and work station designations to be separate from my favourites list, so that removing a favourite does not accidentally remove my home or work station.

#### Acceptance Criteria

1. THE Station_Designation SHALL be stored independently from the Favourites_System — the Home_Station and Work_Station CRS codes are persisted in the Designation_Store, not as metadata on favourite entries
2. WHEN the user removes a station from the Favourites_System, THE Designation_Store SHALL retain the Home_Station or Work_Station designation for that station if one exists
3. WHEN the user designates a station as Home_Station or Work_Station, THE Designation_Store SHALL NOT automatically add that station to the Favourites_System
4. WHEN the user adds a station to the Favourites_System, THE Designation_Store SHALL NOT automatically designate that station as Home_Station or Work_Station
5. THE Favourites_System SHALL display a visual indicator (e.g., a home icon or work icon) next to any favourite station that is also designated as the Home_Station or Work_Station

### Requirement 3: Setting Home/Work Stations via UI

**User Story:** As a commuter, I want clear ways to set my home and work stations from multiple places in the app, so that I can configure them conveniently regardless of where I am in the app.

#### Acceptance Criteria

1. THE app SHALL provide a "Set as Home" and "Set as Work" option in the station detail screen or station context menu for any station
2. THE app SHALL provide a dedicated Home/Work settings section accessible from the app settings screen, where the user can set, change, or clear the Home_Station and Work_Station using the Station_Picker
3. WHEN the user taps "Set as Home" or "Set as Work" for a station, THE app SHALL update the Designation_Store with the selected station's CRS_Code and display a confirmation
4. WHEN the user taps "Set as Home" for a station and a different Home_Station is already set, THE app SHALL replace the existing Home_Station with the new station without requiring additional confirmation
5. WHEN the user taps "Clear" next to the Home_Station or Work_Station in the settings screen, THE Designation_Store SHALL remove the designation and the settings screen SHALL show the designation as empty
6. THE "Set as Home" and "Set as Work" UI options SHALL be available on both iOS and Android with platform-appropriate styling

### Requirement 4: Dashboard Commute Card

**User Story:** As a commuter, I want to see journey options between my home and work stations on the Dashboard, so that I can quickly check my commute without manually searching the planner each time.

#### Acceptance Criteria

1. WHEN the user has both a Home_Station and a Work_Station set, THE Dashboard SHALL display a Commute_Card showing journey options between the two stations
2. THE Commute_Card SHALL call the Planner_API with the Home_Station CRS_Code as origin and Work_Station CRS_Code as destination (or reversed based on the Direction_Rule) and display the returned journey options
3. THE Direction_Rule SHALL determine the Commute_Card direction based on time of day: between 05:00 and 12:00 local time, the direction SHALL be Home_Station → Work_Station; between 15:00 and 23:59 local time, the direction SHALL be Work_Station → Home_Station
4. WHEN the local time is between 12:00 and 15:00, THE Direction_Rule SHALL maintain the last shown direction (the direction that was active before 12:00)
5. THE Commute_Card SHALL display each journey option showing departure time, arrival time, duration, and number of changes
6. WHEN the user taps a journey option on the Commute_Card, THE app SHALL navigate to the journey detail screen for that journey
7. THE Commute_Card SHALL display a "last updated" timestamp indicating when the Planner_API data was retrieved
8. THE Commute_Card SHALL provide a refresh button that re-queries the Planner_API and updates the displayed journey options
9. THE Commute_Card SHALL cache the last Planner_API result locally so that the Dashboard can display cached journey options without calling the Planner_API on every Dashboard load
10. WHEN the cached Planner_API result is stale (older than 5 minutes), THE Commute_Card SHALL automatically refresh by calling the Planner_API when the Dashboard becomes visible
11. WHEN the user has only a Home_Station or only a Work_Station set (not both), THE Dashboard SHALL NOT display the Commute_Card — the Dashboard SHALL display the single designated station with its home or work icon as a standalone entry
12. WHILE the Planner_API request is in progress, THE Commute_Card SHALL display a loading indicator
13. IF the Planner_API returns an error or no journey options, THEN THE Commute_Card SHALL display a message indicating that journey information is temporarily unavailable and offer a retry button
14. THE Commute_Card SHALL be gated behind the Pro_Tier or Premium_Tier subscription via the Feature_Gate, because the Commute_Card uses the Planner_API which is a paid feature
15. WHEN a Free_Tier user has both Home_Station and Work_Station set, THE Dashboard SHALL display the Commute_Card in a locked state with a prompt to upgrade to Pro_Tier or Premium_Tier

### Requirement 5: Onboarding and Discovery

**User Story:** As a new or existing user, I want to be prompted to set my home and work stations, so that I can take advantage of the commute card and AI Search integration without having to discover the settings myself.

#### Acceptance Criteria

1. WHEN a user opens the app and has no Home_Station or Work_Station set, THE app SHALL display an Onboarding_Prompt on the Dashboard suggesting the user set a home and work station, with a brief explanation of the benefits (commute card and AI Search context)
2. THE Onboarding_Prompt SHALL include a "Set Home Station" button and a "Set Work Station" button that each open the Station_Picker
3. THE Onboarding_Prompt SHALL include a "Dismiss" option that hides the prompt for the current session
4. WHEN the user dismisses the Onboarding_Prompt three times across separate sessions, THE app SHALL stop showing the Onboarding_Prompt and rely on the settings screen for future configuration

### Requirement 6: Android Migration from Favourites-Based Implementation

**User Story:** As an existing Android user who already has home/work stations set via the favourites system, I want my designations migrated automatically to the new system, so that I do not lose my settings when I update the app.

#### Acceptance Criteria

1. WHEN an existing Android user who has home/work stations set via the current favourites-based implementation upgrades to the new version, THE KMP_Layer SHALL migrate the existing home and work station CRS codes from the Android favourites metadata to the Designation_Store automatically
2. THE migration SHALL preserve the user's existing home and work station selections without requiring any user action
3. WHEN the migration completes, THE KMP_Layer SHALL remove the home/work metadata from the favourites entries to avoid duplication, while retaining the stations as regular favourites if they were favourited

### Requirement 7: Data Persistence

**User Story:** As a commuter, I want my home and work station settings to persist across app restarts, so that I do not have to reconfigure them each time I open the app.

#### Acceptance Criteria

1. THE Designation_Store SHALL persist Home_Station and Work_Station CRS codes locally on the device so that designations survive app restarts
2. THE Designation_Store SHALL persist the last Commute_Card direction (Home→Work or Work→Home) so that the 12:00–15:00 fallback rule can use the last shown direction after an app restart
3. THE Designation_Store SHALL persist the cached Planner_API result for the Commute_Card so that the Dashboard can display journey options immediately on app launch without waiting for a network call

### Requirement 8: AI Search Integration

**User Story:** As a commuter, I want to say "Take me home" or "How do I get to work?" in the AI Search, so that the app plans a journey to my home or work station without me having to type the station name.

#### Acceptance Criteria

1. WHEN the user has a Home_Station or Work_Station set, THE Query_Processor SHALL include the Home_Station and Work_Station CRS codes in the Location_Context object sent to the AI_Search_Proxy
2. THE AI_Search_Proxy SHALL recognise queries referencing "home" or "work" (e.g., "Take me home", "Next train to work", "How do I get to work from here?") and resolve "home" to the Home_Station CRS_Code and "work" to the Work_Station CRS_Code from the Location_Context
3. WHEN the user submits a query referencing "home" or "work" and the corresponding station designation is not set, THE AI_Search_Proxy SHALL return a response indicating the user needs to set a home or work station in the app settings, with a deep link to the settings screen
4. THE Function_Definitions provided to the LLM_API SHALL include instructions to interpret "home" and "work" as station references resolvable from the Location_Context, routing such queries to the appropriate train API (departures, planner, or delays)

### Requirement 9: iOS Parity for Phase 1 Features

**User Story:** As an iOS user, I want the same home and work station features available on Android, so that I have a consistent experience regardless of which platform I use.

#### Acceptance Criteria

1. THE iOS app SHALL support setting, changing, and clearing Home_Station and Work_Station designations using the same KMP_Layer logic as the Android app
2. THE iOS app SHALL display the Commute_Card on the Dashboard when both Home_Station and Work_Station are set, using the same KMP_Layer and Direction_Rule logic as the Android app
3. THE iOS app SHALL display a single designated station with its home or work icon on the Dashboard when only one designation is set, matching the Android Dashboard presentation
4. THE iOS app SHALL provide "Set as Home" and "Set as Work" options in station detail screens and the settings screen, matching the Android UI flow
5. THE iOS app SHALL include Home_Station and Work_Station CRS codes in the Location_Context for AI Search queries, matching the Android behaviour

---

## Future Phase Requirements

> The following requirements describe future enhancements (Phase 2) that are not part of the initial implementation. They are included here for planning purposes and use the WHERE pattern to indicate they are conditional on the feature being enabled in a future release.

### Requirement 10: Context-Aware Auto-Switching with Location Override (Future Phase)

**User Story:** As a commuter, I want the app to use my location to override the time-based direction switching, so that the commute card always shows the right direction even if I leave work early or arrive late.

> **Note:** Phase 1 uses simple time-of-day Direction_Rules only. This requirement adds location-based override via the Context_Engine, which requires continuous location monitoring and is deferred to Phase 2.

#### Acceptance Criteria

1. WHERE the Context_Engine is enabled, THE Context_Engine SHALL evaluate location-based Auto_Switch_Rules in addition to the time-based Direction_Rules
2. WHERE the Context_Engine is enabled, WHILE the user's device location (via the OnRails_SDK) is within 1 mile of the Home_Station, THE Context_Engine SHALL surface the Work_Station as the contextual destination, overriding the time-based Direction_Rule
3. WHERE the Context_Engine is enabled, WHILE the user's device location (via the OnRails_SDK) is within 1 mile of the Work_Station, THE Context_Engine SHALL surface the Home_Station as the contextual destination, overriding the time-based Direction_Rule
4. WHERE the Context_Engine is enabled, WHEN the user changes the Home_Station or Work_Station, THE Context_Engine SHALL re-evaluate all Auto_Switch_Rules immediately and update the Commute_Card direction

### Requirement 11: Widget Integration (Future Phase)

**User Story:** As a commuter, I want my home screen widget to show services to home or work based on context, so that I can glance at my phone and see the next relevant train without opening the app.

> **Note:** This requirement depends on the Context_Engine (Requirement 10) for intelligent direction switching. Deferred to Phase 2.

#### Acceptance Criteria

1. WHERE Widget home/work integration is enabled, WHEN the user has both a Home_Station and a Work_Station set, THE Widget SHALL display upcoming services toward the contextual destination as determined by the Context_Engine
2. WHERE Widget home/work integration is enabled, THE Widget SHALL display the destination station name and a label indicating whether the services shown are "To Home" or "To Work"
3. WHERE Widget home/work integration is enabled, WHEN the Context_Engine switches the contextual destination, THE Widget SHALL update to show services toward the new destination within 15 minutes (subject to platform widget refresh constraints)
4. WHERE Widget home/work integration is enabled, WHEN the user has only a Home_Station or only a Work_Station set, THE Widget SHALL display services toward the single designated station
5. WHERE Widget home/work integration is enabled, WHEN the user has no Home_Station or Work_Station set, THE Widget SHALL fall back to displaying services for the user's first favourite station (existing behaviour)
6. WHERE Widget home/work integration is enabled, IF no services are available toward the contextual destination, THEN THE Widget SHALL display a message indicating no upcoming services and the destination station name

### Requirement 12: Nearby Services to Home/Work (Future Phase)

**User Story:** As a commuter, I want to see direct services from stations near me to my home or work station, so that I can find the quickest way to get where I need to go.

> **Note:** This requirement depends on the Nearby_Services_Endpoint (defined in the proxy-api-improvements spec) and the Context_Engine. Deferred to Phase 2.

#### Acceptance Criteria

1. WHERE Nearby Services home/work integration is enabled, WHEN the user has a Home_Station or Work_Station set and the Nearby_Services_Endpoint is available, THE app SHALL query the Nearby_Services_Endpoint with the user's GPS coordinates and the contextual destination CRS_Code (as determined by the Context_Engine) as the `destination` parameter
2. WHERE Nearby Services home/work integration is enabled, THE app SHALL display nearby services to the contextual destination in a dedicated section on the Dashboard or Nearby tab, showing the station name, distance, and services heading toward the destination
3. WHERE Nearby Services home/work integration is enabled, WHEN the Nearby_Services_Endpoint returns no direct services to the contextual destination from any nearby station, THE app SHALL display a message indicating no direct services are available and suggest using the journey planner for indirect routes
4. WHERE Nearby Services home/work integration is enabled, IF the user's device location is unavailable, THEN THE app SHALL NOT display the nearby services to home/work section

### Requirement 13: Route Association with Home/Work Stations (Future Phase)

**User Story:** As a commuter, I want my saved routes that reference my home or work station to update automatically when I change my home or work station, so that I do not have to manually edit each route.

> **Note:** Route association adds complexity to the route management system and is deferred to Phase 2.

#### Acceptance Criteria

1. WHERE Route Association is enabled, WHEN the user saves a route that includes the Home_Station as the origin or destination, THE KMP_Layer SHALL tag the route as associated with the Home_Station designation (not just the specific CRS_Code)
2. WHERE Route Association is enabled, WHEN the user saves a route that includes the Work_Station as the origin or destination, THE KMP_Layer SHALL tag the route as associated with the Work_Station designation (not just the specific CRS_Code)
3. WHERE Route Association is enabled, WHEN the user changes the Home_Station from station A to station B, THE KMP_Layer SHALL update all routes tagged as associated with the Home_Station designation to replace station A's CRS_Code with station B's CRS_Code
4. WHERE Route Association is enabled, WHEN the user changes the Work_Station from station A to station B, THE KMP_Layer SHALL update all routes tagged as associated with the Work_Station designation to replace station A's CRS_Code with station B's CRS_Code
5. WHERE Route Association is enabled, WHEN the user clears the Home_Station or Work_Station designation, THE KMP_Layer SHALL retain the existing routes with their current CRS codes but remove the home/work association tag — the routes continue to function with the last-set station
6. WHERE Route Association is enabled, THE app SHALL notify the user when routes are updated due to a Home_Station or Work_Station change, showing a brief confirmation message listing the number of routes updated

### Requirement 14: Cross-Device Sync (Future Phase)

**User Story:** As a commuter who uses the app on multiple devices, I want my home and work station settings to sync across devices, so that I do not have to reconfigure them on each device.

> **Note:** Phase 1 uses local-only persistence. Cross-device sync is deferred to Phase 2.

#### Acceptance Criteria

1. WHERE Cross-Device Sync is enabled, WHEN the user is signed in to an On Rails account, THE Designation_Store SHALL sync Home_Station and Work_Station designations to the server so that they are available on other devices signed in to the same account
2. WHERE Cross-Device Sync is enabled, WHEN the user signs in on a new device, THE Designation_Store SHALL retrieve the Home_Station and Work_Station designations from the server and apply them locally
3. WHERE Cross-Device Sync is enabled, IF a sync conflict occurs (e.g., different Home_Station set on two devices), THEN THE Designation_Store SHALL use the most recently modified designation as the authoritative value
4. WHERE Cross-Device Sync is enabled, WHILE the device is offline, THE Designation_Store SHALL use the locally persisted designations and queue any changes for sync when connectivity is restored

### Requirement 15: iOS Parity for Phase 2 Features (Future Phase)

**User Story:** As an iOS user, I want Phase 2 features (widget integration, nearby services) to work on iOS when they are released, so that I have a consistent experience with Android.

> **Note:** This requirement ensures iOS parity is maintained as Phase 2 features are delivered.

#### Acceptance Criteria

1. WHERE Widget home/work integration is enabled, THE iOS app SHALL support the Widget displaying services toward the contextual destination, using the same Context_Engine logic as the Android widget
2. WHERE Nearby Services home/work integration is enabled, THE iOS app SHALL support nearby services to home/work using the Nearby_Services_Endpoint, matching the Android nearby services presentation
3. WHERE the Context_Engine is enabled, THE iOS app SHALL support context-aware auto-switching via the Context_Engine, using the same time and location rules as the Android app
