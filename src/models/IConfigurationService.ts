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
}
