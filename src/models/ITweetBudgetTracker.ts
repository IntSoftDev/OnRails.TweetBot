/**
 * Interface for tracking daily tweet budget across all triggers.
 *
 * The budget tracker enforces a configurable daily tweet limit for X.com
 * to prevent excessive API token consumption. It is shared between the
 * delay monitor timer trigger and the airport status trigger.
 *
 * The budget resets at midnight (date-based reset).
 * DRY_RUN tweets do NOT count against the budget.
 */
export interface ITweetBudgetTracker {
  /** Check if there is remaining budget to post a tweet */
  canTweet(): boolean

  /** Record that a tweet was posted (increments daily count) */
  recordTweet(): void

  /** Get current daily tweet count */
  getDailyCount(): number

  /** Get remaining tweets available today */
  getRemainingBudget(): number

  /** Reset the tracker (primarily for testing) */
  reset(): void
}
