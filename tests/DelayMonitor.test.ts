import axios from 'axios'
import { DelayMonitor } from '../src/services/DelayMonitor'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { OnRailsApiResponse } from '../src/models/OnRailsApiResponse'

// Mock axios
jest.mock('axios')
const mockedAxios = axios as jest.Mocked<typeof axios>

/**
 * Unit tests for Delay Monitor
 * Feature: onrails-auto-tweet
 */
describe('DelayMonitor - Unit Tests', () => {
  // Mock configuration service
  const mockConfig: IConfigurationService = {
    getOnRailsBaseUrl: () => 'https://onrails.azurewebsites.net',
    getOnRailsAccessToken: () => 'test-token-123',
    getNumRows: () => 10,
    getStationCodes: () => ['CLJ', 'BTN', 'RDG'],
    getStationRoutes: () => ({ CLJ: 'VIC', BTN: 'VIC', RDG: 'PAD' }),
    getFixedRoutes: () => [],
    getDirectionSwitchTime: () => '15:00',
    getActiveStartTime: () => '06:00',
    getActiveEndTime: () => '21:00',
    isWithinActiveHours: () => true,
    isOutboundPeriod: () => true,
    getPollingSchedule: () => '0 */5 * * * *',
    getTwitterConsumerKey: () => 'consumer-key',
    getTwitterConsumerSecret: () => 'consumer-secret',
    getTwitterAccessToken: () => 'access-token',
    getTwitterAccessTokenSecret: () => 'access-token-secret',
    getBlueskyIdentifier: () => '',
    getBlueskyAppPassword: () => '',
    isBlueskyEnabled: () => false,
    getStationHashtags: () => [],
    getOperatorHashtag: () => '',
    getAirportHashtag: () => '',
    getDelayReasonMapping: (reason: string) => reason,
    getIOSAppLink: () => 'https://ios.app',
    getAndroidAppLink: () => 'https://android.app',
    isDryRun: () => false,
    getAirportRoutes: () => [],
    getAirportSchedule: () => '0 0 6,12,18 * * *',
    getSmartLinkBaseUrl: () => '',
    buildSmartLink: () => '',
    getCampaignMapping: () => ({ campaign: 'widget', cta: 'Know before you leave. Check live departures from your Home Screen.' }),
    getSmartLinkCooldownMinutes: () => 120,
    getDailyTweetBudget: () => 50
  }

  let monitor: DelayMonitor

  beforeEach(() => {
    jest.clearAllMocks()
    monitor = new DelayMonitor(mockConfig)
  })

  describe('checkDelays', () => {
    it('should parse valid API response with delays', async () => {
      const apiResponse: OnRailsApiResponse = {
        delayedTrains: [
          { message: 'Train delayed by 10 minutes' },
          { message: 'Train delayed by 15 minutes' }
        ]
      }

      mockedAxios.get.mockResolvedValue({
        data: apiResponse,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const result = await monitor.checkDelays('CLJ')

      expect(result).not.toBeNull()
      expect(result?.stationCode).toBe('CLJ')
      expect(result?.destination).toBe('LON')
      expect(result?.delayedCount).toBe(2)
      expect(result?.disruptionType).toBe('delays')
      expect(result?.timestamp).toBeInstanceOf(Date)
    })

    it('should parse valid API response with no delays', async () => {
      const apiResponse: OnRailsApiResponse = {
        delayedTrains: []
      }

      mockedAxios.get.mockResolvedValue({
        data: apiResponse,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const result = await monitor.checkDelays('BTN')

      expect(result).toBeNull()
    })

    it('should return null when delayedTrains array is empty', async () => {
      const apiResponse: OnRailsApiResponse = {
        delayedTrains: []
      }

      mockedAxios.get.mockResolvedValue({
        data: apiResponse,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const result = await monitor.checkDelays('RDG')

      expect(result).toBeNull()
    })

    it('should return null when delayedTrains field is null', async () => {
      const apiResponse = {
        delayedTrains: null
      }

      mockedAxios.get.mockResolvedValue({
        data: apiResponse,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const result = await monitor.checkDelays('GTW')

      expect(result).toBeNull()
    })

    it('should classify as cancellations when message contains "cancel"', async () => {
      const apiResponse: OnRailsApiResponse = {
        delayedTrains: [
          { message: 'Train cancelled due to staff shortage' },
          { message: 'Train delayed by 5 minutes' }
        ]
      }

      mockedAxios.get.mockResolvedValue({
        data: apiResponse,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const result = await monitor.checkDelays('CLJ')

      expect(result).not.toBeNull()
      expect(result?.disruptionType).toBe('cancellations')
    })

    it('should classify as delays when no message contains "cancel"', async () => {
      const apiResponse: OnRailsApiResponse = {
        delayedTrains: [
          { message: 'Train delayed by 10 minutes' },
          { message: 'Train delayed by 15 minutes' }
        ]
      }

      mockedAxios.get.mockResolvedValue({
        data: apiResponse,
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const result = await monitor.checkDelays('BTN')

      expect(result).not.toBeNull()
      expect(result?.disruptionType).toBe('delays')
    })

    it('should log error and return null on malformed JSON response', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 200,
          data: 'Invalid JSON response'
        },
        message: 'JSON parsing error'
      }
      mockedAxios.get.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const result = await monitor.checkDelays('RDG')

      expect(result).toBeNull()
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('RDG')

      consoleErrorSpy.mockRestore()
    })

    it('should log error and return null on network timeout', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        code: 'ECONNABORTED',
        message: 'timeout of 10000ms exceeded'
      }
      mockedAxios.get.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const result = await monitor.checkDelays('GTW')

      expect(result).toBeNull()
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('timeout')
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('GTW')

      consoleErrorSpy.mockRestore()
    })

    it('should log error and return null on HTTP 404', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 404,
          data: 'Not found'
        },
        message: 'Request failed with status code 404'
      }
      mockedAxios.get.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const result = await monitor.checkDelays('HXX')

      expect(result).toBeNull()
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('HXX')
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('404')

      consoleErrorSpy.mockRestore()
    })

    it('should log error and return null on HTTP 500', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 500,
          data: 'Internal server error'
        },
        message: 'Request failed with status code 500'
      }
      mockedAxios.get.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const result = await monitor.checkDelays('CLJ')

      expect(result).toBeNull()
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('CLJ')
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('500')

      consoleErrorSpy.mockRestore()
    })

    it('should construct correct API URL', async () => {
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

      await monitor.checkDelays('BTN')

      expect(capturedUrl).toBe(
        'https://onrails.azurewebsites.net/delays/BTN/to/LON/10?accessToken=test-token-123&expand=true'
      )
    })

    it('should include Accept header and timeout in request', async () => {
      let capturedConfig: any = {}
      mockedAxios.get.mockImplementation((_url: string, config?: any) => {
        capturedConfig = config
        return Promise.resolve({
          data: { delayedTrains: [] },
          status: 200,
          statusText: 'OK',
          headers: {},
          config: {} as any
        })
      })

      await monitor.checkDelays('RDG')

      expect(capturedConfig.headers['Accept']).toBe('application/json')
      expect(capturedConfig.timeout).toBe(10000)
    })
  })
})
