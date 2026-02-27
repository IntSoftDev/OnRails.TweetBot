/**
 * Represents the stored state for a station.
 * 
 * Invariants:
 * - delayedCount must be >= 0
 * - lastChecked must not be in the future
 */
export interface DelayState {
  /** Number of delays in last check (0 = no delays) */
  delayedCount: number
  
  /** Timestamp of last check */
  lastChecked: Date
}
