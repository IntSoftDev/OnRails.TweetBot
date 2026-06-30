import { IConfigurationService } from '../models/IConfigurationService'
import { ConfigurationError } from '../utils/ConfigurationError'
import { AirportRoute } from '../models/AirportRoute'
import { DEFAULT_CAMPAIGN_HOOKS, SmartLinkCampaign, SmartLinkPlatform, SmartLinkSource } from '../models/SmartLink'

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
    return this.getRequiredConfig('ONRAILS_BASE_URL')
  }
  
  getOnRailsAccessToken(): string {
    return this.getRequiredConfig('ONRAILS_ACCESS_TOKEN')
  }
  
  getStationRoutes(): Record<string, string> {
    const cacheKey = 'STATION_ROUTES:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const routesJson = this.getRequiredConfig('STATION_ROUTES')
    
    try {
      const routes = JSON.parse(routesJson)
      
      if (Object.keys(routes).length === 0) {
        throw new ConfigurationError('STATION_ROUTES must contain at least one route')
      }
      
      // Cache the parsed object
      this.cache.set(cacheKey, routes)
      return routes
    } catch (error) {
      if (error instanceof ConfigurationError) {
        throw error
      }
      throw new ConfigurationError('STATION_ROUTES must be valid JSON')
    }
  }
  
  getFixedRoutes(): string[] {
    const cacheKey = 'FIXED_ROUTES:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const routesJson = this.getOptionalConfig('FIXED_ROUTES', '[]')
    
    try {
      const routes = JSON.parse(routesJson)
      
      if (!Array.isArray(routes)) {
        throw new ConfigurationError('FIXED_ROUTES must be a JSON array')
      }
      
      // Cache the parsed array
      this.cache.set(cacheKey, routes)
      return routes
    } catch (error) {
      if (error instanceof ConfigurationError) {
        throw error
      }
      throw new ConfigurationError('FIXED_ROUTES must be valid JSON array')
    }
  }
  
  getStationCodes(): string[] {
    const cacheKey = 'STATION_CODES:derived'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    // Derive station codes from routes mapping
    const routes = this.getStationRoutes()
    const codes = Object.keys(routes)
    
    // Cache the derived array
    this.cache.set(cacheKey, codes)
    return codes
  }
  
  getDirectionSwitchTime(): string {
    return this.getOptionalConfig('DIRECTION_SWITCH_TIME', '15:00')
  }
  
  getActiveStartTime(): string {
    return this.getOptionalConfig('ACTIVE_START_TIME', '06:00')
  }
  
  getActiveEndTime(): string {
    return this.getOptionalConfig('ACTIVE_END_TIME', '21:00')
  }
  
  /**
   * Parse time string (HH:MM) to minutes since midnight.
   */
  private parseTimeToMinutes(time: string): number {
    const [hours, minutes] = time.split(':').map(Number)
    return hours * 60 + minutes
  }
  
  /**
   * Get current time in minutes since midnight (in local timezone).
   */
  private getCurrentTimeInMinutes(): number {
    const now = new Date()
    return now.getHours() * 60 + now.getMinutes()
  }
  
  isWithinActiveHours(): boolean {
    const currentMinutes = this.getCurrentTimeInMinutes()
    const startMinutes = this.parseTimeToMinutes(this.getActiveStartTime())
    const endMinutes = this.parseTimeToMinutes(this.getActiveEndTime())
    
    return currentMinutes >= startMinutes && currentMinutes < endMinutes
  }
  
  isOutboundPeriod(): boolean {
    const currentMinutes = this.getCurrentTimeInMinutes()
    const switchMinutes = this.parseTimeToMinutes(this.getDirectionSwitchTime())
    
    return currentMinutes < switchMinutes
  }
  
  getNumRows(): number {
    const cacheKey = 'ONRAILS_NUM_ROWS:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const numRowsString = this.getOptionalConfig('ONRAILS_NUM_ROWS', '10')
    const numRows = parseInt(numRowsString, 10)
    
    if (isNaN(numRows) || numRows <= 0) {
      throw new ConfigurationError('ONRAILS_NUM_ROWS must be a positive integer')
    }
    
    // Cache the parsed number
    this.cache.set(cacheKey, numRows)
    return numRows
  }
  
  getPollingSchedule(): string {
    const schedule = this.getOptionalConfig('POLLING_SCHEDULE', '0 */5 * * * *')
    
    // Basic CRON validation - check it has 6 parts (seconds minutes hours day month dayOfWeek)
    const parts = schedule.trim().split(/\s+/)
    if (parts.length !== 6) {
      throw new ConfigurationError('POLLING_SCHEDULE must be a valid CRON expression with 6 parts')
    }
    
    return schedule
  }
  
  getTwitterConsumerKey(): string {
    return this.getRequiredConfig('TWITTER_CONSUMER_KEY')
  }
  
  getTwitterConsumerSecret(): string {
    return this.getRequiredConfig('TWITTER_CONSUMER_SECRET')
  }
  
  getTwitterAccessToken(): string {
    return this.getRequiredConfig('TWITTER_ACCESS_TOKEN')
  }
  
  getTwitterAccessTokenSecret(): string {
    return this.getRequiredConfig('TWITTER_ACCESS_TOKEN_SECRET')
  }
  
  getBlueskyIdentifier(): string {
    return this.getOptionalConfig('BLUESKY_IDENTIFIER', '')
  }
  
  getBlueskyAppPassword(): string {
    return this.getOptionalConfig('BLUESKY_APP_PASSWORD', '')
  }
  
  isBlueskyEnabled(): boolean {
    const cacheKey = 'BLUESKY_ENABLED:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const enabledString = this.getOptionalConfig('BLUESKY_ENABLED', 'false')
    const enabled = enabledString.toLowerCase() === 'true'
    
    // Cache the parsed boolean
    this.cache.set(cacheKey, enabled)
    return enabled
  }
  
  getStationHashtags(stationCode: string): string[] {
    const cacheKey = 'STATION_HASHTAGS:parsed'
    
    // Check cache for parsed mapping
    if (!this.cache.has(cacheKey)) {
      const hashtagsJson = this.getOptionalConfig('STATION_HASHTAGS', '{}')
      
      try {
        const mapping = JSON.parse(hashtagsJson)
        this.cache.set(cacheKey, mapping)
      } catch (error) {
        throw new ConfigurationError('STATION_HASHTAGS must be valid JSON')
      }
    }
    
    const mapping = this.cache.get(cacheKey)
    return mapping[stationCode] || []
  }
  
  getOperatorHashtag(operatorCode: string): string {
    const cacheKey = 'OPERATOR_HASHTAGS:parsed'
    
    // Check cache for parsed mapping
    if (!this.cache.has(cacheKey)) {
      const hashtagsJson = this.getOptionalConfig('OPERATOR_HASHTAGS', '{}')
      
      try {
        const mapping = JSON.parse(hashtagsJson)
        this.cache.set(cacheKey, mapping)
      } catch (error) {
        throw new ConfigurationError('OPERATOR_HASHTAGS must be valid JSON')
      }
    }
    
    const mapping = this.cache.get(cacheKey)
    return mapping[operatorCode] || ''
  }
  
  getAirportHashtag(stationCode: string): string {
    const cacheKey = 'AIRPORT_HASHTAGS:parsed'
    
    // Check cache for parsed mapping
    if (!this.cache.has(cacheKey)) {
      const hashtagsJson = this.getOptionalConfig('AIRPORT_HASHTAGS', '{}')
      
      try {
        const mapping = JSON.parse(hashtagsJson)
        this.cache.set(cacheKey, mapping)
      } catch (error) {
        throw new ConfigurationError('AIRPORT_HASHTAGS must be valid JSON')
      }
    }
    
    const mapping = this.cache.get(cacheKey)
    return mapping[stationCode] || ''
  }
  
  getDelayReasonMapping(delayReason: string): string {
    const cacheKey = 'DELAY_REASON_MAPPINGS:parsed'
    
    // Check cache for parsed mapping
    if (!this.cache.has(cacheKey)) {
      const mappingsJson = this.getOptionalConfig('DELAY_REASON_MAPPINGS', '{}')
      
      try {
        const mapping = JSON.parse(mappingsJson)
        this.cache.set(cacheKey, mapping)
      } catch (error) {
        throw new ConfigurationError('DELAY_REASON_MAPPINGS must be valid JSON')
      }
    }
    
    const mapping = this.cache.get(cacheKey)
    
    // Try to find a matching pattern (case-insensitive partial match)
    const lowerReason = delayReason.toLowerCase()
    for (const [pattern, shortVersion] of Object.entries(mapping)) {
      if (lowerReason.includes(pattern.toLowerCase())) {
        return shortVersion as string
      }
    }
    
    // No mapping found, return original
    return delayReason
  }
  
  getIOSAppLink(): string {
    return this.getOptionalConfig('IOS_APP_LINK')
  }
  
  getAndroidAppLink(): string {
    return this.getOptionalConfig('ANDROID_APP_LINK')
  }
  
  isDryRun(): boolean {
    const cacheKey = 'DRY_RUN:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const dryRunString = this.getOptionalConfig('DRY_RUN', 'false')
    const dryRun = dryRunString.toLowerCase() === 'true'
    
    // Cache the parsed boolean
    this.cache.set(cacheKey, dryRun)
    return dryRun
  }
  
  getAirportRoutes(): AirportRoute[] {
    const cacheKey = 'AIRPORT_ROUTES:parsed'
    
    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }
    
    const routesJson = this.getRequiredConfig('AIRPORT_ROUTES')
    
    try {
      const routes = JSON.parse(routesJson)
      
      if (!Array.isArray(routes)) {
        throw new ConfigurationError('AIRPORT_ROUTES must be a JSON array')
      }
      
      if (routes.length === 0) {
        throw new ConfigurationError('AIRPORT_ROUTES must contain at least one route')
      }
      
      // Validate each route
      for (const route of routes) {
        if (!route.airport || !['Heathrow', 'Gatwick', 'Stansted'].includes(route.airport)) {
          throw new ConfigurationError(`Invalid airport name: ${route.airport}. Must be Heathrow, Gatwick, or Stansted`)
        }
        
        if (!route.origin || !/^[A-Z]{3}$/.test(route.origin)) {
          throw new ConfigurationError(`Invalid origin station code: ${route.origin}. Must be 3 uppercase letters`)
        }
        
        if (!route.destination || !/^[A-Z]{3}$/.test(route.destination)) {
          throw new ConfigurationError(`Invalid destination station code: ${route.destination}. Must be 3 uppercase letters`)
        }
        
        if (!route.routeName || route.routeName.trim() === '') {
          throw new ConfigurationError('Route name must be non-empty string')
        }
      }
      
      // Cache the parsed array
      this.cache.set(cacheKey, routes)
      return routes
    } catch (error) {
      if (error instanceof ConfigurationError) {
        throw error
      }
      throw new ConfigurationError('AIRPORT_ROUTES must be valid JSON array')
    }
  }
  
  getAirportSchedule(): string {
    const schedule = this.getOptionalConfig('AIRPORT_SCHEDULE', '0 0 6,12,18 * * *')
    
    // Basic CRON validation - check it has 6 parts (seconds minutes hours day month dayOfWeek)
    const parts = schedule.trim().split(/\s+/)
    if (parts.length !== 6) {
      throw new ConfigurationError('AIRPORT_SCHEDULE must be a valid CRON expression with 6 parts')
    }
    
    return schedule
  }

  getSmartLinkBaseUrl(): string {
    const cacheKey = 'SMART_LINK_BASE_URL:validated'

    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }

    const value = process.env['SMART_LINK_BASE_URL']

    // Return empty string if not set, empty, or whitespace-only
    if (!value || value.trim() === '') {
      this.cache.set(cacheKey, '')
      return ''
    }

    // Validate it starts with http:// or https://
    if (!value.startsWith('http://') && !value.startsWith('https://')) {
      this.cache.set(cacheKey, '')
      return ''
    }

    this.cache.set(cacheKey, value)
    return value
  }

  buildSmartLink(campaign: string, source: string, context?: string): string {
    const ACCEPTED_CAMPAIGNS: SmartLinkCampaign[] = ['widget', 'commute', 'delays', 'airport', 'home-work', 'postcode']
    const ACCEPTED_SOURCES: SmartLinkSource[] = ['x', 'bluesky', 'linkedin', 'instagram', 'reddit']
    const CONTEXT_PATTERN = /^[a-z0-9_-]{1,50}$/

    // Get base URL - return empty if not configured
    const baseUrl = this.getSmartLinkBaseUrl()
    if (baseUrl === '') {
      return ''
    }

    // Validate campaign
    if (!ACCEPTED_CAMPAIGNS.includes(campaign as SmartLinkCampaign)) {
      return ''
    }

    // Validate source
    if (!ACCEPTED_SOURCES.includes(source as SmartLinkSource)) {
      return ''
    }

    // Validate context if provided
    if (context !== undefined && context !== '') {
      if (!CONTEXT_PATTERN.test(context)) {
        return ''
      }
    }

    // Strip trailing slash from base URL
    const base = baseUrl.replace(/\/+$/, '')

    // Construct URL
    let url = `${base}/go/${campaign}?s=${source}`

    // Append context if provided and non-empty
    if (context !== undefined && context !== '') {
      url += `&c=${context}`
    }

    return url
  }

  getCampaignMapping(postType: 'delay' | 'cancel' | 'airport'): { campaign: string; cta: string } {
    const cacheKey = 'CAMPAIGN_HOOKS:parsed'

    if (!this.cache.has(cacheKey)) {
      const hooksJson = process.env['CAMPAIGN_HOOKS']

      if (!hooksJson || hooksJson.trim() === '') {
        this.cache.set(cacheKey, DEFAULT_CAMPAIGN_HOOKS)
      } else {
        try {
          const parsed = JSON.parse(hooksJson)
          this.cache.set(cacheKey, { ...DEFAULT_CAMPAIGN_HOOKS, ...parsed })
        } catch (error) {
          console.warn('CAMPAIGN_HOOKS contains invalid JSON, falling back to defaults')
          this.cache.set(cacheKey, DEFAULT_CAMPAIGN_HOOKS)
        }
      }
    }

    const hooks = this.cache.get(cacheKey)
    const mapping = hooks[postType]

    return { campaign: mapping.campaign, cta: mapping.cta }
  }

  getSmartLinkCooldownMinutes(platform: SmartLinkPlatform): number {
    const envKey = platform === 'x' ? 'SMART_LINK_COOLDOWN_MINUTES_X' : 'SMART_LINK_COOLDOWN_MINUTES_BLUESKY'
    const defaultValue = platform === 'x' ? 720 : 360
    const cacheKey = `${envKey}:parsed`

    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }

    const value = process.env[envKey]

    if (!value || value.trim() === '') {
      this.cache.set(cacheKey, defaultValue)
      return defaultValue
    }

    const parsed = parseInt(value, 10)

    if (isNaN(parsed) || parsed <= 0) {
      this.cache.set(cacheKey, defaultValue)
      return defaultValue
    }

    this.cache.set(cacheKey, parsed)
    return parsed
  }

  getDailyTweetBudget(): number {
    const cacheKey = 'DAILY_TWEET_BUDGET:parsed'

    // Check cache first
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)
    }

    const value = process.env['DAILY_TWEET_BUDGET']

    if (!value || value.trim() === '') {
      this.cache.set(cacheKey, 50)
      return 50
    }

    const parsed = parseInt(value, 10)

    if (isNaN(parsed) || parsed <= 0) {
      this.cache.set(cacheKey, 50)
      return 50
    }

    this.cache.set(cacheKey, parsed)
    return parsed
  }
}
