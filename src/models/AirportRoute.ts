/**
 * Represents a single airport rail route configuration.
 * 
 * Invariants:
 * - airport must be one of: "Heathrow", "Gatwick", "Stansted"
 * - origin must be 3 uppercase letters
 * - destination must be 3 uppercase letters
 * - routeName must be non-empty string
 */
export interface AirportRoute {
  /** Airport name */
  airport: 'Heathrow' | 'Gatwick' | 'Stansted'
  
  /** Three-letter origin station code (e.g., "PAD") */
  origin: string
  
  /** Three-letter destination station code (e.g., "HXX") */
  destination: string
  
  /** Human-readable route name (e.g., "Heathrow Express") */
  routeName: string
}
