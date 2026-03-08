import { StateManager } from '../src/services/StateManager'

describe('Resolution Duplicate Prevention', () => {
  test('Should prevent duplicate resolution tweets for same station', () => {
    const stateManager = new StateManager()
    
    // Simulate Paddington having delays on multiple routes
    stateManager.updateState('RDG', {
      delayedCount: 5,
      lastChecked: new Date(),
      tweetedServiceIds: new Set(['train1', 'train2']),
      stationName: 'London Paddington'
    })
    
    stateManager.updateState('SLO', {
      delayedCount: 3,
      lastChecked: new Date(),
      tweetedServiceIds: new Set(['train3']),
      stationName: 'London Paddington'
    })
    
    stateManager.updateState('PAD-HXX', {
      delayedCount: 2,
      lastChecked: new Date(),
      tweetedServiceIds: new Set(['train4']),
      stationName: 'London Paddington'
    })
    
    // Now simulate resolution - all routes detect delays are resolved
    // First route posts resolution
    const resolutionKey = 'resolution-London Paddington'
    const alreadyPosted = stateManager.getPreviousState(resolutionKey)
    expect(alreadyPosted).toBeNull() // Should be null first time
    
    // Mark as posted
    stateManager.updateState(resolutionKey, {
      delayedCount: 0,
      lastChecked: new Date(),
      tweetedServiceIds: new Set()
    })
    
    // Second route checks if resolution already posted
    const alreadyPostedSecondCheck = stateManager.getPreviousState(resolutionKey)
    expect(alreadyPostedSecondCheck).not.toBeNull() // Should exist now
    expect(alreadyPostedSecondCheck?.delayedCount).toBe(0)
    
    // Third route also checks
    const alreadyPostedThirdCheck = stateManager.getPreviousState(resolutionKey)
    expect(alreadyPostedThirdCheck).not.toBeNull() // Should still exist
  })
  
  test('Should allow resolution tweets for different stations', () => {
    const stateManager = new StateManager()
    
    // Post resolution for Paddington
    stateManager.updateState('resolution-London Paddington', {
      delayedCount: 0,
      lastChecked: new Date(),
      tweetedServiceIds: new Set()
    })
    
    // Check if Waterloo resolution has been posted (should be null)
    const waterlooResolution = stateManager.getPreviousState('resolution-London Waterloo')
    expect(waterlooResolution).toBeNull()
    
    // Post resolution for Waterloo
    stateManager.updateState('resolution-London Waterloo', {
      delayedCount: 0,
      lastChecked: new Date(),
      tweetedServiceIds: new Set()
    })
    
    // Both should exist now
    expect(stateManager.getPreviousState('resolution-London Paddington')).not.toBeNull()
    expect(stateManager.getPreviousState('resolution-London Waterloo')).not.toBeNull()
  })
})
