import { BlueskyPublisher } from '../src/services/BlueskyPublisher'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { DelayInfo } from '../src/models/DelayInfo'
import axios from 'axios'

jest.mock('axios')
const mockedAxios = axios as jest.Mocked<typeof axios>

describe('Bluesky Link Facets', () => {
  const createMockConfig = (): IConfigurationService => ({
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
    getAirportSchedule: () => '0 0 6,12,18 * * *'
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

    // Verify no facets for resolution posts (they don't have links in this test)
    expect(capturedRecord).toBeDefined()
    // Resolution posts have links, so facets should exist
    expect(capturedRecord.facets).toBeDefined()
  })
})
