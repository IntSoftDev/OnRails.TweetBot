import { InvocationContext, Timer } from '@azure/functions'
import timerTrigger from '../src/index'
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
  
  beforeEach(() => {
    jest.clearAllMocks()
    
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
  
  test('End-to-end flow with mocked APIs - delays detected and tweet posted', async () => {
    // Setup mocks
    const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
    const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
    const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
    const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
    
    mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ', 'BTN'])
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
    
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
    
    mockDelayMonitor.checkDelays = jest.fn().mockImplementation((stationCode: string) => {
      if (stationCode === 'CLJ') return Promise.resolve(delayInfo)
      return Promise.resolve(null)
    })
    
    mockStateManager.hasStateChanged = jest.fn().mockReturnValue(true)
    mockStateManager.getPreviousState = jest.fn().mockReturnValue(null)
    mockStateManager.updateState = jest.fn()
    
    mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
    mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify delays were checked for both stations
    expect(mockDelayMonitor.checkDelays).toHaveBeenCalledWith('CLJ')
    expect(mockDelayMonitor.checkDelays).toHaveBeenCalledWith('BTN')
    
    // Verify state change was checked
    expect(mockStateManager.hasStateChanged).toHaveBeenCalledWith('CLJ', delayInfo)
    expect(mockStateManager.hasStateChanged).toHaveBeenCalledWith('BTN', null)
    
    // Verify tweet was posted for CLJ
    expect(mockTweetPublisher.postDelayTweet).toHaveBeenCalledWith({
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
    expect(summaryLog![0]).toContain('3 posts published')
  })
  
  test('Multiple stations with mixed results - some succeed, some fail', async () => {
    // Setup mocks
    const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
    const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
    const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
    const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
    
    mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ', 'BTN', 'RDG'])
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
    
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
    mockDelayMonitor.checkDelays = jest.fn().mockImplementation((stationCode: string) => {
      if (stationCode === 'CLJ') return Promise.resolve(cljDelayInfo)
      if (stationCode === 'BTN') throw new Error('API failure')
      return Promise.resolve(null)
    })
    
    mockStateManager.hasStateChanged = jest.fn().mockReturnValue(true)
    mockStateManager.getPreviousState = jest.fn().mockReturnValue(null)
    mockStateManager.updateState = jest.fn()
    
    mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
    mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify all stations were checked
    expect(mockDelayMonitor.checkDelays).toHaveBeenCalledTimes(3)
    
    // Verify error was logged for BTN
    expect(mockContext.error).toHaveBeenCalled()
    const errorCalls = (mockContext.error as jest.Mock).mock.calls
    const btnError = errorCalls.find((call: any[]) => 
      call[0] && call[0].includes('BTN')
    )
    expect(btnError).toBeDefined()
    
    // Verify tweet was posted for CLJ
    expect(mockTweetPublisher.postDelayTweet).toHaveBeenCalledWith({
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
    // Setup mocks
    const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
    const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
    const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
    const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
    
    mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ'])
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
    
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
    
    mockDelayMonitor.checkDelays = jest.fn().mockResolvedValue(delayInfo)
    
    // First execution - no previous state
    mockStateManager.hasStateChanged = jest.fn().mockReturnValueOnce(true)
    mockStateManager.getPreviousState = jest.fn().mockReturnValueOnce(null)
    mockStateManager.updateState = jest.fn()
    mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
    
    // Execute first time
    await timerTrigger(mockTimer, mockContext)
    
    // Verify tweet was posted
    expect(mockTweetPublisher.postDelayTweet).toHaveBeenCalledTimes(1)
    
    // Verify state was updated
    expect(mockStateManager.updateState).toHaveBeenCalledWith('CLJ', {
      delayedCount: 3,
      lastChecked: expect.any(Date),
      tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347']),
      stationName: 'Clapham Junction'
    })
    
    // Second execution - same delay count (no state change)
    jest.clearAllMocks()
    mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ'])
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
    
    mockDelayMonitor.checkDelays = jest.fn().mockResolvedValue(delayInfo)
    mockStateManager.hasStateChanged = jest.fn().mockReturnValue(false)
    mockStateManager.getPreviousState = jest.fn().mockReturnValue({
      delayedCount: 3,
      lastChecked: new Date(),
      tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347'])
    })
    
    // Execute second time
    await timerTrigger(mockTimer, mockContext)
    
    // Verify tweet was NOT posted (no state change)
    expect(mockTweetPublisher.postDelayTweet).not.toHaveBeenCalled()
  })
  
  test('First execution with no previous state', async () => {
    // Setup mocks
    const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
    const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
    const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
    const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
    
    mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ', 'BTN'])
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
    
    mockDelayMonitor.checkDelays = jest.fn().mockResolvedValue(null)
    
    // No previous state for any station
    mockStateManager.hasStateChanged = jest.fn().mockReturnValue(true)
    mockStateManager.getPreviousState = jest.fn().mockReturnValue(null)
    mockStateManager.updateState = jest.fn()
    
    mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
    mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
    
    // Execute function
    await timerTrigger(mockTimer, mockContext)
    
    // Verify state change was detected for all stations (first check)
    expect(mockStateManager.hasStateChanged).toHaveBeenCalledTimes(2)
    
    // Verify no tweets were posted (no delays and no previous state with delays)
    expect(mockTweetPublisher.postDelayTweet).not.toHaveBeenCalled()
    expect(mockTweetPublisher.postResolutionTweet).not.toHaveBeenCalled()
  })
  
  test('Resolution tweet posted when delays are resolved', async () => {
    // Setup mocks
    const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
    const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
    const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
    const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
    
    mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ'])
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
    
    // No delays now
    mockDelayMonitor.checkDelays = jest.fn().mockResolvedValue(null)
    
    // State changed (previously had delays)
    mockStateManager.hasStateChanged = jest.fn().mockReturnValue(true)
    mockStateManager.getPreviousState = jest.fn().mockReturnValue({
      delayedCount: 3,
      lastChecked: new Date(),
      tweetedServiceIds: new Set(['SW12345', 'SW12346', 'SW12347']),
      stationName: 'Clapham Junction'
    })
    mockStateManager.updateState = jest.fn()
    
    mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
    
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
