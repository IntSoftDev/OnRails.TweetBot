import axios from 'axios'
import { ITweetPublisher } from '../models/ITweetPublisher'
import { IConfigurationService } from '../models/IConfigurationService'
import { IOAuthAuthenticator } from '../models/IOAuthAuthenticator'
import { DelayInfo, TrainDelay } from '../models/DelayInfo'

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
   * Post tweets about detected delays (one tweet per delayed train).
   * 
   * @param delayInfo - Information about the detected delays
   * @returns true if all tweets posted successfully, false if any error occurred
   */
  async postDelayTweet(delayInfo: DelayInfo): Promise<boolean> {
    // If we have individual train data, post one tweet per train
    if (delayInfo.trains && delayInfo.trains.length > 0) {
      let allSuccess = true
      
      for (const train of delayInfo.trains) {
        console.log(`[DEBUG] Train data:`, {
          serviceId: train.serviceId,
          scheduledDeparture: train.scheduledDeparture,
          destinationName: train.destinationName,
          delayMinutes: train.delayMinutes,
          operatorCode: train.operatorCode,
          isCancelled: train.isCancelled
        })
        
        const tweetContent = this.formatSingleTrainDelayTweet(delayInfo, train)
        const success = await this.postTweet(tweetContent)
        if (!success) {
          allSuccess = false
        }
      }
      
      return allSuccess
    } else {
      // Fallback to old format if no train data
      const tweetContent = this.formatDelayTweet(delayInfo)
      return this.postTweet(tweetContent)
    }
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
   * Format a single train delay tweet.
   * 
   * Format for delays:
   * {std} {originName} to {destinationName} delayed by {n} mins. {reason}
   * 
   * Format for cancellations:
   * {std} {originName} to {destinationName} cancelled. {reason}
   * 
   * {hashtags}
   * iOS: {iOSLink}
   * Android: {androidLink}
   */
  private formatSingleTrainDelayTweet(delayInfo: DelayInfo, train: TrainDelay): string {
    const { stationCode, originName } = delayInfo
    
    // Core message with time, origin, destination
    // Use std if available, otherwise use eta (estimated arrival as departure time)
    const scheduledTime = train.scheduledDeparture || train.estimatedArrival || ''
    const timePrefix = scheduledTime ? `${scheduledTime} ` : ''
    
    console.log(`[DEBUG] Formatting tweet - std: "${train.scheduledDeparture}", eta: "${train.estimatedArrival}", timePrefix: "${timePrefix}", delayMinutes: ${train.delayMinutes}`)
    
    // Create hashtags from origin and destination (remove spaces)
    const originHashtag = originName ? `#${originName.replace(/\s+/g, '')}` : ''
    const destinationHashtag = train.destinationName ? `#${train.destinationName.replace(/\s+/g, '')}` : ''
    
    // Get operator hashtag (only if operatorCode exists and mapping is configured)
    const operatorHashtag = train.operatorCode ? this.config.getOperatorHashtag(train.operatorCode) : ''
    
    // Get configured hashtags for station
    const stationHashtags = this.config.getStationHashtags(stationCode)
    
    // Combine all hashtags: origin, destination, operator (if mapped), then station hashtags
    // Filter out empty strings to avoid adding empty hashtags
    const allHashtags = [originHashtag, destinationHashtag, operatorHashtag, ...stationHashtags].filter(tag => tag.length > 0)
    const hashtagLine = allHashtags.length > 0 ? allHashtags.join(' ') : ''
    
    // Get app links
    const iosLink = this.config.getIOSAppLink()
    const androidLink = this.config.getAndroidAppLink()
    
    const iosLine = iosLink ? `iOS: ${iosLink}` : ''
    const androidLine = androidLink ? `Android: ${androidLink}` : ''
    
    // Build core message with reason first
    let coreMessage: string
    if (train.isCancelled) {
      // Cancellation format
      const reason = train.cancelReason ? ` ${train.cancelReason}` : ''
      // Add period at end if reason doesn't already end with punctuation
      const reasonWithPeriod = reason && !reason.match(/[.!?]$/) ? `${reason}.` : reason
      coreMessage = `${timePrefix}${originName} to ${train.destinationName} cancelled.${reasonWithPeriod}`
    } else {
      // Delay format - only show delay minutes if we calculated it (delayMinutes > 0)
      const delayText = train.delayMinutes > 0 ? ` delayed by ${train.delayMinutes} mins.` : ' delayed.'
      const reason = train.delayReason ? ` ${train.delayReason}` : ''
      // Add period at end if reason doesn't already end with punctuation
      const reasonWithPeriod = reason && !reason.match(/[.!?]$/) ? `${reason}.` : reason
      coreMessage = `${timePrefix}${originName} to ${train.destinationName}${delayText}${reasonWithPeriod}`
    }
    
    // Combine all parts and check length
    let parts = [coreMessage, hashtagLine, iosLine, androidLine].filter(part => part.length > 0)
    let fullTweet = parts.join('\n')
    
    // If exceeds limit, remove the reason and try again
    if (fullTweet.length > this.MAX_TWEET_LENGTH) {
      if (train.isCancelled) {
        // Cancellation without reason
        coreMessage = `${timePrefix}${originName} to ${train.destinationName} cancelled.`
      } else {
        // Delay without reason
        const delayText = train.delayMinutes > 0 ? ` delayed by ${train.delayMinutes} mins.` : ' delayed.'
        coreMessage = `${timePrefix}${originName} to ${train.destinationName}${delayText}`
      }
      
      parts = [coreMessage, hashtagLine, iosLine, androidLine].filter(part => part.length > 0)
      fullTweet = parts.join('\n')
    }
    
    return fullTweet
  }

  /**
   * Format a delay tweet with all components.
   * 
   * Format:
   * 🚨 {originName} delays:
   * {time} to {destination} delayed by {n} mins. {reason}
   * {time} to {destination} delayed by {n} mins. {reason}
   * {hashtags}
   * iOS: {iOSLink}
   * Android: {androidLink}
   */
  private formatDelayTweet(delayInfo: DelayInfo): string {
    const { stationCode, delayedCount, disruptionType, originName, trains } = delayInfo
    
    // Core message with emoji - use trains array if available
    let coreMessage: string
    if (originName && trains && trains.length > 0) {
      // Header with station name
      const header = `🚨 ${originName} delays:`
      
      // Format each train delay
      const trainLines = trains.map(train => {
        const timePrefix = train.scheduledDeparture ? `${train.scheduledDeparture} ` : ''
        const delayInfo = train.delayMinutes > 0 ? ` delayed by ${train.delayMinutes} mins.` : ' delayed.'
        return `${timePrefix}to ${train.destinationName}${delayInfo} ${train.delayReason}`
      })
      
      coreMessage = [header, ...trainLines].join('\n')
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
      
      // Log tweet content before posting
      console.log(`[DEBUG] Posting tweet (${finalContent.length} chars):\n${finalContent}`)
      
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
        console.log(`[DEBUG] Twitter API response:`, JSON.stringify(response.data, null, 2))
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
        
        if (status === 403 && data.includes('duplicate content')) {
          // Twitter's duplicate detection - this is expected behavior
          console.log(`[INFO] Tweet skipped - Twitter detected duplicate content (this is normal)`)
        } else if (status >= 400 && status < 500) {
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
