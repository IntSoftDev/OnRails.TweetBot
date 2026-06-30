import { app, InvocationContext, Timer } from '@azure/functions'
import { ConfigurationService } from './services/ConfigurationService'
import { DelayMonitor } from './services/DelayMonitor'
import { StateManager } from './services/StateManager'
import { TweetPublisher } from './services/TweetPublisher'
import { BlueskyPublisher } from './services/BlueskyPublisher'
import { OAuthAuthenticator } from './services/OAuthAuthenticator'
import { SmartLinkCooldownTracker } from './services/SmartLinkCooldownTracker'
import { sharedBudgetTracker } from './services/TweetBudgetTracker'
import { GlobalServiceDeduplicator } from './services/GlobalServiceDeduplicator'
import './airportStatusTrigger' // Import airport status trigger to register it

// Persistent state manager instance (survives across function executions)
const stateManager = new StateManager()

// Shared cooldown tracker instance (survives across warm invocations, resets on cold-start)
const cooldownTracker = new SmartLinkCooldownTracker(new ConfigurationService())

// Shared tweet budget tracker (survives across warm invocations, resets daily)
export const budgetTracker = sharedBudgetTracker

// Global service deduplicator (prevents duplicate tweets for same service across routes)
export const serviceDeduplicator = new GlobalServiceDeduplicator()

/**
 * Azure Timer Function for monitoring train delays and posting tweets.
 * 
 * Triggered every 5 minutes (configurable via CRON expression).
 * Polls OnRails API for all configured stations and posts tweets when delays are detected.
 */
async function timerTrigger(_timer: Timer, context: InvocationContext): Promise<void> {
  context.log('OnRails Auto-Tweet function started')
  
  try {
    // Initialize services
    const config = new ConfigurationService()
    
    // Check if we're within active monitoring hours (skip check in dry run mode)
    if (!config.isDryRun() && !config.isWithinActiveHours()) {
      const currentTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      context.log(`Outside active hours (${config.getActiveStartTime()}-${config.getActiveEndTime()}). Current time: ${currentTime}. Skipping execution.`)
      return
    }
    
    // Check day of week — X.com posting only Mon-Thu to manage API costs
    // Bluesky posts every day regardless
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
    
    // Load cooldown state from Table Storage (persists across cold starts)
    await cooldownTracker.loadState()
    
    const delayMonitor = new DelayMonitor(config)
    // Use the persistent state manager instance
    
    // Initialize OAuth authenticator
    const oauth = new OAuthAuthenticator(
      config.getTwitterConsumerKey(),
      config.getTwitterConsumerSecret(),
      config.getTwitterAccessToken(),
      config.getTwitterAccessTokenSecret()
    )
    
    // Initialize tweet publisher with shared cooldown tracker
    const tweetPublisher = new TweetPublisher(config, oauth, cooldownTracker)
    
    // Initialize Bluesky publisher if enabled
    let blueskyPublisher: BlueskyPublisher | null = null
    if (config.isBlueskyEnabled()) {
      const blueskyIdentifier = config.getBlueskyIdentifier()
      const blueskyAppPassword = config.getBlueskyAppPassword()
      
      if (blueskyIdentifier && blueskyAppPassword) {
        blueskyPublisher = new BlueskyPublisher(config, blueskyIdentifier, blueskyAppPassword, cooldownTracker)
        context.log('[INFO] Bluesky posting enabled')
      } else {
        context.log('[WARNING] Bluesky enabled but credentials missing')
      }
    }
    
    // Get list of station codes from configuration
    const stationCodes = config.getStationCodes()
    const fixedRoutes = config.getFixedRoutes()
    const isOutbound = config.isOutboundPeriod()
    const direction = isOutbound ? 'outbound' : 'inbound'
    const currentTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    
    context.log(`Checking delays for ${stationCodes.length} bidirectional routes (${direction}, ${currentTime}) and ${fixedRoutes.length} fixed routes`)
    
    // Track execution statistics
    let stationsChecked = 0
    let delaysDetected = 0
    let tweetsPosted = 0
    
    // Process bidirectional routes (existing logic)
    for (const stationCode of stationCodes) {
      try {
        stationsChecked++
        
        // Check for delays
        const delayInfo = await delayMonitor.checkDelays(stationCode)
        
        // Check if state has changed
        const stateChanged = stateManager.hasStateChanged(stationCode, delayInfo)
        
        if (stateChanged) {
          if (delayInfo) {
            // Delays detected and state changed - post delay tweet
            delaysDetected++
            context.log(`Delays detected for ${stationCode}: ${delayInfo.delayedCount} ${delayInfo.disruptionType}`)
            
            // Get previous state to check which trains we've already tweeted about
            const previousState = stateManager.getPreviousState(stationCode)
            const tweetedServiceIds = previousState?.tweetedServiceIds || new Set<string>()
            
            context.log(`[DEBUG] Previous state for ${stationCode}:`, {
              delayedCount: previousState?.delayedCount,
              tweetedServiceIds: Array.from(tweetedServiceIds)
            })
            
            context.log(`[DEBUG] Current trains for ${stationCode}:`, delayInfo.trains?.map(t => ({
              serviceId: t.serviceId,
              destination: t.destinationName,
              scheduledDeparture: t.scheduledDeparture,
              delayMinutes: t.delayMinutes
            })))
            
            // Filter to only new trains we haven't tweeted about
            // AND apply delay threshold: only tweet if delay >= 10 mins OR if cancelled
            // If delayMinutes is 0 (unknown delay), skip the train
            // AND apply global deduplication: skip trains already tweeted on other routes
            const newTrains = delayInfo.trains?.filter(train => {
              const notTweeted = !tweetedServiceIds.has(train.serviceId)
              const meetsThreshold = train.isCancelled || (!isNaN(train.delayMinutes) && train.delayMinutes >= 10)
              const notDuplicate = !serviceDeduplicator.hasBeenTweeted(train.serviceId)
              return notTweeted && meetsThreshold && notDuplicate
            }) || []
            
            context.log(`[DEBUG] ${delayInfo.trains?.length || 0} affected services, ${newTrains.length} tweetable (threshold + dedup)`)
            
            if (newTrains.length > 0) {
              // Create a modified delayInfo with only new trains
              const newDelayInfo = {
                ...delayInfo,
                trains: newTrains,
                delayedCount: newTrains.length
              }
              
              // Post consolidated tweet to Twitter (one tweet per route, not per train)
              // Only post if budget allows; Bluesky always gets posted regardless
              let twitterSuccess = false
              if (isXPostingDay && budgetTracker.canTweet()) {
                twitterSuccess = await tweetPublisher.postConsolidatedDelayTweet(newDelayInfo)
                if (twitterSuccess && !config.isDryRun()) {
                  budgetTracker.recordTweet()
                }
              } else {
                context.log(`[BUDGET] X.com skipped (budget or non-posting day). Skipping Twitter post for ${stationCode}`)
              }
              
              // Post to Bluesky if enabled (always, regardless of X.com budget)
              let blueskySuccess = true
              if (blueskyPublisher) {
                blueskySuccess = await blueskyPublisher.postDelayPost(newDelayInfo)
              }
              
              // Count as posted if either platform succeeded
              if (twitterSuccess || blueskySuccess) {
                tweetsPosted++
                
                // Add new service IDs to the set and mark globally
                const updatedServiceIds = new Set(tweetedServiceIds)
                newTrains.forEach(train => {
                  updatedServiceIds.add(train.serviceId)
                  serviceDeduplicator.markTweeted(train.serviceId)
                })
                
                // Update state after successful tweet
                stateManager.updateState(stationCode, {
                  delayedCount: delayInfo.delayedCount,
                  lastChecked: new Date(),
                  tweetedServiceIds: updatedServiceIds,
                  stationName: delayInfo.originName
                })
              }
            } else {
              context.log(`No new trains to tweet about for ${stationCode}`)
              // Even though we're not tweeting, update state to reflect current delays still exist
              // This prevents false "resolved" tweets when delays are ongoing but already tweeted
              stateManager.updateState(stationCode, {
                delayedCount: delayInfo.delayedCount,
                lastChecked: new Date(),
                tweetedServiceIds: tweetedServiceIds,
                stationName: delayInfo.originName
              })
            }
          } else {
            // No delays but state changed (resolution)
            const previousState = stateManager.getPreviousState(stationCode)
            if (previousState && previousState.delayedCount > 0) {
              // Only post resolution if we actually tweeted about a delay for this station
              const previousTweetedIds = previousState.tweetedServiceIds || new Set<string>()
              if (previousTweetedIds.size === 0) {
                context.log(`Delays resolved for ${stationCode} but no delay tweet was posted — skipping resolution`)
                stateManager.updateState(stationCode, {
                  delayedCount: 0,
                  lastChecked: new Date(),
                  tweetedServiceIds: new Set<string>()
                })
              } else {
              context.log(`Delays resolved for ${stationCode}`)
              
              const stationName = previousState.stationName || stationCode
              
              // Check if we've already posted a resolution for this station name in this run
              // Use station name to prevent duplicate posts when multiple routes go to same station
              const resolutionKey = `resolution-${stationName}`
              const alreadyPostedResolution = stateManager.getPreviousState(resolutionKey)
              
              if (!alreadyPostedResolution) {
                // Post to Twitter only if budget allows
                let twitterSuccess = false
                if (isXPostingDay && budgetTracker.canTweet()) {
                  twitterSuccess = await tweetPublisher.postResolutionTweet(stationCode, stationName)
                  if (twitterSuccess && !config.isDryRun()) {
                    budgetTracker.recordTweet()
                  }
                } else {
                  context.log(`[BUDGET] X.com skipped (budget or non-posting day). Skipping resolution tweet for ${stationName}`)
                }
                
                // Post to Bluesky if enabled (always, regardless of X.com budget)
                let blueskySuccess = true
                if (blueskyPublisher) {
                  blueskySuccess = await blueskyPublisher.postResolutionPost(stationCode, stationName)
                }
                
                // Count as posted if either platform succeeded
                if (twitterSuccess || blueskySuccess) {
                  tweetsPosted++
                  // Mark that we've posted a resolution for this station
                  stateManager.updateState(resolutionKey, {
                    delayedCount: 0,
                    lastChecked: new Date(),
                    tweetedServiceIds: new Set<string>()
                  })
                }
              } else {
                context.log(`Already posted resolution for ${stationName} in this run`)
              }
              
              // Always update the route state to mark delays as resolved
              stateManager.updateState(stationCode, {
                delayedCount: 0,
                lastChecked: new Date(),
                tweetedServiceIds: new Set<string>()
              })
              }
            }
          }
        } else {
          context.log(`No state change for ${stationCode}`)
        }
      } catch (error) {
        // Log error but continue processing other stations
        context.error(`Error processing station ${stationCode}: ${error}`)
      }
    }
    
    // Process fixed routes (new logic)
    for (const route of fixedRoutes) {
      try {
        stationsChecked++
        
        // Parse route format "ORIGIN:DESTINATION"
        const [originCode, destinationCode] = route.split(':')
        
        if (!originCode || !destinationCode) {
          context.error(`Invalid fixed route format: ${route}`)
          continue
        }
        
        // Use a unique key for state management (combine origin and destination)
        const routeKey = `${originCode}-${destinationCode}`
        
        // Check for delays on this specific route
        const delayInfo = await delayMonitor.checkRoute(originCode, destinationCode)
        
        // Check if state has changed
        const stateChanged = stateManager.hasStateChanged(routeKey, delayInfo)
        
        if (stateChanged) {
          if (delayInfo) {
            // Delays detected and state changed - post delay tweet
            delaysDetected++
            context.log(`Delays detected for fixed route ${originCode}→${destinationCode}: ${delayInfo.delayedCount} ${delayInfo.disruptionType}`)
            
            // Get previous state to check which trains we've already tweeted about
            const previousState = stateManager.getPreviousState(routeKey)
            const tweetedServiceIds = previousState?.tweetedServiceIds || new Set<string>()
            
            // Filter to only new trains we haven't tweeted about
            // AND apply delay threshold: only tweet if delay >= 10 mins OR if cancelled
            // If delayMinutes is 0 (unknown delay), skip the train
            // AND apply global deduplication: skip trains already tweeted on other routes
            const newTrains = delayInfo.trains?.filter(train => {
              const notTweeted = !tweetedServiceIds.has(train.serviceId)
              const meetsThreshold = train.isCancelled || (!isNaN(train.delayMinutes) && train.delayMinutes >= 10)
              const notDuplicate = !serviceDeduplicator.hasBeenTweeted(train.serviceId)
              return notTweeted && meetsThreshold && notDuplicate
            }) || []
            
            context.log(`[DEBUG] ${delayInfo.trains?.length || 0} affected services, ${newTrains.length} tweetable (threshold + dedup)`)
            
            if (newTrains.length > 0) {
              // Create a modified delayInfo with only new trains
              const newDelayInfo = {
                ...delayInfo,
                trains: newTrains,
                delayedCount: newTrains.length
              }
              
              // Post consolidated tweet to Twitter (one tweet per route, not per train)
              // Only post if budget allows; Bluesky always gets posted regardless
              let twitterSuccess = false
              if (isXPostingDay && budgetTracker.canTweet()) {
                twitterSuccess = await tweetPublisher.postConsolidatedDelayTweet(newDelayInfo)
                if (twitterSuccess && !config.isDryRun()) {
                  budgetTracker.recordTweet()
                }
              } else {
                context.log(`[BUDGET] X.com skipped (budget or non-posting day). Skipping Twitter post for fixed route ${originCode}→${destinationCode}`)
              }
              
              // Post to Bluesky if enabled (always, regardless of X.com budget)
              let blueskySuccess = true
              if (blueskyPublisher) {
                blueskySuccess = await blueskyPublisher.postDelayPost(newDelayInfo)
              }
              
              // Count as posted if either platform succeeded
              if (twitterSuccess || blueskySuccess) {
                tweetsPosted++
                
                // Add new service IDs to the set and mark globally
                const updatedServiceIds = new Set(tweetedServiceIds)
                newTrains.forEach(train => {
                  updatedServiceIds.add(train.serviceId)
                  serviceDeduplicator.markTweeted(train.serviceId)
                })
                
                // Update state after successful tweet
                stateManager.updateState(routeKey, {
                  delayedCount: delayInfo.delayedCount,
                  lastChecked: new Date(),
                  tweetedServiceIds: updatedServiceIds,
                  stationName: delayInfo.originName
                })
              }
            } else {
              context.log(`No new trains to tweet about for fixed route ${originCode}→${destinationCode}`)
              // Even though we're not tweeting, update state to reflect current delays still exist
              // This prevents false "resolved" tweets when delays are ongoing but already tweeted
              stateManager.updateState(routeKey, {
                delayedCount: delayInfo.delayedCount,
                lastChecked: new Date(),
                tweetedServiceIds: tweetedServiceIds,
                stationName: delayInfo.originName
              })
            }
          } else {
            // No delays but state changed (resolution)
            const previousState = stateManager.getPreviousState(routeKey)
            if (previousState && previousState.delayedCount > 0) {
              // Only post resolution if we actually tweeted about a delay for this route
              const previousTweetedIds = previousState.tweetedServiceIds || new Set<string>()
              if (previousTweetedIds.size === 0) {
                context.log(`Delays resolved for fixed route ${originCode}→${destinationCode} but no delay tweet was posted — skipping resolution`)
                stateManager.updateState(routeKey, {
                  delayedCount: 0,
                  lastChecked: new Date(),
                  tweetedServiceIds: new Set<string>()
                })
              } else {
              context.log(`Delays resolved for fixed route ${originCode}→${destinationCode}`)
              
              const stationName = previousState.stationName || originCode
              
              // Check if we've already posted a resolution for this station name in this run
              // Use station name to prevent duplicate posts when multiple routes go to same station
              const resolutionKey = `resolution-${stationName}`
              const alreadyPostedResolution = stateManager.getPreviousState(resolutionKey)
              
              if (!alreadyPostedResolution) {
                // Post to Twitter only if budget allows
                let twitterSuccess = false
                if (isXPostingDay && budgetTracker.canTweet()) {
                  twitterSuccess = await tweetPublisher.postResolutionTweet(originCode, stationName)
                  if (twitterSuccess && !config.isDryRun()) {
                    budgetTracker.recordTweet()
                  }
                } else {
                  context.log(`[BUDGET] X.com skipped (budget or non-posting day). Skipping resolution tweet for ${stationName}`)
                }
                
                // Post to Bluesky if enabled (always, regardless of X.com budget)
                let blueskySuccess = true
                if (blueskyPublisher) {
                  blueskySuccess = await blueskyPublisher.postResolutionPost(originCode, stationName)
                }
                
                // Count as posted if either platform succeeded
                if (twitterSuccess || blueskySuccess) {
                  tweetsPosted++
                  // Mark that we've posted a resolution for this station
                  stateManager.updateState(resolutionKey, {
                    delayedCount: 0,
                    lastChecked: new Date(),
                    tweetedServiceIds: new Set<string>()
                  })
                }
              } else {
                context.log(`Already posted resolution for ${stationName} in this run`)
              }
              
              // Always update the route state to mark delays as resolved
              stateManager.updateState(routeKey, {
                delayedCount: 0,
                lastChecked: new Date(),
                tweetedServiceIds: new Set<string>()
              })
              }
            }
          }
        } else {
          context.log(`No state change for fixed route ${originCode}→${destinationCode}`)
        }
      } catch (error) {
        // Log error but continue processing other routes
        context.error(`Error processing fixed route ${route}: ${error}`)
      }
    }
    
    // Log execution summary
    context.log(`Execution complete: ${stationsChecked} routes checked (${stationCodes.length} bidirectional + ${fixedRoutes.length} fixed), ${delaysDetected} delays detected, ${tweetsPosted} posts published`)
    context.log(`[BUDGET] End of run - Daily tweets: ${budgetTracker.getDailyCount()}, remaining: ${budgetTracker.getRemainingBudget()}`)
    
  } catch (error) {
    // Catch and log all exceptions
    context.error(`Function execution failed: ${error}`)
    throw error
  }
}

// Register the timer trigger
// Schedule is read from POLLING_SCHEDULE environment variable
app.timer('timerTrigger', {
  schedule: process.env.POLLING_SCHEDULE || '0 */5 * * * *',
  handler: timerTrigger
})

export default timerTrigger
