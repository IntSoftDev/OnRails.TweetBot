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
  /** Origin locations */
  origin?: Location[]
  /** Destination locations */
  destination?: Location[]
  /** Reason for the delay */
  delayReason?: string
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
  /** Array of delayed trains */
  delayedTrains: DelayedTrain[]
}
