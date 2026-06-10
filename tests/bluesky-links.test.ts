import { BlueskyPublisher } from '../src/services/BlueskyPublisher'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { ISmartLinkCooldownTracker } from '../src/models/SmartLink'
import { DelayInfo } from '../src/models/DelayInfo'
import axios from 'axios'

jest.mock('axios')
const mockedAxios = axios as jest.Mocked<typeof axios>

describe('Bluesky Link Facets', () => {
  const createMockConfig = (overrides?: Partial<IConfigurationService>): IConfigurationService => ({
    getOnRailsBaseUrl: () => 'https://api.example.com',
    getOnRailsAccessToken: () => 'test-token',
    getStationRoutes: () => ({}),
    getFixedRoutes: () => [],
    getStationCodes: () => [],
    getDirectionSwitchTime: () => '15:00',
    getActiveStartTime: () => '06:00',
    getActiveEndTime: () => '21:00',
    isWithinActiveHours: () => true,
    isOutboundPeriod: () => true,
    getNumRows: () => 10,
    getPollingSchedule: () => '0 */5 * * * *',
    getTwitterConsumerKey: () => 'test-key',
    getTwitterConsumerSecret: () => 'test-secret',
    getTwitterAccessToken: () => 'test-token',
    getTwitterAccessTokenSecret: () => 'test-token-secret',
    getBlueskyIdentifier: () => 'test.bsky.social',
    getBlueskyAppPassword: () => 'test-password',
    isBlueskyEnabled: () => true,
    getStationHashtags: () => [],
    getOperatorHashtag: () => '',
    getAirportHashtag: () => '',
    getDelayReasonMapping: (reason: string) => reason,
    getIOSAppLink: () => 'https://apple.co/4bPigEE',
    getAndroidAppLink: () => 'https://goo.gl/18xEYa',
    isDryRun: () => false,
    getAirportRoutes: () => [],
    getAirportSchedule: () => '0 0 6,12,18 * * *',
    getSmartLinkBaseUrl: () => '',
    buildSmartLink: () => '',
    getCampaignMapping: () => ({ campaign: 'widget', cta: 'Know before you leave.' }),
    getSmartLinkCooldownMinutes: () => 120,
    getDailyTweetBudget: () => 50,
    ...overrides
  })

  const createMockCooldownTracker = (): ISmartLinkCooldownTracker => ({
    isOnCooldown: () => false,
    recordLink: jest.fn(),
    reset: jest.fn()
  })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should include link facets for URLs in posts', async () => {
    const config = createMockConfig()
    const publisher = new BlueskyPublisher(config, 'test.bsky.social', 'test-password')

    // Mock authentication
    mockedAxios.post.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        data: { accessJwt: 'test-jwt-token' }
      })
    )

    // Mock post creation and capture the request
    let capturedRecord: any = null
    mockedAxios.post.mockImplementationOnce((_url: string, data: any) => {
      capturedRecord = data.record
      return Promise.resolve({
        status: 200,
        data: { uri: 'at://test', cid: 'test-cid' }
      })
    })

    const delayInfo: DelayInfo = {
      stationCode: 'RDG',
      destination: 'PAD',
      delayedCount: 1,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Reading',
      trains: [{
        serviceId: 'test-123',
        destinationName: 'London Paddington',
        destinationCode: 'PAD',
        scheduledDeparture: '10:30',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 15,
        delayReason: 'Signal failure',
        isCancelled: false,
        operatorCode: 'GW'
      }]
    }

    await publisher.postDelayPost(delayInfo)

    // Verify facets were added
    expect(capturedRecord).toBeDefined()
    expect(capturedRecord.facets).toBeDefined()
    expect(capturedRecord.facets.length).toBeGreaterThan(0)

    // Verify iOS link facet
    const iosLinkFacet = capturedRecord.facets.find((f: any) => 
      f.features[0].uri === 'https://apple.co/4bPigEE'
    )
    expect(iosLinkFacet).toBeDefined()
    expect(iosLinkFacet.features[0].$type).toBe('app.bsky.richtext.facet#link')

    // Verify Android link facet
    const androidLinkFacet = capturedRecord.facets.find((f: any) => 
      f.features[0].uri === 'https://goo.gl/18xEYa'
    )
    expect(androidLinkFacet).toBeDefined()
    expect(androidLinkFacet.features[0].$type).toBe('app.bsky.richtext.facet#link')
  })

  it('should handle posts without links', async () => {
    const config = createMockConfig()
    const publisher = new BlueskyPublisher(config, 'test.bsky.social', 'test-password')

    // Mock authentication
    mockedAxios.post.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        data: { accessJwt: 'test-jwt-token' }
      })
    )

    // Mock post creation
    let capturedRecord: any = null
    mockedAxios.post.mockImplementationOnce((_url: string, data: any) => {
      capturedRecord = data.record
      return Promise.resolve({
        status: 200,
        data: { uri: 'at://test', cid: 'test-cid' }
      })
    })

    await publisher.postResolutionPost('RDG', 'Reading')

    // Verify no facets for resolution posts (they don't have links)
    expect(capturedRecord).toBeDefined()
    expect(capturedRecord.facets).toBeUndefined()
  })

  it('should create correct facet for smart link URL with query params', async () => {
    const smartLinkUrl = 'https://onrails.azurewebsites.net/go/widget?s=bluesky&c=wok_delay'
    const config = createMockConfig({
      getSmartLinkBaseUrl: () => 'https://onrails.azurewebsites.net',
      buildSmartLink: () => smartLinkUrl,
      getCampaignMapping: () => ({ campaign: 'widget', cta: 'Know before you leave. Check live departures from your Home Screen.' }),
      getIOSAppLink: () => '',
      getAndroidAppLink: () => ''
    })
    const cooldownTracker = createMockCooldownTracker()
    const publisher = new BlueskyPublisher(config, 'test.bsky.social', 'test-password', cooldownTracker)

    // Mock authentication
    mockedAxios.post.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        data: { accessJwt: 'test-jwt-token' }
      })
    )

    // Mock post creation and capture the request
    let capturedRecord: any = null
    mockedAxios.post.mockImplementationOnce((_url: string, data: any) => {
      capturedRecord = data.record
      return Promise.resolve({
        status: 200,
        data: { uri: 'at://test', cid: 'test-cid' }
      })
    })

    const delayInfo: DelayInfo = {
      stationCode: 'WOK',
      destination: 'WAT',
      delayedCount: 1,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Woking',
      trains: [{
        serviceId: 'test-456',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:15',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 10,
        delayReason: 'Awaiting train crew',
        isCancelled: false,
        operatorCode: 'SW'
      }]
    }

    await publisher.postDelayPost(delayInfo)

    // Verify facets were created
    expect(capturedRecord).toBeDefined()
    expect(capturedRecord.facets).toBeDefined()
    expect(capturedRecord.facets.length).toBeGreaterThan(0)

    // Verify the smart link facet
    const smartLinkFacet = capturedRecord.facets.find((f: any) =>
      f.features[0].uri === smartLinkUrl
    )
    expect(smartLinkFacet).toBeDefined()
    expect(smartLinkFacet.features[0].$type).toBe('app.bsky.richtext.facet#link')

    // Verify byte positions are correct
    const postText = capturedRecord.text
    const encoder = new TextEncoder()
    const beforeLink = postText.substring(0, postText.indexOf(smartLinkUrl))
    const expectedByteStart = encoder.encode(beforeLink).length
    const expectedByteEnd = expectedByteStart + encoder.encode(smartLinkUrl).length

    expect(smartLinkFacet.index.byteStart).toBe(expectedByteStart)
    expect(smartLinkFacet.index.byteEnd).toBe(expectedByteEnd)
  })

  it('should handle smart link URLs with special characters in query params', async () => {
    const smartLinkUrl = 'https://onrails.azurewebsites.net/go/home-work?s=bluesky&c=gtw_cancel'
    const config = createMockConfig({
      getSmartLinkBaseUrl: () => 'https://onrails.azurewebsites.net',
      buildSmartLink: () => smartLinkUrl,
      getCampaignMapping: () => ({ campaign: 'home-work', cta: 'Live cancellation alerts. Never get stranded.' }),
      getIOSAppLink: () => '',
      getAndroidAppLink: () => ''
    })
    const cooldownTracker = createMockCooldownTracker()
    const publisher = new BlueskyPublisher(config, 'test.bsky.social', 'test-password', cooldownTracker)

    // Mock authentication
    mockedAxios.post.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        data: { accessJwt: 'test-jwt-token' }
      })
    )

    // Mock post creation and capture the request
    let capturedRecord: any = null
    mockedAxios.post.mockImplementationOnce((_url: string, data: any) => {
      capturedRecord = data.record
      return Promise.resolve({
        status: 200,
        data: { uri: 'at://test', cid: 'test-cid' }
      })
    })

    const delayInfo: DelayInfo = {
      stationCode: 'GTW',
      destination: 'VIC',
      delayedCount: 1,
      disruptionType: 'cancellations',
      timestamp: new Date(),
      originName: 'Gatwick Airport',
      trains: [{
        serviceId: 'test-789',
        destinationName: 'London Victoria',
        destinationCode: 'VIC',
        scheduledDeparture: '14:30',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 0,
        cancelReason: 'Staff shortage',
        isCancelled: true,
        operatorCode: 'GX'
      }]
    }

    await publisher.postDelayPost(delayInfo)

    // Verify facets were created for the smart link
    expect(capturedRecord).toBeDefined()
    expect(capturedRecord.facets).toBeDefined()

    // Verify the smart link facet with hyphenated campaign path
    const smartLinkFacet = capturedRecord.facets.find((f: any) =>
      f.features[0].uri === smartLinkUrl
    )
    expect(smartLinkFacet).toBeDefined()
    expect(smartLinkFacet.features[0].$type).toBe('app.bsky.richtext.facet#link')

    // Verify the URL is fully captured including query params
    expect(smartLinkFacet.features[0].uri).toContain('?s=bluesky&c=gtw_cancel')
  })
})
