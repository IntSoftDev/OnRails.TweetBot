import { DelayInfo } from './DelayInfo'

/**
 * Service interface for publishing tweets to Twitter/X.
 * 
 * Responsibilities:
 * - Format delay and resolution tweets
 * - Include hashtags and app links
 * - Ensure tweets don't exceed 280 characters
 * - Post tweets using Twitter API v2 with OAuth 1.0a
 * - Handle Twitter API errors gracefully
 */
export interface ITweetPublisher {
  /**
   * Post a tweet about detected delays.
   * 
   * Tweet format:
   * 🚨 Train {disruption_type} detected: {stationCode} → LON ({count} {disruption_type})
   * {hashtags}
   * iOS: {iOSLink}
   * Android: {androidLink}
   * 
   * @param delayInfo - Information about the detected delays
   * @returns true if tweet posted successfully, false if error occurred
   */
  postDelayTweet(delayInfo: DelayInfo): Promise<boolean>
  
  /**
   * Post a tweet about resolved delays.
   * 
   * Tweet format:
   * ✅ Delays resolved: {stationName} → LON (service restored)
   * {hashtags}
   * iOS: {iOSLink}
   * Android: {androidLink}
   * 
   * @param stationCode - Three-letter station code
   * @param stationName - Station location name (e.g., "East Croydon")
   * @returns true if tweet posted successfully, false if error occurred
   */
  postResolutionTweet(stationCode: string, stationName: string): Promise<boolean>
  
  /**
   * Post a generic tweet with custom content.
   * 
   * @param content - Tweet content (max 280 characters)
   * @returns true if tweet posted successfully, false if error occurred
   */
  postGenericTweet(content: string): Promise<boolean>
  
  /**
   * Post a single consolidated tweet for all delayed trains on a route.
   * Batches multiple trains into one tweet instead of one tweet per train.
   * 
   * @param delayInfo - Information about the detected delays (all trains for a route)
   * @returns true if tweet posted successfully, false if error occurred
   */
  postConsolidatedDelayTweet(delayInfo: DelayInfo): Promise<boolean>
}
