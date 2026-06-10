# Design Document: Smart Link Integration

## Overview

This feature replaces the current dual app-store link approach (separate iOS and Android lines) with a single smart link URL that auto-detects the user's platform and redirects to the appropriate store. The smart link format is `{base_url}/go/{campaign}?s={source}&c={context}`, where campaigns represent app features being promoted (not disruption types), enabling analytics about which value propositions drive engagement.

The integration touches three publishers (TweetPublisher, BlueskyPublisher, AirportTweetFormatter) and the ConfigurationService. A frequency control mechanism prevents over-promotion by enforcing a per-station cooldown between linked posts.

### Key Design Decisions

1. **Smart link builder lives in ConfigurationService** — It depends on environment config (base URL) and follows the existing pattern where config-derived values are methods on this service.
2. **Shared cooldown tracker as a standalone module** — A `SmartLinkCooldownTracker` class manages the in-memory cooldown map, shared by both publishers to ensure cross-platform cooldown enforcement.
3. **Campaign mapping as configuration** — Default campaign/CTA pairs are hard-coded but overridable via `CAMPAIGN_HOOKS` env var, allowing marketing to iterate without deploys.
4. **Backward compatibility via empty-string check** — When `getSmartLinkBaseUrl()` returns empty string, publishers fall back to existing dual-link behaviour with zero code path changes needed in consuming code.

## Architecture

```mermaid
graph TD
    A[Timer Trigger] --> B[DelayMonitor]
    B --> C{Delay Detected?}
    C -->|Yes| D[TweetPublisher]
    C -->|Yes| E[BlueskyPublisher]
    
    F[Airport Timer] --> G[AirportTweetFormatter]
    
    D --> H[SmartLinkCooldownTracker]
    E --> H
    
    D --> I[ConfigurationService]
    E --> I
    G --> I
    
    I -->|getSmartLinkBaseUrl| J[SMART_LINK_BASE_URL env]
    I -->|getCampaignMapping| K[CAMPAIGN_HOOKS env]
    I -->|getSmartLinkCooldownMinutes| L[SMART_LINK_COOLDOWN_MINUTES env]
    I -->|buildSmartLink| M[URL Construction]
    
    H -->|isOnCooldown / recordLink| N[In-Memory Map]
```

### Flow for Delay/Cancellation Posts

1. Publisher receives `DelayInfo` and determines post type (`delay` or `cancel`).
2. Publisher asks `SmartLinkCooldownTracker.isOnCooldown(stationCode, postType)`.
3. If not on cooldown AND smart link is configured:
   - Fetches campaign/CTA from `ConfigurationService.getCampaignMapping(postType)`.
   - Builds smart link URL via `ConfigurationService.buildSmartLink(campaign, source, context)`.
   - Formats post with CTA line + smart link URL + hashtags (in that order).
   - Records the link via `SmartLinkCooldownTracker.recordLink(stationCode, postType)`.
4. If on cooldown OR smart link not configured:
   - Formats post without app section (cooldown) or with legacy dual-links (not configured).

### Flow for Airport Status Posts

1. `AirportTweetFormatter` always includes the smart link when configured (no cooldown).
2. Uses campaign "airport" with context based on worst-performing airport.

### Flow for Resolution Posts

1. Resolution posts never include a smart link or app section.

## Components and Interfaces

### ConfigurationService Extensions

New methods added to `IConfigurationService` interface:

```typescript
interface IConfigurationService {
  // ... existing methods ...
  
  /** Get smart link base URL (empty string if not configured or invalid) */
  getSmartLinkBaseUrl(): string
  
  /** 
   * Build a smart link URL from campaign, source, and context.
   * Returns empty string if base URL not configured or params invalid.
   */
  buildSmartLink(campaign: string, source: string, context?: string): string
  
  /** Get campaign mapping for a post type. Returns { campaign, cta } */
  getCampaignMapping(postType: 'delay' | 'cancel' | 'airport'): { campaign: string; cta: string }
  
  /** Get smart link cooldown in minutes (default 120) */
  getSmartLinkCooldownMinutes(): number
}
```

### SmartLinkCooldownTracker

New standalone class in `src/services/SmartLinkCooldownTracker.ts`:

```typescript
interface ISmartLinkCooldownTracker {
  /** Check if a smart link was posted for this station+type within cooldown period */
  isOnCooldown(stationCode: string, postType: 'delay' | 'cancel'): boolean
  
  /** Record that a smart link was posted for this station+type */
  recordLink(stationCode: string, postType: 'delay' | 'cancel'): void
  
  /** Reset all cooldowns (for testing) */
  reset(): void
}
```

### Publisher Modifications

Both `TweetPublisher` and `BlueskyPublisher` receive:
- A reference to the shared `SmartLinkCooldownTracker` instance (injected via constructor).
- Updated formatting logic to use smart link when available and not on cooldown.

`AirportTweetFormatter` receives:
- No cooldown tracker reference (always includes smart link when configured).
- Updated formatting logic to use smart link when available.

## Data Models

### Campaign Mapping

```typescript
/** Campaign/CTA pair for a post type */
interface CampaignHook {
  campaign: string  // URL path segment: "widget" | "commute" | "delays" | "airport" | "home-work" | "postcode"
  cta: string       // Call-to-action text displayed before the link
}

/** Full mapping from post type to campaign hook */
type CampaignHooksConfig = {
  delay: CampaignHook
  cancel: CampaignHook
  airport: CampaignHook
}
```

### Default Campaign Mapping

```typescript
const DEFAULT_CAMPAIGN_HOOKS: CampaignHooksConfig = {
  delay: {
    campaign: 'widget',
    cta: 'Know before you leave. Check live departures from your Home Screen.'
  },
  cancel: {
    campaign: 'delays',
    cta: 'Live cancellation alerts. Never get stranded.'
  },
  airport: {
    campaign: 'airport',
    cta: 'Flying today? Check airport rail links before travelling.'
  }
}
```

### Cooldown Map Entry

```typescript
/** Key format: "{stationCode}:{postType}" e.g. "WOK:delay" */
type CooldownKey = string

/** Value: timestamp of last linked post */
type CooldownMap = Map<CooldownKey, Date>
```

### Valid Parameter Enumerations

```typescript
/** Accepted campaign values */
type SmartLinkCampaign = 'widget' | 'commute' | 'delays' | 'airport' | 'home-work' | 'postcode'

/** Accepted source values */
type SmartLinkSource = 'x' | 'bluesky' | 'linkedin' | 'instagram' | 'reddit'

/** Context pattern: lowercase alphanumeric + underscore + hyphen, 1-50 chars */
type SmartLinkContext = string  // validated by regex: /^[a-z0-9_-]{1,50}$/
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Smart Link URL Round-Trip

*For any* valid base URL (starting with http:// or https://), valid campaign, valid source, and valid context matching `^[a-z0-9_-]{1,50}$`, constructing a smart link via `buildSmartLink(campaign, source, context)` and then parsing the resulting URL should yield the original base URL, campaign, source, and context values.

**Validates: Requirements 2.1, 2.8**

### Property 2: Invalid Base URL Returns Empty String

*For any* string that is empty, whitespace-only, or does not start with "http://" or "https://", `getSmartLinkBaseUrl()` SHALL return an empty string.

**Validates: Requirements 1.2, 1.4**

### Property 3: Invalid Inputs to buildSmartLink Return Empty String

*For any* combination where the base URL is empty, or the campaign is not in the accepted list, or the source is not in the accepted list, `buildSmartLink` SHALL return an empty string.

**Validates: Requirements 2.2, 2.6**

### Property 4: Context Validation

*For any* string that does NOT match `^[a-z0-9_-]{1,50}$` (e.g., contains uppercase, spaces, special characters, or exceeds 50 chars), `buildSmartLink` called with that context SHALL return an empty string. *For any* string that DOES match the pattern, `buildSmartLink` called with valid campaign and source SHALL include the context in the URL.

**Validates: Requirements 2.5**

### Property 5: Empty Context Omits Query Parameter

*For any* valid campaign and source, when context is empty or undefined, `buildSmartLink` SHALL return a URL that does not contain `&c=` and matches the format `{base}/go/{campaign}?s={source}`.

**Validates: Requirements 2.7**

### Property 6: Fallback to Dual Links When Smart Link Not Configured

*For any* delay or cancellation post, when `SMART_LINK_BASE_URL` is empty and iOS/Android links are configured, all publishers (TweetPublisher, BlueskyPublisher, AirportTweetFormatter) SHALL include "iOS: {link}" and "Android: {link}" as separate lines in the output.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 7: Smart Link Replaces Dual Links Exclusively

*For any* delay or cancellation post, when `SMART_LINK_BASE_URL` is configured, all publishers SHALL include the smart link URL in the output AND SHALL NOT contain "iOS:" or "Android:" as separate link lines, regardless of whether iOS/Android links are also configured.

**Validates: Requirements 3.4, 3.5, 3.6**

### Property 8: Correct Campaign Selection by Post Type

*For any* delay info, when a delay post is published the smart link URL SHALL contain `/go/widget`, and when a cancellation post is published the smart link URL SHALL contain `/go/delays`. When an airport status post is published, the URL SHALL contain `/go/airport`.

**Validates: Requirements 4.1, 4.2, 5.1, 5.2, 6.1, 8.1, 8.2, 8.3**

### Property 9: Resolution Posts Never Include Smart Link

*For any* station code, resolution posts from TweetPublisher and BlueskyPublisher SHALL NOT contain a smart link URL, CTA line, or any app section content, regardless of whether `SMART_LINK_BASE_URL` is configured.

**Validates: Requirements 4.3, 5.3, 9.9**

### Property 10: Post Structure Ordering

*For any* delay or cancellation post that includes a smart link, the CTA line SHALL appear before the smart link URL, and the smart link URL SHALL appear before any hashtag lines in the post text.

**Validates: Requirements 4.4, 4.9, 5.4, 5.10, 6.2, 6.5, 7.1, 7.2, 7.3**

### Property 11: Correct Source Identifier Per Publisher

*For any* post from TweetPublisher, the smart link URL SHALL contain `s=x`. *For any* post from BlueskyPublisher, the smart link URL SHALL contain `s=bluesky`. *For any* post from AirportTweetFormatter, the smart link URL SHALL contain `s=x`.

**Validates: Requirements 4.5, 5.5, 6.1**

### Property 12: Context Format Matches Station and Type

*For any* delay post with station code S, the smart link context SHALL be `{S.toLowerCase()}_delay`. *For any* cancellation post with station code S, the context SHALL be `{S.toLowerCase()}_cancel`.

**Validates: Requirements 4.6, 5.6**

### Property 13: Twitter Posts Never Exceed 280 Characters

*For any* generated tweet content (delay, cancellation, or airport status), the final posted text SHALL be at most 280 characters long.

**Validates: Requirements 4.8, 6.4**

### Property 14: Bluesky Posts Never Exceed 300 Characters

*For any* generated Bluesky post content (delay or cancellation), the final posted text SHALL be at most 300 characters long.

**Validates: Requirements 5.8**

### Property 15: Cooldown Prevents Link Within Window

*For any* station code and post type, if a smart link was recorded within the cooldown period, the publisher SHALL omit the smart link from subsequent posts for the same station+type. The cooldown SHALL be shared across TweetPublisher and BlueskyPublisher.

**Validates: Requirements 9.3, 9.4, 9.7**

### Property 16: Airport Posts Exempt From Cooldown

*For any* airport status post, the smart link SHALL always be included regardless of any previous cooldown recordings for airport station codes.

**Validates: Requirements 9.8**

### Property 17: Campaign Hooks JSON Override

*For any* valid `CAMPAIGN_HOOKS` JSON object following the specified format, `getCampaignMapping(postType)` SHALL return the campaign and CTA from the JSON, overriding the defaults.

**Validates: Requirements 8.6**

### Property 18: Invalid Campaign Hooks Falls Back to Defaults

*For any* string that is not valid JSON set as `CAMPAIGN_HOOKS`, `getCampaignMapping(postType)` SHALL return the default campaign/CTA mapping.

**Validates: Requirements 8.8**

## Error Handling

### Configuration Errors

| Scenario | Behaviour |
|----------|-----------|
| `SMART_LINK_BASE_URL` empty/missing | `getSmartLinkBaseUrl()` returns `""` — publishers use dual links |
| `SMART_LINK_BASE_URL` not a valid URL | `getSmartLinkBaseUrl()` returns `""` — same as above |
| `CAMPAIGN_HOOKS` invalid JSON | Log warning, use default campaign mapping |
| `CAMPAIGN_HOOKS` valid JSON but missing keys | Use defaults for missing keys, overrides for present keys |
| `SMART_LINK_COOLDOWN_MINUTES` invalid | Use default 120 minutes |
| Invalid campaign/source passed to `buildSmartLink` | Returns `""` — no link in post |
| Invalid context passed to `buildSmartLink` | Returns `""` — no link in post |

### Runtime Errors

| Scenario | Behaviour |
|----------|-----------|
| Smart link URL makes post exceed char limit | Truncation cascade: reason → CTA → hashtags → link (last resort) |
| Cooldown tracker throws | Log error, proceed without link (fail-safe — no link rather than crash) |

### Design Principle

All error handling follows a **graceful degradation** strategy: when the smart link subsystem encounters any issue, posts still get published — either with the legacy dual-link format or as pure disruption updates without any app promotion. The bot's core responsibility (informing about delays) is never compromised by link generation failures.

## Testing Strategy

### Unit Tests (Jest)

- ConfigurationService: test `getSmartLinkBaseUrl()`, `buildSmartLink()`, `getCampaignMapping()`, `getSmartLinkCooldownMinutes()` with specific example inputs
- SmartLinkCooldownTracker: test `isOnCooldown()`, `recordLink()`, `reset()` with specific timing scenarios
- Truncation priority: create posts exceeding limits and verify correct elements are removed in order
- Edge cases: all links unconfigured (no app section), cooldown boundary (exactly at cooldown expiry)

### Property-Based Tests (fast-check)

The project already uses `fast-check` (v3.15.0) with Jest. Property tests will follow the established patterns in `tests/*.property.test.ts`.

**Configuration:**
- Minimum 100 iterations per property test (`{ numRuns: 100 }`)
- Each test tagged with: `Feature: smart-link-integration, Property {N}: {title}`
- Tests in `tests/SmartLink.property.test.ts`

**Properties to implement:**
- Property 1: Round-trip URL construction/parsing
- Property 2: Invalid base URL → empty string
- Property 3: Invalid campaign/source → empty string
- Property 4: Context validation (accept valid, reject invalid)
- Property 5: Empty context omits `&c=`
- Property 6: Dual-link fallback when smart link not configured
- Property 7: Smart link replaces dual links exclusively
- Property 8: Correct campaign per post type
- Property 9: Resolution posts never include link
- Property 10: Post structure ordering (CTA < URL < hashtags)
- Property 11: Correct source per publisher
- Property 12: Context format `{crs_lowercase}_{type}`
- Property 13: Twitter 280-char limit
- Property 14: Bluesky 300-char limit
- Property 15: Cooldown prevents link within window
- Property 16: Airport exempt from cooldown
- Property 17: Campaign hooks JSON override
- Property 18: Invalid hooks JSON → defaults

### Integration Tests

- End-to-end flow: DelayMonitor detects delay → TweetPublisher + BlueskyPublisher produce correctly formatted posts with smart links
- Cross-publisher cooldown: verify that posting on Twitter prevents Bluesky from including link for same station within cooldown
- Airport status post flow with smart link

### Test File Organization

```
tests/
├── SmartLink.property.test.ts          # Property-based tests (Properties 1-18)
├── SmartLinkBuilder.test.ts            # Unit tests for buildSmartLink
├── SmartLinkCooldown.test.ts           # Unit tests for cooldown tracker
├── SmartLinkIntegration.test.ts        # Integration tests for publisher flows
└── (existing test files unchanged)
```

