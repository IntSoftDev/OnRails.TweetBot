import { AirportStatusSummary } from '../models'
import { IConfigurationService } from '../models/IConfigurationService'

/** Status level severity ranking (higher = worse) */
const STATUS_SEVERITY: Record<string, number> = {
  'Good Service': 0,
  'Minor Delays': 1,
  'Severe Delays': 2
}

/**
 * Service for formatting airport status summaries into tweet content.
 * 
 * Responsibilities:
 * - Format airport status into tweet text with emoji indicators
 * - Include dynamic hashtags based on delay status
 * - Include smart link or legacy app links in tweet text
 * - Ensure tweet does not exceed 280 characters
 * - Never include operator @mentions
 */
export class AirportTweetFormatter {
  constructor(private configService: IConfigurationService) {}
  
  /**
   * Format airport status summary into tweet content.
   * 
   * New production format:
   * ✈️ London Airports Rail Status
   * 🚫 Stansted — 1 cancellation
   * ⚠️ Gatwick — Delays up to 12 mins
   * ✅ Heathrow — Good service
   * Check live airport rail links before travelling.
   * {smartLink}
   * #AirportTravel #LondonAirports
   * 
   * @param summary Aggregated airport status summary
   * @returns Formatted tweet text (max 280 characters)
   */
  formatStatusTweet(summary: AirportStatusSummary): string {
    const parts: string[] = []
    
    // Header (no timestamp)
    parts.push(`✈️ London Airports Rail Status\n`)
    
    // Sort airports by severity (worst first)
    const sortedAirports = [...summary.airports].sort((a, b) => {
      const severityA = STATUS_SEVERITY[a.statusLevel] ?? 0
      const severityB = STATUS_SEVERITY[b.statusLevel] ?? 0
      return severityB - severityA
    })
    
    // Status for each airport using new format
    for (const airport of sortedAirports) {
      const emoji = this.getStatusEmoji(airport.statusLevel)
      let statusText: string
      
      if (airport.statusLevel === 'Severe Delays') {
        // Use cancellation count based on delayedRoutes
        const count = airport.delayedRoutes
        statusText = count === 1 ? '1 cancellation' : `${count} cancellations`
      } else if (airport.statusLevel === 'Minor Delays') {
        statusText = `Delays up to ${airport.averageDelay} mins`
      } else {
        statusText = 'Good service'
      }
      
      parts.push(`${emoji} ${airport.airport} — ${statusText}`)
    }
    
    // CTA and smart link
    const smartLinkBaseUrl = this.configService.getSmartLinkBaseUrl()
    
    if (smartLinkBaseUrl) {
      const { cta } = this.configService.getCampaignMapping('airport')
      const smartLink = this.configService.buildSmartLink('airport', 'x', 'airport_status')
      
      if (smartLink) {
        parts.push(`\n${cta}`)
        parts.push(smartLink)
      }
    } else {
      // Legacy dual-link mode
      const iosLink = this.configService.getIOSAppLink()
      const androidLink = this.configService.getAndroidAppLink()
      
      if (iosLink || androidLink) {
        parts.push('\nCheck live status on the On Rails app')
        if (iosLink) {
          parts.push(`iOS: ${iosLink}`)
        }
        if (androidLink) {
          parts.push(`Android: ${androidLink}`)
        }
      }
    }
    
    // Hashtags: always exactly these two, below the link
    parts.push('#AirportTravel #LondonAirports')
    
    let tweet = parts.join('\n')
    
    // Ensure character limit (280 chars for Twitter)
    if (tweet.length > 280) {
      tweet = this.truncateTweet(tweet, summary)
    }
    
    return tweet
  }
  
  /**
   * Get emoji indicator for status level.
   */
  private getStatusEmoji(statusLevel: string): string {
    switch (statusLevel) {
      case 'Good Service':
        return '✅'
      case 'Minor Delays':
        return '⚠️'
      case 'Severe Delays':
        return '🚫'
      default:
        return '❓'
    }
  }
  
  /**
   * Generate hashtags for airport tweet.
   * 
   * Rules:
   * - Always and only include #AirportTravel and #LondonAirports (max 2)
   * - No airport-specific hashtags in main tweet
   */
  private generateHashtags(_summary: AirportStatusSummary): string[] {
    return ['#AirportTravel', '#LondonAirports']
  }
  
  /**
   * Truncate tweet to fit within 280 character limit.
   * 
   * Smart link mode priority:
   * 1. Remove "Good Service" airport lines (less informative)
   * 2. Remove CTA line (keep smart link URL)
   * 3. Remove hashtags entirely
   * 4. Last resort: hard truncate with ellipsis
   * 
   * Legacy dual-link mode priority:
   * 1. Remove Android link
   * 2. Remove app links section entirely
   * 3. Truncate hashtags (keep essential ones)
   * 4. Last resort: hard truncate with ellipsis
   */
  private truncateTweet(tweet: string, summary: AirportStatusSummary): string {
    const smartLinkBaseUrl = this.configService.getSmartLinkBaseUrl()
    
    if (smartLinkBaseUrl) {
      return this.truncateSmartLinkTweet(tweet, summary)
    } else {
      return this.truncateLegacyTweet(tweet, summary)
    }
  }
  
  /**
   * Truncation for smart link mode.
   * Priority: Remove "Good service" lines → Remove CTA (keep link) → Remove hashtags → Hard truncate
   */
  private truncateSmartLinkTweet(tweet: string, _summary: AirportStatusSummary): string {
    // Step 1: Remove "Good service" airport lines (they are less informative)
    const lines = tweet.split('\n')
    const filteredLines = lines.filter(line => {
      // Keep lines that are NOT "Good service" airport status lines
      return !(line.includes('✅') && line.includes('Good service'))
    })
    tweet = filteredLines.join('\n')
    if (tweet.length <= 280) return tweet
    
    // Step 2: Remove CTA line (keep the smart link URL)
    const { cta } = this.configService.getCampaignMapping('airport')
    const ctaLines = tweet.split('\n')
    const ctaLineIndex = ctaLines.findIndex(l => l === cta)
    if (ctaLineIndex !== -1) {
      ctaLines.splice(ctaLineIndex, 1)
      tweet = ctaLines.join('\n')
      if (tweet.length <= 280) return tweet
    }
    
    // Step 3: Remove hashtags entirely
    const hashtagLines = tweet.split('\n')
    const hashtagLineIndex = hashtagLines.findIndex(l => l.startsWith('#'))
    if (hashtagLineIndex !== -1) {
      hashtagLines.splice(hashtagLineIndex, 1)
      tweet = hashtagLines.join('\n')
      if (tweet.length <= 280) return tweet
    }
    
    // Step 4: Last resort - hard truncate with ellipsis
    return tweet.substring(0, 277) + '...'
  }
  
  /**
   * Truncation for legacy dual-link mode.
   * Priority: Remove Android link → Remove app section → Truncate hashtags → Hard truncate
   */
  private truncateLegacyTweet(tweet: string, summary: AirportStatusSummary): string {
    // Try removing Android link first
    const androidLink = this.configService.getAndroidAppLink()
    if (androidLink && tweet.includes(androidLink)) {
      tweet = tweet.replace(`\nAndroid: ${androidLink}`, '')
      if (tweet.length <= 280) return tweet
    }
    
    // Try removing app links section entirely
    if (tweet.includes('Check live status on the On Rails app')) {
      const lines = tweet.split('\n')
      const appLinkIndex = lines.findIndex(l => l.includes('Check live status'))
      if (appLinkIndex !== -1) {
        tweet = lines.slice(0, appLinkIndex).join('\n')
        if (tweet.length <= 280) return tweet
      }
    }
    
    // Try removing airport-specific hashtags (keep #AirportTravel and #LondonAirports)
    const hashtags = this.generateHashtags(summary)
    const essentialHashtags = ['#AirportTravel', '#LondonAirports']
    
    if (essentialHashtags.length < hashtags.length) {
      const lines = tweet.split('\n')
      const hashtagLineIndex = lines.findIndex(l => l.startsWith('#'))
      if (hashtagLineIndex !== -1) {
        lines[hashtagLineIndex] = essentialHashtags.join(' ')
        tweet = lines.join('\n')
        if (tweet.length <= 280) return tweet
      }
    }
    
    // Last resort: truncate to 280 chars with ellipsis
    return tweet.substring(0, 277) + '...'
  }
}
