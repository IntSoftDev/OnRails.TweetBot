/**
 * Represents the request body for Twitter API v2.
 * 
 * Constraints:
 * - text must not exceed 280 characters
 * - text must not be empty
 */
export interface TwitterApiRequest {
  /** Tweet content (max 280 characters) */
  text: string
}
