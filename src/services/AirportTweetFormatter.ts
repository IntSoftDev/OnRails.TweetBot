import { AirportStatusSummary } from '../models'
import { IConfigurationService } from '../models/IConfigurationService'

/**
 * Service for formatting airport status summaries into tweet content.
 * 
 * Responsibilities:
 * - Format airport status into tweet text with emoji indicators
 * - Include dynamic hashtags based on delay status
 * - Include app links in tweet text
 * - Ensure tweet does not exceed 240 characters
 * - Never include operator @mentions
 */
export class AirportTweetFormatter {
  constructor(private configService: IConfigurationService) {}
  
  /**
   * Format airport status summary into tweet content.
   * 
   * @param summary Aggregated airport status summary
   * @returns Formatted tweet text (max 280 characters)
   */
  formatStatusTweet(summary: AirportStatusSummary): string {
    const parts: string[] = []
    
    // Header with timestamp
    const time = summary.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    parts.push(`✈️  London Airports Rail Status (${time})\n`)
    
    // Status for each airport
    for (const airport of summary.airports) {
      const emoji = this.getStatusEmoji(airport.statusLevel)
      let statusText = airport.statusLevel === 'Good Service' ? 'On time' : airport.statusLevel
      
      // Make "Delays" lowercase when it's the second word
      statusText = statusText.replace(' Delays', ' delays')
      
      const delayText = airport.statusLevel === 'Good Service' 
        ? '' 
        : ` (avg ${airport.averageDelay} mins)`
      
      parts.push(`${emoji} ${airport.airport} — ${statusText}${delayText}`)
    }
    
    // Hashtags
    const hashtags = this.generateHashtags(summary)
    if (hashtags.length > 0) {
      parts.push('\n' + hashtags.join(' '))
    }
    
    // App links
    const iosLink = this.configService.getIOSAppLink()
    const androidLink = this.configService.getAndroidAppLink()
    
    if (iosLink || androidLink) {
      parts.push('Check live status on the On Rails app')
      if (iosLink) {
        parts.push(`iOS: ${iosLink}`)
      }
      if (androidLink) {
        parts.push(`Android: ${androidLink}`)
      }
    }
    
    let tweet = parts.join('\n')
    
    // Ensure character limit (280 chars for Twitter, well under 300 for Bluesky)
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
   * Generate dynamic hashtags based on delay status.
   * 
   * Rules:
   * - Always include #AirportTravel and #LondonAirports
   * - Include airport-specific hashtags only if that airport has delays
   */
  private generateHashtags(summary: AirportStatusSummary): string[] {
    const hashtags: string[] = []
    
    // Check which airports have delays
    const heathrowHasDelays = summary.airports.find(a => a.airport === 'Heathrow')?.statusLevel !== 'Good Service'
    const gatwickHasDelays = summary.airports.find(a => a.airport === 'Gatwick')?.statusLevel !== 'Good Service'
    const stanstedHasDelays = summary.airports.find(a => a.airport === 'Stansted')?.statusLevel !== 'Good Service'
    
    // Add airport-specific hashtags only if that airport has delays
    if (heathrowHasDelays) {
      hashtags.push('#Heathrow')
    }
    if (gatwickHasDelays) {
      hashtags.push('#Gatwick')
    }
    if (stanstedHasDelays) {
      hashtags.push('#Stansted')
    }
    
    // Always add base hashtags
    hashtags.push('#AirportTravel')
    hashtags.push('#LondonAirports')
    
    return hashtags
  }
  
  /**
   * Truncate tweet to fit within 280 character limit.
   * 
   * Priority order for truncation:
   * 1. Keep status emoji and airport names
   * 2. Keep status levels
   * 3. Truncate average delay details if needed
   * 4. Truncate hashtags (keep #AirportTravel and #LondonAirports)
   * 5. Truncate app links (keep iOS only)
   */
  private truncateTweet(tweet: string, summary: AirportStatusSummary): string {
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
    const essentialHashtags = hashtags.filter(h => h === '#AirportTravel' || h === '#LondonAirports')
    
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
