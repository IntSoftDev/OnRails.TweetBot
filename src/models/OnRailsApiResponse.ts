/**
 * Represents a location in the OnRails API response.
 */
export interface Location {
  /** Location name (e.g., "Exeter St Davids") */
  locationName: string
  /** CRS code (e.g., "EXD") */
  crs: string
}

/**
 * Represents a delayed train entry from the OnRails API.
 */
export interface DelayedTrain {
  /** Delay/cancellation message */
  message: string
  /** Service ID (unique identifier) */
  serviceID?: string
  /** Origin locations */
  origin?: Location[]
  /** Destination locations */
  destination?: Location[]
  /** Reason for the delay */
  delayReason?: string | null
  /** Reason for cancellation */
  cancelReason?: string | null
  /** Whether the train is cancelled */
  isCancelled?: boolean
  /** Scheduled departure time (e.g., "21:35") - null if train doesn't depart from this station */
  std?: string | null
  /** Estimated departure time (e.g., "21:45" or "00:10" for after midnight, or "Cancelled") */
  etd?: string | null
  /** Scheduled arrival time (e.g., "21:35") - used when std is null */
  sta?: string | null
  /** Estimated arrival time (e.g., "21:45" or "Cancelled") */
  eta?: string | null
  /** Train operator code (e.g., "SW" for South Western Railway) */
  operatorCode?: string
  // Other fields exist but are not used
}

/**
 * Represents the response from the OnRails API.
 * 
 * Parsing Rules:
 * - If delayedTrains is null, undefined, or empty array → No delays
 * - If delayedTrains has entries → Delays detected
 * - Count = delayedTrains.length
 * - Disruption type determined by checking if any message contains "cancel" (case-insensitive)
 */
export interface OnRailsApiResponse {
  /** Location name for the station (e.g., "Reading" for RDG) */
  locationName?: string
  /** Array of delayed trains */
  delayedTrains: DelayedTrain[]
}
