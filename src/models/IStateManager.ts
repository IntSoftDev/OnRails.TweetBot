import { DelayInfo } from './DelayInfo'
import { DelayState } from './DelayState'

/**
 * Service interface for managing delay state to prevent duplicate tweets.
 * 
 * Responsibilities:
 * - Store and retrieve delay states for each station
 * - Determine if delay conditions have changed
 * - Track state in-memory between function executions
 */
export interface IStateManager {
  /**
   * Get the previous delay state for a station.
   * 
   * @param stationCode - Three-letter station code
   * @returns Previous DelayState if exists, null if first check
   */
  getPreviousState(stationCode: string): DelayState | null
  
  /**
   * Update the delay state for a station.
   * 
   * @param stationCode - Three-letter station code
   * @param state - New delay state to store
   */
  updateState(stationCode: string, state: DelayState): void
  
  /**
   * Check if the delay state has changed for a station.
   * 
   * Returns true if:
   * - No previous state exists (first check)
   * - Previous state had delays, current has none (resolution)
   * - Previous state had no delays, current has delays (new delays)
   * - Delay count has changed (increase or decrease)
   * 
   * @param stationCode - Three-letter station code
   * @param currentInfo - Current delay information, or null if no delays
   * @returns true if state changed, false if unchanged
   */
  hasStateChanged(stationCode: string, currentInfo: DelayInfo | null): boolean
}
