import { ConfigurationService } from '../src/services/ConfigurationService'
import { ConfigurationError } from '../src/utils/ConfigurationError'

describe('ConfigurationService', () => {
  let originalEnv: NodeJS.ProcessEnv
  
  beforeEach(() => {
    // Save original environment
    originalEnv = { ...process.env }
    
    // Clear environment
    Object.keys(process.env).forEach(key => {
      if (key.startsWith('ONRAILS_') || key.startsWith('TWITTER_') || key.startsWith('STATION_') || key.startsWith('DIRECTION_') || key.startsWith('ACTIVE_')) {
        delete process.env[key]
      }
    })
  })
  
  afterEach(() => {
    // Restore original environment
    process.env = originalEnv
  })
  
  describe('Required Configuration', () => {
    it('should throw ConfigurationError when ONRAILS_BASE_URL is missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getOnRailsBaseUrl()).toThrow(ConfigurationError)
      expect(() => service.getOnRailsBaseUrl()).toThrow("Required configuration key 'ONRAILS_BASE_URL' is missing or empty")
    })
    
    it('should throw ConfigurationError when ONRAILS_ACCESS_TOKEN is missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getOnRailsAccessToken()).toThrow(ConfigurationError)
      expect(() => service.getOnRailsAccessToken()).toThrow("Required configuration key 'ONRAILS_ACCESS_TOKEN' is missing or empty")
    })
    
    it('should throw ConfigurationError when Twitter credentials are missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getTwitterConsumerKey()).toThrow(ConfigurationError)
      expect(() => service.getTwitterConsumerSecret()).toThrow(ConfigurationError)
      expect(() => service.getTwitterAccessToken()).toThrow(ConfigurationError)
      expect(() => service.getTwitterAccessTokenSecret()).toThrow(ConfigurationError)
    })
    
    it('should return configuration values when they are set', () => {
      process.env['ONRAILS_BASE_URL'] = 'https://onrails.azurewebsites.net'
      process.env['ONRAILS_ACCESS_TOKEN'] = 'test-token'
      process.env['TWITTER_CONSUMER_KEY'] = 'consumer-key'
      process.env['TWITTER_CONSUMER_SECRET'] = 'consumer-secret'
      process.env['TWITTER_ACCESS_TOKEN'] = 'access-token'
      process.env['TWITTER_ACCESS_TOKEN_SECRET'] = 'access-token-secret'
      
      const service = new ConfigurationService()
      
      expect(service.getOnRailsBaseUrl()).toBe('https://onrails.azurewebsites.net')
      expect(service.getOnRailsAccessToken()).toBe('test-token')
      expect(service.getTwitterConsumerKey()).toBe('consumer-key')
      expect(service.getTwitterConsumerSecret()).toBe('consumer-secret')
      expect(service.getTwitterAccessToken()).toBe('access-token')
      expect(service.getTwitterAccessTokenSecret()).toBe('access-token-secret')
    })
  })
  
  describe('Station Routes', () => {
    it('should throw ConfigurationError when STATION_ROUTES is missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getStationRoutes()).toThrow(ConfigurationError)
      expect(() => service.getStationRoutes()).toThrow("Required configuration key 'STATION_ROUTES' is missing or empty")
    })
    
    it('should throw ConfigurationError when STATION_ROUTES is empty', () => {
      process.env['STATION_ROUTES'] = '{}'
      const service = new ConfigurationService()
      
      expect(() => service.getStationRoutes()).toThrow(ConfigurationError)
      expect(() => service.getStationRoutes()).toThrow('STATION_ROUTES must contain at least one route')
    })
    
    it('should throw ConfigurationError when STATION_ROUTES is invalid JSON', () => {
      process.env['STATION_ROUTES'] = 'not-valid-json'
      const service = new ConfigurationService()
      
      expect(() => service.getStationRoutes()).toThrow(ConfigurationError)
      expect(() => service.getStationRoutes()).toThrow('STATION_ROUTES must be valid JSON')
    })
    
    it('should parse JSON station routes', () => {
      process.env['STATION_ROUTES'] = '{"RDG":"PAD","GTW":"VIC","MKC":"EUS"}'
      const service = new ConfigurationService()
      
      const routes = service.getStationRoutes()
      expect(routes).toEqual({ RDG: 'PAD', GTW: 'VIC', MKC: 'EUS' })
    })
    
    it('should cache parsed station routes', () => {
      process.env['STATION_ROUTES'] = '{"RDG":"PAD"}'
      const service = new ConfigurationService()
      
      const routes1 = service.getStationRoutes()
      const routes2 = service.getStationRoutes()
      
      expect(routes1).toBe(routes2) // Same reference = cached
    })
  })
  
  describe('Station Codes', () => {
    it('should derive station codes from routes', () => {
      process.env['STATION_ROUTES'] = '{"RDG":"PAD","GTW":"VIC","MKC":"EUS"}'
      const service = new ConfigurationService()
      
      const codes = service.getStationCodes()
      expect(codes).toEqual(['RDG', 'GTW', 'MKC'])
    })
    
    it('should cache derived station codes', () => {
      process.env['STATION_ROUTES'] = '{"RDG":"PAD","GTW":"VIC"}'
      const service = new ConfigurationService()
      
      const codes1 = service.getStationCodes()
      const codes2 = service.getStationCodes()
      
      expect(codes1).toBe(codes2) // Same reference = cached
    })
  })
  
  describe('Time Configuration', () => {
    it('should return default direction switch time', () => {
      const service = new ConfigurationService()
      
      expect(service.getDirectionSwitchTime()).toBe('15:00')
    })
    
    it('should return custom direction switch time', () => {
      process.env['DIRECTION_SWITCH_TIME'] = '14:30'
      const service = new ConfigurationService()
      
      expect(service.getDirectionSwitchTime()).toBe('14:30')
    })
    
    it('should return default active start time', () => {
      const service = new ConfigurationService()
      
      expect(service.getActiveStartTime()).toBe('06:00')
    })
    
    it('should return custom active start time', () => {
      process.env['ACTIVE_START_TIME'] = '07:00'
      const service = new ConfigurationService()
      
      expect(service.getActiveStartTime()).toBe('07:00')
    })
    
    it('should return default active end time', () => {
      const service = new ConfigurationService()
      
      expect(service.getActiveEndTime()).toBe('21:00')
    })
    
    it('should return custom active end time', () => {
      process.env['ACTIVE_END_TIME'] = '22:00'
      const service = new ConfigurationService()
      
      expect(service.getActiveEndTime()).toBe('22:00')
    })
  })
  
  describe('Active Hours Check', () => {
    it('should return true when within active hours', () => {
      process.env['ACTIVE_START_TIME'] = '06:00'
      process.env['ACTIVE_END_TIME'] = '21:00'
      const service = new ConfigurationService()
      
      // Mock current time to 10:00
      const mockDate = new Date()
      mockDate.setHours(10, 0, 0, 0)
      jest.spyOn(global, 'Date').mockImplementation(() => mockDate as any)
      
      expect(service.isWithinActiveHours()).toBe(true)
      
      jest.restoreAllMocks()
    })
    
    it('should return false when before active hours', () => {
      process.env['ACTIVE_START_TIME'] = '06:00'
      process.env['ACTIVE_END_TIME'] = '21:00'
      const service = new ConfigurationService()
      
      // Mock current time to 05:00
      const mockDate = new Date()
      mockDate.setHours(5, 0, 0, 0)
      jest.spyOn(global, 'Date').mockImplementation(() => mockDate as any)
      
      expect(service.isWithinActiveHours()).toBe(false)
      
      jest.restoreAllMocks()
    })
    
    it('should return false when after active hours', () => {
      process.env['ACTIVE_START_TIME'] = '06:00'
      process.env['ACTIVE_END_TIME'] = '21:00'
      const service = new ConfigurationService()
      
      // Mock current time to 22:00
      const mockDate = new Date()
      mockDate.setHours(22, 0, 0, 0)
      jest.spyOn(global, 'Date').mockImplementation(() => mockDate as any)
      
      expect(service.isWithinActiveHours()).toBe(false)
      
      jest.restoreAllMocks()
    })
  })
  
  describe('Outbound Period Check', () => {
    it('should return true when before direction switch time', () => {
      process.env['DIRECTION_SWITCH_TIME'] = '15:00'
      const service = new ConfigurationService()
      
      // Mock current time to 10:00
      const mockDate = new Date()
      mockDate.setHours(10, 0, 0, 0)
      jest.spyOn(global, 'Date').mockImplementation(() => mockDate as any)
      
      expect(service.isOutboundPeriod()).toBe(true)
      
      jest.restoreAllMocks()
    })
    
    it('should return false when after direction switch time', () => {
      process.env['DIRECTION_SWITCH_TIME'] = '15:00'
      const service = new ConfigurationService()
      
      // Mock current time to 16:00
      const mockDate = new Date()
      mockDate.setHours(16, 0, 0, 0)
      jest.spyOn(global, 'Date').mockImplementation(() => mockDate as any)
      
      expect(service.isOutboundPeriod()).toBe(false)
      
      jest.restoreAllMocks()
    })
  })
  
  describe('NumRows', () => {
    it('should return default value of 10 when ONRAILS_NUM_ROWS is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getNumRows()).toBe(10)
    })
    
    it('should parse ONRAILS_NUM_ROWS as integer', () => {
      process.env['ONRAILS_NUM_ROWS'] = '25'
      const service = new ConfigurationService()
      
      expect(service.getNumRows()).toBe(25)
    })
    
    it('should throw ConfigurationError when ONRAILS_NUM_ROWS is not a number', () => {
      process.env['ONRAILS_NUM_ROWS'] = 'not-a-number'
      const service = new ConfigurationService()
      
      expect(() => service.getNumRows()).toThrow(ConfigurationError)
      expect(() => service.getNumRows()).toThrow('ONRAILS_NUM_ROWS must be a positive integer')
    })
    
    it('should throw ConfigurationError when ONRAILS_NUM_ROWS is zero', () => {
      process.env['ONRAILS_NUM_ROWS'] = '0'
      const service = new ConfigurationService()
      
      expect(() => service.getNumRows()).toThrow(ConfigurationError)
      expect(() => service.getNumRows()).toThrow('ONRAILS_NUM_ROWS must be a positive integer')
    })
    
    it('should throw ConfigurationError when ONRAILS_NUM_ROWS is negative', () => {
      process.env['ONRAILS_NUM_ROWS'] = '-5'
      const service = new ConfigurationService()
      
      expect(() => service.getNumRows()).toThrow(ConfigurationError)
      expect(() => service.getNumRows()).toThrow('ONRAILS_NUM_ROWS must be a positive integer')
    })
  })
  
  describe('Polling Schedule', () => {
    it('should return default CRON expression when POLLING_SCHEDULE is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getPollingSchedule()).toBe('0 */5 * * * *')
    })
    
    it('should return custom CRON expression when POLLING_SCHEDULE is set', () => {
      process.env['POLLING_SCHEDULE'] = '0 */10 * * * *'
      const service = new ConfigurationService()
      
      expect(service.getPollingSchedule()).toBe('0 */10 * * * *')
    })
    
    it('should throw ConfigurationError when CRON expression does not have 6 parts', () => {
      process.env['POLLING_SCHEDULE'] = '*/5 * * * *' // Only 5 parts
      const service = new ConfigurationService()
      
      expect(() => service.getPollingSchedule()).toThrow(ConfigurationError)
      expect(() => service.getPollingSchedule()).toThrow('POLLING_SCHEDULE must be a valid CRON expression with 6 parts')
    })
  })
  
  describe('Station Hashtags', () => {
    it('should return empty array when no hashtags configured for station', () => {
      process.env['STATION_HASHTAGS'] = '{}'
      const service = new ConfigurationService()
      
      expect(service.getStationHashtags('CLJ')).toEqual([])
    })
    
    it('should return empty array when STATION_HASHTAGS is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getStationHashtags('CLJ')).toEqual([])
    })
    
    it('should parse JSON and return hashtags for station', () => {
      process.env['STATION_HASHTAGS'] = '{"CLJ":["#SouthernRail","#Thameslink"],"BTN":["#SouthernRail"]}'
      const service = new ConfigurationService()
      
      expect(service.getStationHashtags('CLJ')).toEqual(['#SouthernRail', '#Thameslink'])
      expect(service.getStationHashtags('BTN')).toEqual(['#SouthernRail'])
      expect(service.getStationHashtags('RDG')).toEqual([])
    })
    
    it('should throw ConfigurationError when STATION_HASHTAGS is invalid JSON', () => {
      process.env['STATION_HASHTAGS'] = 'not-valid-json'
      const service = new ConfigurationService()
      
      expect(() => service.getStationHashtags('CLJ')).toThrow(ConfigurationError)
      expect(() => service.getStationHashtags('CLJ')).toThrow('STATION_HASHTAGS must be valid JSON')
    })
  })
  
  describe('Airport Hashtags', () => {
    it('should return empty string when no hashtag configured for airport', () => {
      process.env['AIRPORT_HASHTAGS'] = '{}'
      const service = new ConfigurationService()
      
      expect(service.getAirportHashtag('GTW')).toBe('')
    })
    
    it('should return empty string when AIRPORT_HASHTAGS is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getAirportHashtag('GTW')).toBe('')
    })
    
    it('should parse JSON and return hashtag for airport station', () => {
      process.env['AIRPORT_HASHTAGS'] = '{"GTW":"#GatwickAirport","LGW":"#GatwickAirport","HXX":"#HeathrowAirport","LTN":"#LutonAirport"}'
      const service = new ConfigurationService()
      
      expect(service.getAirportHashtag('GTW')).toBe('#GatwickAirport')
      expect(service.getAirportHashtag('LGW')).toBe('#GatwickAirport')
      expect(service.getAirportHashtag('HXX')).toBe('#HeathrowAirport')
      expect(service.getAirportHashtag('LTN')).toBe('#LutonAirport')
      expect(service.getAirportHashtag('RDG')).toBe('')
    })
    
    it('should throw ConfigurationError when AIRPORT_HASHTAGS is invalid JSON', () => {
      process.env['AIRPORT_HASHTAGS'] = 'not-valid-json'
      const service = new ConfigurationService()
      
      expect(() => service.getAirportHashtag('GTW')).toThrow(ConfigurationError)
      expect(() => service.getAirportHashtag('GTW')).toThrow('AIRPORT_HASHTAGS must be valid JSON')
    })
  })
  
  describe('App Links', () => {
    it('should return empty string when iOS app link is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getIOSAppLink()).toBe('')
    })
    
    it('should return empty string when Android app link is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getAndroidAppLink()).toBe('')
    })
    
    it('should return iOS app link when set', () => {
      process.env['IOS_APP_LINK'] = 'https://apps.apple.com/app/onrails'
      const service = new ConfigurationService()
      
      expect(service.getIOSAppLink()).toBe('https://apps.apple.com/app/onrails')
    })
    
    it('should return Android app link when set', () => {
      process.env['ANDROID_APP_LINK'] = 'https://play.google.com/store/apps/details?id=com.onrails'
      const service = new ConfigurationService()
      
      expect(service.getAndroidAppLink()).toBe('https://play.google.com/store/apps/details?id=com.onrails')
    })
  })
  
  describe('Configuration Caching', () => {
    it('should cache configuration values after first load', () => {
      process.env['ONRAILS_BASE_URL'] = 'https://onrails.azurewebsites.net'
      const service = new ConfigurationService()
      
      const url1 = service.getOnRailsBaseUrl()
      
      // Change environment variable
      process.env['ONRAILS_BASE_URL'] = 'https://different-url.com'
      
      const url2 = service.getOnRailsBaseUrl()
      
      // Should return cached value, not new value
      expect(url2).toBe('https://onrails.azurewebsites.net')
      expect(url1).toBe(url2)
    })
  })
})
