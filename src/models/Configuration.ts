/**
 * Represents all application configuration.
 * 
 * Validation Rules:
 * - All required fields must be non-empty strings
 * - stationCodes must be an array with at least one element
 * - numRows must be a positive integer
 * - pollingSchedule must be a valid CRON expression
 * - stationHashtags keys must match station codes
 */
export interface Configuration {
  /** OnRails API configuration */
  onRails: {
    /** OnRails API base URL */
    baseUrl: string
    
    /** OnRails API access token */
    accessToken: string
    
    /** Mapping of station codes to their London terminal codes */
    stationRoutes: Record<string, string>
    
    /** Array of fixed routes that don't switch direction (format: "ORIGIN:DESTINATION") */
    fixedRoutes: string[]
    
    /** Time when direction switches from outbound to inbound (HH:MM format) */
    directionSwitchTime: string
    
    /** Start of active monitoring period (HH:MM format) */
    activeStartTime: string
    
    /** End of active monitoring period (HH:MM format) */
    activeEndTime: string
    
    /** Number of rows to query from API */
    numRows: number
    
    /** CRON expression for polling schedule */
    pollingSchedule: string
    
    /** Mapping of station codes to hashtags */
    stationHashtags: Record<string, string[]>
    
    /** Mapping of operator codes to hashtags (e.g., "SW" -> "#SWR") */
    operatorHashtags: Record<string, string>
    
    /** Mapping of delay reason patterns to shortened versions */
    delayReasonMappings: Record<string, string>
    
    /** iOS app link */
    iOSAppLink: string
    
    /** Android app link */
    androidAppLink: string
  }
  
  /** Twitter API configuration */
  twitter: {
    /** OAuth 1.0a Consumer Key */
    consumerKey: string
    
    /** OAuth 1.0a Consumer Secret */
    consumerSecret: string
    
    /** OAuth 1.0a Access Token */
    accessToken: string
    
    /** OAuth 1.0a Access Token Secret */
    accessTokenSecret: string
  }
  
  /** Bluesky API configuration */
  bluesky: {
    /** Bluesky handle/identifier (e.g., user.bsky.social) */
    identifier: string
    
    /** Bluesky app password */
    appPassword: string
    
    /** Whether Bluesky posting is enabled */
    enabled: boolean
  }
}
