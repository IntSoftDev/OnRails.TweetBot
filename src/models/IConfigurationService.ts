/**
 * Service interface for managing application settings and configuration.
 * 
 * Responsibilities:
 * - Retrieve configuration values from environment or Azure settings
 * - Support Azure Key Vault references
 * - Validate required configuration values
 * - Cache configuration after first load
 */
export interface IConfigurationService {
  /** Get OnRails API base URL */
  getOnRailsBaseUrl(): string
  
  /** Get OnRails API access token */
  getOnRailsAccessToken(): string
  
  /** Get mapping of station codes to their London terminal codes */
  getStationRoutes(): Record<string, string>
  
  /** Get array of fixed routes that don't switch direction */
  getFixedRoutes(): string[]
  
  /** Get list of station codes from the routes mapping */
  getStationCodes(): string[]
  
  /** Get direction switch time (HH:MM format) */
  getDirectionSwitchTime(): string
  
  /** Get active monitoring start time (HH:MM format) */
  getActiveStartTime(): string
  
  /** Get active monitoring end time (HH:MM format) */
  getActiveEndTime(): string
  
  /** Check if current time is within active monitoring period */
  isWithinActiveHours(): boolean
  
  /** Check if current time is outbound period (before direction switch time) */
  isOutboundPeriod(): boolean
  
  /** Get number of rows to query from API */
  getNumRows(): number
  
  /** Get polling schedule CRON expression */
  getPollingSchedule(): string
  
  /** Get Twitter OAuth 1.0a Consumer Key */
  getTwitterConsumerKey(): string
  
  /** Get Twitter OAuth 1.0a Consumer Secret */
  getTwitterConsumerSecret(): string
  
  /** Get Twitter OAuth 1.0a Access Token */
  getTwitterAccessToken(): string
  
  /** Get Twitter OAuth 1.0a Access Token Secret */
  getTwitterAccessTokenSecret(): string
  
  /** Get Bluesky identifier/handle */
  getBlueskyIdentifier(): string
  
  /** Get Bluesky app password */
  getBlueskyAppPassword(): string
  
  /** Check if Bluesky posting is enabled */
  isBlueskyEnabled(): boolean
  
  /** Get hashtags for a specific station code */
  getStationHashtags(stationCode: string): string[]
  
  /** Get hashtag for a specific operator code */
  getOperatorHashtag(operatorCode: string): string
  
  /** Get airport hashtag for a specific station code */
  getAirportHashtag(stationCode: string): string
  
  /** Get shortened delay reason from mapping, or return original if no mapping exists */
  getDelayReasonMapping(delayReason: string): string
  
  /** Get iOS app link */
  getIOSAppLink(): string
  
  /** Get Android app link */
  getAndroidAppLink(): string
  
  /** Get dry run mode flag - when true, tweets are logged but not posted */
  isDryRun(): boolean
  
  /** Get array of airport routes for scheduled status updates */
  getAirportRoutes(): import('./AirportRoute').AirportRoute[]
  
  /** Get airport status update schedule CRON expression */
  getAirportSchedule(): string

  /**
   * Get smart link base URL from the SMART_LINK_BASE_URL environment variable.
   * Returns empty string if not configured, empty, whitespace-only, or not a valid
   * absolute URI starting with "http://" or "https://".
   */
  getSmartLinkBaseUrl(): string

  /**
   * Build a smart link URL from campaign, source, and optional context parameters.
   * Returns the URL in format: {base_url}/go/{campaign}?s={source}&c={context}
   * Returns empty string if base URL is not configured, or if campaign/source/context
   * values fail validation.
   */
  buildSmartLink(campaign: string, source: string, context?: string): string

  /**
   * Get campaign mapping for a given post type, returning the campaign path segment
   * and CTA text. Uses CAMPAIGN_HOOKS env var if configured as valid JSON,
   * otherwise falls back to default mapping.
   */
  getCampaignMapping(postType: 'delay' | 'cancel' | 'airport'): { campaign: string; cta: string }

  /**
   * Get the smart link cooldown duration in minutes for a given platform.
   * Reads from SMART_LINK_COOLDOWN_MINUTES_X or SMART_LINK_COOLDOWN_MINUTES_BLUESKY.
   * Defaults: X=720, Bluesky=360.
   */
  getSmartLinkCooldownMinutes(platform: import('./SmartLink').SmartLinkPlatform): number

  /**
   * Get the daily tweet budget from DAILY_TWEET_BUDGET environment variable.
   * Defaults to 50 if not configured or not a valid positive integer.
   */
  getDailyTweetBudget(): number
}
