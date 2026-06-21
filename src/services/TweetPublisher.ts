import axios from 'axios'
import { ITweetPublisher } from '../models/ITweetPublisher'
import { IConfigurationService } from '../models/IConfigurationService'
import { IOAuthAuthenticator } from '../models/IOAuthAuthenticator'
import { ISmartLinkCooldownTracker } from '../models/SmartLink'
import { DelayInfo, TrainDelay } from '../models/DelayInfo'

const AIRPORT_STATION_CODES = new Set(['GTW', 'HXX', 'SSD', 'LTN', 'LGW', 'STN', 'LHR'])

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
    private readonly oauth: IOAuthAuthenticator,
    private readonly cooldownTracker?: ISmartLinkCooldownTracker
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
   * Post a single consolidated tweet for all delayed trains on a route.
   * Batches multiple trains into one tweet instead of one tweet per train.
   * 
   * @param delayInfo - Information about the detected delays (all trains for a route)
   * @returns true if tweet posted successfully, false if error occurred
   */
  async postConsolidatedDelayTweet(delayInfo: DelayInfo): Promise<boolean> {
    const tweetContent = this.formatConsolidatedDelayTweet(delayInfo)
    return this.postTweet(tweetContent)
  }

  /**
   * Post a tweet about resolved delays.
   * 
   * @param stationCode - Three-letter station code
   * @param stationName - Station location name (e.g., "East Croydon")
   * @returns true if tweet posted successfully, false if error occurred
   */
  async postResolutionTweet(stationCode: string, stationName: string): Promise<boolean> {
    const tweetContent = this.formatResolutionTweet(stationCode, stationName)
    return this.postTweet(tweetContent)
  }
  
  /**
   * Post a generic tweet with custom content.
   * 
   * @param content - Tweet content (max 280 characters)
   * @returns true if tweet posted successfully, false if error occurred
   */
  async postGenericTweet(content: string): Promise<boolean> {
    return this.postTweet(content)
  }

  /**
   * Format a single train delay tweet.
   * 
   * When smart link is configured and not on cooldown:
   *   line1, line2, line3 (reason), CTA line, smart link URL, hashtags
   * 
   * When on cooldown: omit app section entirely (pure disruption update)
   * 
   * When smart link not configured (fallback):
   *   line1, line2, line3 (reason), hashtags, app text, iOS link, Android link
   */
  private formatSingleTrainDelayTweet(delayInfo: DelayInfo, train: TrainDelay): string {
    const { originName } = delayInfo
    
    // Use std if available, otherwise use eta (estimated arrival as departure time)
    const scheduledTime = train.scheduledDeparture || train.estimatedArrival || ''
    
    console.log(`[DEBUG] Formatting tweet - std: "${train.scheduledDeparture}", eta: "${train.estimatedArrival}", timePrefix: "${scheduledTime}", delayMinutes: ${train.delayMinutes}`)
    
    // Choose icon based on cancellation status
    const statusIcon = train.isCancelled ? '🚫' : '⚠️'
    
    // Line 1: Icon, time, origin → destination
    const line1 = `${statusIcon} ${scheduledTime} ${originName} → ${train.destinationName}`
    
    // Line 2: Status with delay minutes (if available)
    let line2: string
    if (train.isCancelled) {
      line2 = '🚫 Cancelled'
    } else {
      const delayMins = isNaN(train.delayMinutes) ? 0 : train.delayMinutes
      if (delayMins > 0) {
        line2 = `⏱ Delayed ${delayMins} mins`
      } else {
        line2 = '⏱ Delayed'
      }
    }
    
    // Line 3: Reason (if available) - try to map to shorter version
    let line3 = ''
    if (train.isCancelled && train.cancelReason) {
      const mappedReason = this.config.getDelayReasonMapping(train.cancelReason)
      console.log(`[DEBUG] Cancel reason mapping: "${train.cancelReason}" → "${mappedReason}"`)
      line3 = `📍 ${mappedReason}`
    } else if (!train.isCancelled && train.delayReason) {
      const mappedReason = this.config.getDelayReasonMapping(train.delayReason)
      console.log(`[DEBUG] Delay reason mapping: "${train.delayReason}" → "${mappedReason}"`)
      line3 = `📍 ${mappedReason}`
    }
    
    // Hashtags
    const originHashtag = originName ? `#${originName.replace(/\s+/g, '')}` : ''
    const destinationHashtag = train.destinationName ? `#${train.destinationName.replace(/\s+/g, '')}` : ''
    const operatorHashtag = train.operatorCode ? this.config.getOperatorHashtag(train.operatorCode) : ''
    
    // Airport hashtags - check both origin and destination
    const originAirportHashtag = this.config.getAirportHashtag(delayInfo.stationCode)
    const destinationAirportHashtag = train.destinationCode ? this.config.getAirportHashtag(train.destinationCode) : ''
    
    const allHashtags = [...new Set([originHashtag, destinationHashtag, operatorHashtag, originAirportHashtag, destinationAirportHashtag].filter(tag => tag.length > 0))]
    const hashtagLine = allHashtags.length > 0 ? allHashtags.join(' ') : ''
    
    // Determine post type based on cancellation status
    const postType: 'delay' | 'cancel' = train.isCancelled ? 'cancel' : 'delay'
    
    // Check if smart link is configured
    const smartLinkBaseUrl = this.config.getSmartLinkBaseUrl()
    
    if (smartLinkBaseUrl) {
      // Smart link mode
      if (this.cooldownTracker && this.cooldownTracker.isOnCooldown(delayInfo.stationCode, postType, 'x')) {
        // On cooldown: omit app section entirely (pure disruption update)
        const parts = [line1, line2, line3, hashtagLine].filter(part => part.length > 0)
        let fullTweet = parts.join('\n')
        
        // If exceeds limit, try removing the reason line
        if (fullTweet.length > this.MAX_TWEET_LENGTH && line3) {
          const partsWithoutReason = [line1, line2, hashtagLine].filter(part => part.length > 0)
          fullTweet = partsWithoutReason.join('\n')
        }
        
        return fullTweet
      }
      
      // Not on cooldown: include smart link
      const isAirportRoute = AIRPORT_STATION_CODES.has(delayInfo.stationCode)
      const effectivePostType = isAirportRoute ? 'airport' : postType
      const { campaign, cta } = this.config.getCampaignMapping(effectivePostType)
      const destinationContext = train.destinationCode ? `_${train.destinationCode.toLowerCase()}` : ''
      const context = `${delayInfo.stationCode.toLowerCase()}${destinationContext}_${postType}`
      const smartLinkUrl = this.config.buildSmartLink(campaign, 'x', context)
      
      if (smartLinkUrl) {
        // Record the link usage
        if (this.cooldownTracker) {
          this.cooldownTracker.recordLink(delayInfo.stationCode, postType, 'x')
        }
        
        // Format: line1, line2, line3, CTA, URL, hashtags
        const parts = [line1, line2, line3, cta, smartLinkUrl, hashtagLine].filter(part => part.length > 0)
        let fullTweet = parts.join('\n')
        
        // If exceeds limit, try removing the reason line first
        if (fullTweet.length > this.MAX_TWEET_LENGTH && line3) {
          const partsWithoutReason = [line1, line2, cta, smartLinkUrl, hashtagLine].filter(part => part.length > 0)
          fullTweet = partsWithoutReason.join('\n')
        }
        
        return fullTweet
      }
      
      // Smart link URL was empty (buildSmartLink returned ""), fall through to no-link format
      const parts = [line1, line2, line3, hashtagLine].filter(part => part.length > 0)
      let fullTweet = parts.join('\n')
      
      if (fullTweet.length > this.MAX_TWEET_LENGTH && line3) {
        const partsWithoutReason = [line1, line2, hashtagLine].filter(part => part.length > 0)
        fullTweet = partsWithoutReason.join('\n')
      }
      
      return fullTweet
    }
    
    // Fallback: smart link NOT configured — use existing dual iOS/Android links
    const iosLink = this.config.getIOSAppLink()
    const androidLink = this.config.getAndroidAppLink()
    
    const appSection = []
    if (iosLink || androidLink) {
      // Use different text for cancelled services
      const appText = train.isCancelled 
        ? 'Replan your journey with the On Rails app'
        : 'Live rail status in the On Rails app'
      appSection.push(appText)
      if (iosLink) appSection.push(`iOS: ${iosLink}`)
      if (androidLink) appSection.push(`Android: ${androidLink}`)
    }
    
    // Combine all parts
    const parts = [line1, line2, line3, '', hashtagLine, ...appSection].filter(part => part.length > 0)
    let fullTweet = parts.join('\n')
    
    // If exceeds limit, try removing the reason line
    if (fullTweet.length > this.MAX_TWEET_LENGTH && line3) {
      const partsWithoutReason = [line1, line2, '', hashtagLine, ...appSection].filter(part => part.length > 0)
      fullTweet = partsWithoutReason.join('\n')
    }
    
    return fullTweet
  }

  /**
   * Shorten destination names by stripping "London " prefix.
   * e.g., "London Paddington" → "Paddington"
   */
  private shortenDestination(name: string): string {
    if (name.startsWith('London ')) {
      return name.substring(7)
    }
    return name
  }

  /**
   * Clean a delay/cancel reason string for inline use in "due to {reason}." format.
   * Strips common prefixes like "This service has been delayed by" and lowercases.
   */
  private cleanReasonForInline(reason: string): string {
    return reason
      .replace(/^This service has been delayed by\s*/i, '')
      .replace(/^This service has been cancelled because of\s*/i, '')
      .replace(/^This service has been cancelled\s*/i, '')
      .replace(/^Due to\s*/i, '')
      .replace(/^\w/, c => c.toLowerCase()) // lowercase first char
  }


  /**
   * Format a consolidated delay tweet for X.com using the new production format.
   * 
   * Delay format:
   *   ⚠️ {origin} → {shortDestination}
   *   {count} services affected. Delays up to {maxDelay} mins due to {reason}.
   *   {CTA}
   *   {smartLink}
   *   #{Origin} #{Operator}
   * 
   * Cancellation format:
   *   🚫 {origin} → {shortDestination}
   *   {count} service(s) cancelled {timeOfDay}.
   *   {CTA}
   *   {smartLink}
   *   #{Origin} #{Operator}
   * 
   * Mixed format (delays >= cancellations → delay format, otherwise cancellation format):
   *   Line 2: "{delayCount} delayed, {cancelCount} cancelled. Delays up to {maxDelay} mins."
   */
  private formatConsolidatedDelayTweet(delayInfo: DelayInfo): string {
    const { originName, stationCode, trains } = delayInfo
    const trainList = trains || []
    
    // Count delays vs cancellations
    const cancellations = trainList.filter(t => t.isCancelled).length
    const delays = trainList.length - cancellations
    
    // Determine format type
    const isCancellationFormat = cancellations > delays
    const isMixed = delays > 0 && cancellations > 0
    
    // Find the most common destination among relevant trains
    const destinationCounts: Record<string, number> = {}
    for (const train of trainList) {
      const dest = train.destinationName || ''
      destinationCounts[dest] = (destinationCounts[dest] || 0) + 1
    }
    const mostCommonDestination = Object.entries(destinationCounts)
      .sort((a, b) => b[1] - a[1])[0]?.[0] || ''
    const shortDestination = this.shortenDestination(mostCommonDestination)
    
    // Find max delay minutes (from delayed, non-cancelled trains)
    const delayedTrains = trainList.filter(t => !t.isCancelled && !isNaN(t.delayMinutes) && t.delayMinutes > 0)
    const maxDelay = delayedTrains.length > 0 
      ? Math.max(...delayedTrains.map(t => t.delayMinutes))
      : 0
    
    // Get mapped reason from the worst-delayed train, cleaned for inline use
    const worstTrain = delayedTrains.sort((a, b) => b.delayMinutes - a.delayMinutes)[0]
    let reason = ''
    if (worstTrain?.delayReason) {
      reason = this.cleanReasonForInline(this.config.getDelayReasonMapping(worstTrain.delayReason))
    }
    
    // Line 1: emoji + origin → shortDestination
    const emoji = isCancellationFormat ? '🚫' : '⚠️'
    const line1 = `${emoji} ${originName || stationCode} → ${shortDestination}`
    
    // Line 2: summary
    let line2: string
    if (isMixed) {
      // Mixed: "{delayCount} delayed, {cancelCount} cancelled. Delays up to {maxDelay} mins."
      line2 = `${delays} delayed, ${cancellations} cancelled. Delays up to ${maxDelay} mins.`
    } else if (isCancellationFormat) {
      // Cancellation: "{count} service(s) cancelled."
      const serviceWord = cancellations === 1 ? 'service' : 'services'
      line2 = `${cancellations} ${serviceWord} cancelled.`
    } else {
      // Delay: "{count} services affected. Delays up to {maxDelay} mins due to {reason}."
      const countText = `${trainList.length} ${trainList.length === 1 ? 'service' : 'services'} affected.`
      if (reason) {
        line2 = `${countText} Delays up to ${maxDelay} mins due to ${reason}.`
      } else {
        line2 = `${countText} Delays up to ${maxDelay} mins.`
      }
    }
    
    // CTA and smart link — only include URL for high-value scenarios to manage X.com costs
    // Smart link qualifies for: cancellations, airport disruptions, delays ≥15 mins
    let ctaLine = ''
    let smartLinkUrl = ''
    const postType: 'delay' | 'cancel' = isCancellationFormat ? 'cancel' : 'delay'
    const smartLinkBaseUrl = this.config.getSmartLinkBaseUrl()
    
    // Determine if this tweet qualifies for a smart link (URL costs $0.20 vs $0.015 without)
    const isAirportRoute = AIRPORT_STATION_CODES.has(stationCode)
    const qualifiesForSmartLink = isCancellationFormat || isMixed || isAirportRoute || maxDelay >= 15
    
    if (smartLinkBaseUrl && qualifiesForSmartLink) {
      if (!this.cooldownTracker || !this.cooldownTracker.isOnCooldown(stationCode, postType, 'x')) {
        const effectivePostType = isAirportRoute ? 'airport' : postType
        const { campaign, cta } = this.config.getCampaignMapping(effectivePostType)
        const destinationContext = trainList[0]?.destinationCode ? `_${trainList[0].destinationCode.toLowerCase()}` : ''
        const context = `${stationCode.toLowerCase()}${destinationContext}_${postType}`
        const url = this.config.buildSmartLink(campaign, 'x', context)
        
        if (url) {
          ctaLine = cta
          smartLinkUrl = url
          if (this.cooldownTracker) {
            this.cooldownTracker.recordLink(stationCode, postType, 'x')
          }
        }
      }
    }
    
    // Hashtags: max 2 — origin station + operator code (below the link)
    const originHashtag = originName ? `#${originName.replace(/\s+/g, '')}` : ''
    const operatorHashtag = trainList[0]?.operatorCode ? this.config.getOperatorHashtag(trainList[0].operatorCode) : ''
    
    const hashtags = [...new Set([originHashtag, operatorHashtag].filter(tag => tag.length > 0))].slice(0, 2)
    const hashtagLine = hashtags.join(' ')
    
    // Tiered CTA: pick full, short, or no CTA based on available chars
    // Calculate base tweet size without CTA (line1 + line2 + link + hashtags + newlines)
    const baseParts = [line1, line2, smartLinkUrl, hashtagLine].filter(p => p.length > 0)
    const baseLength = baseParts.join('\n').length
    const charsAvailable = this.MAX_TWEET_LENGTH - baseLength - 1 // -1 for the extra newline

    let effectiveCta = ''
    if (ctaLine && charsAvailable > 70) {
      effectiveCta = ctaLine // full CTA
    } else if (ctaLine && charsAvailable > 25) {
      // short CTA based on post type
      effectiveCta = isCancellationFormat
        ? 'Check live alternatives →'
        : 'Check live departures →'
    }
    // else: no CTA (charsAvailable <= 25)

    // Combine: line1, line2, CTA, smartLink, hashtags
    const parts = [line1, line2, effectiveCta, smartLinkUrl, hashtagLine].filter(part => part.length > 0)
    let fullTweet = parts.join('\n')
    
    // Truncation cascade (safety net — tiered CTA should prevent most overflows)
    if (fullTweet.length > this.MAX_TWEET_LENGTH) {
      // Step 1: Remove CTA (keep link)
      const partsNoCta = [line1, line2, smartLinkUrl, hashtagLine].filter(p => p.length > 0)
      fullTweet = partsNoCta.join('\n')
    }
    
    if (fullTweet.length > this.MAX_TWEET_LENGTH) {
      // Step 2: Remove hashtags
      const partsNoHashtags = [line1, line2, smartLinkUrl].filter(p => p.length > 0)
      fullTweet = partsNoHashtags.join('\n')
    }
    
    if (fullTweet.length > this.MAX_TWEET_LENGTH) {
      // Step 3: Remove link
      const partsNoLink = [line1, line2].filter(p => p.length > 0)
      fullTweet = partsNoLink.join('\n')
    }
    
    // Last resort: hard truncate
    if (fullTweet.length > this.MAX_TWEET_LENGTH) {
      fullTweet = fullTweet.substring(0, this.MAX_TWEET_LENGTH - 3) + '...'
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
   * ✅ {stationName} delays resolved
   * 
   * {hashtags}
   * 
   * Track live with the On Rails app & widget
   * iOS: {iOSLink}
   * Android: {androidLink}
   */
  private formatResolutionTweet(_stationCode: string, stationName: string): string {
      // Format: ✅ Delays at <station name> now resolved. Services returning to normal. <hashtags>
      const message = `✅ Delays at ${stationName} now resolved. Services returning to normal.`

      // Hashtags - just origin hashtag
      const originHashtag = stationName ? `#${stationName.replace(/\s+/g, '')}` : ''

      // Combine message and hashtag on same line
      return `${message} ${originHashtag}`.trim()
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
   * Smart link mode priority (when content contains a smart link URL):
   * 1. Remove reason line (📍 line)
   * 2. Remove CTA line (keep smart link URL)
   * 3. Remove hashtags
   * 4. Remove smart link URL (last resort)
   * 
   * Legacy mode priority (dual iOS/Android links):
   * 1. Truncate hashtags (keep first 2)
   * 2. Remove Android link
   * 3. Remove all hashtags
   * 4. Remove iOS link
   * 5. Abbreviate words if still too long
   */
  private truncateIfNeeded(content: string): string {
    if (content.length <= this.MAX_TWEET_LENGTH) {
      return content
    }
    
    // Determine if this is a smart link post by checking for /go/ URL pattern
    const smartLinkBaseUrl = this.config.getSmartLinkBaseUrl()
    const isSmartLinkPost = smartLinkBaseUrl !== '' && content.includes('/go/')
    
    if (isSmartLinkPost) {
      return this.truncateSmartLinkPost(content)
    }
    
    return this.truncateLegacyPost(content)
  }

  /**
   * Truncate a smart link post following the new priority:
   * 1. Remove reason line (📍 line)
   * 2. Remove CTA line (keep smart link URL)
   * 3. Remove hashtags
   * 4. Remove smart link URL (last resort)
   * 5. Hard truncate if still over limit
   */
  private truncateSmartLinkPost(content: string): string {
    const lines = content.split('\n')
    
    // Step 1: Remove reason line (📍 line)
    const reasonLineIndex = lines.findIndex(line => line.startsWith('📍'))
    if (reasonLineIndex !== -1) {
      const withoutReason = [...lines]
      withoutReason.splice(reasonLineIndex, 1)
      const result = withoutReason.filter(l => l.length > 0).join('\n')
      if (result.length <= this.MAX_TWEET_LENGTH) {
        return result
      }
      // Continue with reason removed
      lines.splice(reasonLineIndex, 1)
    }
    
    // Step 2: Remove CTA line (keep the smart link URL)
    // CTA line is a text line that appears before the smart link URL and is not a status line, hashtag, or URL
    const smartLinkLineIndex = lines.findIndex(line => line.includes('/go/'))
    if (smartLinkLineIndex > 0) {
      // The CTA line is typically the line just before the smart link URL
      const ctaLineIndex = smartLinkLineIndex - 1
      const ctaCandidate = lines[ctaLineIndex]
      // CTA line is not a status line (no emoji prefix like ⚠️, 🚫, ⏱), not a hashtag line, and not a URL
      if (ctaCandidate && !ctaCandidate.startsWith('⚠️') && !ctaCandidate.startsWith('🚫') && 
          !ctaCandidate.startsWith('⏱') && !ctaCandidate.includes('#') && 
          !ctaCandidate.startsWith('http') && ctaCandidate.length > 0) {
        const withoutCta = [...lines]
        withoutCta.splice(ctaLineIndex, 1)
        const result = withoutCta.filter(l => l.length > 0).join('\n')
        if (result.length <= this.MAX_TWEET_LENGTH) {
          return result
        }
        // Continue with CTA removed
        lines.splice(ctaLineIndex, 1)
      }
    }
    
    // Step 3: Remove hashtags
    const hashtagLineIndex = lines.findIndex(line => line.includes('#'))
    if (hashtagLineIndex !== -1) {
      const withoutHashtags = [...lines]
      withoutHashtags.splice(hashtagLineIndex, 1)
      const result = withoutHashtags.filter(l => l.length > 0).join('\n')
      if (result.length <= this.MAX_TWEET_LENGTH) {
        return result
      }
      // Continue with hashtags removed
      lines.splice(hashtagLineIndex, 1)
    }
    
    // Step 4: Remove smart link URL (last resort)
    const linkLineIndex = lines.findIndex(line => line.includes('/go/'))
    if (linkLineIndex !== -1) {
      const withoutLink = [...lines]
      withoutLink.splice(linkLineIndex, 1)
      const result = withoutLink.filter(l => l.length > 0).join('\n')
      if (result.length <= this.MAX_TWEET_LENGTH) {
        return result
      }
      lines.splice(linkLineIndex, 1)
    }
    
    // Step 5: Hard truncate if still over limit
    let result = lines.filter(l => l.length > 0).join('\n')
    if (result.length > this.MAX_TWEET_LENGTH) {
      result = result.substring(0, this.MAX_TWEET_LENGTH - 3) + '...'
    }
    
    return result
  }

  /**
   * Truncate a legacy post (dual iOS/Android links) following the old priority:
   * 1. Truncate hashtags (keep first 2)
   * 2. Remove Android link
   * 3. Remove all hashtags
   * 4. Remove iOS link
   * 5. Abbreviate words if still too long
   */
  private truncateLegacyPost(content: string): string {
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
        
        if (status === 403) {
          if (data.includes('duplicate content')) {
            // Twitter's duplicate detection - this is expected behavior
            console.log(`[INFO] Tweet skipped - Twitter detected duplicate content (this is normal)`)
          } else if (data.includes('not permitted')) {
            // Specific content or action blocked
            console.error(`[ERROR] Twitter API blocked this action (403): ${data}`)
            console.error(`[ERROR] This might be due to content filters, rate limits, or specific tweet content`)
          } else {
            console.error(`[ERROR] Twitter API client error (${status}): ${data}`)
          }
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
