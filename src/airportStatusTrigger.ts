import { app, InvocationContext, Timer } from '@azure/functions'
import { ConfigurationService } from './services/ConfigurationService'
import { DelayMonitor } from './services/DelayMonitor'
import { TweetPublisher } from './services/TweetPublisher'
import { BlueskyPublisher } from './services/BlueskyPublisher'
import { OAuthAuthenticator } from './services/OAuthAuthenticator'
import { AirportStatusAggregator } from './services/AirportStatusAggregator'
import { AirportTweetFormatter } from './services/AirportTweetFormatter'
import { AirportRoute, DelayInfo } from './models'
import { sharedBudgetTracker as budgetTracker } from './services/TweetBudgetTracker'

/**
 * Azure Timer Function for posting scheduled airport rail status updates.
 * 
 * Triggered at 6am, 12pm, and 6pm daily (configurable via CRON expression).
 * Queries OnRails API for all airport routes, aggregates status, and posts a single tweet.
 */
async function airportStatusTrigger(_timer: Timer, context: InvocationContext): Promise<void> {
  context.log('Airport Rail Status function started')
  
  try {
    // Initialize services
    const config = new ConfigurationService()
    
    // Check day of week — X.com posting only Mon-Thu to manage API costs
    const dayOfWeek = new Date().getDay() // 0=Sun, 1=Mon, ..., 4=Thu, 5=Fri, 6=Sat
    const isXPostingDay = dayOfWeek >= 1 && dayOfWeek <= 4 // Mon-Thu
    if (!isXPostingDay && !config.isDryRun()) {
      context.log(`[BUDGET] Not an X.com posting day (Mon-Thu only). Bluesky will still post.`)
    }
    
    // Log if running in dry run mode
    if (config.isDryRun()) {
      context.log('[DRY RUN MODE] Tweets will be logged but not posted to Twitter')
    }
    
    // Log budget status
    context.log(`[BUDGET] Daily tweets: ${budgetTracker.getDailyCount()}/${config.getDailyTweetBudget()}, remaining: ${budgetTracker.getRemainingBudget()}`)
    
    const delayMonitor = new DelayMonitor(config)
    const aggregator = new AirportStatusAggregator()
    const formatter = new AirportTweetFormatter(config)
    
    // Initialize OAuth authenticator
    const oauth = new OAuthAuthenticator(
      config.getTwitterConsumerKey(),
      config.getTwitterConsumerSecret(),
      config.getTwitterAccessToken(),
      config.getTwitterAccessTokenSecret()
    )
    
    // Initialize tweet publisher
    const tweetPublisher = new TweetPublisher(config, oauth)
    
    // Initialize Bluesky publisher if enabled
    let blueskyPublisher: BlueskyPublisher | null = null
    if (config.isBlueskyEnabled()) {
      const blueskyIdentifier = config.getBlueskyIdentifier()
      const blueskyAppPassword = config.getBlueskyAppPassword()
      
      if (blueskyIdentifier && blueskyAppPassword) {
        blueskyPublisher = new BlueskyPublisher(config, blueskyIdentifier, blueskyAppPassword)
        context.log('[INFO] Bluesky posting enabled')
      } else {
        context.log('[WARNING] Bluesky enabled but credentials missing')
      }
    }
    
    // Get airport routes from configuration
    const airportRoutes = config.getAirportRoutes()
    context.log(`Checking ${airportRoutes.length} airport routes`)
    
    // Track execution statistics
    let routesChecked = 0
    let routesFailed = 0
    
    // Query all airport routes and collect delay data
    const routeDelays = new Map<AirportRoute, DelayInfo | null>()
    
    for (const route of airportRoutes) {
      try {
        routesChecked++
        
        // Query route via DelayMonitor
        const delayInfo = await delayMonitor.checkRoute(route.origin, route.destination)
        
        routeDelays.set(route, delayInfo)
        
        if (delayInfo) {
          context.log(`Delays detected on ${route.routeName} (${route.origin}→${route.destination}): ${delayInfo.delayedCount} trains`)
        } else {
          context.log(`No delays on ${route.routeName} (${route.origin}→${route.destination})`)
        }
      } catch (error) {
        // Log error but continue with remaining routes
        routesFailed++
        context.error(`Error querying route ${route.routeName} (${route.origin}→${route.destination}): ${error}`)
        
        // Set null for failed routes (treat as no delays)
        routeDelays.set(route, null)
      }
    }
    
    // Aggregate status across all airports
    context.log('Aggregating airport status...')
    const statusSummary = aggregator.aggregateStatus(routeDelays)
    
    // Log aggregated status
    for (const airport of statusSummary.airports) {
      context.log(`${airport.airport}: ${airport.statusLevel} (avg ${airport.averageDelay} mins, ${airport.delayedRoutes}/${airport.totalRoutes} routes delayed)`)
    }
    
    // Format tweet
    const tweetContent = formatter.formatStatusTweet(statusSummary)
    context.log(`Tweet content (${tweetContent.length} chars):\n${tweetContent}`)
    
    // Skip posting entirely if all airports have Good Service (no value in posting)
    const allGoodService = statusSummary.airports.every(a => a.statusLevel === 'Good Service')
    if (allGoodService) {
      context.log('[INFO] All airports showing Good Service — skipping post (no disruption to report)')
      context.log('Execution complete: All airports good service, no post needed')
      return
    }
    
    // Post to Twitter only if budget allows AND it's a posting day
    let twitterSuccess = false
    if (isXPostingDay && budgetTracker.canTweet()) {
      twitterSuccess = await tweetPublisher.postGenericTweet(tweetContent)
      if (twitterSuccess && !config.isDryRun()) {
        budgetTracker.recordTweet()
      }
    } else {
      context.log('[BUDGET] X.com skipped (budget or non-posting day). Skipping airport status tweet on Twitter.')
    }
    
    // Post to Bluesky if enabled (always, regardless of X.com budget)
    let blueskySuccess = true
    if (blueskyPublisher) {
      blueskySuccess = await blueskyPublisher.postGenericPost(tweetContent)
    }
    
    // Count as success if either platform succeeded
    const success = twitterSuccess || blueskySuccess
    
    if (success) {
      context.log('Airport status posted successfully')
    } else {
      context.error('Failed to post airport status')
    }
    
    // Log execution summary
    context.log(`Execution complete: ${routesChecked} routes checked, ${routesFailed} routes failed, tweet ${success ? 'posted' : 'failed'}`)
    context.log(`[BUDGET] End of run - Daily tweets: ${budgetTracker.getDailyCount()}, remaining: ${budgetTracker.getRemainingBudget()}`)
    
  } catch (error) {
    // Catch and log all exceptions
    context.error(`Function execution failed: ${error}`)
    throw error
  }
}

// Register the timer trigger
// Schedule is read from AIRPORT_SCHEDULE environment variable (default: 6am, 12pm, 6pm)
app.timer('airportStatusTrigger', {
  schedule: process.env.AIRPORT_SCHEDULE || '0 0 6,12,18 * * *',
  handler: airportStatusTrigger
})

export default airportStatusTrigger
