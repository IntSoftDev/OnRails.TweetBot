import { IStateManager } from '../models/IStateManager'
import { DelayInfo } from '../models/DelayInfo'
import { DelayState } from '../models/DelayState'

/**
 * StateManager manages delay states for stations to prevent duplicate tweets.
 * 
 * Uses in-memory storage (Map) that persists only during function execution.
 * On cold start, all states are unknown (empty map).
 */
export class StateManager implements IStateManager {
  private stateMap: Map<string, DelayState>
  
  /**
   * Initialize StateManager with empty state map.
   */
  constructor() {
    this.stateMap = new Map<string, DelayState>()
  }
  
  /**
   * Get the previous delay state for a station.
   * 
   * @param stationCode - Three-letter station code
   * @returns Previous DelayState if exists, null if first check
   */
  getPreviousState(stationCode: string): DelayState | null {
    return this.stateMap.get(stationCode) || null
  }
  
  /**
   * Update the delay state for a station.
   * 
   * @param stationCode - Three-letter station code
   * @param state - New delay state to store
   */
  updateState(stationCode: string, state: DelayState): void {
    this.stateMap.set(stationCode, state)
  }
  
  /**
   * Check if the delay state has changed for a station.
   * 
   * Returns true if:
   * - No previous state exists (first check)
   * - Previous state had delays, current has none (resolution)
   * - Previous state had no delays, current has delays (new delays)
   * - Delay count has changed (increase or decrease)
   * 
   * Returns false if delay count is unchanged.
   * 
   * @param stationCode - Three-letter station code
   * @param currentInfo - Current delay information, or null if no delays
   * @returns true if state changed, false if unchanged
   */
  hasStateChanged(stationCode: string, currentInfo: DelayInfo | null): boolean {
    const previousState = this.getPreviousState(stationCode)
    
    // First check - no previous state exists
    if (previousState === null) {
      return true
    }
    
    const currentDelayCount = currentInfo ? currentInfo.delayedCount : 0
    const previousDelayCount = previousState.delayedCount
    
    // State has changed if delay count differs
    return currentDelayCount !== previousDelayCount
  }
}
