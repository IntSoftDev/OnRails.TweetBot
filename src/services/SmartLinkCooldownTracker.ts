import { ISmartLinkCooldownTracker } from '../models/SmartLink'
import { IConfigurationService } from '../models/IConfigurationService'

/**
 * Tracks smart link cooldowns across publishers to prevent over-promotion.
 *
 * Uses an in-memory map keyed by `{stationCode}:{postType}` with timestamps
 * of the last linked post. A single instance is shared between TweetPublisher
 * and BlueskyPublisher so that a linked tweet also prevents a linked Bluesky
 * post for the same station within the cooldown window.
 *
 * The map resets on Azure Function cold-start (no persistent storage required).
 */
export class SmartLinkCooldownTracker implements ISmartLinkCooldownTracker {
  private cooldownMap: Map<string, Date> = new Map()

  constructor(private readonly configService: IConfigurationService) {}

  /**
   * Check if a smart link was posted for this station+type within the cooldown period.
   *
   * @param stationCode - 3-letter CRS station code (e.g., "WOK")
   * @param postType - Type of post: "delay" or "cancel"
   * @returns true if still within cooldown window, false otherwise
   */
  isOnCooldown(stationCode: string, postType: 'delay' | 'cancel'): boolean {
    const key = `${stationCode}:${postType}`
    const lastLinked = this.cooldownMap.get(key)

    if (!lastLinked) {
      return false
    }

    const cooldownMinutes = this.configService.getSmartLinkCooldownMinutes()
    const cooldownMs = cooldownMinutes * 60 * 1000
    const now = new Date()
    const elapsed = now.getTime() - lastLinked.getTime()

    return elapsed < cooldownMs
  }

  /**
   * Record that a smart link was posted for this station+type.
   *
   * @param stationCode - 3-letter CRS station code (e.g., "WOK")
   * @param postType - Type of post: "delay" or "cancel"
   */
  recordLink(stationCode: string, postType: 'delay' | 'cancel'): void {
    const key = `${stationCode}:${postType}`
    this.cooldownMap.set(key, new Date())
  }

  /**
   * Reset all cooldowns. Primarily used for testing.
   */
  reset(): void {
    this.cooldownMap.clear()
  }
}
