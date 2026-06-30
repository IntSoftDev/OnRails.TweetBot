import * as fc from 'fast-check'
import { InvocationContext, Timer } from '@azure/functions'
import timerTrigger from '../src/index'
import { ConfigurationService } from '../src/services/ConfigurationService'
import { DelayMonitor } from '../src/services/DelayMonitor'
import { StateManager } from '../src/services/StateManager'
import { TweetPublisher } from '../src/services/TweetPublisher'

// Mock all services
jest.mock('../src/services/ConfigurationService')
jest.mock('../src/services/DelayMonitor')
jest.mock('../src/services/StateManager')
jest.mock('../src/services/TweetPublisher')
jest.mock('../src/services/OAuthAuthenticator')

describe('Timer Function Property Tests', () => {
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

  /**
   * Helper to set up common ConfigurationService mocks needed by the timer function.
   */
  function setupCommonConfigMocks(mockConfig: jest.Mocked<ConfigurationService>, stationCodes: string[]) {
    mockConfig.getStationCodes = jest.fn().mockReturnValue(stationCodes)
    mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
    mockConfig.isDryRun = jest.fn().mockReturnValue(false)
    mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
    mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
    mockConfig.isOutboundPeriod = jest.fn().mockReturnValue(true)
    mockConfig.getActiveStartTime = jest.fn().mockReturnValue('06:00')
    mockConfig.getActiveEndTime = jest.fn().mockReturnValue('21:00')
    mockConfig.getDailyTweetBudget = jest.fn().mockReturnValue(50)
    mockConfig.getTwitterConsumerKey = jest.fn().mockReturnValue('test-key')
    mockConfig.getTwitterConsumerSecret = jest.fn().mockReturnValue('test-secret')
    mockConfig.getTwitterAccessToken = jest.fn().mockReturnValue('test-token')
    mockConfig.getTwitterAccessTokenSecret = jest.fn().mockReturnValue('test-token-secret')
  }
  
  /**
   * Property 2: All Configured Stations Polled
   * 
   * For any list of configured station codes, the delay monitor should poll
   * the OnRails API for each station exactly once per execution.
   * 
   * **Validates: Requirements 1.2**
   */
  test('Property 2: All Configured Stations Polled', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate array of 1-10 station codes (3 uppercase letters each)
        fc.array(
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'), { minLength: 3, maxLength: 3 }),
          { minLength: 1, maxLength: 10 }
        ),
        async (stationCodes) => {
          // Setup mocks
          const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
          const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
          const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
          const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
          
          setupCommonConfigMocks(mockConfig, stationCodes)
          
          mockDelayMonitor.checkDelays = jest.fn().mockResolvedValue(null)
          mockStateManager.hasStateChanged = jest.fn().mockReturnValue(false)
          mockStateManager.getPreviousState = jest.fn().mockReturnValue(null)
          mockStateManager.updateState = jest.fn()
          mockTweetPublisher.postConsolidatedDelayTweet = jest.fn().mockResolvedValue(true)
          mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
          mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
          
          // Execute function
          await timerTrigger(mockTimer, mockContext)
          
          // Verify checkDelays was called for each station exactly once
          expect(mockDelayMonitor.checkDelays).toHaveBeenCalledTimes(stationCodes.length)
          
          // Verify each station code was checked
          stationCodes.forEach(stationCode => {
            expect(mockDelayMonitor.checkDelays).toHaveBeenCalledWith(stationCode)
          })
        }
      ),
      { numRuns: 100 }
    )
  })
  
  /**
   * Property 8: Independent Station Processing
   * 
   * For any list of stations where one or more stations encounter errors
   * (API failures, parsing errors, or Twitter API failures), the errors should
   * not prevent processing of the remaining stations.
   * 
   * **Validates: Requirements 2.4, 2.5, 3.6, 4.9, 7.3**
   */
  test('Property 8: Independent Station Processing', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate array of 3-10 station codes
        fc.array(
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'), { minLength: 3, maxLength: 3 }),
          { minLength: 3, maxLength: 10 }
        ),
        // Generate index of station that will fail (0 to length-1)
        fc.nat(),
        async (stationCodes, failureIndexRaw) => {
          const failureIndex = failureIndexRaw % stationCodes.length
          
          // Setup mocks
          const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
          const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
          const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
          const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
          
          setupCommonConfigMocks(mockConfig, stationCodes)
          
          // Make one station fail
          mockDelayMonitor.checkDelays = jest.fn().mockImplementation((stationCode: string) => {
            const index = stationCodes.indexOf(stationCode)
            if (index === failureIndex) {
              throw new Error('API failure')
            }
            return Promise.resolve(null)
          })
          
          mockStateManager.hasStateChanged = jest.fn().mockReturnValue(false)
          mockStateManager.getPreviousState = jest.fn().mockReturnValue(null)
          mockStateManager.updateState = jest.fn()
          mockTweetPublisher.postConsolidatedDelayTweet = jest.fn().mockResolvedValue(true)
          mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
          mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
          
          // Execute function
          await timerTrigger(mockTimer, mockContext)
          
          // Verify checkDelays was called for all stations (including the one that failed)
          expect(mockDelayMonitor.checkDelays).toHaveBeenCalledTimes(stationCodes.length)
          
          // Verify error was logged
          expect(mockContext.error).toHaveBeenCalled()
          
          // Verify execution summary was still logged
          const logCalls = (mockContext.log as jest.Mock).mock.calls
          const summaryLog = logCalls.find((call: any[]) => 
            call[0] && call[0].includes('Execution complete')
          )
          expect(summaryLog).toBeDefined()
        }
      ),
      { numRuns: 100 }
    )
  })
  
  /**
   * Property 22: Configuration Error Logging
   * 
   * For any missing required configuration value, the system should log
   * the missing key name and fail the function execution.
   * 
   * **Validates: Requirements 7.4**
   */
  test('Property 22: Configuration Error Logging', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate a configuration key name
        fc.constantFrom(
          'Twitter:ConsumerKey',
          'Twitter:ConsumerSecret',
          'Twitter:AccessToken',
          'Twitter:AccessTokenSecret'
        ),
        async (missingKey) => {
          // Setup mocks
          const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
          
          // Make configuration throw error for missing key
          const error = new Error(`Required configuration key '${missingKey}' is missing or empty`)
          error.name = 'ConfigurationError'
          
          // Mock all configuration methods - throw error for the missing key
          mockConfig.getOnRailsBaseUrl = jest.fn().mockReturnValue('https://test.com')
          mockConfig.getOnRailsAccessToken = jest.fn().mockReturnValue('test-access-token')
          mockConfig.getStationCodes = jest.fn().mockReturnValue(['CLJ', 'BTN'])
          mockConfig.getFixedRoutes = jest.fn().mockReturnValue([])
          mockConfig.isDryRun = jest.fn().mockReturnValue(false)
          mockConfig.isWithinActiveHours = jest.fn().mockReturnValue(true)
          mockConfig.isBlueskyEnabled = jest.fn().mockReturnValue(false)
          mockConfig.isOutboundPeriod = jest.fn().mockReturnValue(true)
          mockConfig.getActiveStartTime = jest.fn().mockReturnValue('06:00')
          mockConfig.getActiveEndTime = jest.fn().mockReturnValue('21:00')
          mockConfig.getDailyTweetBudget = jest.fn().mockReturnValue(50)
          mockConfig.getTwitterConsumerKey = jest.fn().mockImplementation(() => {
            if (missingKey === 'Twitter:ConsumerKey') throw error
            return 'test-key'
          })
          mockConfig.getTwitterConsumerSecret = jest.fn().mockImplementation(() => {
            if (missingKey === 'Twitter:ConsumerSecret') throw error
            return 'test-secret'
          })
          mockConfig.getTwitterAccessToken = jest.fn().mockImplementation(() => {
            if (missingKey === 'Twitter:AccessToken') throw error
            return 'test-token'
          })
          mockConfig.getTwitterAccessTokenSecret = jest.fn().mockImplementation(() => {
            if (missingKey === 'Twitter:AccessTokenSecret') throw error
            return 'test-token-secret'
          })
          
          // Execute function and expect it to throw
          await expect(timerTrigger(mockTimer, mockContext)).rejects.toThrow()
          
          // Verify error was logged
          expect(mockContext.error).toHaveBeenCalled()
          
          // Verify error message contains the missing key
          const errorCalls = (mockContext.error as jest.Mock).mock.calls
          const errorWithKey = errorCalls.find((call: any[]) => 
            call[0] && call[0].includes(missingKey)
          )
          expect(errorWithKey).toBeDefined()
        }
      ),
      { numRuns: 100 }
    )
  })
  
  /**
   * Property 23: Structured Logging Levels
   * 
   * For any logged event, the system should use appropriate log levels:
   * Information for normal operations, Warning for recoverable issues,
   * and Error for failures.
   * 
   * **Validates: Requirements 7.5**
   */
  test('Property 23: Structured Logging Levels', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Generate array of station codes
        fc.array(
          fc.stringOf(fc.constantFrom('A', 'B', 'C', 'D', 'E', 'F'), { minLength: 3, maxLength: 3 }),
          { minLength: 2, maxLength: 5 }
        ),
        // Generate whether to simulate an error
        fc.boolean(),
        async (stationCodes, shouldError) => {
          // Setup mocks
          const mockConfig = ConfigurationService.prototype as jest.Mocked<ConfigurationService>
          const mockDelayMonitor = DelayMonitor.prototype as jest.Mocked<DelayMonitor>
          const mockStateManager = StateManager.prototype as jest.Mocked<StateManager>
          const mockTweetPublisher = TweetPublisher.prototype as jest.Mocked<TweetPublisher>
          
          setupCommonConfigMocks(mockConfig, stationCodes)
          
          if (shouldError) {
            // Simulate error in first station
            mockDelayMonitor.checkDelays = jest.fn().mockImplementation((stationCode: string) => {
              if (stationCode === stationCodes[0]) {
                throw new Error('Test error')
              }
              return Promise.resolve(null)
            })
          } else {
            mockDelayMonitor.checkDelays = jest.fn().mockResolvedValue(null)
          }
          
          mockStateManager.hasStateChanged = jest.fn().mockReturnValue(false)
          mockStateManager.getPreviousState = jest.fn().mockReturnValue(null)
          mockStateManager.updateState = jest.fn()
          mockTweetPublisher.postConsolidatedDelayTweet = jest.fn().mockResolvedValue(true)
          mockTweetPublisher.postDelayTweet = jest.fn().mockResolvedValue(true)
          mockTweetPublisher.postResolutionTweet = jest.fn().mockResolvedValue(true)
          
          // Execute function
          await timerTrigger(mockTimer, mockContext)
          
          // Verify Information level logging for normal operations
          const logCalls = (mockContext.log as jest.Mock).mock.calls
          
          // Should have start log
          expect(logCalls.some((call: any[]) => 
            call[0] && call[0].includes('started')
          )).toBe(true)
          
          // Should have summary log
          expect(logCalls.some((call: any[]) => 
            call[0] && call[0].includes('Execution complete')
          )).toBe(true)
          
          // If error occurred, should have Error level logging
          if (shouldError) {
            expect(mockContext.error).toHaveBeenCalled()
          }
        }
      ),
      { numRuns: 100 }
    )
  })
})
