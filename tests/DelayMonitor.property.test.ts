import * as fc from 'fast-check'
import axios from 'axios'
import { DelayMonitor } from '../src/services/DelayMonitor'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { OnRailsApiResponse } from '../src/models/OnRailsApiResponse'

// Mock axios
jest.mock('axios')
const mockedAxios = axios as jest.Mocked<typeof axios>

/**
 * Property-based tests for Delay Monitor
 * Feature: onrails-auto-tweet
 */
describe('DelayMonitor - Property Tests', () => {
  // Mock configuration service
  const createMockConfig = (
    baseUrl: string,
    accessToken: string,
    numRows: number
  ): IConfigurationService => {
    // Create a Proxy that returns 'PAD' for any station code
    const routesProxy = new Proxy({}, {
      get: (_target, _prop) => 'PAD' // Return PAD terminal for any station
    })
    
    return {
      getOnRailsBaseUrl: () => baseUrl,
      getOnRailsAccessToken: () => accessToken,
      getStationRoutes: () => routesProxy as Record<string, string>,
      getFixedRoutes: () => [],
      getDirectionSwitchTime: () => '15:00',
      getActiveStartTime: () => '06:00',
      getActiveEndTime: () => '21:00',
      isWithinActiveHours: () => true,
      isOutboundPeriod: () => true,
      getNumRows: () => numRows,
      getStationCodes: () => [],
      getPollingSchedule: () => '0 */5 * * * *',
      getTwitterConsumerKey: () => 'key',
      getTwitterConsumerSecret: () => 'secret',
      getTwitterAccessToken: () => 'token',
      getTwitterAccessTokenSecret: () => 'tokenSecret',
      getBlueskyIdentifier: () => '',
      getBlueskyAppPassword: () => '',
      isBlueskyEnabled: () => false,
      getStationHashtags: () => [],
      getOperatorHashtag: () => '',
      getAirportHashtag: () => '',
      getDelayReasonMapping: (reason: string) => reason,
      getIOSAppLink: () => '',
      getAndroidAppLink: () => '',
      isDryRun: () => false,
      getAirportRoutes: () => [],
      getAirportSchedule: () => '0 0 6,12,18 * * *',
      getSmartLinkBaseUrl: () => '',
      buildSmartLink: () => '',
      getCampaignMapping: () => ({ campaign: 'widget', cta: 'Know before you leave. Check live departures from your Home Screen.' }),
      getSmartLinkCooldownMinutes: () => 120,
      getDailyTweetBudget: () => 50
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  /**
   * Property 1: API URL Construction Format
   * 
   * For any station code, base URL, access token, and number of rows,
   * the constructed API URL should match the format:
   * {baseUrl}/delays/{stationCode}/to/LON/{numRows}?accessToken={token}&expand=true
   * 
   * **Validates: Requirements 2.1**
   */
  describe('Property 1: API URL Construction Format', () => {
    it('should construct API URL in correct format for any valid inputs', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()), // stationCode
          fc.webUrl({ validSchemes: ['https'] }), // baseUrl
          fc.string({ minLength: 10, maxLength: 50 }), // accessToken
          fc.integer({ min: 1, max: 100 }), // numRows
          async (stationCode, baseUrl, accessToken, numRows) => {
            // Create mock config
            const config = createMockConfig(baseUrl, accessToken, numRows)
            const monitor = new DelayMonitor(config)

            // Mock axios to capture the URL
            let capturedUrl = ''
            mockedAxios.get.mockImplementation((url: string) => {
              capturedUrl = url
              return Promise.resolve({
                data: { delayedTrains: [] },
                status: 200,
                statusText: 'OK',
                headers: {},
                config: {} as any
              })
            })

            // Call checkDelays
            await monitor.checkDelays(stationCode)

            // Verify URL format - now uses bidirectional routing
            // During outbound period (before 15:00), URL is: {station}/to/{terminal}
            // The mock returns 'PAD' as terminal for any station
            const expectedUrl = `${baseUrl}/delays/${stationCode}/to/PAD/${numRows}?accessToken=${accessToken}&expand=true`
            expect(capturedUrl).toBe(expectedUrl)
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 4: Accept Header Inclusion
   * 
   * For any API request to OnRails, the request should include
   * the header Accept: application/json
   * 
   * **Validates: Requirements 2.6**
   */
  describe('Property 4: Accept Header Inclusion', () => {
    it('should include Accept: application/json header in all API requests', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.webUrl({ validSchemes: ['https'] }),
          fc.string({ minLength: 10, maxLength: 50 }),
          fc.integer({ min: 1, max: 100 }),
          async (stationCode, baseUrl, accessToken, numRows) => {
            const config = createMockConfig(baseUrl, accessToken, numRows)
            const monitor = new DelayMonitor(config)

            // Mock axios to capture headers
            let capturedHeaders: any = {}
            mockedAxios.get.mockImplementation((_url: string, axiosConfig?: any) => {
              capturedHeaders = axiosConfig?.headers || {}
              return Promise.resolve({
                data: { delayedTrains: [] },
                status: 200,
                statusText: 'OK',
                headers: {},
                config: {} as any
              })
            })

            await monitor.checkDelays(stationCode)

            // Verify Accept header
            expect(capturedHeaders['Accept']).toBe('application/json')
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 5: Delay Detection from Non-Empty Array
   * 
   * For any API response where delayedTrains contains one or more entries,
   * delay monitor should detect delays and return non-null DelayInfo
   * 
   * **Validates: Requirements 3.1**
   */
  describe('Property 5: Delay Detection from Non-Empty Array', () => {
    it('should return non-null DelayInfo when delayedTrains array is non-empty', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.record({
              message: fc.string({ minLength: 1, maxLength: 100 })
            }),
            { minLength: 1, maxLength: 20 }
          ),
          async (stationCode, delayedTrains) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            // Mock axios response with non-empty delayedTrains
            mockedAxios.get.mockResolvedValue({
              data: { delayedTrains },
              status: 200,
              statusText: 'OK',
              headers: {},
              config: {} as any
            })

            const result = await monitor.checkDelays(stationCode)

            // Should return non-null DelayInfo
            expect(result).not.toBeNull()
            expect(result).toBeDefined()
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 6: Station Code and Count Extraction
   * 
   * For any API response with delays, extracted DelayInfo should contain
   * correct station code and count should equal delayedTrains.length
   * 
   * **Validates: Requirements 3.3**
   */
  describe('Property 6: Station Code and Count Extraction', () => {
    it('should extract correct station code and delay count', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.record({
              message: fc.string({ minLength: 1, maxLength: 100 })
            }),
            { minLength: 1, maxLength: 20 }
          ),
          async (stationCode, delayedTrains) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            mockedAxios.get.mockResolvedValue({
              data: { delayedTrains },
              status: 200,
              statusText: 'OK',
              headers: {},
              config: {} as any
            })

            const result = await monitor.checkDelays(stationCode)

            expect(result).not.toBeNull()
            if (result) {
              // Station code should match
              expect(result.stationCode).toBe(stationCode)
              
              // Delay count should equal array length
              expect(result.delayedCount).toBe(delayedTrains.length)
              
              // Destination should always be LON
              expect(result.destination).toBe('LON')
            }
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 7: Disruption Type Classification
   * 
   * For any delayed train message, if message contains "cancel" (case-insensitive),
   * disruption type should be 'cancellations', otherwise 'delays'
   * 
   * **Validates: Requirements 3.5**
   */
  describe('Property 7: Disruption Type Classification', () => {
    it('should classify as cancellations when any message contains "cancel"', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.string({ minLength: 1, maxLength: 50 }),
            { minLength: 1, maxLength: 5 }
          ),
          fc.constantFrom('cancel', 'Cancel', 'CANCEL', 'cancelled', 'Cancellation'),
          async (stationCode, otherMessages, cancelWord) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            // Create delayed trains with at least one cancellation message
            const delayedTrains = [
              ...otherMessages.map(msg => ({ message: msg })),
              { message: `Train ${cancelWord} due to issues` }
            ]

            mockedAxios.get.mockResolvedValue({
              data: { delayedTrains },
              status: 200,
              statusText: 'OK',
              headers: {},
              config: {} as any
            })

            const result = await monitor.checkDelays(stationCode)

            expect(result).not.toBeNull()
            if (result) {
              expect(result.disruptionType).toBe('cancellations')
            }
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should classify as delays when no message contains "cancel"', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.string({ minLength: 1, maxLength: 50 })
              .filter(s => !s.toLowerCase().includes('cancel')),
            { minLength: 1, maxLength: 10 }
          ),
          async (stationCode, messages) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            const delayedTrains = messages.map(msg => ({ message: msg }))

            mockedAxios.get.mockResolvedValue({
              data: { delayedTrains },
              status: 200,
              statusText: 'OK',
              headers: {},
              config: {} as any
            })

            const result = await monitor.checkDelays(stationCode)

            expect(result).not.toBeNull()
            if (result) {
              expect(result.disruptionType).toBe('delays')
            }
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 3: JSON Response Parsing
   * 
   * For any valid JSON response containing delayedTrains array,
   * delay monitor should successfully extract array without errors
   * 
   * **Validates: Requirements 2.3**
   */
  describe('Property 3: JSON Response Parsing', () => {
    it('should successfully parse valid JSON responses with delayedTrains array', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.record({
              message: fc.string({ minLength: 0, maxLength: 100 })
            }),
            { minLength: 0, maxLength: 20 }
          ),
          async (stationCode, delayedTrains) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            // Create valid API response
            const apiResponse: OnRailsApiResponse = { delayedTrains }

            mockedAxios.get.mockResolvedValue({
              data: apiResponse,
              status: 200,
              statusText: 'OK',
              headers: {},
              config: {} as any
            })

            // Should not throw
            const result = await monitor.checkDelays(stationCode)

            // Result should be null if empty array, non-null otherwise
            if (delayedTrains.length === 0) {
              expect(result).toBeNull()
            } else {
              expect(result).not.toBeNull()
            }
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 20: HTTP Request Failure Logging
   * 
   * For any HTTP request to OnRails API that fails, system should log
   * station code, HTTP status code, and error message
   * 
   * **Validates: Requirements 7.1**
   */
  describe('Property 20: HTTP Request Failure Logging', () => {
    it('should log station code and status code on HTTP failures', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.integer({ min: 400, max: 599 }), // HTTP error codes
          async (stationCode, statusCode) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            // Spy on console.error
            const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

            // Mock axios to return HTTP error
            const axiosError: any = {
              isAxiosError: true,
              response: {
                status: statusCode,
                data: 'Error response'
              },
              message: `Request failed with status code ${statusCode}`
            }
            mockedAxios.get.mockRejectedValue(axiosError)
            ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

            const result = await monitor.checkDelays(stationCode)

            // Should return null on error
            expect(result).toBeNull()

            // Should log error with station code and status code
            expect(consoleErrorSpy).toHaveBeenCalled()
            const loggedMessage = consoleErrorSpy.mock.calls[0][0]
            expect(loggedMessage).toContain(stationCode)
            expect(loggedMessage).toContain(statusCode.toString())

            consoleErrorSpy.mockRestore()
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 21: JSON Parsing Failure Logging
   * 
   * For any API response that fails JSON parsing, system should log
   * station code and first 120 characters of response body
   * 
   * **Validates: Requirements 7.2**
   */
  describe('Property 21: JSON Parsing Failure Logging', () => {
    it('should log station code and response preview on JSON parsing failures', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.string({ minLength: 50, maxLength: 200 }), // Invalid JSON response
          async (stationCode, invalidResponse) => {
            const config = createMockConfig('https://api.example.com', 'token123', 10)
            const monitor = new DelayMonitor(config)

            // Spy on console.error
            const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

            // Mock axios to return response with JSON parsing error
            const axiosError: any = {
              isAxiosError: true,
              response: {
                status: 200,
                data: invalidResponse
              },
              message: 'JSON parsing error'
            }
            mockedAxios.get.mockRejectedValue(axiosError)
            ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

            const result = await monitor.checkDelays(stationCode)

            // Should return null on error
            expect(result).toBeNull()

            // Should log error with station code
            expect(consoleErrorSpy).toHaveBeenCalled()
            const loggedMessage = consoleErrorSpy.mock.calls[0][0]
            expect(loggedMessage).toContain(stationCode)

            consoleErrorSpy.mockRestore()
          }
        ),
        { numRuns: 100 }
      )
    })
  })
})
