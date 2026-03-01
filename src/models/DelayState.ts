/**
 * Represents the stored state for a station.
 * 
 * Invariants:
 * - delayedCount must be >= 0
 * - lastChecked must not be in the future
 * - tweetedServiceIds contains service IDs that have been tweeted about
 */
export interface DelayState {
  /** Number of delays in last check (0 = no delays) */
  delayedCount: number
  
  /** Timestamp of last check */
  lastChecked: Date
  
  /** Set of service IDs that have been tweeted about */
  tweetedServiceIds?: Set<string>
  
  /** Station location name (e.g., "East Croydon") for use in resolution tweets */
  stationName?: string
}
