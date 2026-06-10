# Implementation Plan: Smart Link Integration

## Overview

Replace the dual iOS/Android app link approach in social media posts with a single smart link URL (`{base_url}/go/{campaign}?s={source}&c={context}`) that auto-detects user platform. The implementation adds smart link URL construction to ConfigurationService, creates a shared cooldown tracker, and updates all three publishers (TweetPublisher, BlueskyPublisher, AirportTweetFormatter) to use the new smart link format with campaign-based CTAs and frequency control.

## Tasks

- [ ] 1. Add smart link types and extend ConfigurationService interface
  - [ ] 1.1 Create smart link type definitions and campaign mapping types
    - Create `src/models/SmartLink.ts` with `SmartLinkCampaign`, `SmartLinkSource`, `SmartLinkContext`, `CampaignHook`, and `CampaignHooksConfig` type definitions
    - Define the `DEFAULT_CAMPAIGN_HOOKS` constant with default campaign/CTA mappings (delay→widget, cancel→delays, airport→airport)
    - Export the `ISmartLinkCooldownTracker` interface with `isOnCooldown`, `recordLink`, and `reset` methods
    - _Requirements: 2.3, 2.4, 2.5, 8.5, 8.7_

  - [ ] 1.2 Extend IConfigurationService interface with smart link methods
    - Add `getSmartLinkBaseUrl(): string` method signature
    - Add `buildSmartLink(campaign: string, source: string, context?: string): string` method signature
    - Add `getCampaignMapping(postType: 'delay' | 'cancel' | 'airport'): { campaign: string; cta: string }` method signature
    - Add `getSmartLinkCooldownMinutes(): number` method signature
    - _Requirements: 1.1, 2.1, 8.4, 9.1_

  - [ ] 1.3 Implement smart link methods in ConfigurationService
    - Implement `getSmartLinkBaseUrl()`: read `SMART_LINK_BASE_URL` env var, validate it starts with `http://` or `https://`, cache on first access, return empty string if invalid/missing
    - Implement `buildSmartLink(campaign, source, context?)`: validate campaign against accepted list, validate source against accepted list, validate context against regex `^[a-z0-9_-]{1,50}$`, strip trailing slash from base URL, construct URL `{base}/go/{campaign}?s={source}` with optional `&c={context}`
    - Implement `getCampaignMapping(postType)`: parse `CAMPAIGN_HOOKS` env var as JSON, fall back to defaults if invalid/missing, log warning on invalid JSON
    - Implement `getSmartLinkCooldownMinutes()`: read `SMART_LINK_COOLDOWN_MINUTES` env var, parse as positive integer, default to 120 if invalid/missing
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 8.4, 8.5, 8.6, 8.7, 8.8, 9.1, 9.2_

  - [ ]* 1.4 Write unit tests for ConfigurationService smart link methods
    - Test `getSmartLinkBaseUrl()` with valid URL, empty, whitespace, missing env var, and invalid URLs (no protocol, ftp://)
    - Test `buildSmartLink()` with valid/invalid campaigns, sources, contexts, and empty base URL
    - Test `getCampaignMapping()` with default, valid JSON override, invalid JSON, and partial overrides
    - Test `getSmartLinkCooldownMinutes()` with valid integer, invalid value, and missing env var
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 8.4, 8.5, 8.6, 8.7, 8.8, 9.1, 9.2_

- [ ] 2. Implement SmartLinkCooldownTracker
  - [ ] 2.1 Create SmartLinkCooldownTracker class
    - Create `src/services/SmartLinkCooldownTracker.ts` implementing `ISmartLinkCooldownTracker`
    - Use in-memory `Map<string, Date>` keyed by `{stationCode}:{postType}`
    - Implement `isOnCooldown(stationCode, postType)`: check if last linked post for key is within cooldown window (get cooldown from ConfigurationService)
    - Implement `recordLink(stationCode, postType)`: store current timestamp for the key
    - Implement `reset()`: clear the entire map
    - Inject `IConfigurationService` via constructor for cooldown duration
    - _Requirements: 9.3, 9.4, 9.5, 9.6, 9.7, 9.10_

  - [ ]* 2.2 Write unit tests for SmartLinkCooldownTracker
    - Test that `isOnCooldown` returns false when no prior record exists
    - Test that `isOnCooldown` returns true within cooldown window
    - Test that `isOnCooldown` returns false after cooldown expires
    - Test that `recordLink` stores timestamp for correct key
    - Test that `reset` clears all entries
    - Test shared cooldown between different post types for same station does NOT interfere (separate keys)
    - _Requirements: 9.3, 9.4, 9.5, 9.6, 9.10_

- [ ] 3. Checkpoint - Verify core infrastructure
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Update TweetPublisher with smart link integration
  - [ ] 4.1 Modify TweetPublisher to accept SmartLinkCooldownTracker
    - Add `ISmartLinkCooldownTracker` as a constructor parameter
    - Update the `formatSingleTrainDelayTweet` method to use smart link when configured and not on cooldown
    - Determine post type (`delay` or `cancel`) from `train.isCancelled`
    - Get campaign/CTA via `config.getCampaignMapping(postType)`
    - Build smart link via `config.buildSmartLink(campaign, 'x', context)` where context is `{stationCode.toLowerCase()}_{type}`
    - Check cooldown via `cooldownTracker.isOnCooldown(stationCode, postType)` before including link
    - Record link via `cooldownTracker.recordLink(stationCode, postType)` after including link
    - Format app section as: CTA line, smart link URL, then hashtags after
    - _Requirements: 4.1, 4.2, 4.4, 4.5, 4.6, 4.8, 4.9, 9.3, 9.4, 9.5_

  - [ ] 4.2 Update TweetPublisher resolution tweets to exclude smart link
    - Modify `formatResolutionTweet` to never include smart link or app section regardless of configuration
    - _Requirements: 4.3, 9.9_

  - [ ] 4.3 Update TweetPublisher backward compatibility (fallback to dual links)
    - When `getSmartLinkBaseUrl()` returns empty string, preserve existing dual-link behaviour (iOS/Android lines)
    - When smart link is configured, do NOT include separate iOS/Android lines
    - When both smart link and iOS/Android are unconfigured, omit app section entirely
    - _Requirements: 3.1, 3.4, 3.7_

  - [ ] 4.4 Update TweetPublisher truncation logic for smart link
    - Update `truncateIfNeeded` to follow new priority: remove reason line → remove CTA line (keep link URL) → remove hashtags → remove link (last resort)
    - Ensure final tweet never exceeds 280 characters
    - _Requirements: 4.8, 7.1, 7.4_

  - [ ]* 4.5 Write unit tests for TweetPublisher smart link integration
    - Test delay tweet with smart link configured produces correct format with CTA + URL + hashtags ordering
    - Test cancellation tweet uses "delays" campaign
    - Test resolution tweet never includes smart link
    - Test fallback to dual links when base URL is empty
    - Test truncation priority with smart link
    - Test cooldown prevents smart link inclusion
    - Test context format is `{crs_lowercase}_{type}`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 9.3, 9.4_

- [ ] 5. Update BlueskyPublisher with smart link integration
  - [ ] 5.1 Modify BlueskyPublisher to accept SmartLinkCooldownTracker
    - Add `ISmartLinkCooldownTracker` as a constructor parameter
    - Update `formatSingleTrainDelayPost` to use smart link when configured and not on cooldown
    - Determine post type from `train.isCancelled`
    - Get campaign/CTA via `config.getCampaignMapping(postType)`
    - Build smart link via `config.buildSmartLink(campaign, 'bluesky', context)` where context is `{stationCode.toLowerCase()}_{type}`
    - Check/record cooldown using the shared tracker instance
    - Format app section as: CTA line, smart link URL, then hashtags after
    - _Requirements: 5.1, 5.2, 5.4, 5.5, 5.6, 5.8, 5.10, 9.3, 9.4, 9.5, 9.7_

  - [ ] 5.2 Update BlueskyPublisher resolution posts to exclude smart link
    - Modify `formatResolutionPost` to never include smart link or app section
    - _Requirements: 5.3, 9.9_

  - [ ] 5.3 Update BlueskyPublisher backward compatibility and truncation
    - When `getSmartLinkBaseUrl()` returns empty string, preserve dual-link behaviour
    - When smart link is configured, do NOT include separate iOS/Android lines
    - Update truncation to follow priority: reason line → CTA line (keep link) → hashtags
    - Ensure final post never exceeds 300 characters
    - _Requirements: 3.2, 3.5, 3.7, 5.7, 5.8_

  - [ ] 5.4 Update BlueskyPublisher facet detection for smart link URLs
    - Ensure `detectLinks` correctly identifies smart link URLs and creates `app.bsky.richtext.facet#link` facets with correct UTF-8 byte positions
    - _Requirements: 5.9_

  - [ ]* 5.5 Write unit tests for BlueskyPublisher smart link integration
    - Test delay post with smart link produces correct format with CTA + URL + hashtags ordering
    - Test cancellation post uses "delays" campaign with source "bluesky"
    - Test resolution post never includes smart link
    - Test fallback to dual links when base URL is empty
    - Test truncation priority with 300 char limit
    - Test facet creation for smart link URL
    - Test cooldown prevents smart link inclusion
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 9.3, 9.4, 9.7_

- [ ] 6. Checkpoint - Verify publisher updates
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Update AirportTweetFormatter with smart link integration
  - [ ] 7.1 Modify AirportTweetFormatter to use smart link
    - Update `formatStatusTweet` to use smart link when `getSmartLinkBaseUrl()` is non-empty
    - Use campaign "airport", source "x", and context `{worst_airport_crs_lowercase}_delay`
    - Use CTA "Flying today? Check airport rail links before travelling."
    - Format app section as: CTA line, smart link URL, then hashtags after
    - No cooldown check required (airport posts always include smart link)
    - _Requirements: 6.1, 6.2, 6.5, 7.3, 8.3, 9.8_

  - [ ] 7.2 Update AirportTweetFormatter backward compatibility and truncation
    - When `getSmartLinkBaseUrl()` returns empty string, preserve existing dual-link behaviour
    - When smart link is configured, do NOT include separate iOS/Android lines
    - Update truncation priority: remove "Good Service" airport lines → remove CTA (keep link) → remove hashtags
    - Ensure tweet stays within 280 characters
    - _Requirements: 3.3, 3.6, 3.7, 6.3, 6.4_

  - [ ]* 7.3 Write unit tests for AirportTweetFormatter smart link integration
    - Test airport post with smart link produces correct format with campaign "airport" and source "x"
    - Test fallback to dual links when base URL is empty
    - Test truncation priority
    - Test context uses worst airport CRS code lowercase
    - Test post structure: header, airports, CTA, link, hashtags
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.3_

- [ ] 8. Wire up shared cooldown tracker across publishers
  - [ ] 8.1 Update publisher instantiation to share cooldown tracker
    - In `src/index.ts` or the Azure Function entry point, create a single `SmartLinkCooldownTracker` instance
    - Pass the shared instance to both `TweetPublisher` and `BlueskyPublisher` constructors
    - Ensure `AirportTweetFormatter` does NOT receive the tracker (no cooldown for airport posts)
    - _Requirements: 9.7, 9.8_

  - [ ]* 8.2 Write integration tests for cross-publisher cooldown
    - Test that posting a linked tweet prevents BlueskyPublisher from including link for same station+type within cooldown
    - Test that different station codes have independent cooldowns
    - Test that airport posts are exempt from cooldown
    - Test that resolution posts never trigger or check cooldown
    - _Requirements: 9.3, 9.4, 9.7, 9.8, 9.9_

- [ ] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ]* 10. Property-based tests for smart link correctness
  - [ ]* 10.1 Write property test for smart link URL round-trip
    - **Property 1: Smart Link URL Round-Trip**
    - For any valid base URL, campaign, source, and context, constructing and parsing the URL yields original values
    - **Validates: Requirements 2.1, 2.8**

  - [ ]* 10.2 Write property test for invalid base URL returns empty string
    - **Property 2: Invalid Base URL Returns Empty String**
    - For any non-http/https string or empty/whitespace, `getSmartLinkBaseUrl()` returns ""
    - **Validates: Requirements 1.2, 1.4**

  - [ ]* 10.3 Write property test for invalid inputs to buildSmartLink
    - **Property 3: Invalid Inputs to buildSmartLink Return Empty String**
    - For invalid campaign, source, or empty base URL, `buildSmartLink` returns ""
    - **Validates: Requirements 2.2, 2.6**

  - [ ]* 10.4 Write property test for context validation
    - **Property 4: Context Validation**
    - Invalid context strings (uppercase, special chars, >50 chars) cause empty return; valid ones are included in URL
    - **Validates: Requirements 2.5**

  - [ ]* 10.5 Write property test for empty context omits query parameter
    - **Property 5: Empty Context Omits Query Parameter**
    - When context is empty/undefined, URL does not contain `&c=`
    - **Validates: Requirements 2.7**

  - [ ]* 10.6 Write property test for fallback to dual links
    - **Property 6: Fallback to Dual Links When Smart Link Not Configured**
    - When base URL is empty and iOS/Android links configured, output contains "iOS:" and "Android:" lines
    - **Validates: Requirements 3.1, 3.2, 3.3**

  - [ ]* 10.7 Write property test for smart link replaces dual links
    - **Property 7: Smart Link Replaces Dual Links Exclusively**
    - When base URL is configured, output contains smart link URL and NOT "iOS:" or "Android:" lines
    - **Validates: Requirements 3.4, 3.5, 3.6**

  - [ ]* 10.8 Write property test for correct campaign selection by post type
    - **Property 8: Correct Campaign Selection by Post Type**
    - Delay posts use `/go/widget`, cancellation posts use `/go/delays`, airport posts use `/go/airport`
    - **Validates: Requirements 4.1, 4.2, 5.1, 5.2, 6.1, 8.1, 8.2, 8.3**

  - [ ]* 10.9 Write property test for resolution posts never include smart link
    - **Property 9: Resolution Posts Never Include Smart Link**
    - Resolution posts never contain smart link URL or CTA or app section
    - **Validates: Requirements 4.3, 5.3, 9.9**

  - [ ]* 10.10 Write property test for post structure ordering
    - **Property 10: Post Structure Ordering**
    - CTA line appears before smart link URL, which appears before hashtags
    - **Validates: Requirements 4.4, 4.9, 5.4, 5.10, 6.2, 6.5, 7.1, 7.2, 7.3**

  - [ ]* 10.11 Write property test for correct source identifier per publisher
    - **Property 11: Correct Source Identifier Per Publisher**
    - TweetPublisher uses `s=x`, BlueskyPublisher uses `s=bluesky`, AirportTweetFormatter uses `s=x`
    - **Validates: Requirements 4.5, 5.5, 6.1**

  - [ ]* 10.12 Write property test for context format matches station and type
    - **Property 12: Context Format Matches Station and Type**
    - Delay posts have context `{crs_lowercase}_delay`, cancellation posts have `{crs_lowercase}_cancel`
    - **Validates: Requirements 4.6, 5.6**

  - [ ]* 10.13 Write property test for Twitter 280-char limit
    - **Property 13: Twitter Posts Never Exceed 280 Characters**
    - For any generated tweet content, final text ≤ 280 characters
    - **Validates: Requirements 4.8, 6.4**

  - [ ]* 10.14 Write property test for Bluesky 300-char limit
    - **Property 14: Bluesky Posts Never Exceed 300 Characters**
    - For any generated Bluesky post content, final text ≤ 300 characters
    - **Validates: Requirements 5.8**

  - [ ]* 10.15 Write property test for cooldown prevents link within window
    - **Property 15: Cooldown Prevents Link Within Window**
    - After recording a link, same station+type is on cooldown; shared across publishers
    - **Validates: Requirements 9.3, 9.4, 9.7**

  - [ ]* 10.16 Write property test for airport posts exempt from cooldown
    - **Property 16: Airport Posts Exempt From Cooldown**
    - Airport posts always include smart link regardless of cooldown recordings
    - **Validates: Requirements 9.8**

  - [ ]* 10.17 Write property test for campaign hooks JSON override
    - **Property 17: Campaign Hooks JSON Override**
    - Valid CAMPAIGN_HOOKS JSON overrides default campaign/CTA mapping
    - **Validates: Requirements 8.6**

  - [ ]* 10.18 Write property test for invalid campaign hooks falls back to defaults
    - **Property 18: Invalid Campaign Hooks Falls Back to Defaults**
    - Invalid JSON in CAMPAIGN_HOOKS causes fallback to default mapping
    - **Validates: Requirements 8.8**

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The `SmartLinkCooldownTracker` instance must be shared between TweetPublisher and BlueskyPublisher (singleton per function app lifetime)
- All smart link methods use graceful degradation: failures result in no link or dual-link fallback, never a crash
- Tests should use `fast-check` (v3.15.0) already installed in the project

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4", "2.2"] },
    { "id": 4, "tasks": ["4.1", "5.1", "7.1"] },
    { "id": 5, "tasks": ["4.2", "4.3", "5.2", "5.3", "7.2"] },
    { "id": 6, "tasks": ["4.4", "5.4"] },
    { "id": 7, "tasks": ["4.5", "5.5", "7.3"] },
    { "id": 8, "tasks": ["8.1"] },
    { "id": 9, "tasks": ["8.2"] },
    { "id": 10, "tasks": ["10.1", "10.2", "10.3", "10.4", "10.5"] },
    { "id": 11, "tasks": ["10.6", "10.7", "10.8", "10.9", "10.10"] },
    { "id": 12, "tasks": ["10.11", "10.12", "10.13", "10.14", "10.15"] },
    { "id": 13, "tasks": ["10.16", "10.17", "10.18"] }
  ]
}
```
