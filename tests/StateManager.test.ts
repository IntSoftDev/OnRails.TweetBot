import { StateManager } from '../src/services/StateManager'
import { DelayInfo } from '../src/models/DelayInfo'
import { DelayState } from '../src/models/DelayState'

/**
 * Unit tests for State Manager
 * Feature: onrails-auto-tweet
 */
describe('StateManager - Unit Tests', () => {
  let stateManager: StateManager

  beforeEach(() => {
    stateManager = new StateManager()
  })

  describe('getPreviousState', () => {
    it('should return null when no previous state exists', () => {
      const result = stateManager.getPreviousState('CLJ')
      expect(result).toBeNull()
    })

    it('should return previous state when it exists', () => {
      const state: DelayState = {
        delayedCount: 5,
        lastChecked: new Date()
      }
      stateManager.updateState('CLJ', state)

      const result = stateManager.getPreviousState('CLJ')
      expect(result).toEqual(state)
    })
  })

  describe('updateState', () => {
    it('should store state for a station', () => {
      const state: DelayState = {
        delayedCount: 3,
        lastChecked: new Date()
      }
      stateManager.updateState('BTN', state)

      const result = stateManager.getPreviousState('BTN')
      expect(result).toEqual(state)
    })

    it('should overwrite existing state', () => {
      const oldState: DelayState = {
        delayedCount: 2,
        lastChecked: new Date()
      }
      const newState: DelayState = {
        delayedCount: 5,
        lastChecked: new Date()
      }

      stateManager.updateState('RDG', oldState)
      stateManager.updateState('RDG', newState)

      const result = stateManager.getPreviousState('RDG')
      expect(result).toEqual(newState)
    })
  })

  describe('hasStateChanged', () => {
    it('should return true for first check with no previous state', () => {
      const currentInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 3,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = stateManager.hasStateChanged('CLJ', currentInfo)
      expect(result).toBe(true)
    })

    it('should return true for first check with no delays', () => {
      const result = stateManager.hasStateChanged('CLJ', null)
      expect(result).toBe(true)
    })

    it('should return false when delay count is unchanged', () => {
      const previousState: DelayState = {
        delayedCount: 3,
        lastChecked: new Date()
      }
      stateManager.updateState('BTN', previousState)

      const currentInfo: DelayInfo = {
        stationCode: 'BTN',
        destination: 'LON',
        delayedCount: 3,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = stateManager.hasStateChanged('BTN', currentInfo)
      expect(result).toBe(false)
    })

    it('should return true when delay count has increased', () => {
      const previousState: DelayState = {
        delayedCount: 2,
        lastChecked: new Date()
      }
      stateManager.updateState('RDG', previousState)

      const currentInfo: DelayInfo = {
        stationCode: 'RDG',
        destination: 'LON',
        delayedCount: 5,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = stateManager.hasStateChanged('RDG', currentInfo)
      expect(result).toBe(true)
    })

    it('should return true when delay count has decreased', () => {
      const previousState: DelayState = {
        delayedCount: 5,
        lastChecked: new Date()
      }
      stateManager.updateState('GTW', previousState)

      const currentInfo: DelayInfo = {
        stationCode: 'GTW',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = stateManager.hasStateChanged('GTW', currentInfo)
      expect(result).toBe(true)
    })

    it('should return true when transitioning from delays to no delays (resolution)', () => {
      const previousState: DelayState = {
        delayedCount: 3,
        lastChecked: new Date()
      }
      stateManager.updateState('HXX', previousState)

      const result = stateManager.hasStateChanged('HXX', null)
      expect(result).toBe(true)
    })

    it('should return true when transitioning from no delays to delays', () => {
      const previousState: DelayState = {
        delayedCount: 0,
        lastChecked: new Date()
      }
      stateManager.updateState('CLJ', previousState)

      const currentInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'cancellations',
        timestamp: new Date()
      }

      const result = stateManager.hasStateChanged('CLJ', currentInfo)
      expect(result).toBe(true)
    })

    it('should return false when both previous and current have no delays', () => {
      const previousState: DelayState = {
        delayedCount: 0,
        lastChecked: new Date()
      }
      stateManager.updateState('BTN', previousState)

      const result = stateManager.hasStateChanged('BTN', null)
      expect(result).toBe(false)
    })
  })

  describe('cold start behavior', () => {
    it('should initialize with empty state on cold start', () => {
      const newStateManager = new StateManager()
      
      const state1 = newStateManager.getPreviousState('CLJ')
      const state2 = newStateManager.getPreviousState('BTN')
      const state3 = newStateManager.getPreviousState('RDG')

      expect(state1).toBeNull()
      expect(state2).toBeNull()
      expect(state3).toBeNull()
    })

    it('should allow first detection to post tweets after cold start', () => {
      const newStateManager = new StateManager()
      
      const currentInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = newStateManager.hasStateChanged('CLJ', currentInfo)
      expect(result).toBe(true)
    })
  })

  describe('multiple stations', () => {
    it('should maintain separate state for different stations', () => {
      const state1: DelayState = {
        delayedCount: 2,
        lastChecked: new Date()
      }
      const state2: DelayState = {
        delayedCount: 5,
        lastChecked: new Date()
      }

      stateManager.updateState('CLJ', state1)
      stateManager.updateState('BTN', state2)

      const result1 = stateManager.getPreviousState('CLJ')
      const result2 = stateManager.getPreviousState('BTN')

      expect(result1?.delayedCount).toBe(2)
      expect(result2?.delayedCount).toBe(5)
    })

    it('should not affect other stations when updating one station', () => {
      const state1: DelayState = {
        delayedCount: 3,
        lastChecked: new Date()
      }
      const state2: DelayState = {
        delayedCount: 4,
        lastChecked: new Date()
      }

      stateManager.updateState('RDG', state1)
      stateManager.updateState('GTW', state2)

      // Update RDG
      const newState: DelayState = {
        delayedCount: 7,
        lastChecked: new Date()
      }
      stateManager.updateState('RDG', newState)

      // GTW should remain unchanged
      const gtwState = stateManager.getPreviousState('GTW')
      expect(gtwState?.delayedCount).toBe(4)
    })
  })
})
