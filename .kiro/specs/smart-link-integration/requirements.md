# Requirements Document

## Introduction

The OnRails TweetBot currently includes two separate app store links (iOS and Android) in every social media post, consuming valuable character space. A new smart link redirect endpoint at `/go/{campaign}?s={source}&c={context}` has been built in the Huxley2 API that auto-detects the user's platform and redirects to the appropriate store. This feature replaces the dual-link approach with a single smart link URL categorised by the app feature being promoted (not the disruption type), providing meaningful analytics about which value propositions drive engagement and installs.

## Glossary

- **Configuration_Service**: The service responsible for reading and providing application settings from environment variables, including link URLs, hashtag mappings, and feature flags.
- **Smart_Link_Builder**: A method within Configuration_Service that constructs smart link URLs by combining a base URL with campaign (feature), source, and context parameters.
- **Tweet_Publisher**: The service responsible for formatting and posting delay, cancellation, and resolution messages to Twitter/X.
- **Bluesky_Publisher**: The service responsible for formatting and posting delay, cancellation, and resolution messages to Bluesky.
- **Airport_Tweet_Formatter**: The service responsible for formatting airport rail status summaries into post content for both Twitter and Bluesky.
- **Smart_Link**: A URL in the format `{base_url}/go/{campaign}?s={source}&c={context}` that auto-detects the user's platform and redirects to the appropriate app store or web page.
- **Campaign**: A URL path segment identifying the app feature being promoted (widget, commute, delays, airport, home-work, postcode).
- **Source**: A query parameter identifying which social platform the link was posted on (x, bluesky, linkedin, instagram, reddit).
- **Context**: A query parameter (`c`) providing disruption context for analytics (e.g., `wok_delay`, `gtw_delay`, `wat_cancel`). Format: `{crs_code_lowercase}_{type}` where crs_code is the 3-letter station code and type is "delay" or "cancel".
- **CTA_Line**: A call-to-action sentence explaining the feature benefit, placed before the smart link URL in posts.

## Requirements

### Requirement 1: Smart Link Base URL Configuration

**User Story:** As a system administrator, I want to configure the smart link base URL as an environment variable, so that the redirect endpoint can be changed without code modifications.

#### Acceptance Criteria

1. THE Configuration_Service SHALL expose a method that returns the current value of the `SMART_LINK_BASE_URL` environment variable as a string.
2. IF the `SMART_LINK_BASE_URL` environment variable is not set or its value is empty or whitespace-only, THEN THE Configuration_Service SHALL return an empty string.
3. THE Configuration_Service SHALL read the `SMART_LINK_BASE_URL` environment variable once on first access and return the cached value for all subsequent calls within the same process lifetime.
4. IF the `SMART_LINK_BASE_URL` environment variable is set to a non-empty value that is not a valid absolute URI starting with "http://" or "https://", THEN THE Configuration_Service SHALL return an empty string.

### Requirement 2: Smart Link Construction

**User Story:** As a developer, I want a method that constructs smart link URLs from campaign, source, and context parameters, so that all publishers use consistent URL formatting.

#### Acceptance Criteria

1. WHEN a campaign, source, and context are provided, THE Smart_Link_Builder SHALL return a URL in the format `{SMART_LINK_BASE_URL}/go/{campaign}?s={source}&c={context}`, stripping any trailing slash from SMART_LINK_BASE_URL before constructing the path.
2. IF SMART_LINK_BASE_URL is empty or not configured, THEN THE Smart_Link_Builder SHALL return an empty string regardless of the campaign, source, and context values provided.
3. THE Smart_Link_Builder SHALL accept the following campaign values: "widget", "commute", "delays", "airport", "home-work", and "postcode".
4. THE Smart_Link_Builder SHALL accept the following source values: "x", "bluesky", "linkedin", "instagram", and "reddit".
5. THE Smart_Link_Builder SHALL accept context values matching the pattern `^[a-z0-9_-]{1,50}$` (lowercase alphanumeric, underscore, and hyphen, 1–50 chars).
6. IF a campaign or source value is provided that is not in the accepted list, THEN THE Smart_Link_Builder SHALL return an empty string.
7. WHEN context is empty or not provided, THE Smart_Link_Builder SHALL omit the `&c={context}` portion from the URL, returning `{SMART_LINK_BASE_URL}/go/{campaign}?s={source}`.
8. FOR ALL valid combinations of campaign, source, and context, constructing a smart link and parsing the resulting URL SHALL yield the original base URL, campaign, source, and context values (round-trip property).

### Requirement 3: Backward Compatibility

**User Story:** As a system administrator, I want the bot to fall back to the old dual-link format when the smart link is not configured, so that existing deployments continue to work without changes.

#### Acceptance Criteria

1. WHEN SMART_LINK_BASE_URL is not configured or is empty, THE Tweet_Publisher SHALL include separate app links formatted as "iOS: {IOS_APP_LINK}" and "Android: {ANDROID_APP_LINK}" on individual lines within the app section of the post.
2. WHEN SMART_LINK_BASE_URL is not configured or is empty, THE Bluesky_Publisher SHALL include separate app links formatted as "iOS: {IOS_APP_LINK}" and "Android: {ANDROID_APP_LINK}" on individual lines within the app section of the post.
3. WHEN SMART_LINK_BASE_URL is not configured or is empty, THE Airport_Tweet_Formatter SHALL include separate app links formatted as "iOS: {IOS_APP_LINK}" and "Android: {ANDROID_APP_LINK}" on individual lines within the app section of the post.
4. WHEN SMART_LINK_BASE_URL is configured and non-empty, THE Tweet_Publisher SHALL use the smart link URL in the app section and SHALL NOT include separate iOS and Android link lines, regardless of whether IOS_APP_LINK and ANDROID_APP_LINK are also configured.
5. WHEN SMART_LINK_BASE_URL is configured and non-empty, THE Bluesky_Publisher SHALL use the smart link URL in the app section and SHALL NOT include separate iOS and Android link lines, regardless of whether IOS_APP_LINK and ANDROID_APP_LINK are also configured.
6. WHEN SMART_LINK_BASE_URL is configured and non-empty, THE Airport_Tweet_Formatter SHALL use the smart link URL in the app section and SHALL NOT include separate iOS and Android link lines, regardless of whether IOS_APP_LINK and ANDROID_APP_LINK are also configured.
7. IF SMART_LINK_BASE_URL is not configured and both IOS_APP_LINK and ANDROID_APP_LINK are also not configured or empty, THEN THE Tweet_Publisher, Bluesky_Publisher, and Airport_Tweet_Formatter SHALL omit the app link section entirely from the post.

### Requirement 4: Tweet Publisher Smart Link Integration

**User Story:** As a commuter, I want to see a single smart link in delay tweets with a compelling reason to tap it, so that I understand the app's value and can download it for my device.

#### Acceptance Criteria

1. WHEN SMART_LINK_BASE_URL is configured and a delay tweet is posted, THE Tweet_Publisher SHALL select the campaign and CTA_Line based on the campaign mapping rules defined in Requirement 8.
2. WHEN SMART_LINK_BASE_URL is configured and a cancellation tweet is posted, THE Tweet_Publisher SHALL select the campaign and CTA_Line based on the campaign mapping rules defined in Requirement 8.
3. WHEN SMART_LINK_BASE_URL is configured and a resolution tweet is posted, THE Tweet_Publisher SHALL NOT include a smart link or app section in the post.
4. WHEN a smart link is included, THE Tweet_Publisher SHALL format the app section as: a CTA_Line explaining the feature benefit on one line, the smart link URL on the next line, followed by hashtags on the line after.
5. THE Tweet_Publisher SHALL use source "x" for all Twitter/X posts.
6. THE Tweet_Publisher SHALL construct the context parameter as `{crs_code_lowercase}_{type}` where crs_code is the 3-letter station code and type is "delay" or "cancel" (e.g., `wok_delay`, `wat_cancel`).
7. IF the SMART_LINK_BASE_URL environment variable is not set or is empty, THEN THE Tweet_Publisher SHALL fall back to the existing dual-link format using the IOS_APP_LINK and ANDROID_APP_LINK configuration values.
8. THE Tweet_Publisher SHALL keep the total tweet length within 280 characters, applying truncation priority: remove reason line first, then CTA_Line (keep link), then hashtags, then link as last resort.
9. WHEN hashtags are included, THE Tweet_Publisher SHALL place them after the smart link URL, not before it.

### Requirement 5: Bluesky Publisher Smart Link Integration

**User Story:** As a Bluesky user, I want to see a single smart link in delay posts with a compelling reason to tap it, so that I understand the app's value and can download it for my device.

#### Acceptance Criteria

1. WHEN SMART_LINK_BASE_URL is configured and a delay post is published, THE Bluesky_Publisher SHALL select the campaign and CTA_Line based on the campaign mapping rules defined in Requirement 8.
2. WHEN SMART_LINK_BASE_URL is configured and a cancellation post is published, THE Bluesky_Publisher SHALL select the campaign and CTA_Line based on the campaign mapping rules defined in Requirement 8.
3. WHEN SMART_LINK_BASE_URL is configured and a resolution post is published, THE Bluesky_Publisher SHALL NOT include a smart link or app section in the post.
4. WHEN a smart link is included, THE Bluesky_Publisher SHALL format the app section as the CTA_Line on one line followed by the smart link URL on the next line.
5. THE Bluesky_Publisher SHALL use source "bluesky" for all Bluesky posts.
6. THE Bluesky_Publisher SHALL construct the context parameter as `{crs_code_lowercase}_{type}` where crs_code is the 3-letter station code and type is "delay" or "cancel" (e.g., `wok_delay`, `wat_cancel`).
7. IF a post with a smart link exceeds 300 characters, THEN THE Bluesky_Publisher SHALL remove the delay reason line first, then the CTA_Line (keeping the link), then hashtags, to reduce the post length to within 300 characters.
8. THE Bluesky_Publisher SHALL keep the total post length within 300 characters after replacing dual links with the smart link.
9. WHEN a smart link URL is present in post text, THE Bluesky_Publisher SHALL detect the URL using pattern matching, compute its UTF-8 byte start and end positions, and create a link facet of type "app.bsky.richtext.facet#link" referencing the smart link URL.
10. WHEN hashtags are included, THE Bluesky_Publisher SHALL place them after the smart link URL, not before it.

### Requirement 6: Airport Tweet Formatter Smart Link Integration

**User Story:** As a traveller, I want to see a single smart link in airport status posts that explains the app's relevance to my journey, so that I can quickly access live airport rail status.

#### Acceptance Criteria

1. WHEN SMART_LINK_BASE_URL is configured as a non-empty environment variable, THE Airport_Tweet_Formatter SHALL include a smart link URL with campaign "airport", source "x", and context constructed as `{airport_crs_code_lowercase}_delay` where airport_crs_code is the 3-letter CRS code of the airport with the worst status (e.g., `gtw_delay`, `hxx_delay`).
2. WHEN a smart link is included, THE Airport_Tweet_Formatter SHALL format the app section as the CTA_Line "Flying today? Check airport rail links before travelling." on one line followed by the smart link URL on the next line.
3. IF SMART_LINK_BASE_URL is not configured or is empty, THEN THE Airport_Tweet_Formatter SHALL fall back to displaying the separate iOS and Android app links using the existing dual-link format.
4. THE Airport_Tweet_Formatter SHALL keep the total tweet length within 280 characters when the smart link is included, using truncation priority: remove individual airport lines with "Good Service" first, then CTA_Line (keep link), then hashtags.
5. WHEN hashtags are included, THE Airport_Tweet_Formatter SHALL place them after the smart link URL, not before it.

### Requirement 7: Post Structure

**User Story:** As a social media follower, I want posts to have a clear structure where disruption info comes first, followed by a call-to-action with a link, and hashtags at the end, so that the post is easy to scan.

#### Acceptance Criteria

1. THE Tweet_Publisher SHALL structure delay and cancellation posts in the following order: status line(s), reason line (if available), blank line, CTA_Line, smart link URL, hashtag line.
2. THE Bluesky_Publisher SHALL structure delay and cancellation posts in the following order: status line(s), reason line (if available), blank line, CTA_Line, smart link URL, hashtag line.
3. THE Airport_Tweet_Formatter SHALL structure posts in the following order: header line, airport status lines, blank line, CTA_Line, smart link URL, hashtag line.
4. IF truncation is needed to meet character limits, THEN publishers SHALL remove elements in priority order: reason line, CTA_Line (keeping link URL), hashtags, link URL (last resort).

### Requirement 8: Campaign Mapping Rules

**User Story:** As a marketing owner, I want different disruption types to promote different app features, so that I can measure which value propositions drive the most engagement and installs.

#### Acceptance Criteria

1. WHEN a standard delay tweet is posted (non-cancelled, non-airport), THE publisher SHALL use campaign "widget" with CTA_Line "Know before you leave. Check live departures from your Home Screen."
2. WHEN a cancellation tweet is posted, THE publisher SHALL use campaign "delays" with CTA_Line "Live cancellation alerts. Never get stranded."
3. WHEN an airport status post is published, THE Airport_Tweet_Formatter SHALL use campaign "airport" with CTA_Line "Flying today? Check airport rail links before travelling."
4. THE Configuration_Service SHALL provide a campaign mapping configuration via the `CAMPAIGN_HOOKS` environment variable as a JSON object mapping post types to campaign/CTA pairs.
5. IF the `CAMPAIGN_HOOKS` environment variable is not configured, THEN THE publishers SHALL use the following default mapping:
   - `delay` → campaign: "widget", CTA: "Know before you leave. Check live departures from your Home Screen."
   - `cancel` → campaign: "delays", CTA: "Live cancellation alerts. Never get stranded."
   - `airport` → campaign: "airport", CTA: "Flying today? Check airport rail links before travelling."
6. WHEN `CAMPAIGN_HOOKS` is configured as valid JSON, THE Configuration_Service SHALL parse it and override the default campaign/CTA mapping for each post type specified.
7. THE `CAMPAIGN_HOOKS` JSON format SHALL be: `{"delay":{"campaign":"widget","cta":"..."},"cancel":{"campaign":"delays","cta":"..."},"airport":{"campaign":"airport","cta":"..."}}`.
8. IF `CAMPAIGN_HOOKS` contains invalid JSON, THEN THE Configuration_Service SHALL log a warning and fall back to the default mapping.

### Requirement 9: Smart Link Frequency Control

**User Story:** As a marketing owner, I want to control how often smart links appear in posts per station, so that the account maintains its utility-first credibility while still promoting the app at the right moments.

#### Acceptance Criteria

1. THE Configuration_Service SHALL read the `SMART_LINK_COOLDOWN_MINUTES` environment variable as an integer representing the minimum time in minutes between linked posts for the same station and post type combination.
2. IF `SMART_LINK_COOLDOWN_MINUTES` is not configured or is not a valid positive integer, THEN THE Configuration_Service SHALL use a default cooldown of 120 minutes.
3. BEFORE including a smart link in a post, THE publisher SHALL check whether a post with a smart link has already been published for the same station code and post type (delay or cancel) within the cooldown period.
4. IF a smart link was included for the same station code and post type within the cooldown period, THEN THE publisher SHALL omit the smart link, CTA_Line, and app section from the post entirely, publishing it as a pure disruption update.
5. IF no smart link has been included for the station code and post type within the cooldown period, THEN THE publisher SHALL include the smart link and CTA_Line according to the campaign mapping rules.
6. THE cooldown SHALL be tracked using an in-memory map keyed by `{station_code}:{post_type}` with the timestamp of the last linked post as the value.
7. THE cooldown map SHALL be shared between Tweet_Publisher and Bluesky_Publisher, so that a linked tweet for a station also prevents a linked Bluesky post for the same station within the cooldown period.
8. Airport status posts SHALL always include a smart link regardless of cooldown, since they are posted at most once per polling cycle.
9. Resolution posts SHALL never include a smart link regardless of cooldown.
10. THE cooldown map SHALL reset when the Azure Function app cold-starts (i.e., no persistent storage required — in-memory is sufficient).
