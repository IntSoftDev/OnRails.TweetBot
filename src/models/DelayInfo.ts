/**
 * Represents delay information for a station.
 * 
 * Invariants:
 * - stationCode must be 3 uppercase letters
 * - destination must be "LON"
 * - delayedCount must be >= 1
 * - disruptionType must be either 'delays' or 'cancellations'
 * - timestamp must not be in the future
 */
export interface DelayInfo {
  /** Three-letter station code (e.g., "CLJ") */
  stationCode: string
  
  /** Destination code (always "LON") */
  destination: string
  
  /** Number of delayed/cancelled trains */
  delayedCount: number
  
  /** Type of disruption */
  disruptionType: 'delays' | 'cancellations'
  
  /** When the delay was detected */
  timestamp: Date
  
  /** Origin location name (e.g., "Exeter St Davids") */
  originName?: string
  
  /** Destination location name (e.g., "London Waterloo") */
  destinationName?: string
  
  /** Reason for the delay */
  delayReason?: string
}
