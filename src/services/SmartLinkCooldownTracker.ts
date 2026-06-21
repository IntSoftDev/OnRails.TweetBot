import { TableClient } from '@azure/data-tables'
import { ISmartLinkCooldownTracker, SmartLinkPlatform } from '../models/SmartLink'
import { IConfigurationService } from '../models/IConfigurationService'

/**
 * Tracks smart link cooldowns using Azure Table Storage for persistence.
 *
 * Survives cold starts by storing link timestamps and daily counts in a table.
 * Uses the same storage account as the Function App (AzureWebJobsStorage).
 *
 * Cooldowns and daily caps are tracked independently per platform:
 * - X: stricter limits (default 6/day, 720 min cooldown) due to API costs
 * - Bluesky: more permissive (default 12/day, 360 min cooldown) since posting is free
 *
 * Table: SmartLinkCooldown
 * - PartitionKey: "daily_x" / "daily_bluesky" for daily counters,
 *                 "cooldown_x" / "cooldown_bluesky" for per-station timestamps
 * - RowKey: date string for daily counter, station code for cooldown entries
 */
export class SmartLinkCooldownTracker implements ISmartLinkCooldownTracker {
  private tableClient: TableClient
  private readonly maxDailyLinks: Record<SmartLinkPlatform, number>
  private initialized: boolean = false

  // In-memory cache to avoid repeated table reads within same invocation
  // Keyed by platform
  private cachedDailyCounts: Map<SmartLinkPlatform, number> = new Map()
  private cachedDate: string | null = null
  private cachedCooldowns: Map<string, Date> = new Map() // key: "platform:stationCode"

  constructor(private readonly configService: IConfigurationService) {
    // Per-platform daily caps
    const xEnv = process.env['MAX_DAILY_SMART_LINKS_X']
    const blueskyEnv = process.env['MAX_DAILY_SMART_LINKS_BLUESKY']

    this.maxDailyLinks = {
      x: (xEnv && parseInt(xEnv, 10) > 0) ? parseInt(xEnv, 10) : 6,
      bluesky: (blueskyEnv && parseInt(blueskyEnv, 10) > 0) ? parseInt(blueskyEnv, 10) : 12
    }

    // Use the same connection string as the Function App
    const connectionString = process.env['AzureWebJobsStorage'] || 'UseDevelopmentStorage=true'
    this.tableClient = TableClient.fromConnectionString(connectionString, 'SmartLinkCooldown')
  }

  /**
   * Ensure the table exists (called once per cold start).
   */
  private async ensureTable(): Promise<void> {
    if (this.initialized) return
    try {
      await this.tableClient.createTable()
    } catch (e: any) {
      // TableAlreadyExists is fine
      if (e.statusCode !== 409) {
        console.warn('[COOLDOWN] Failed to create table:', e.message)
      }
    }
    this.initialized = true
  }

  /**
   * Get today's date string (UTC).
   */
  private getTodayKey(): string {
    return new Date().toISOString().split('T')[0]
  }

  /**
   * Build the partition key for daily counters.
   */
  private dailyPartitionKey(platform: SmartLinkPlatform): string {
    return `daily_${platform}`
  }

  /**
   * Build the partition key for station cooldowns.
   */
  private cooldownPartitionKey(platform: SmartLinkPlatform): string {
    return `cooldown_${platform}`
  }

  /**
   * Build the in-memory cache key for station cooldowns.
   */
  private cooldownCacheKey(platform: SmartLinkPlatform, stationCode: string): string {
    return `${platform}:${stationCode}`
  }

  /**
   * Get the daily link count from Table Storage for a platform.
   */
  private async getDailyCount(platform: SmartLinkPlatform): Promise<number> {
    const today = this.getTodayKey()

    // Use cache if same date and already fetched this invocation
    if (this.cachedDate === today && this.cachedDailyCounts.has(platform)) {
      return this.cachedDailyCounts.get(platform)!
    }

    await this.ensureTable()

    try {
      const entity = await this.tableClient.getEntity(this.dailyPartitionKey(platform), today)
      const count = (entity.count as number) || 0
      this.cachedDailyCounts.set(platform, count)
      this.cachedDate = today
      return count
    } catch (e: any) {
      if (e.statusCode === 404) {
        this.cachedDailyCounts.set(platform, 0)
        this.cachedDate = today
        return 0
      }
      console.warn(`[COOLDOWN] Error reading daily count for ${platform}:`, e.message)
      return 0
    }
  }

  /**
   * Increment the daily link count in Table Storage for a platform.
   */
  private async incrementDailyCount(platform: SmartLinkPlatform): Promise<void> {
    await this.ensureTable()
    const today = this.getTodayKey()
    const currentCount = await this.getDailyCount(platform)
    const newCount = currentCount + 1

    try {
      await this.tableClient.upsertEntity({
        partitionKey: this.dailyPartitionKey(platform),
        rowKey: today,
        count: newCount
      })
      this.cachedDailyCounts.set(platform, newCount)
    } catch (e: any) {
      console.warn(`[COOLDOWN] Error writing daily count for ${platform}:`, e.message)
    }
  }

  /**
   * Record a link timestamp for a station in Table Storage.
   */
  private async setStationCooldown(platform: SmartLinkPlatform, stationCode: string): Promise<void> {
    await this.ensureTable()
    const now = new Date()

    try {
      await this.tableClient.upsertEntity({
        partitionKey: this.cooldownPartitionKey(platform),
        rowKey: stationCode,
        linkedAt: now.toISOString()
      })
      this.cachedCooldowns.set(this.cooldownCacheKey(platform, stationCode), now)
    } catch (e: any) {
      console.warn(`[COOLDOWN] Error writing station cooldown for ${platform}:`, e.message)
    }
  }

  /**
   * Check if a smart link should be suppressed for this station on a given platform.
   * Returns true if on cooldown OR daily cap for that platform is reached.
   */
  isOnCooldown(stationCode: string, _postType: 'delay' | 'cancel', platform: SmartLinkPlatform): boolean {
    // This is synchronous interface but we need async storage access.
    // Use cached values — they're populated at start of each invocation.
    const today = this.getTodayKey()

    // Check daily cap from cache for this platform
    if (this.cachedDate === today && this.cachedDailyCounts.has(platform)) {
      const count = this.cachedDailyCounts.get(platform)!
      if (count >= this.maxDailyLinks[platform]) {
        return true
      }
    }

    // Check per-station cooldown from cache for this platform
    const cacheKey = this.cooldownCacheKey(platform, stationCode)
    const lastLinked = this.cachedCooldowns.get(cacheKey)
    if (lastLinked) {
      const cooldownMinutes = this.configService.getSmartLinkCooldownMinutes(platform)
      const cooldownMs = cooldownMinutes * 60 * 1000
      const elapsed = new Date().getTime() - lastLinked.getTime()
      if (elapsed < cooldownMs) {
        return true
      }
    }

    return false
  }

  /**
   * Record that a smart link was posted for this station on a given platform.
   */
  recordLink(stationCode: string, _postType: 'delay' | 'cancel', platform: SmartLinkPlatform): void {
    // Fire-and-forget async writes
    this.incrementDailyCount(platform).catch(e => console.warn('[COOLDOWN] increment failed:', e))
    this.setStationCooldown(platform, stationCode).catch(e => console.warn('[COOLDOWN] set cooldown failed:', e))

    // Update cache immediately for same-invocation checks
    const today = this.getTodayKey()
    if (this.cachedDate === today && this.cachedDailyCounts.has(platform)) {
      this.cachedDailyCounts.set(platform, this.cachedDailyCounts.get(platform)! + 1)
    }
    this.cachedCooldowns.set(this.cooldownCacheKey(platform, stationCode), new Date())
  }

  /**
   * Load cached state from Table Storage. Call at start of each invocation.
   */
  async loadState(): Promise<void> {
    await this.ensureTable()

    // Load daily counts for both platforms
    await this.getDailyCount('x')
    await this.getDailyCount('bluesky')

    // Load all station cooldowns (both platforms)
    for (const platform of ['x', 'bluesky'] as SmartLinkPlatform[]) {
      try {
        const partitionKey = this.cooldownPartitionKey(platform)
        const entities = this.tableClient.listEntities({
          queryOptions: { filter: `PartitionKey eq '${partitionKey}'` }
        })
        for await (const entity of entities) {
          const stationCode = entity.rowKey as string
          const linkedAt = new Date(entity.linkedAt as string)
          this.cachedCooldowns.set(this.cooldownCacheKey(platform, stationCode), linkedAt)
        }
      } catch (e: any) {
        console.warn(`[COOLDOWN] Error loading cooldown state for ${platform}:`, e.message)
      }
    }

    const xCount = this.cachedDailyCounts.get('x') ?? 0
    const bskyCount = this.cachedDailyCounts.get('bluesky') ?? 0
    console.log(`[COOLDOWN] Loaded state: X=${xCount}/${this.maxDailyLinks.x}, Bluesky=${bskyCount}/${this.maxDailyLinks.bluesky}, ${this.cachedCooldowns.size} station cooldowns tracked`)
  }

  /**
   * Reset all cooldowns. Primarily used for testing.
   */
  reset(): void {
    this.cachedDailyCounts.clear()
    this.cachedCooldowns.clear()
  }
}
