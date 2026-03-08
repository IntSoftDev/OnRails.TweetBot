/**
 * Represents status for a single airport.
 * 
 * Invariants:
 * - airport must be one of: "Heathrow", "Gatwick", "Stansted"
 * - statusLevel must be one of: "Good Service", "Minor Delays", "Severe Delays"
 * - averageDelay must be >= 0
 * - totalRoutes must be > 0
 * - delayedRoutes must be >= 0 and <= totalRoutes
 * - Status level must match average delay:
 *   - "Good Service" ↔ averageDelay < 5
 *   - "Minor Delays" ↔ 5 <= averageDelay <= 15
 *   - "Severe Delays" ↔ averageDelay > 15
 */
export interface AirportStatus {
  /** Airport name */
  airport: 'Heathrow' | 'Gatwick' | 'Stansted'
  
  /** Overall status level for the airport */
  statusLevel: 'Good Service' | 'Minor Delays' | 'Severe Delays'
  
  /** Average delay in minutes across all routes */
  averageDelay: number
  
  /** Total routes checked */
  totalRoutes: number
  
  /** Routes with delays */
  delayedRoutes: number
}
