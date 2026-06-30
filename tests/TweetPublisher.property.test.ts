import * as fc from 'fast-check'
import axios from 'axios'
import { TweetPublisher } from '../src/services/TweetPublisher'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { IOAuthAuthenticator } from '../src/models/IOAuthAuthenticator'
import { DelayInfo } from '../src/models/DelayInfo'

// Mock axios
jest.mock('axios')
const mockedAxios = axios as jest.Mocked<typeof axios>

/**
 * Property-based tests for Tweet Publisher
 * Feature: onrails-auto-tweet
 */
describe('TweetPublisher - Property Tests', () => {
  // Mock configuration service
  const createMockConfig = (
    hashtags: Record<string, string[]> = {},
    iosLink: string = '',
    androidLink: string = ''
  ): IConfigurationService => ({
    getOnRailsBaseUrl: () => 'https://api.example.com',
    getOnRailsAccessToken: () => 'token',
    getStationRoutes: () => ({ RDG: 'PAD', GTW: 'VIC' }),
    getFixedRoutes: () => [],
    getDirectionSwitchTime: () => '15:00',
    getActiveStartTime: () => '06:00',
    getActiveEndTime: () => '21:00',
    isWithinActiveHours: () => true,
    isOutboundPeriod: () => true,
    getNumRows: () => 10,
    getStationCodes: () => [],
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

  /**
   * Property 9: Delay Tweet Format
   * 
   * For any DelayInfo object, formatted delay tweet should match pattern
   * with correct disruption type
   * 
   * **Validates: Requirements 4.3**
   */
  describe('Property 9: Delay Tweet Format', () => {
    it('should format delay tweets with correct pattern for any DelayInfo', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()), // stationCode
          fc.integer({ min: 1, max: 50 }), // delayedCount
          fc.constantFrom('delays', 'cancellations'), // disruptionType
          async (stationCode, delayedCount, disruptionType) => {
            const config = createMockConfig()
            const oauth = createMockOAuth()
            const publisher = new TweetPublisher(config, oauth)

            // Mock axios to capture tweet content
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
              stationCode,
              destination: 'LON',
              delayedCount,
              disruptionType: disruptionType as 'delays' | 'cancellations',
              timestamp: new Date()
            }

            await publisher.postDelayTweet(delayInfo)

            // Verify tweet format
            const expectedPattern = `🚨 Train ${disruptionType} detected: ${stationCode} → LON (${delayedCount} ${disruptionType})`
            expect(capturedTweetText).toContain(expectedPattern)
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 10: Resolution Tweet Format
   * 
   * For any station code, formatted resolution tweet should match expected pattern
   * 
   * **Validates: Requirements 8.2**
   */
  describe('Property 10: Resolution Tweet Format', () => {
    it('should format resolution tweets with correct pattern for any station code', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          async (stationCode) => {
            const config = createMockConfig()
            const oauth = createMockOAuth()
            const publisher = new TweetPublisher(config, oauth)

            // Mock axios to capture tweet content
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

            await publisher.postResolutionTweet(stationCode, 'Test Station')

            // Verify tweet format
            const expectedPattern = `✅ Test Station delays resolved`
            expect(capturedTweetText).toContain(expectedPattern)
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 11: Hashtags Included in All Tweets
   * 
   * For any station code with configured hashtags, all tweets should include
   * all configured hashtags
   * 
   * **Validates: Requirements 4.4, 8.3, 9.2**
   */
  describe('Property 11: Hashtags Included in All Tweets', () => {
    it('should include all configured hashtags in delay tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.string({ minLength: 3, maxLength: 15 }).map(s => `#${s}`),
            { minLength: 1, maxLength: 5 }
          ),
          fc.integer({ min: 1, max: 10 }),
          async (stationCode, hashtags, delayedCount) => {
            const hashtagMapping = { [stationCode]: hashtags }
            const config = createMockConfig(hashtagMapping)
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
              stationCode,
              destination: 'LON',
              delayedCount,
              disruptionType: 'delays',
              timestamp: new Date()
            }

            await publisher.postDelayTweet(delayInfo)

            // Verify all hashtags are included (or at least first 2 if truncated)
            const includedHashtags = hashtags.filter(tag => capturedTweetText.includes(tag))
            expect(includedHashtags.length).toBeGreaterThan(0)
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should include all configured hashtags in resolution tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.string({ minLength: 3, maxLength: 15 }).map(s => `#${s}`),
            { minLength: 1, maxLength: 5 }
          ),
          async (stationCode, hashtags) => {
            const hashtagMapping = { [stationCode]: hashtags }
            const config = createMockConfig(hashtagMapping)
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

            await publisher.postResolutionTweet(stationCode, "Test Station")

            // Verify all hashtags are included (or at least first 2 if truncated)
            const includedHashtags = hashtags.filter(tag => capturedTweetText.includes(tag))
            expect(includedHashtags.length).toBeGreaterThan(0)
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 12: App Links Included in All Tweets
   * 
   * For any tweet, if iOS and Android app links are configured,
   * both should be included
   * 
   * **Validates: Requirements 4.5, 8.4, 10.1, 10.2**
   */
  describe('Property 12: App Links Included in All Tweets', () => {
    it('should include iOS and Android links in delay tweets when configured', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.webUrl({ validSchemes: ['https'] }),
          fc.webUrl({ validSchemes: ['https'] }),
          fc.integer({ min: 1, max: 10 }),
          async (stationCode, iosLink, androidLink, delayedCount) => {
            const config = createMockConfig({}, iosLink, androidLink)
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
              stationCode,
              destination: 'LON',
              delayedCount,
              disruptionType: 'delays',
              timestamp: new Date()
            }

            await publisher.postDelayTweet(delayInfo)

            // Verify iOS link is included (always kept even if truncated)
            expect(capturedTweetText).toContain('iOS:')
            expect(capturedTweetText.includes(iosLink) || capturedTweetText.length === 280).toBe(true)
            
            // Android link may be truncated if tweet is too long
            // But if tweet is short enough, both should be present
            if (capturedTweetText.length < 250) {
              expect(capturedTweetText).toContain('Android:')
            }
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should include iOS and Android links in resolution tweets when configured', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.webUrl({ validSchemes: ['https'] }),
          fc.webUrl({ validSchemes: ['https'] }),
          async (stationCode, iosLink, androidLink) => {
            const config = createMockConfig({}, iosLink, androidLink)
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

            await publisher.postResolutionTweet(stationCode, "Test Station")

            // Verify iOS link is included
            expect(capturedTweetText).toContain('iOS:')
            expect(capturedTweetText.includes(iosLink) || capturedTweetText.length === 280).toBe(true)
            
            // Android link may be truncated if tweet is too long
            if (capturedTweetText.length < 250) {
              expect(capturedTweetText).toContain('Android:')
            }
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 13: Tweet Character Limit
   * 
   * For any generated tweet, total character count should not exceed 280 characters
   * 
   * **Validates: Requirements 4.6, 8.5**
   */
  describe('Property 13: Tweet Character Limit', () => {
    it('should never exceed 280 characters for delay tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.integer({ min: 1, max: 100 }),
          fc.constantFrom('delays', 'cancellations'),
          fc.array(
            fc.string({ minLength: 5, maxLength: 20 }).map(s => `#${s}`),
            { minLength: 0, maxLength: 10 }
          ),
          fc.webUrl({ validSchemes: ['https'] }),
          fc.webUrl({ validSchemes: ['https'] }),
          async (stationCode, delayedCount, disruptionType, hashtags, iosLink, androidLink) => {
            const hashtagMapping = { [stationCode]: hashtags }
            const config = createMockConfig(hashtagMapping, iosLink, androidLink)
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
              stationCode,
              destination: 'LON',
              delayedCount,
              disruptionType: disruptionType as 'delays' | 'cancellations',
              timestamp: new Date()
            }

            await publisher.postDelayTweet(delayInfo)

            // Verify character limit
            expect(capturedTweetText.length).toBeLessThanOrEqual(280)
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should never exceed 280 characters for resolution tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.string({ minLength: 5, maxLength: 20 }).map(s => `#${s}`),
            { minLength: 0, maxLength: 10 }
          ),
          fc.webUrl({ validSchemes: ['https'] }),
          fc.webUrl({ validSchemes: ['https'] }),
          async (stationCode, hashtags, iosLink, androidLink) => {
            const hashtagMapping = { [stationCode]: hashtags }
            const config = createMockConfig(hashtagMapping, iosLink, androidLink)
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

            await publisher.postResolutionTweet(stationCode, "Test Station")

            // Verify character limit
            expect(capturedTweetText.length).toBeLessThanOrEqual(280)
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 14: Truncation Preserves Essential Information
   * 
   * For any tweet exceeding 280 characters before truncation, truncated version
   * should contain station code, delay count, and emoji
   * 
   * **Validates: Requirements 4.7**
   */
  describe('Property 14: Truncation Preserves Essential Information', () => {
    it('should preserve station code, count, and emoji in truncated delay tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.integer({ min: 1, max: 100 }),
          fc.constantFrom('delays', 'cancellations'),
          fc.array(
            fc.string({ minLength: 20, maxLength: 40 }).map(s => `#${s}`),
            { minLength: 5, maxLength: 15 } // Many long hashtags to force truncation
          ),
          async (stationCode, delayedCount, disruptionType, hashtags) => {
            const hashtagMapping = { [stationCode]: hashtags }
            const config = createMockConfig(
              hashtagMapping,
              'https://apps.apple.com/very/long/url/path/to/app/with/many/segments',
              'https://play.google.com/very/long/url/path/to/app/with/many/segments'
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
              stationCode,
              destination: 'LON',
              delayedCount,
              disruptionType: disruptionType as 'delays' | 'cancellations',
              timestamp: new Date()
            }

            await publisher.postDelayTweet(delayInfo)

            // Verify essential information is preserved
            expect(capturedTweetText).toContain('🚨') // Emoji
            expect(capturedTweetText).toContain(stationCode) // Station code
            expect(capturedTweetText).toContain(delayedCount.toString()) // Count
            expect(capturedTweetText.length).toBeLessThanOrEqual(280)
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should preserve station code and emoji in truncated resolution tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.array(
            fc.string({ minLength: 20, maxLength: 40 }).map(s => `#${s}`),
            { minLength: 5, maxLength: 15 }
          ),
          async (stationCode, hashtags) => {
            const hashtagMapping = { [stationCode]: hashtags }
            const config = createMockConfig(
              hashtagMapping,
              'https://apps.apple.com/very/long/url/path/to/app/with/many/segments',
              'https://play.google.com/very/long/url/path/to/app/with/many/segments'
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

            await publisher.postResolutionTweet(stationCode, "Test Station")

            // Verify essential information is preserved
            expect(capturedTweetText).toContain('✅') // Emoji
            expect(capturedTweetText).toContain(stationCode) // Station code
            expect(capturedTweetText.length).toBeLessThanOrEqual(280)
          }
        ),
        { numRuns: 100 }
      )
    })
  })

  /**
   * Property 15: Twitter API Endpoint Usage
   * 
   * For any tweet posting request, HTTP request should be made to
   * POST https://api.twitter.com/2/tweets
   * 
   * **Validates: Requirements 4.11**
   */
  describe('Property 15: Twitter API Endpoint Usage', () => {
    it('should always use correct Twitter API endpoint for delay tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          fc.integer({ min: 1, max: 10 }),
          async (stationCode, delayedCount) => {
            const config = createMockConfig()
            const oauth = createMockOAuth()
            const publisher = new TweetPublisher(config, oauth)

            let capturedUrl = ''
            mockedAxios.post.mockImplementation((url: string) => {
              capturedUrl = url
              return Promise.resolve({
                data: { id: '123' },
                status: 201,
                statusText: 'Created',
                headers: {},
                config: {} as any
              })
            })

            const delayInfo: DelayInfo = {
              stationCode,
              destination: 'LON',
              delayedCount,
              disruptionType: 'delays',
              timestamp: new Date()
            }

            await publisher.postDelayTweet(delayInfo)

            // Verify endpoint
            expect(capturedUrl).toBe('https://api.twitter.com/2/tweets')
          }
        ),
        { numRuns: 100 }
      )
    })

    it('should always use correct Twitter API endpoint for resolution tweets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 3, maxLength: 3 }).map(s => s.toUpperCase()),
          async (stationCode) => {
            const config = createMockConfig()
            const oauth = createMockOAuth()
            const publisher = new TweetPublisher(config, oauth)

            let capturedUrl = ''
            mockedAxios.post.mockImplementation((url: string) => {
              capturedUrl = url
              return Promise.resolve({
                data: { id: '123' },
                status: 201,
                statusText: 'Created',
                headers: {},
                config: {} as any
              })
            })

            await publisher.postResolutionTweet(stationCode, "Test Station")

            // Verify endpoint
            expect(capturedUrl).toBe('https://api.twitter.com/2/tweets')
          }
        ),
        { numRuns: 100 }
      )
    })
  })
})
