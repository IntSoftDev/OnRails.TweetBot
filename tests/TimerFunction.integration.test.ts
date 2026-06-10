import { InvocationContext, Timer } from '@azure/functions'
import timerTrigger, { budgetTracker, serviceDeduplicator } from '../src/index'
import { ConfigurationService } from '../src/services/ConfigurationService'
import { DelayMonitor } from '../src/services/DelayMonitor'
import { StateManager } from '../src/services/StateManager'
import { TweetPublisher } from '../src/services/TweetPublisher'
import { DelayInfo } from '../src/models/DelayInfo'

// Mock all services
jest.mock('../src/services/ConfigurationService')
jest.mock('../src/services/DelayMonitor')
jest.mock('../src/services/StateManager')
jest.mock('../src/services/TweetPublisher')
jest.mock('../src/services/OAuthAuthenticator')

describe('Timer Function Integration Tests', () => {
  let mockContext: InvocationContext
  let mockTimer: Timer
  let mockConfig: jest.Mocked<ConfigurationService>
  let mockDelayMonitor: jest.Mocked<DelayMonitor>
  let mockStateManager: jest.Mocked<StateManager>
  let mockTweetPublisher: jest.Mocked<TweetPublisher>
  
  beforeEach(() => {
    jest.clearAllMocks()
    
    // Reset module-level singletons between tests
    serviceDeduplicator.reset()
    budgetTracker.reset()
    
    // Get prototype references (jest auto-mock shares these across instances)
    mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
    mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
    mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
    mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
    
    // Create mock context
    mockContext = {
      invocationId: 'test-invocation-id',
      functionName: 'timerTrigger',
      extraInputs: new Map(),
      extraOutputs: new Map(),
      retryContext: undefined,
      traceContext: {
        traceparent: '',
        tracestate: '',
        attributes: {}
      },
      triggerMetadata: {},
      options: {
        trigger: {
          type: 'timerTrigger',
          name: 'timer'
        },
        handler: jest.fn()
      },
      log: jest.fn(),
      trace: jest.fn(),
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn()
    } as any
    
    mockTimer = {
      schedule: {
        adjustForDST: false
      },
      scheduleStatus: {
        last: new Date().toISOString(),
        next: new Date().toISOString(),
        lastUpdated: new Date().toISOString()
      },
      isPastDue: false
    } as Timer
  })
  
  function setupCommonConfig() {
    ;(mockConfig.isDryRun as jest.Mock).mockReturnValue(false)
    ;(mockConfig.isWithinActiveHours as jest.Mock).mockReturnValue(true)
    ;(mockConfig.isBlueskyEnabled as jest.Mock).mockReturnValue(false)
    ;(mockConfig.isOutboundPeriod as jest.Mock).mockReturnValue(true)
    ;(mockConfig.getActiveStartTime as jest.Mock).mockReturnValue('06:00')
    ;(mockConfig.getActiveEndTime as jest.Mock).mockReturnValue('21:00')
    ;(mockConfig.getDailyTweetBudget as jest.Mock).mockReturnValue(50)
    ;(mockConfig.getFixedRoutes as jest.Mock).mockReturnValue([])
    ;(mockConfig.getTwitterConsumerKey as jest.Mock).mockReturnValue('test-key')
    ;(mockConfig.getTwitterConsumerSecret as jest.Mock).mockReturnValue('test-secret')
    ;(mockConfig.getTwitterAccessToken as jest.Mock).mockReturnValue('test-token')
    ;(mockConfig.getTwitterAccessTokenSecret as jest.Mock).mockReturnValue('test-token-secret')
  }
  
  test('End-to-end flow with mocked APIs - delays detected and tweet posted', async () => {
    setupCommonConfig()
    ;(mockConfig.getStationCodes as jest.Mock).mockReturnValue(['CLJ', 'BTN'])
    
    const delayInfo: DelayInfo = {
      stationCode: 'CLJ',
      destination: 'LON',
      delayedCount: 3,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Clapham Junction',
      trains: [
        {
          serviceId: 'SW12345',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:00',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 15,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        },
        {
          serviceId: 'SW12346',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:15',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 12,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        },
        {
          serviceId: 'SW12347',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:30',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 10,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        }
      ]
    }
    
    ;(mockDelayMonitor.checkDelays as jest.Mock).mockImplementation((stationCode: string) => {
      if (stationCode === 'CLJ') return Promise.resolve(delayInfo)
      return Promise.resolve(null)
    })
    
    ;(mockStateManager.hasStateChanged as jest.Mock).mockReturnValue(true)
    ;(mockStateManager.getPreviousState as jest.Mock).mockReturnValue(null)
    ;(mockStateManager.updateState as jest.Mock).mockReturnValue(undefined)
    
    ;(mockTweetPublisher.postConsolidatedDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postResolutionTweet as jest.Mock).mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify delays were checked for both stations
    expect(mockDelayMonitor.checkDelays).toHaveBeenCalledWith('CLJ')
    expect(mockDelayMonitor.checkDelays).toHaveBeenCalledWith('BTN')
    
    // Verify state change was checked
    expect(mockStateManager.hasStateChanged).toHaveBeenCalledWith('CLJ', delayInfo)
    expect(mockStateManager.hasStateChanged).toHaveBeenCalledWith('BTN', null)
    
    // Verify consolidated tweet was posted for CLJ (one tweet for all trains on the route)
    expect(mockTweetPublisher.postConsolidatedDelayTweet).toHaveBeenCalledWith({
      ...delayInfo,
      trains: delayInfo.trains,
      delayedCount: 3
    })
    
    // Verify state was updated
    expect(mockStateManager.updateState).toHaveBeenCalledWith('CLJ', {
      delayedCount: 3,
      lastChecked: expect.any(Date),
      tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347']),
      stationName: 'Clapham Junction'
    })
    
    // Verify summary was logged
    const logCalls = (mockContext.log as jest.Mock).mock.calls
    const summaryLog = logCalls.find((call: any[]) => 
      call[0] && call[0].includes('Execution complete')
    )
    expect(summaryLog).toBeDefined()
    expect(summaryLog![0]).toContain('2 routes checked')
    expect(summaryLog![0]).toContain('1 delays detected')
    expect(summaryLog![0]).toContain('1 posts published')
  })
  
  test('Multiple stations with mixed results - some succeed, some fail', async () => {
    setupCommonConfig()
    ;(mockConfig.getStationCodes as jest.Mock).mockReturnValue(['CLJ', 'BTN', 'RDG'])
    
    const cljDelayInfo: DelayInfo = {
      stationCode: 'CLJ',
      destination: 'LON',
      delayedCount: 2,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Clapham Junction',
      trains: [
        {
          serviceId: 'SW12345',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:00',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 15,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        },
        {
          serviceId: 'SW12346',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:15',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 12,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        }
      ]
    }
    
    // CLJ has delays, BTN fails, RDG has no delays
    ;(mockDelayMonitor.checkDelays as jest.Mock).mockImplementation((stationCode: string) => {
      if (stationCode === 'CLJ') return Promise.resolve(cljDelayInfo)
      if (stationCode === 'BTN') throw new Error('API failure')
      return Promise.resolve(null)
    })
    
    ;(mockStateManager.hasStateChanged as jest.Mock).mockReturnValue(true)
    ;(mockStateManager.getPreviousState as jest.Mock).mockReturnValue(null)
    ;(mockStateManager.updateState as jest.Mock).mockReturnValue(undefined)
    
    ;(mockTweetPublisher.postConsolidatedDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postResolutionTweet as jest.Mock).mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify all stations were checked (BTN throws but CLJ and RDG still run)
    expect(mockDelayMonitor.checkDelays).toHaveBeenCalledTimes(3)
    
    // Verify error was logged for BTN
    expect(mockContext.error).toHaveBeenCalled()
    const errorCalls = (mockContext.error as jest.Mock).mock.calls
    const btnError = errorCalls.find((call: any[]) => 
      call[0] && call[0].includes('BTN')
    )
    expect(btnError).toBeDefined()
    
    // Verify consolidated tweet was posted for CLJ
    expect(mockTweetPublisher.postConsolidatedDelayTweet).toHaveBeenCalledWith({
      ...cljDelayInfo,
      trains: cljDelayInfo.trains,
      delayedCount: 2
    })
    
    // Verify state was updated for CLJ
    expect(mockStateManager.updateState).toHaveBeenCalledWith('CLJ', {
      delayedCount: 2,
      lastChecked: expect.any(Date),
      tweetedServiceIds: new Set(['SW12345', 'SW12346']),
      stationName: 'Clapham Junction'
    })
    
    // Verify summary was logged
    const logCalls = (mockContext.log as jest.Mock).mock.calls
    const summaryLog = logCalls.find((call: any[]) => 
      call[0] && call[0].includes('Execution complete')
    )
    expect(summaryLog).toBeDefined()
  })
  
  test('State persistence across multiple function executions', async () => {
    setupCommonConfig()
    ;(mockConfig.getStationCodes as jest.Mock).mockReturnValue(['CLJ'])
    
    const delayInfo: DelayInfo = {
      stationCode: 'CLJ',
      destination: 'LON',
      delayedCount: 3,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Clapham Junction',
      trains: [
        {
          serviceId: 'SW12345',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:00',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 15,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        },
        {
          serviceId: 'SW12346',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:15',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 12,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        },
        {
          serviceId: 'SW12347',
          destinationName: 'London Waterloo',
          destinationCode: 'WAT',
          scheduledDeparture: '08:30',
          scheduledArrival: null,
          estimatedArrival: null,
          delayMinutes: 10,
          delayReason: 'Signal failure',
          isCancelled: false,
          operatorCode: 'SW'
        }
      ]
    }
    
    ;(mockDelayMonitor.checkDelays as jest.Mock).mockResolvedValue(delayInfo)
    
    // First execution - no previous state
    ;(mockStateManager.hasStateChanged as jest.Mock).mockReturnValueOnce(true)
    ;(mockStateManager.getPreviousState as jest.Mock).mockReturnValueOnce(null)
    ;(mockStateManager.updateState as jest.Mock).mockReturnValue(undefined)
    ;(mockTweetPublisher.postConsolidatedDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postDelayTweet as jest.Mock).mockResolvedValue(true)
    
    // Execute first time
    await timerTrigger(mockTimer, mockContext)
    
    // Verify consolidated tweet was posted
    expect(mockTweetPublisher.postConsolidatedDelayTweet).toHaveBeenCalledTimes(1)
    
    // Verify state was updated
    expect(mockStateManager.updateState).toHaveBeenCalledWith('CLJ', {
      delayedCount: 3,
      lastChecked: expect.any(Date),
      tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347']),
      stationName: 'Clapham Junction'
    })
    
    // Second execution - same delay count (no state change)
    jest.clearAllMocks()
    setupCommonConfig()
    ;(mockConfig.getStationCodes as jest.Mock).mockReturnValue(['CLJ'])
    
    ;(mockDelayMonitor.checkDelays as jest.Mock).mockResolvedValue(delayInfo)
    ;(mockStateManager.hasStateChanged as jest.Mock).mockReturnValue(false)
    ;(mockStateManager.getPreviousState as jest.Mock).mockReturnValue({
      delayedCount: 3,
      lastChecked: new Date(),
      tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347'])
    })
    ;(mockTweetPublisher.postConsolidatedDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postDelayTweet as jest.Mock).mockResolvedValue(true)
    
    // Execute second time
    await timerTrigger(mockTimer, mockContext)
    
    // Verify tweet was NOT posted (no state change)
    expect(mockTweetPublisher.postConsolidatedDelayTweet).not.toHaveBeenCalled()
    expect(mockTweetPublisher.postDelayTweet).not.toHaveBeenCalled()
  })
  
  test('First execution with no previous state', async () => {
    setupCommonConfig()
    ;(mockConfig.getStationCodes as jest.Mock).mockReturnValue(['CLJ', 'BTN'])
    
    ;(mockDelayMonitor.checkDelays as jest.Mock).mockResolvedValue(null)
    
    // No previous state for any station
    ;(mockStateManager.hasStateChanged as jest.Mock).mockReturnValue(true)
    ;(mockStateManager.getPreviousState as jest.Mock).mockReturnValue(null)
    ;(mockStateManager.updateState as jest.Mock).mockReturnValue(undefined)
    
    ;(mockTweetPublisher.postConsolidatedDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postDelayTweet as jest.Mock).mockResolvedValue(true)
    ;(mockTweetPublisher.postResolutionTweet as jest.Mock).mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify state change was detected for all stations (first check)
    expect(mockStateManager.hasStateChanged).toHaveBeenCalledTimes(2)
    
    // Verify no tweets were posted (no delays and no previous state with delays)
    expect(mockTweetPublisher.postConsolidatedDelayTweet).not.toHaveBeenCalled()
    expect(mockTweetPublisher.postDelayTweet).not.toHaveBeenCalled()
    expect(mockTweetPublisher.postResolutionTweet).not.toHaveBeenCalled()
  })
  
  test('Resolution tweet posted when delays are resolved', async () => {
    setupCommonConfig()
    ;(mockConfig.getStationCodes as jest.Mock).mockReturnValue(['CLJ'])
    
    // No delays now
    ;(mockDelayMonitor.checkDelays as jest.Mock).mockResolvedValue(null)
    
    // State changed (previously had delays)
    ;(mockStateManager.hasStateChanged as jest.Mock).mockReturnValue(true)
    ;(mockStateManager.getPreviousState as jest.Mock).mockImplementation((key: string) => {
      if (key === 'CLJ') {
        return {
          delayedCount: 3,
          lastChecked: new Date(),
          tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347']),
          stationName: 'Clapham Junction'
        }
      }
      return null // resolution key and other keys return null
    })
    ;(mockStateManager.updateState as jest.Mock).mockReturnValue(undefined)
    
    ;(mockTweetPublisher.postResolutionTweet as jest.Mock).mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify resolution tweet was posted
    expect(mockTweetPublisher.postResolutionTweet).toHaveBeenCalledWith('CLJ', 'Clapham Junction')
    
    // Verify state was updated to no delays
    expect(mockStateManager.updateState).toHaveBeenCalledWith('CLJ', {
      delayedCount: 0,
      lastChecked: expect.any(Date),
      tweetedServiceIds: new Set<string>()
    })
  })
})
