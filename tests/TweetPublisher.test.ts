import axios from 'axios'
import { TweetPublisher } from '../src/services/TweetPublisher'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { IOAuthAuthenticator } from '../src/models/IOAuthAuthenticator'
import { DelayInfo } from '../src/models/DelayInfo'

// Mock axios
jest.mock('axios')
const mockedAxios = axios as jest.Mocked<typeof axios>

/**
 * Unit tests for Tweet Publisher
 */
describe('TweetPublisher', () => {
  // Mock configuration service
  const createMockConfig = (
    hashtags: Record<string, string[]> = {},
    iosLink: string = '',
    androidLink: string = ''
  ): IConfigurationService => ({
    getOnRailsBaseUrl: () => 'https://api.example.com',
    getOnRailsAccessToken: () => 'token',
    getNumRows: () => 10,
    getStationCodes: () => [],
    getStationRoutes: () => ({}),
    getFixedRoutes: () => [],
    getDirectionSwitchTime: () => '15:00',
    getActiveStartTime: () => '06:00',
    getActiveEndTime: () => '21:00',
    isWithinActiveHours: () => true,
    isOutboundPeriod: () => true,
    getPollingSchedule: () => '0 */5 * * * *',
    getTwitterConsumerKey: () => 'key',
    getTwitterConsumerSecret: () => 'secret',
    getTwitterAccessToken: () => 'token',
    getTwitterAccessTokenSecret: () => 'tokenSecret',
    getBlueskyIdentifier: () => '',
    getBlueskyAppPassword: () => '',
    isBlueskyEnabled: () => false,
    getStationHashtags: (code: string) => hashtags[code] || [],
    getOperatorHashtag: () => '',
    getAirportHashtag: () => '',
    getDelayReasonMapping: (reason: string) => reason,
    getIOSAppLink: () => iosLink,
    getAndroidAppLink: () => androidLink,
    isDryRun: () => false,
    getAirportRoutes: () => [],
    getAirportSchedule: () => '0 0 6,12,18 * * *',
    getSmartLinkBaseUrl: () => '',
    buildSmartLink: () => '',
    getCampaignMapping: () => ({ campaign: 'widget', cta: 'Know before you leave. Check live departures from your Home Screen.' }),
    getSmartLinkCooldownMinutes: () => 120,
    getDailyTweetBudget: () => 50
  })

  // Mock OAuth authenticator
  const createMockOAuth = (): IOAuthAuthenticator => ({
    generateAuthHeader: () => 'OAuth oauth_consumer_key="key"'
  })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('postDelayTweet', () => {
    it('should format and post delay tweet with all components', async () => {
      const config = createMockConfig(
        { CLJ: ['#SouthernRail', '#Thameslink'] },
        'https://apps.apple.com/onrails',
        'https://play.google.com/onrails'
      )
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 5,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(true)
      expect(capturedTweetText).toContain('🚨 Train delays detected: CLJ → LON (5 delays)')
      expect(capturedTweetText).toContain('#SouthernRail')
      expect(capturedTweetText).toContain('#Thameslink')
      expect(capturedTweetText).toContain('iOS: https://apps.apple.com/onrails')
      expect(capturedTweetText).toContain('Android: https://play.google.com/onrails')
    })

    it('should format cancellations correctly', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const delayInfo: DelayInfo = {
        stationCode: 'BTN',
        destination: 'LON',
        delayedCount: 3,
        disruptionType: 'cancellations',
        timestamp: new Date()
      }

      await publisher.postDelayTweet(delayInfo)

      expect(capturedTweetText).toContain('🚨 Train cancellations detected: BTN → LON (3 cancellations)')
    })

    it('should handle station with no hashtags configured', async () => {
      const config = createMockConfig({}, 'https://ios.app', 'https://android.app')
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const delayInfo: DelayInfo = {
        stationCode: 'XYZ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      await publisher.postDelayTweet(delayInfo)

      expect(capturedTweetText).toContain('🚨 Train delays detected: XYZ → LON (2 delays)')
      expect(capturedTweetText).not.toContain('#')
      expect(capturedTweetText).toContain('iOS:')
      expect(capturedTweetText).toContain('Android:')
    })

    it('should handle station with multiple hashtags', async () => {
      const config = createMockConfig(
        { RDG: ['#GWR', '#SouthWesternRailway', '#CrossCountry'] }
      )
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const delayInfo: DelayInfo = {
        stationCode: 'RDG',
        destination: 'LON',
        delayedCount: 7,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      await publisher.postDelayTweet(delayInfo)

      // All hashtags should be included (or at least first 2 if truncated)
      const hashtagCount = (capturedTweetText.match(/#/g) || []).length
      expect(hashtagCount).toBeGreaterThan(0)
    })

    it('should handle missing app links', async () => {
      const config = createMockConfig({ CLJ: ['#SouthernRail'] }, '', '')
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 4,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      await publisher.postDelayTweet(delayInfo)

      expect(capturedTweetText).toContain('🚨 Train delays detected: CLJ → LON (4 delays)')
      expect(capturedTweetText).toContain('#SouthernRail')
      expect(capturedTweetText).not.toContain('iOS:')
      expect(capturedTweetText).not.toContain('Android:')
    })

    it('should truncate very long content to fit 280 character limit', async () => {
      const longHashtags = [
        '#VeryLongHashtagName1',
        '#VeryLongHashtagName2',
        '#VeryLongHashtagName3',
        '#VeryLongHashtagName4',
        '#VeryLongHashtagName5',
        '#VeryLongHashtagName6'
      ]
      const config = createMockConfig(
        { CLJ: longHashtags },
        'https://apps.apple.com/us/app/onrails-train-delays/id123456789',
        'https://play.google.com/store/apps/details?id=com.onrails.app'
      )
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 15,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      await publisher.postDelayTweet(delayInfo)

      // Should be truncated to 280 characters
      expect(capturedTweetText.length).toBeLessThanOrEqual(280)
      
      // Essential information should be preserved
      expect(capturedTweetText).toContain('🚨')
      expect(capturedTweetText).toContain('CLJ')
      expect(capturedTweetText).toContain('15')
    })

    it('should return true on successful tweet post (HTTP 200)', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      mockedAxios.post.mockResolvedValue({
        data: { id: '123' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as any
      })

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(true)
    })

    it('should return true on successful tweet post (HTTP 201)', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      mockedAxios.post.mockResolvedValue({
        data: { id: '123' },
        status: 201,
        statusText: 'Created',
        headers: {},
        config: {} as any
      })

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(true)
    })

    it('should return false on HTTP 429 rate limit error', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 429,
          data: { error: 'Rate limit exceeded' }
        }
      }
      mockedAxios.post.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(false)
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('429')

      consoleErrorSpy.mockRestore()
    })

    it('should return false on HTTP 401 authentication error', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 401,
          data: { error: 'Unauthorized' }
        }
      }
      mockedAxios.post.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(false)
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('401')

      consoleErrorSpy.mockRestore()
    })

    it('should return false on HTTP 500 server error', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 500,
          data: { error: 'Internal server error' }
        }
      }
      mockedAxios.post.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(false)
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('500')

      consoleErrorSpy.mockRestore()
    })

    it('should return false on network error', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        request: {},
        message: 'Network error'
      }
      mockedAxios.post.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const delayInfo: DelayInfo = {
        stationCode: 'CLJ',
        destination: 'LON',
        delayedCount: 2,
        disruptionType: 'delays',
        timestamp: new Date()
      }

      const result = await publisher.postDelayTweet(delayInfo)

      expect(result).toBe(false)
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(consoleErrorSpy.mock.calls[0][0]).toContain('network error')

      consoleErrorSpy.mockRestore()
    })
  })

  describe('postResolutionTweet', () => {
    it('should format and post resolution tweet with all components', async () => {
      const config = createMockConfig(
        { CLJ: ['#SouthernRail', '#Thameslink'] },
        'https://apps.apple.com/onrails',
        'https://play.google.com/onrails'
      )
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      const result = await publisher.postResolutionTweet('CLJ', 'Clapham Junction')

      expect(result).toBe(true)
      expect(capturedTweetText).toContain('✅ Delays at Clapham Junction now resolved. Services returning to normal.')
      expect(capturedTweetText).toContain('#ClaphamJunction')
      // Resolution tweets no longer include app links
      expect(capturedTweetText).not.toContain('iOS:')
      expect(capturedTweetText).not.toContain('Android:')
    })

    it('should handle station with no hashtags', async () => {
      const config = createMockConfig({}, 'https://ios.app', 'https://android.app')
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      let capturedTweetText = ''
      mockedAxios.post.mockImplementation((_url: string, data: any) => {
        capturedTweetText = data.text
        return Promise.resolve({
          data: { id: '123' },
          status: 201,
          statusText: 'Created',
          headers: {},
          config: {} as any
        })
      })

      await publisher.postResolutionTweet('XYZ', 'Unknown Station')

      expect(capturedTweetText).toContain('✅ Delays at Unknown Station now resolved. Services returning to normal.')
      expect(capturedTweetText).toContain('#UnknownStation')
    })

    it('should return true on successful post', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      mockedAxios.post.mockResolvedValue({
        data: { id: '123' },
        status: 201,
        statusText: 'Created',
        headers: {},
        config: {} as any
      })

      const result = await publisher.postResolutionTweet('CLJ', 'Clapham Junction')

      expect(result).toBe(true)
    })

    it('should return false on error', async () => {
      const config = createMockConfig()
      const oauth = createMockOAuth()
      const publisher = new TweetPublisher(config, oauth)

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      const axiosError: any = {
        isAxiosError: true,
        response: {
          status: 500,
          data: { error: 'Server error' }
        }
      }
      mockedAxios.post.mockRejectedValue(axiosError)
      ;(mockedAxios.isAxiosError as any) = jest.fn().mockReturnValue(true)

      const result = await publisher.postResolutionTweet('CLJ', 'Clapham Junction')

      expect(result).toBe(false)
      expect(consoleErrorSpy).toHaveBeenCalled()

      consoleErrorSpy.mockRestore()
    })
  })
})
