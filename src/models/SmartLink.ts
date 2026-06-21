/**
 * Smart link type definitions and campaign mapping configuration.
 *
 * Smart links replace the dual iOS/Android app store links with a single URL
 * in the format: {base_url}/go/{campaign}?s={source}&c={context}
 */

/** Accepted campaign values — each maps to an app feature being promoted */
export type SmartLinkCampaign = 'widget' | 'commute' | 'delays' | 'airport' | 'home-work' | 'postcode'

/** Accepted source values — identifies which social platform the link was posted on */
export type SmartLinkSource = 'x' | 'bluesky' | 'linkedin' | 'instagram' | 'reddit'

/**
 * Context parameter for analytics.
 * Must match pattern: /^[a-z0-9_-]{1,50}$/
 * (lowercase alphanumeric, underscore, and hyphen, 1–50 chars)
 */
export type SmartLinkContext = string

/** Campaign/CTA pair for a post type */
export interface CampaignHook {
  /** URL path segment identifying the app feature (e.g., "widget", "delays", "airport") */
  campaign: string
  /** Call-to-action text displayed before the link */
  cta: string
}

/** Full mapping from post type to campaign hook */
export type CampaignHooksConfig = {
  delay: CampaignHook
  cancel: CampaignHook
  airport: CampaignHook
}

/** Default campaign/CTA mapping used when CAMPAIGN_HOOKS env var is not configured */
export const DEFAULT_CAMPAIGN_HOOKS: CampaignHooksConfig = {
  delay: {
    campaign: 'widget',
    cta: 'Know before you leave. Check live departures from your Home Screen.'
  },
  cancel: {
    campaign: 'delays',
    cta: 'Check live alternatives and departure boards.'
  },
  airport: {
    campaign: 'airport',
    cta: 'Check live airport rail links before travelling.'
  }
}

/** Accepted platform values for per-platform cooldown tracking */
export type SmartLinkPlatform = 'x' | 'bluesky'

/**
 * Interface for tracking smart link cooldowns across publishers.
 *
 * The cooldown tracker prevents over-promotion by enforcing a per-station,
 * per-post-type, per-platform cooldown between linked posts. Each platform
 * has its own daily cap and cooldown duration.
 */
export interface ISmartLinkCooldownTracker {
  /** Check if a smart link was posted for this station+type+platform within the cooldown period */
  isOnCooldown(stationCode: string, postType: 'delay' | 'cancel', platform: SmartLinkPlatform): boolean

  /** Record that a smart link was posted for this station+type+platform */
  recordLink(stationCode: string, postType: 'delay' | 'cancel', platform: SmartLinkPlatform): void

  /** Reset all cooldowns (for testing) */
  reset(): void
}
