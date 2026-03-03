import { DelayInfo } from './DelayInfo'

/**
 * Service interface for publishing posts to Bluesky.
 * 
 * Responsibilities:
 * - Format delay and resolution posts
 * - Post to Bluesky using AT Protocol
 * - Handle API errors gracefully
 */
export interface IBlueskyPublisher {
  /**
   * Post about detected delays (one post per delayed train).
   * 
   * @param delayInfo - Information about the detected delays
   * @returns true if all posts published successfully, false if any error occurred
   */
  postDelayPost(delayInfo: DelayInfo): Promise<boolean>
  
  /**
   * Post about resolved delays.
   * 
   * @param stationCode - Three-letter station code
   * @param stationName - Station location name (e.g., "East Croydon")
   * @returns true if post published successfully, false if error occurred
   */
  postResolutionPost(stationCode: string, stationName: string): Promise<boolean>
}
