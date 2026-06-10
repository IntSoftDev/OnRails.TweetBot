/**
 * Interface for global service deduplication across all route keys.
 *
 * Prevents the same physical train service from being tweeted about
 * multiple times when it appears on overlapping routes (e.g., a service
 * visible on both BTN, BTN-VIC, and airport route keys).
 *
 * Entries expire after 24 hours from when they were marked.
 */
export interface IGlobalServiceDeduplicator {
  /** Check if a service ID has already been tweeted globally */
  hasBeenTweeted(serviceId: string): boolean

  /** Mark a service ID as tweeted globally */
  markTweeted(serviceId: string): void

  /** Reset all tracked service IDs (primarily for testing) */
  reset(): void
}
