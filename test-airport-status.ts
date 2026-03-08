/**
 * Test script to manually trigger the airport status function.
 * Run with: npx ts-node test-airport-status.ts
 */

import * as fs from 'fs'
import * as path from 'path'
import { ConfigurationService } from './src/services/ConfigurationService'
import { DelayMonitor } from './src/services/DelayMonitor'
import { TweetPublisher } from './src/services/TweetPublisher'
import { OAuthAuthenticator } from './src/services/OAuthAuthenticator'
import { AirportStatusAggregator } from './src/services/AirportStatusAggregator'
import { AirportTweetFormatter } from './src/services/AirportTweetFormatter'
import { AirportRoute, DelayInfo } from './src/models'

// Load environment variables from local.settings.json
function loadLocalSettings() {
  const settingsPath = path.join(__dirname, 'local.settings.json')
  const settingsContent = fs.readFileSync(settingsPath, 'utf-8')
  const settings = JSON.parse(settingsContent)
  
  // Set environment variables
  for (const [key, value] of Object.entries(settings.Values)) {
    process.env[key] = value as string
  }
  
  console.log('✓ Loaded environment variables from local.settings.json\n')
}

async function testAirportStatus() {
  console.log('=== Airport Status Test Run ===\n')
  
  // Load settings first
  loadLocalSettings()
  
  try {
    // Initialize services
    const config = new ConfigurationService()
    
    console.log(`DRY RUN MODE: ${config.isDryRun()}`)
    console.log('')
    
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
    
    // Get airport routes from configuration
    const airportRoutes = config.getAirportRoutes()
    console.log(`Checking ${airportRoutes.length} airport routes:\n`)
    
    // Track execution statistics
    let routesChecked = 0
    let routesFailed = 0
    
    // Query all airport routes and collect delay data
    const routeDelays = new Map<AirportRoute, DelayInfo | null>()
    
    for (const route of airportRoutes) {
      try {
        routesChecked++
        
        console.log(`[${routesChecked}/${airportRoutes.length}] Checking ${route.routeName} (${route.origin}→${route.destination})...`)
        
        // Query route via DelayMonitor
        const delayInfo = await delayMonitor.checkRoute(route.origin, route.destination)
        
        routeDelays.set(route, delayInfo)
        
        if (delayInfo) {
          console.log(`   ✗ Delays detected: ${delayInfo.delayedCount} trains`)
          if (delayInfo.trains && delayInfo.trains.length > 0) {
            const avgDelay = delayInfo.trains.reduce((sum, t) => sum + t.delayMinutes, 0) / delayInfo.trains.length
            console.log(`   Average delay: ${Math.round(avgDelay)} mins`)
          }
        } else {
          console.log(`   ✓ No delays`)
        }
      } catch (error) {
        // Log error but continue with remaining routes
        routesFailed++
        console.error(`   ✗ Error: ${error}`)
        
        // Set null for failed routes (treat as no delays)
        routeDelays.set(route, null)
      }
    }
    
    console.log(`\n=== Aggregating Status ===\n`)
    
    // Aggregate status across all airports
    const statusSummary = aggregator.aggregateStatus(routeDelays)
    
    // Log aggregated status
    for (const airport of statusSummary.airports) {
      const emoji = airport.statusLevel === 'Good Service' ? '✅' : 
                    airport.statusLevel === 'Minor Delays' ? '⚠️' : '🚫'
      console.log(`${emoji} ${airport.airport}: ${airport.statusLevel}`)
      console.log(`   Average delay: ${airport.averageDelay} mins`)
      console.log(`   Routes delayed: ${airport.delayedRoutes}/${airport.totalRoutes}`)
      console.log('')
    }
    
    console.log(`=== Generated Tweet ===\n`)
    
    // Format tweet
    const tweetContent = formatter.formatStatusTweet(statusSummary)
    console.log(`Character count: ${tweetContent.length}/240\n`)
    console.log('---')
    console.log(tweetContent)
    console.log('---\n')
    
    // Post tweet (will be logged only if DRY_RUN=true)
    console.log(`=== Posting Tweet ===\n`)
    const success = await tweetPublisher.postGenericTweet(tweetContent)
    
    if (success) {
      console.log('✓ Tweet posted successfully (or logged in dry run mode)')
    } else {
      console.error('✗ Failed to post tweet')
    }
    
    // Log execution summary
    console.log(`\n=== Summary ===`)
    console.log(`Routes checked: ${routesChecked}`)
    console.log(`Routes failed: ${routesFailed}`)
    console.log(`Tweet status: ${success ? 'Success' : 'Failed'}`)
    
  } catch (error) {
    console.error(`\n✗ Test failed: ${error}`)
    throw error
  }
}

// Run the test
testAirportStatus()
  .then(() => {
    console.log('\n✓ Test completed')
    process.exit(0)
  })
  .catch((error) => {
    console.error('\n✗ Test failed:', error)
    process.exit(1)
  })
