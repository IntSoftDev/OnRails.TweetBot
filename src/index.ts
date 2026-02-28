import { app, InvocationContext, Timer } from '@azure/functions'
import { ConfigurationService } from './services/ConfigurationService'
import { DelayMonitor } from './services/DelayMonitor'
import { StateManager } from './services/StateManager'
import { TweetPublisher } from './services/TweetPublisher'
import { OAuthAuthenticator } from './services/OAuthAuthenticator'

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
    const delayMonitor = new DelayMonitor(config)
    const stateManager = new StateManager()
    
    // Initialize OAuth authenticator
    const oauth = new OAuthAuthenticator(
      config.getTwitterConsumerKey(),
      config.getTwitterConsumerSecret(),
      config.getTwitterAccessToken(),
      config.getTwitterAccessTokenSecret()
    )
    
    // Initialize tweet publisher
    const tweetPublisher = new TweetPublisher(config, oauth)
    
    // Get list of station codes from configuration
    const stationCodes = config.getStationCodes()
    
    context.log(`Checking delays for ${stationCodes.length} stations: ${stationCodes.join(', ')}`)
    
    // Track execution statistics
    let stationsChecked = 0
    let delaysDetected = 0
    let tweetsPosted = 0
    
    // Process each station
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
            
            const success = await tweetPublisher.postDelayTweet(delayInfo)
            if (success) {
              tweetsPosted++
              // Update state after successful tweet
              stateManager.updateState(stationCode, {
                delayedCount: delayInfo.delayedCount,
                lastChecked: new Date()
              })
            }
          } else {
            // No delays but state changed (resolution)
            const previousState = stateManager.getPreviousState(stationCode)
            if (previousState && previousState.delayedCount > 0) {
              context.log(`Delays resolved for ${stationCode}`)
              
              const success = await tweetPublisher.postResolutionTweet(stationCode)
              if (success) {
                tweetsPosted++
                // Update state after successful tweet
                stateManager.updateState(stationCode, {
                  delayedCount: 0,
                  lastChecked: new Date()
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
    
    // Log execution summary
    context.log(`Execution complete: ${stationsChecked} stations checked, ${delaysDetected} delays detected, ${tweetsPosted} tweets posted`)
    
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
