import { IConfigurationService } from '../models/IConfigurationService'
import { ConfigurationError } from '../utils/ConfigurationError'

/**
 * Service for managing application settings and configuration.
 * 
 * Reads configuration from process.env with support for Azure Key Vault references.
 * Caches configuration values after first load for performance.
 */
export class ConfigurationService implements IConfigurationService {
  private cache: Map<string, any> = new Map()
  
  /**
   * Get a required configuration value from environment variables.
   * Throws ConfigurationError if the value is missing or empty.
   */
  private getRequiredConfig(key: string): string {
    // Check cache first
    if (this.cache.has(key)) {
      return this.cache.get(key)
    }
    
    const value = process.env[key]
    
    if (!value || value.trim() === '') {
      throw new ConfigurationError(`Required configuration key '${key}' is missing or empty`)
    }
    
    // Cache the value
    this.cache.set(key, value)
    return value
  }
  
  /**
   * Get an optional configuration value from environment variables.
   * Returns empty string if not found.
   */
  private getOptionalConfig(key: string, defaultValue: string = ''): string {
    // Check cache first
    if (this.cache.has(key)) {
      return this.cache.get(key)
    }
    
    const value = process.env[key] || defaultValue
    
    // Cache the value
    this.cache.set(key, value)
    return value
  }
  
  getOnRailsBaseUrl(): string {
    return this.getRequiredConfig('OnRails:BaseUrl')
  }
  
  getOnRailsAccessToken(): string {
    return this.getRequiredConfig('OnRails:AccessToken')
  }
  
  getStationCodes(): string[] {
    const cacheKey = 'OnRails:StationCodes:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const codesString = this.getRequiredConfig('OnRails:StationCodes')
    
    // Parse comma-separated list
    const codes = codesString
      .split(',')
      .map(code => code.trim())
      .filter(code => code.length > 0)
    
    if (codes.length === 0) {
      throw new ConfigurationError('OnRails:StationCodes must contain at least one station code')
    }
    
    // Cache the parsed array
    this.cache.set(cacheKey, codes)
    return codes
  }
  
  getNumRows(): number {
    const cacheKey = 'OnRails:NumRows:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const numRowsString = this.getOptionalConfig('OnRails:NumRows', '10')
    const numRows = parseInt(numRowsString, 10)
    
    if (isNaN(numRows) || numRows <= 0) {
      throw new ConfigurationError('OnRails:NumRows must be a positive integer')
    }
    
    // Cache the parsed number
    this.cache.set(cacheKey, numRows)
    return numRows
  }
  
  getPollingSchedule(): string {
    const schedule = this.getOptionalConfig('OnRails:PollingSchedule', '0 */5 * * * *')
    
    // Basic CRON validation - check it has 6 parts (seconds minutes hours day month dayOfWeek)
    const parts = schedule.trim().split(/\s+/)
    if (parts.length !== 6) {
      throw new ConfigurationError('OnRails:PollingSchedule must be a valid CRON expression with 6 parts')
    }
    
    return schedule
  }
  
  getTwitterConsumerKey(): string {
    return this.getRequiredConfig('Twitter:ConsumerKey')
  }
  
  getTwitterConsumerSecret(): string {
    return this.getRequiredConfig('Twitter:ConsumerSecret')
  }
  
  getTwitterAccessToken(): string {
    return this.getRequiredConfig('Twitter:AccessToken')
  }
  
  getTwitterAccessTokenSecret(): string {
    return this.getRequiredConfig('Twitter:AccessTokenSecret')
  }
  
  getStationHashtags(stationCode: string): string[] {
    const cacheKey = 'OnRails:StationHashtags:parsed'
    
    // Check cache for parsed mapping
    if (!this.cache.has(cacheKey)) {
      const hashtagsJson = this.getOptionalConfig('OnRails:StationHashtags', '{}')
      
      try {
        const mapping = JSON.parse(hashtagsJson)
        this.cache.set(cacheKey, mapping)
      } catch (error) {
        throw new ConfigurationError('OnRails:StationHashtags must be valid JSON')
      }
    }
    
    const mapping = this.cache.get(cacheKey)
    return mapping[stationCode] || []
  }
  
  getIOSAppLink(): string {
    return this.getOptionalConfig('OnRails:iOSAppLink')
  }
  
  getAndroidAppLink(): string {
    return this.getOptionalConfig('OnRails:AndroidAppLink')
  }
}
