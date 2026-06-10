import { ITweetBudgetTracker } from '../models/ITweetBudgetTracker'

/**
 * Tracks daily tweet budget to prevent excessive X.com API token consumption.
 *
 * Module-level singleton that survives across warm Azure Function invocations.
 * Resets on cold-start and when the date changes (midnight reset).
 *
 * The budget is read from DAILY_TWEET_BUDGET env var (default 50).
 */
export class TweetBudgetTracker implements ITweetBudgetTracker {
  private dailyCount: number = 0
  private currentDate: string = ''
  private budget: number

  constructor(budget?: number) {
    this.budget = budget ?? this.loadBudgetFromEnv()
    this.ensureDateReset()
  }

  /**
   * Check if there is remaining budget to post a tweet.
   */
  canTweet(): boolean {
    this.ensureDateReset()
    return this.dailyCount < this.budget
  }

  /**
   * Record that a tweet was posted (increments daily count).
   */
  recordTweet(): void {
    this.ensureDateReset()
    this.dailyCount++
  }

  /**
   * Get current daily tweet count.
   */
  getDailyCount(): number {
    this.ensureDateReset()
    return this.dailyCount
  }

  /**
   * Get remaining tweets available today.
   */
  getRemainingBudget(): number {
    this.ensureDateReset()
    return Math.max(0, this.budget - this.dailyCount)
  }

  /**
   * Reset the tracker (primarily for testing).
   */
  reset(): void {
    this.dailyCount = 0
    this.currentDate = this.getTodayDateString()
  }

  /**
   * Reset the count if the date has changed (midnight rollover).
   */
  private ensureDateReset(): void {
    const today = this.getTodayDateString()
    if (this.currentDate !== today) {
      this.dailyCount = 0
      this.currentDate = today
    }
  }

  /**
   * Get today's date as YYYY-MM-DD string for comparison.
   */
  private getTodayDateString(): string {
    return new Date().toISOString().split('T')[0]
  }

  /**
   * Load budget from DAILY_TWEET_BUDGET env var, defaulting to 50.
   */
  private loadBudgetFromEnv(): number {
    const value = process.env['DAILY_TWEET_BUDGET']
    if (!value || value.trim() === '') {
      return 50
    }
    const parsed = parseInt(value, 10)
    if (isNaN(parsed) || parsed <= 0) {
      return 50
    }
    return parsed
  }
}

/**
 * Shared module-level singleton instance.
 * Survives across warm Azure Function invocations, resets on cold-start.
 */
export const sharedBudgetTracker = new TweetBudgetTracker()
