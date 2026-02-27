import { ConfigurationService } from '../src/services/ConfigurationService'
import { ConfigurationError } from '../src/utils/ConfigurationError'

describe('ConfigurationService', () => {
  let originalEnv: NodeJS.ProcessEnv
  
  beforeEach(() => {
    // Save original environment
    originalEnv = { ...process.env }
    
    // Clear environment
    Object.keys(process.env).forEach(key => {
      if (key.startsWith('OnRails:') || key.startsWith('Twitter:')) {
        delete process.env[key]
      }
    })
  })
  
  afterEach(() => {
    // Restore original environment
    process.env = originalEnv
  })
  
  describe('Required Configuration', () => {
    it('should throw ConfigurationError when OnRails:BaseUrl is missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getOnRailsBaseUrl()).toThrow(ConfigurationError)
      expect(() => service.getOnRailsBaseUrl()).toThrow("Required configuration key 'OnRails:BaseUrl' is missing or empty")
    })
    
    it('should throw ConfigurationError when OnRails:AccessToken is missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getOnRailsAccessToken()).toThrow(ConfigurationError)
      expect(() => service.getOnRailsAccessToken()).toThrow("Required configuration key 'OnRails:AccessToken' is missing or empty")
    })
    
    it('should throw ConfigurationError when Twitter credentials are missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getTwitterConsumerKey()).toThrow(ConfigurationError)
      expect(() => service.getTwitterConsumerSecret()).toThrow(ConfigurationError)
      expect(() => service.getTwitterAccessToken()).toThrow(ConfigurationError)
      expect(() => service.getTwitterAccessTokenSecret()).toThrow(ConfigurationError)
    })
    
    it('should return configuration values when they are set', () => {
      process.env['OnRails:BaseUrl'] = 'https://onrails.azurewebsites.net'
      process.env['OnRails:AccessToken'] = 'test-token'
      process.env['Twitter:ConsumerKey'] = 'consumer-key'
      process.env['Twitter:ConsumerSecret'] = 'consumer-secret'
      process.env['Twitter:AccessToken'] = 'access-token'
      process.env['Twitter:AccessTokenSecret'] = 'access-token-secret'
      
      const service = new ConfigurationService()
      
      expect(service.getOnRailsBaseUrl()).toBe('https://onrails.azurewebsites.net')
      expect(service.getOnRailsAccessToken()).toBe('test-token')
      expect(service.getTwitterConsumerKey()).toBe('consumer-key')
      expect(service.getTwitterConsumerSecret()).toBe('consumer-secret')
      expect(service.getTwitterAccessToken()).toBe('access-token')
      expect(service.getTwitterAccessTokenSecret()).toBe('access-token-secret')
    })
  })
  
  describe('Station Codes', () => {
    it('should throw ConfigurationError when OnRails:StationCodes is missing', () => {
      const service = new ConfigurationService()
      
      expect(() => service.getStationCodes()).toThrow(ConfigurationError)
      expect(() => service.getStationCodes()).toThrow("Required configuration key 'OnRails:StationCodes' is missing or empty")
    })
    
    it('should throw ConfigurationError when OnRails:StationCodes is empty', () => {
      process.env['OnRails:StationCodes'] = ''
      const service = new ConfigurationService()
      
      expect(() => service.getStationCodes()).toThrow(ConfigurationError)
    })
    
    it('should throw ConfigurationError when OnRails:StationCodes contains only whitespace', () => {
      process.env['OnRails:StationCodes'] = '   ,  ,  '
      const service = new ConfigurationService()
      
      expect(() => service.getStationCodes()).toThrow(ConfigurationError)
      expect(() => service.getStationCodes()).toThrow('OnRails:StationCodes must contain at least one station code')
    })
    
    it('should parse comma-separated station codes', () => {
      process.env['OnRails:StationCodes'] = 'CLJ,BTN,RDG,GTW,HXX'
      const service = new ConfigurationService()
      
      const codes = service.getStationCodes()
      expect(codes).toEqual(['CLJ', 'BTN', 'RDG', 'GTW', 'HXX'])
    })
    
    it('should trim whitespace from station codes', () => {
      process.env['OnRails:StationCodes'] = ' CLJ , BTN , RDG '
      const service = new ConfigurationService()
      
      const codes = service.getStationCodes()
      expect(codes).toEqual(['CLJ', 'BTN', 'RDG'])
    })
    
    it('should cache parsed station codes', () => {
      process.env['OnRails:StationCodes'] = 'CLJ,BTN'
      const service = new ConfigurationService()
      
      const codes1 = service.getStationCodes()
      const codes2 = service.getStationCodes()
      
      expect(codes1).toBe(codes2) // Same reference = cached
    })
  })
  
  describe('NumRows', () => {
    it('should return default value of 10 when OnRails:NumRows is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getNumRows()).toBe(10)
    })
    
    it('should parse OnRails:NumRows as integer', () => {
      process.env['OnRails:NumRows'] = '25'
      const service = new ConfigurationService()
      
      expect(service.getNumRows()).toBe(25)
    })
    
    it('should throw ConfigurationError when OnRails:NumRows is not a number', () => {
      process.env['OnRails:NumRows'] = 'not-a-number'
      const service = new ConfigurationService()
      
      expect(() => service.getNumRows()).toThrow(ConfigurationError)
      expect(() => service.getNumRows()).toThrow('OnRails:NumRows must be a positive integer')
    })
    
    it('should throw ConfigurationError when OnRails:NumRows is zero', () => {
      process.env['OnRails:NumRows'] = '0'
      const service = new ConfigurationService()
      
      expect(() => service.getNumRows()).toThrow(ConfigurationError)
      expect(() => service.getNumRows()).toThrow('OnRails:NumRows must be a positive integer')
    })
    
    it('should throw ConfigurationError when OnRails:NumRows is negative', () => {
      process.env['OnRails:NumRows'] = '-5'
      const service = new ConfigurationService()
      
      expect(() => service.getNumRows()).toThrow(ConfigurationError)
      expect(() => service.getNumRows()).toThrow('OnRails:NumRows must be a positive integer')
    })
  })
  
  describe('Polling Schedule', () => {
    it('should return default CRON expression when OnRails:PollingSchedule is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getPollingSchedule()).toBe('0 */5 * * * *')
    })
    
    it('should return custom CRON expression when OnRails:PollingSchedule is set', () => {
      process.env['OnRails:PollingSchedule'] = '0 */10 * * * *'
      const service = new ConfigurationService()
      
      expect(service.getPollingSchedule()).toBe('0 */10 * * * *')
    })
    
    it('should throw ConfigurationError when CRON expression does not have 6 parts', () => {
      process.env['OnRails:PollingSchedule'] = '*/5 * * * *' // Only 5 parts
      const service = new ConfigurationService()
      
      expect(() => service.getPollingSchedule()).toThrow(ConfigurationError)
      expect(() => service.getPollingSchedule()).toThrow('OnRails:PollingSchedule must be a valid CRON expression with 6 parts')
    })
  })
  
  describe('Station Hashtags', () => {
    it('should return empty array when no hashtags configured for station', () => {
      process.env['OnRails:StationHashtags'] = '{}'
      const service = new ConfigurationService()
      
      expect(service.getStationHashtags('CLJ')).toEqual([])
    })
    
    it('should return empty array when OnRails:StationHashtags is not set', () => {
      const service = new ConfigurationService()
      
      expect(service.getStationHashtags('CLJ')).toEqual([])
    })
    
    it('should parse JSON and return hashtags for station', () => {
      process.env['OnRails:StationHashtags'] = '{"CLJ":["#SouthernRail","#Thameslink"],"BTN":["#SouthernRail"]}'
      const service = new ConfigurationService()
      
      expect(service.getStationHashtags('CLJ')).toEqual(['#SouthernRail', '#Thameslink'])
      expect(service.getStationHashtags('BTN')).toEqual(['#SouthernRail'])
      expect(service.getStationHashtags('RDG')).toEqual([])
    })
    
    it('should throw ConfigurationError when OnRails:StationHashtags is invalid JSON', () => {
      process.env['OnRails:StationHashtags'] = 'not-valid-json'
      const service = new ConfigurationService()
      
      expect(() => service.getStationHashtags('CLJ')).toThrow(ConfigurationError)
      expect(() => service.getStationHashtags('CLJ')).toThrow('OnRails:StationHashtags must be valid JSON')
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
      process.env['OnRails:iOSAppLink'] = 'https://apps.apple.com/app/onrails'
      const service = new ConfigurationService()
      
      expect(service.getIOSAppLink()).toBe('https://apps.apple.com/app/onrails')
    })
    
    it('should return Android app link when set', () => {
      process.env['OnRails:AndroidAppLink'] = 'https://play.google.com/store/apps/details?id=com.onrails'
      const service = new ConfigurationService()
      
      expect(service.getAndroidAppLink()).toBe('https://play.google.com/store/apps/details?id=com.onrails')
    })
  })
  
  describe('Configuration Caching', () => {
    it('should cache configuration values after first load', () => {
      process.env['OnRails:BaseUrl'] = 'https://onrails.azurewebsites.net'
      const service = new ConfigurationService()
      
      const url1 = service.getOnRailsBaseUrl()
      
      // Change environment variable
      process.env['OnRails:BaseUrl'] = 'https://different-url.com'
      
      const url2 = service.getOnRailsBaseUrl()
      
      // Should return cached value, not new value
      expect(url2).toBe('https://onrails.azurewebsites.net')
      expect(url1).toBe(url2)
    })
  })
})
