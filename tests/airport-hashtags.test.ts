import { TweetPublisher } from '../src/services/TweetPublisher'
import { IConfigurationService } from '../src/models/IConfigurationService'
import { IOAuthAuthenticator } from '../src/models/IOAuthAuthenticator'
import { DelayInfo } from '../src/models/DelayInfo'

describe('Airport Hashtags', () => {
  const createMockConfig = (airportHashtags: Record<string, string> = {}): IConfigurationService => ({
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
    getBlueskyIdentifier: () => '',
    getBlueskyAppPassword: () => '',
    isBlueskyEnabled: () => false,
    getStationHashtags: () => [],
    getOperatorHashtag: (code: string) => code === 'GX' ? '#GatwickExpress' : '',
    getAirportHashtag: (code: string) => airportHashtags[code] || '',
    getDelayReasonMapping: (reason: string) => reason,
    getIOSAppLink: () => 'https://ios.app',
    getAndroidAppLink: () => 'https://android.app',
    isDryRun: () => true,
    getAirportRoutes: () => [],
    getAirportSchedule: () => '0 0 6,12,18 * * *',
    getSmartLinkBaseUrl: () => '',
    buildSmartLink: () => '',
    getCampaignMapping: (_postType: 'delay' | 'cancel' | 'airport') => ({ campaign: 'widget', cta: '' }),
    getSmartLinkCooldownMinutes: () => 120,
    getDailyTweetBudget: () => 50
  })

  const createMockOAuth = (): IOAuthAuthenticator => ({
    generateAuthHeader: () => 'Bearer test-token'
  })

  it('should include airport hashtag for Gatwick origin', async () => {
    const airportHashtags = {
      'GTW': '#GatwickAirport',
      'LGW': '#GatwickAirport'
    }
    
    const config = createMockConfig(airportHashtags)
    const oauth = createMockOAuth()
    const publisher = new TweetPublisher(config, oauth)

    const delayInfo: DelayInfo = {
      stationCode: 'GTW',
      destination: 'VIC',
      delayedCount: 1,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Gatwick Airport',
      trains: [{
        serviceId: 'test-123',
        destinationName: 'London Victoria',
        destinationCode: 'VIC',
        scheduledDeparture: '10:30',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 15,
        delayReason: 'Signal failure',
        isCancelled: false,
        operatorCode: 'GX'
      }]
    }

    // Capture console.log output
    const logs: string[] = []
    const originalLog = console.log
    console.log = (...args: any[]) => {
      logs.push(args.join(' '))
      originalLog(...args)
    }

    await publisher.postDelayTweet(delayInfo)

    console.log = originalLog

    // Find the dry run log
    const dryRunLog = logs.find(log => log.includes('[DRY RUN]'))
    expect(dryRunLog).toBeDefined()
    expect(dryRunLog).toContain('#GatwickAirport')
    expect(dryRunLog).toContain('#GatwickExpress')
  })

  it('should include airport hashtag for Heathrow destination', async () => {
    const airportHashtags = {
      'HXX': '#HeathrowAirport',
      'LHR': '#HeathrowAirport'
    }
    
    const config = createMockConfig(airportHashtags)
    const oauth = createMockOAuth()
    const publisher = new TweetPublisher(config, oauth)

    const delayInfo: DelayInfo = {
      stationCode: 'PAD',
      destination: 'HXX',
      delayedCount: 1,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'London Paddington',
      trains: [{
        serviceId: 'test-456',
        destinationName: 'Heathrow Airport',
        destinationCode: 'HXX',
        scheduledDeparture: '14:20',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 10,
        delayReason: 'Late running train ahead',
        isCancelled: false,
        operatorCode: 'GX'
      }]
    }

    // Capture console.log output
    const logs: string[] = []
    const originalLog = console.log
    console.log = (...args: any[]) => {
      logs.push(args.join(' '))
      originalLog(...args)
    }

    await publisher.postDelayTweet(delayInfo)

    console.log = originalLog

    // Find the dry run log
    const dryRunLog = logs.find(log => log.includes('[DRY RUN]'))
    expect(dryRunLog).toBeDefined()
    expect(dryRunLog).toContain('#HeathrowAirport')
  })

  it('should include airport hashtags for both origin and destination', async () => {
    const airportHashtags = {
      'SSD': '#StanstedAirport',
      'STN': '#StanstedAirport',
      'LTN': '#LutonAirport'
    }
    
    const config = createMockConfig(airportHashtags)
    const oauth = createMockOAuth()
    const publisher = new TweetPublisher(config, oauth)

    const delayInfo: DelayInfo = {
      stationCode: 'SSD',
      destination: 'LTN',
      delayedCount: 1,
      disruptionType: 'delays',
      timestamp: new Date(),
      originName: 'Stansted Airport',
      trains: [{
        serviceId: 'test-789',
        destinationName: 'Luton Airport',
        destinationCode: 'LTN',
        scheduledDeparture: '16:45',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 20,
        isCancelled: true,
        cancelReason: 'Staff shortage',
        operatorCode: 'TL'
      }]
    }

    // Capture console.log output
    const logs: string[] = []
    const originalLog = console.log
    console.log = (...args: any[]) => {
      logs.push(args.join(' '))
      originalLog(...args)
    }

    await publisher.postDelayTweet(delayInfo)

    console.log = originalLog

    // Find the dry run log
    const dryRunLog = logs.find(log => log.includes('[DRY RUN]'))
    expect(dryRunLog).toBeDefined()
    expect(dryRunLog).toContain('#StanstedAirport')
    expect(dryRunLog).toContain('#LutonAirport')
  })
})
