import { IGlobalServiceDeduplicator } from '../models/IGlobalServiceDeduplicator'

/**
 * Tracks which service IDs have been tweeted globally (across all route keys)
 * to prevent duplicate tweets for the same physical train service.
 *
 * Module-level singleton that survives across warm Azure Function invocations.
 * Entries expire after 24 hours to avoid unbounded memory growth.
 * Resets on cold-start (no persistent storage required).
 */
export class GlobalServiceDeduplicator implements IGlobalServiceDeduplicator {
  private tweetedServices: Map<string, Date> = new Map()
  private readonly EXPIRY_MS = 24 * 60 * 60 * 1000 // 24 hours

  /**
   * Check if a service ID has already been tweeted globally within the last 24 hours.
   */
  hasBeenTweeted(serviceId: string): boolean {
    this.pruneExpired()
    return this.tweetedServices.has(serviceId)
  }

  /**
   * Mark a service ID as tweeted globally.
   */
  markTweeted(serviceId: string): void {
    this.tweetedServices.set(serviceId, new Date())
  }

  /**
   * Reset all tracked service IDs (primarily for testing).
   */
  reset(): void {
    this.tweetedServices.clear()
  }

  /**
   * Remove entries older than 24 hours to prevent unbounded memory growth.
   */
  private pruneExpired(): void {
    const now = new Date().getTime()
    for (const [serviceId, timestamp] of this.tweetedServices.entries()) {
      if (now - timestamp.getTime() > this.EXPIRY_MS) {
        this.tweetedServices.delete(serviceId)
      }
    }
  }
}
