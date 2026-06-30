import axios from 'axios'
import { IBlueskyPublisher } from '../models/IBlueskyPublisher'
import { IConfigurationService } from '../models/IConfigurationService'
import { DelayInfo, TrainDelay } from '../models/DelayInfo'
import { ISmartLinkCooldownTracker } from '../models/SmartLink'

const AIRPORT_STATION_CODES = new Set(['GTW', 'HXX', 'SSD', 'LTN', 'LGW', 'STN', 'LHR'])

/**
 * Service for publishing posts to Bluesky.
 * 
 * Responsibilities:
 * - Format delay and resolution posts with hashtags and app links
 * - Ensure posts don't exceed 300 characters (with truncation)
 * - Post to Bluesky using AT Protocol
 * - Handle Bluesky API errors gracefully
 */
export class BlueskyPublisher implements IBlueskyPublisher {
  private readonly BLUESKY_API_URL = 'https://bsky.social'
  private readonly MAX_POST_LENGTH = 300
  private accessJwt: string | null = null

  constructor(
    private readonly config: IConfigurationService,
    private readonly identifier: string,
    private readonly appPassword: string,
    private readonly cooldownTracker?: ISmartLinkCooldownTracker
  ) {}

  /**
   * Authenticate with Bluesky and get access token.
   */
  private async authenticate(): Promise<boolean> {
    try {
      const response = await axios.post(
        `${this.BLUESKY_API_URL}/xrpc/com.atproto.server.createSession`,
        {
          identifier: this.identifier,
          password: this.appPassword
        }
      )

      if (response.status === 200 && response.data.accessJwt) {
        this.accessJwt = response.data.accessJwt
        return true
      }

      console.error('[ERROR] Bluesky authentication failed: No access token received')
      return false
    } catch (error) {
      this.handleBlueskyError(error, 'Authentication')
      return false
    }
  }

  /**
   * Post about detected delays (one post per delayed train).
   * 
   * @param delayInfo - Information about the detected delays
   * @returns true if all posts published successfully, false if any error occurred
   */
  async postDelayPost(delayInfo: DelayInfo): Promise<boolean> {
    // If we have individual train data, post one message per train
    if (delayInfo.trains && delayInfo.trains.length > 0) {
      let allSuccess = true
      
      for (const train of delayInfo.trains) {
        const postContent = this.formatSingleTrainDelayPost(delayInfo, train)
        const success = await this.postToBluesky(postContent)
        if (!success) {
          allSuccess = false
        }
      }
      
      return allSuccess
    }
    
    return false
  }

  /**
   * Post about resolved delays.
   * 
   * @param stationCode - Three-letter station code
   * @param stationName - Station location name (e.g., "East Croydon")
   * @returns true if post published successfully, false if error occurred
   */
  async postResolutionPost(_stationCode: string, stationName: string): Promise<boolean> {
    const postContent = this.formatResolutionPost(stationName)
    return this.postToBluesky(postContent)
  }
  /**
   * Post a generic post with custom content.
   *
   * @param content - Post content (max 300 characters)
   * @returns true if post published successfully, false if error occurred
   */
  async postGenericPost(content: string): Promise<boolean> {
    return this.postToBluesky(content)
  }

  /**
   * Format a single train delay post (reuses Twitter formatting logic).
   */
  private formatSingleTrainDelayPost(delayInfo: DelayInfo, train: TrainDelay): string {
    const { originName } = delayInfo
    
    // Use std if available, otherwise use eta (estimated arrival as departure time)
    const scheduledTime = train.scheduledDeparture || train.estimatedArrival || ''
    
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
      line3 = `📍 ${mappedReason}`
    } else if (!train.isCancelled && train.delayReason) {
      const mappedReason = this.config.getDelayReasonMapping(train.delayReason)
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
    
    // Determine post type and smart link mode
    const postType = train.isCancelled ? 'cancel' : 'delay'
    const smartLinkBaseUrl = this.config.getSmartLinkBaseUrl()
    
    // Build app section based on smart link configuration
    const appSection: string[] = []
    
    if (smartLinkBaseUrl) {
      // Smart link mode
      if (this.cooldownTracker && !this.cooldownTracker.isOnCooldown(delayInfo.stationCode, postType, 'bluesky')) {
        const isAirportRoute = AIRPORT_STATION_CODES.has(delayInfo.stationCode)
        const effectivePostType = isAirportRoute ? 'airport' : postType
        const { campaign, cta } = this.config.getCampaignMapping(effectivePostType)
        const destinationContext = train.destinationCode ? `_${train.destinationCode.toLowerCase()}` : ''
        const context = `${delayInfo.stationCode.toLowerCase()}${destinationContext}_${postType}`
        const smartLinkUrl = this.config.buildSmartLink(campaign, 'bluesky', context)
        
        if (smartLinkUrl) {
          appSection.push(cta)
          appSection.push(smartLinkUrl)
          this.cooldownTracker.recordLink(delayInfo.stationCode, postType, 'bluesky')
        }
      }
      // If on cooldown: omit app section entirely (appSection stays empty)
    } else {
      // Fallback to dual iOS/Android links
      const iosLink = this.config.getIOSAppLink()
      const androidLink = this.config.getAndroidAppLink()
      
      if (iosLink || androidLink) {
        const appText = train.isCancelled 
          ? 'Replan your journey with the On Rails app'
          : 'Live rail status in the On Rails app'
        appSection.push(appText)
        if (iosLink) appSection.push(`iOS: ${iosLink}`)
        if (androidLink) appSection.push(`Android: ${androidLink}`)
      }
    }
    
    // Combine all parts: line1, line2, line3 (reason), CTA, URL, hashtags
    // Truncation cascade (Requirements 5.7, 5.8, 7.4):
    //   1. Remove reason line
    //   2. Remove CTA line (keep link URL)
    //   3. Remove hashtags
    //   4. Remove link (last resort)
    // Final post must never exceed 300 characters.

    // Identify the CTA and link URL from appSection
    // Smart link mode: appSection = [cta, url]
    // Dual-link mode: appSection = [appText, "iOS: ...", "Android: ..."]
    const isSmartLinkMode = !!smartLinkBaseUrl
    let ctaLine = ''
    let linkLine = ''
    let extraAppLines: string[] = []

    if (isSmartLinkMode && appSection.length === 2) {
      ctaLine = appSection[0]
      linkLine = appSection[1]
    } else if (!isSmartLinkMode && appSection.length > 0) {
      // Dual-link mode: treat the whole appSection as non-truncatable block
      // (CTA text + iOS + Android lines kept together)
      extraAppLines = appSection
    }

    // Helper to join non-empty parts
    const joinParts = (p: string[]) => p.filter(part => part.length > 0).join('\n')

    // Try full post first
    let fullPost: string
    if (isSmartLinkMode) {
      fullPost = joinParts([line1, line2, line3, ctaLine, linkLine, hashtagLine])
    } else {
      fullPost = joinParts([line1, line2, line3, ...extraAppLines, hashtagLine])
    }

    // Step 1: Remove reason line
    if (fullPost.length > this.MAX_POST_LENGTH && line3) {
      if (isSmartLinkMode) {
        fullPost = joinParts([line1, line2, ctaLine, linkLine, hashtagLine])
      } else {
        fullPost = joinParts([line1, line2, ...extraAppLines, hashtagLine])
      }
    }

    // Step 2: Remove CTA line (keep link URL) — only applies in smart link mode
    if (fullPost.length > this.MAX_POST_LENGTH && isSmartLinkMode && ctaLine) {
      fullPost = joinParts([line1, line2, linkLine, hashtagLine])
    }

    // Step 3: Remove hashtags
    if (fullPost.length > this.MAX_POST_LENGTH && hashtagLine) {
      if (isSmartLinkMode) {
        fullPost = joinParts([line1, line2, linkLine])
      } else {
        fullPost = joinParts([line1, line2, ...extraAppLines])
      }
    }

    // Step 4: Remove link (last resort) — only applies in smart link mode
    if (fullPost.length > this.MAX_POST_LENGTH && isSmartLinkMode && linkLine) {
      fullPost = joinParts([line1, line2])
    }

    // Final safety: hard-truncate if still over (should not happen in practice)
    if (fullPost.length > this.MAX_POST_LENGTH) {
      fullPost = fullPost.substring(0, this.MAX_POST_LENGTH)
    }

    return fullPost
  }

  /**
   * Format a resolution post.
   * Resolution posts never include a smart link, CTA, or app section
   * regardless of smart link configuration or cooldown state.
   * (Requirements 5.3, 9.9)
   */
  private formatResolutionPost(stationName: string): string {
      // Format: ✅ Delays at <station name> now resolved. Services returning to normal. <hashtags>
      const message = `✅ Delays at ${stationName} now resolved. Services returning to normal.`

      // Hashtags - just origin hashtag
      const originHashtag = stationName ? `#${stationName.replace(/\s+/g, '')}` : ''

      // Combine message and hashtag on same line (no app links, no smart link, no CTA)
      return `${message} ${originHashtag}`.trim()
    }

  /**
   * Detect URLs in text and create facets for clickable links.
   */
  private detectLinks(text: string): Array<{ index: { byteStart: number; byteEnd: number }; features: Array<{ $type: string; uri: string }> }> {
    const facets: Array<{ index: { byteStart: number; byteEnd: number }; features: Array<{ $type: string; uri: string }> }> = []
    
    // URL regex pattern
    const urlRegex = /(https?:\/\/[^\s]+)/g
    let match: RegExpExecArray | null
    
    while ((match = urlRegex.exec(text)) !== null) {
      const url = match[0]
      const start = match.index
      const end = start + url.length
      
      // Convert character positions to byte positions (UTF-8)
      const beforeText = text.substring(0, start)
      const urlText = text.substring(start, end)
      const byteStart = new TextEncoder().encode(beforeText).length
      const byteEnd = byteStart + new TextEncoder().encode(urlText).length
      
      facets.push({
        index: {
          byteStart,
          byteEnd
        },
        features: [
          {
            $type: 'app.bsky.richtext.facet#link',
            uri: url
          }
        ]
      })
    }
    
    return facets
  }

  /**
   * Post content to Bluesky.
   */
  private async postToBluesky(content: string): Promise<boolean> {
    try {
      // Check if dry run mode is enabled
      if (this.config.isDryRun()) {
        console.log(`[DRY RUN] Would post to Bluesky (${content.length} chars):\n${content}`)
        return true
      }

      // Authenticate if we don't have a token
      if (!this.accessJwt) {
        const authenticated = await this.authenticate()
        if (!authenticated) {
          return false
        }
      }

      console.log(`[DEBUG] Posting to Bluesky (${content.length} chars):\n${content}`)

      // Detect links in the content
      const facets = this.detectLinks(content)

      // Create the post record
      const now = new Date().toISOString()
      const record: any = {
        text: content,
        createdAt: now,
        $type: 'app.bsky.feed.post'
      }
      
      // Add facets if links were detected
      if (facets.length > 0) {
        record.facets = facets
      }

      const response = await axios.post(
        `${this.BLUESKY_API_URL}/xrpc/com.atproto.repo.createRecord`,
        {
          repo: this.identifier,
          collection: 'app.bsky.feed.post',
          record
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessJwt}`,
            'Content-Type': 'application/json'
          }
        }
      )

      if (response.status === 200 || response.status === 201) {
        console.log(`[INFO] Bluesky post published successfully`)
        return true
      }

      console.error(`[ERROR] Unexpected Bluesky API response status: ${response.status}`)
      return false

    } catch (error) {
      this.handleBlueskyError(error, 'Post')
      return false
    }
  }

  /**
   * Handle Bluesky API errors with appropriate logging.
   */
  private handleBlueskyError(error: any, operation: string): void {
    if (axios.isAxiosError(error)) {
      if (error.response) {
        const status = error.response.status
        const data = JSON.stringify(error.response.data)
        
        if (status === 401) {
          console.error(`[ERROR] Bluesky ${operation} - Authentication failed (401): ${data}`)
          this.accessJwt = null // Clear token to force re-authentication
        } else if (status === 400) {
          console.error(`[ERROR] Bluesky ${operation} - Bad request (400): ${data}`)
        } else if (status >= 400 && status < 500) {
          console.error(`[ERROR] Bluesky ${operation} - Client error (${status}): ${data}`)
        } else if (status >= 500) {
          console.error(`[ERROR] Bluesky ${operation} - Server error (${status}): ${data}`)
        }
      } else if (error.request) {
        console.error(`[ERROR] Bluesky ${operation} - Network error: ${error.message}`)
      } else {
        console.error(`[ERROR] Bluesky ${operation} - Request error: ${error.message}`)
      }
    } else {
      console.error(`[ERROR] Bluesky ${operation} - Unknown error: ${error}`)
    }
  }
}
