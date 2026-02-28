import * as fc from 'fast-check'
import { StateManager } from '../src/services/StateManager'
import { DelayInfo } from '../src/models/DelayInfo'
import { DelayState } from '../src/models/DelayState'

/**
 * Property-based tests for State Manager
 * Feature: onrails-auto-tweet
 */
describe('StateManager - Property Tests', () => {
  /**
   * Property 17: State Change Detection
   * 
   * For any station with a previous delay state, a tweet should be posted
   * if and only if the current delay count differs from the previous delay count.
   * 
   * **Validates: Requirements 5.2, 5.3**
   */
  describe('Property 17: State Change Detection', () => {
    it('should detect state change if and only if delay count differs', () => {
      fc.assert(
        fc.property(
          // Generate station code (3 uppercase letters)
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'), { minLength: 3, maxLength: 3 }),
          // Generate previous delay count (0 or more)
          fc.nat({ max: 20 }),
          // Generate current delay count (0 or more)
          fc.nat({ max: 20 }),
          // Generate disruption type
          fc.constantFrom('delays' as const, 'cancellations' as const),
          (stationCode, previousDelayCount, currentDelayCount, disruptionType) => {
            const stateManager = new StateManager()
            
            // Set up previous state
            const previousState: DelayState = {
              delayedCount: previousDelayCount,
              lastChecked: new Date()
            }
            stateManager.updateState(stationCode, previousState)
            
            // Create current info (null if currentDelayCount is 0)
            const currentInfo: DelayInfo | null = currentDelayCount > 0 ? {
              stationCode,
              destination: 'LON',
              delayedCount: currentDelayCount,
              disruptionType,
              timestamp: new Date()
            } : null
            
            // Check if state changed
            const hasChanged = stateManager.hasStateChanged(stationCode, currentInfo)
            
            // State should change if and only if delay counts differ
            const expectedChange = previousDelayCount !== currentDelayCount
            
            return hasChanged === expectedChange
          }
        ),
        { numRuns: 100 }
      )
    })
    
    it('should always detect change when no previous state exists', () => {
      fc.assert(
        fc.property(
          // Generate station code (3 uppercase letters)
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'), { minLength: 3, maxLength: 3 }),
          // Generate current delay count (0 or more)
          fc.nat({ max: 20 }),
          // Generate disruption type
          fc.constantFrom('delays' as const, 'cancellations' as const),
          (stationCode, currentDelayCount, disruptionType) => {
            const stateManager = new StateManager()
            
            // No previous state set
            
            // Create current info (null if currentDelayCount is 0)
            const currentInfo: DelayInfo | null = currentDelayCount > 0 ? {
              stationCode,
              destination: 'LON',
              delayedCount: currentDelayCount,
              disruptionType,
              timestamp: new Date()
            } : null
            
            // Check if state changed
            const hasChanged = stateManager.hasStateChanged(stationCode, currentInfo)
            
            // Should always return true when no previous state
            return hasChanged === true
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 18: State Update After Tweet
   * 
   * For any station where a tweet is posted (delay or resolution),
   * the delay state should be updated to reflect the current delay count.
   * 
   * **Validates: Requirements 8.6**
   */
  describe('Property 18: State Update After Tweet', () => {
    it('should update state to reflect current delay count after tweet', () => {
      fc.assert(
        fc.property(
          // Generate station code (3 uppercase letters)
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'), { minLength: 3, maxLength: 3 }),
          // Generate delay count (0 or more)
          fc.nat({ max: 20 }),
          (stationCode, delayCount) => {
            const stateManager = new StateManager()
            
            // Simulate tweet being posted - update state
            const newState: DelayState = {
              delayedCount: delayCount,
              lastChecked: new Date()
            }
            stateManager.updateState(stationCode, newState)
            
            // Verify state was updated correctly
            const retrievedState = stateManager.getPreviousState(stationCode)
            
            return retrievedState !== null && retrievedState.delayedCount === delayCount
          }
        ),
        { numRuns: 100 }
      )
    })
    
    it('should maintain updated state across multiple checks', () => {
      fc.assert(
        fc.property(
          // Generate station code (3 uppercase letters)
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'), { minLength: 3, maxLength: 3 }),
          // Generate array of delay counts representing multiple checks
          fc.array(fc.nat({ max: 20 }), { minLength: 1, maxLength: 5 }),
          (stationCode, delayCounts) => {
            const stateManager = new StateManager()
            
            // Simulate multiple state updates
            for (const delayCount of delayCounts) {
              const newState: DelayState = {
                delayedCount: delayCount,
                lastChecked: new Date()
              }
              stateManager.updateState(stationCode, newState)
            }
            
            // Verify final state matches last update
            const finalState = stateManager.getPreviousState(stationCode)
            const expectedCount = delayCounts[delayCounts.length - 1]
            
            return finalState !== null && finalState.delayedCount === expectedCount
          }
        ),
        { numRuns: 100 }
      )
    })
  })
})
