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
  
  /** Origin location name (station being monitored, e.g., "Reading") */
  originName?: string
  
  /** Array of individual train delays */
  trains?: TrainDelay[]
}

/**
 * Represents a single delayed train.
 */
export interface TrainDelay {
  /** Unique service identifier */
  serviceId: string
  
  /** Destination location name (e.g., "London Paddington") */
  destinationName: string
  
  /** Destination CRS code (e.g., "PAD") */
  destinationCode?: string
  
  /** Scheduled departure time (e.g., "21:35") - null if train doesn't depart from this station */
  scheduledDeparture: string | null
  
  /** Scheduled arrival time (e.g., "21:35") - used when std is null */
  scheduledArrival?: string | null
  
  /** Estimated arrival time - used as departure time when std is null */
  estimatedArrival?: string | null
  
  /** Delay in minutes (0 if cancelled or if delay cannot be calculated) */
  delayMinutes: number
  
  /** Reason for the delay (optional) */
  delayReason?: string
  
  /** Whether the train is cancelled */
  isCancelled: boolean
  
  /** Reason for cancellation (optional) */
  cancelReason?: string
  
  /** Train operator code (e.g., "SW" for South Western Railway) */
  operatorCode?: string
}
