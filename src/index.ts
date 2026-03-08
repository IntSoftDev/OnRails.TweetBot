import { app, InvocationContext, Timer } from '@azure/functions'
import { ConfigurationService } from './services/ConfigurationService'
import { DelayMonitor } from './services/DelayMonitor'
import { StateManager } from './services/StateManager'
import { TweetPublisher } from './services/TweetPublisher'
import { BlueskyPublisher } from './services/BlueskyPublisher'
import { OAuthAuthenticator } from './services/OAuthAuthenticator'
import './airportStatusTrigger' // Import airport status trigger to register it

// Persistent state manager instance (survives across function executions)
const stateManager = new StateManager()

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
    
    // Log if running in dry run mode
    if (config.isDryRun()) {
      context.log('[DRY RUN MODE] Tweets will be logged but not posted to Twitter')
    }
    
    const delayMonitor = new DelayMonitor(config)
    // Use the persistent state manager instance
    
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
            const newTrains = delayInfo.trains?.filter(train => {
              const notTweeted = !tweetedServiceIds.has(train.serviceId)
              const meetsThreshold = train.isCancelled || (train.delayMinutes > 0 && train.delayMinutes >= 10)
              return notTweeted && meetsThreshold
            }) || []
            
            context.log(`[DEBUG] New trains to tweet about: ${newTrains.length}`)
            
            if (newTrains.length > 0) {
              // Create a modified delayInfo with only new trains
              const newDelayInfo = {
                ...delayInfo,
                trains: newTrains,
                delayedCount: newTrains.length
              }
              
              // Post to Twitter
              const twitterSuccess = await tweetPublisher.postDelayTweet(newDelayInfo)
              
              // Post to Bluesky if enabled
              let blueskySuccess = true
              if (blueskyPublisher) {
                blueskySuccess = await blueskyPublisher.postDelayPost(newDelayInfo)
              }
              
              // Count as posted if either platform succeeded
              if (twitterSuccess || blueskySuccess) {
                tweetsPosted += newTrains.length
                
                // Add new service IDs to the set
                const updatedServiceIds = new Set(tweetedServiceIds)
                newTrains.forEach(train => updatedServiceIds.add(train.serviceId))
                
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
            }
          } else {
            // No delays but state changed (resolution)
            const previousState = stateManager.getPreviousState(stationCode)
            if (previousState && previousState.delayedCount > 0) {
              context.log(`Delays resolved for ${stationCode}`)
              
              const stationName = previousState.stationName || stationCode
              
              // Check if we've already posted a resolution for this station name in this run
              // Use station name to prevent duplicate posts when multiple routes go to same station
              const resolutionKey = `resolution-${stationName}`
              const alreadyPostedResolution = stateManager.getPreviousState(resolutionKey)
              
              if (!alreadyPostedResolution) {
                // Post to Twitter
                const twitterSuccess = await tweetPublisher.postResolutionTweet(stationCode, stationName)
                
                // Post to Bluesky if enabled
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
            const newTrains = delayInfo.trains?.filter(train => {
              const notTweeted = !tweetedServiceIds.has(train.serviceId)
              const meetsThreshold = train.isCancelled || (train.delayMinutes > 0 && train.delayMinutes >= 10)
              return notTweeted && meetsThreshold
            }) || []
            
            if (newTrains.length > 0) {
              // Create a modified delayInfo with only new trains
              const newDelayInfo = {
                ...delayInfo,
                trains: newTrains,
                delayedCount: newTrains.length
              }
              
              // Post to Twitter
              const twitterSuccess = await tweetPublisher.postDelayTweet(newDelayInfo)
              
              // Post to Bluesky if enabled
              let blueskySuccess = true
              if (blueskyPublisher) {
                blueskySuccess = await blueskyPublisher.postDelayPost(newDelayInfo)
              }
              
              // Count as posted if either platform succeeded
              if (twitterSuccess || blueskySuccess) {
                tweetsPosted += newTrains.length
                
                // Add new service IDs to the set
                const updatedServiceIds = new Set(tweetedServiceIds)
                newTrains.forEach(train => updatedServiceIds.add(train.serviceId))
                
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
            }
          } else {
            // No delays but state changed (resolution)
            const previousState = stateManager.getPreviousState(routeKey)
            if (previousState && previousState.delayedCount > 0) {
              context.log(`Delays resolved for fixed route ${originCode}→${destinationCode}`)
              
              const stationName = previousState.stationName || originCode
              
              // Check if we've already posted a resolution for this station name in this run
              // Use station name to prevent duplicate posts when multiple routes go to same station
              const resolutionKey = `resolution-${stationName}`
              const alreadyPostedResolution = stateManager.getPreviousState(resolutionKey)
              
              if (!alreadyPostedResolution) {
                // Post to Twitter
                const twitterSuccess = await tweetPublisher.postResolutionTweet(originCode, stationName)
                
                // Post to Bluesky if enabled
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
