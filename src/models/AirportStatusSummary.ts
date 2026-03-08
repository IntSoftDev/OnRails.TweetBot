import { AirportStatus } from './AirportStatus'

/**
 * Represents aggregated status for all airports.
 * 
 * Invariants:
 * - airports must contain exactly 3 entries (Heathrow, Gatwick, Stansted)
 * - timestamp must not be in the future
 */
export interface AirportStatusSummary {
  /** Status for each airport */
  airports: AirportStatus[]
  
  /** When the status was calculated */
  timestamp: Date
}
