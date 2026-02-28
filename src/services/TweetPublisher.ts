import axios from 'axios'
import { ITweetPublisher } from '../models/ITweetPublisher'
import { IConfigurationService } from '../models/IConfigurationService'
import { IOAuthAuthenticator } from '../models/IOAuthAuthenticator'
import { DelayInfo } from '../models/DelayInfo'

/**
 * Service for publishing tweets to Twitter/X.
 * 
 * Responsibilities:
 * - Format delay and resolution tweets with hashtags and app links
 * - Ensure tweets don't exceed 280 characters (with truncation)
 * - Post tweets using Twitter API v2 with OAuth 1.0a authentication
 * - Handle Twitter API errors gracefully
 */
export class TweetPublisher implements ITweetPublisher {
  private readonly TWITTER_API_URL = 'https://api.twitter.com/2/tweets'
  private readonly MAX_TWEET_LENGTH = 280

  constructor(
    private readonly config: IConfigurationService,
    private readonly oauth: IOAuthAuthenticator
  ) {}

  /**
   * Post a tweet about detected delays.
   * 
   * @param delayInfo - Information about the detected delays
   * @returns true if tweet posted successfully, false if error occurred
   */
  async postDelayTweet(delayInfo: DelayInfo): Promise<boolean> {
    const tweetContent = this.formatDelayTweet(delayInfo)
    return this.postTweet(tweetContent)
  }

  /**
   * Post a tweet about resolved delays.
   * 
   * @param stationCode - Three-letter station code
   * @returns true if tweet posted successfully, false if error occurred
   */
  async postResolutionTweet(stationCode: string): Promise<boolean> {
    const tweetContent = this.formatResolutionTweet(stationCode)
    return this.postTweet(tweetContent)
  }

  /**
   * Format a delay tweet with all components.
   * 
   * Format:
   * 🚨 Train {disruption_type} detected: {stationCode} → LON ({count} {disruption_type})
   * {hashtags}
   * iOS: {iOSLink}
   * Android: {androidLink}
   */
  private formatDelayTweet(delayInfo: DelayInfo): string {
    const { stationCode, delayedCount, disruptionType, originName, destinationName, delayReason } = delayInfo
    
    // Core message with emoji - use origin/destination names if available
    let coreMessage: string
    if (originName && destinationName && delayReason) {
      coreMessage = `🚨 ${originName} to ${destinationName} delayed. ${delayReason}`
    } else {
      // Fallback to old format if data not available
      coreMessage = `🚨 Train ${disruptionType} detected: ${stationCode} → LON (${delayedCount} ${disruptionType})`
    }
    
    // Get hashtags for station
    const hashtags = this.config.getStationHashtags(stationCode)
    const hashtagLine = hashtags.length > 0 ? hashtags.join(' ') : ''
    
    // Get app links
    const iosLink = this.config.getIOSAppLink()
    const androidLink = this.config.getAndroidAppLink()
    
    const iosLine = iosLink ? `iOS: ${iosLink}` : ''
    const androidLine = androidLink ? `Android: ${androidLink}` : ''
    
    // Combine all parts
    const parts = [coreMessage, hashtagLine, iosLine, androidLine].filter(part => part.length > 0)
    return parts.join('\n')
  }

  /**
   * Format a resolution tweet with all components.
   * 
   * Format:
   * ✅ Delays resolved: {stationCode} → LON (service restored)
   * {hashtags}
   * iOS: {iOSLink}
   * Android: {androidLink}
   */
  private formatResolutionTweet(stationCode: string): string {
    // Core message with emoji
    const coreMessage = `✅ Delays resolved: ${stationCode} → LON (service restored)`
    
    // Get hashtags for station
    const hashtags = this.config.getStationHashtags(stationCode)
    const hashtagLine = hashtags.length > 0 ? hashtags.join(' ') : ''
    
    // Get app links
    const iosLink = this.config.getIOSAppLink()
    const androidLink = this.config.getAndroidAppLink()
    
    const iosLine = iosLink ? `iOS: ${iosLink}` : ''
    const androidLine = androidLink ? `Android: ${androidLink}` : ''
    
    // Combine all parts
    const parts = [coreMessage, hashtagLine, iosLine, androidLine].filter(part => part.length > 0)
    return parts.join('\n')
  }

  /**
   * Post a tweet to Twitter API.
   * 
   * @param content - Tweet content (will be truncated if needed)
   * @returns true if successful, false if error occurred
   */
  private async postTweet(content: string): Promise<boolean> {
    try {
      // Truncate if needed
      const finalContent = this.truncateIfNeeded(content)
      
      // Check if dry run mode is enabled
      if (this.config.isDryRun()) {
        console.log(`[DRY RUN] Would post tweet (${finalContent.length} chars):\n${finalContent}`)
        return true
      }
      
      // Generate OAuth Authorization header
      const authHeader = this.oauth.generateAuthHeader('POST', this.TWITTER_API_URL, {})
      
      // Make POST request to Twitter API
      const response = await axios.post(
        this.TWITTER_API_URL,
        { text: finalContent },
        {
          headers: {
            'Authorization': authHeader,
            'Content-Type': 'application/json'
          }
        }
      )
      
      // Check for successful response
      if (response.status === 200 || response.status === 201) {
        console.log(`[INFO] Tweet posted successfully`)
        return true
      }
      
      console.error(`[ERROR] Unexpected Twitter API response status: ${response.status}`)
      return false
      
    } catch (error) {
      this.handleTwitterError(error)
      return false
    }
  }

  /**
   * Truncate tweet content if it exceeds 280 characters.
   * 
   * Priority order:
   * 1. Keep emoji and core message
   * 2. Keep station code and count
   * 3. Truncate hashtags (keep first 2)
   * 4. Truncate app links (keep iOS only)
   * 5. Abbreviate words if still too long
   */
  private truncateIfNeeded(content: string): string {
    if (content.length <= this.MAX_TWEET_LENGTH) {
      return content
    }
    
    // Split into lines
    const lines = content.split('\n')
    const coreMessage = lines[0] // Always keep the core message with emoji
    
    // Extract other components
    let hashtags = lines.find(line => line.includes('#')) || ''
    let iosLink = lines.find(line => line.startsWith('iOS:')) || ''
    let androidLink = lines.find(line => line.startsWith('Android:')) || ''
    
    // Try truncating hashtags first (keep first 2)
    if (hashtags) {
      const hashtagArray = hashtags.split(' ').filter(tag => tag.startsWith('#'))
      if (hashtagArray.length > 2) {
        hashtags = hashtagArray.slice(0, 2).join(' ')
      }
    }
    
    // Rebuild and check length
    let parts = [coreMessage, hashtags, iosLink, androidLink].filter(p => p.length > 0)
    let result = parts.join('\n')
    
    if (result.length <= this.MAX_TWEET_LENGTH) {
      return result
    }
    
    // Remove Android link
    parts = [coreMessage, hashtags, iosLink].filter(p => p.length > 0)
    result = parts.join('\n')
    
    if (result.length <= this.MAX_TWEET_LENGTH) {
      return result
    }
    
    // Remove all hashtags
    parts = [coreMessage, iosLink].filter(p => p.length > 0)
    result = parts.join('\n')
    
    if (result.length <= this.MAX_TWEET_LENGTH) {
      return result
    }
    
    // Remove iOS link too
    result = coreMessage
    
    if (result.length <= this.MAX_TWEET_LENGTH) {
      return result
    }
    
    // Last resort: abbreviate words in core message
    result = this.abbreviateCoreMessage(coreMessage)
    
    // If still too long, hard truncate
    if (result.length > this.MAX_TWEET_LENGTH) {
      result = result.substring(0, this.MAX_TWEET_LENGTH - 3) + '...'
    }
    
    return result
  }

  /**
   * Abbreviate words in core message to save space.
   */
  private abbreviateCoreMessage(message: string): string {
    return message
      .replace('detected', 'det.')
      .replace('resolved', 'res.')
      .replace('service restored', 'svc restored')
  }

  /**
   * Handle Twitter API errors with appropriate logging.
   */
  private handleTwitterError(error: any): void {
    if (axios.isAxiosError(error)) {
      if (error.response) {
        // HTTP 4xx or 5xx error
        const status = error.response.status
        const data = JSON.stringify(error.response.data)
        
        if (status >= 400 && status < 500) {
          console.error(`[ERROR] Twitter API client error (${status}): ${data}`)
        } else if (status >= 500) {
          console.error(`[ERROR] Twitter API server error (${status}): ${data}`)
        }
      } else if (error.request) {
        // Network error
        console.error(`[ERROR] Twitter API network error: ${error.message}`)
      } else {
        // OAuth or other error
        console.error(`[ERROR] Twitter API authentication error: ${error.message}`)
      }
    } else {
      // Unknown error
      console.error(`[ERROR] Twitter API unknown error: ${error}`)
    }
  }
}
