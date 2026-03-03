import { DelayInfo } from './DelayInfo'

/**
 * Service interface for monitoring train delays from the OnRails API.
 * 
 * Responsibilities:
 * - Poll the OnRails API for delay information
 * - Parse API responses and extract delay data
 * - Determine disruption type (delays vs cancellations)
 * - Handle API errors gracefully
 */
export interface IDelayMonitor {
  /**
   * Check for delays at a specific station (bidirectional routing based on time).
   * 
   * @param stationCode - Three-letter station code (e.g., "RDG")
   * @returns DelayInfo if delays detected, null if no delays or error occurred
   */
  checkDelays(stationCode: string): Promise<DelayInfo | null>
  
  /**
   * Check for delays on a specific route (fixed origin to destination).
   * 
   * @param originCode - Three-letter origin station code
   * @param destinationCode - Three-letter destination station code
   * @returns DelayInfo if delays detected, null if no delays or error occurred
   */
  checkRoute(originCode: string, destinationCode: string): Promise<DelayInfo | null>
}
