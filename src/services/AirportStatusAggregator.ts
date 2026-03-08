import { AirportRoute, AirportStatus, AirportStatusSummary, DelayInfo } from '../models'

/**
 * Service for aggregating delay data across routes to determine overall airport status.
 * 
 * Responsibilities:
 * - Group delay data by airport (Heathrow, Gatwick, Stansted)
 * - Calculate average delay per airport
 * - Determine status level based on average delay
 * - Count total routes and delayed routes per airport
 */
export class AirportStatusAggregator {
  /**
   * Aggregate delay data across routes to determine overall airport status.
   * 
   * @param routeDelays Map of airport routes to their delay information (null if no delays)
   * @returns Aggregated status summary for all three airports
   */
  aggregateStatus(routeDelays: Map<AirportRoute, DelayInfo | null>): AirportStatusSummary {
    // Group routes by airport
    const airportGroups = new Map<string, { routes: AirportRoute[], delays: (DelayInfo | null)[] }>()
    
    for (const [route, delay] of routeDelays.entries()) {
      if (!airportGroups.has(route.airport)) {
        airportGroups.set(route.airport, { routes: [], delays: [] })
      }
      
      const group = airportGroups.get(route.airport)!
      group.routes.push(route)
      group.delays.push(delay)
    }
    
    // Calculate status for each airport
    const airports: AirportStatus[] = []
    
    for (const airportName of ['Heathrow', 'Gatwick', 'Stansted'] as const) {
      const group = airportGroups.get(airportName)
      
      if (!group) {
        // No routes for this airport, default to Good Service
        airports.push({
          airport: airportName,
          statusLevel: 'Good Service',
          averageDelay: 0,
          totalRoutes: 0,
          delayedRoutes: 0
        })
        continue
      }
      
      const totalRoutes = group.routes.length
      let delayedRoutes = 0
      let totalDelay = 0
      
      // Calculate total delay and count delayed routes
      for (const delay of group.delays) {
        if (delay !== null) {
          delayedRoutes++
          // Calculate average delay from trains if available
          if (delay.trains && delay.trains.length > 0) {
            // Filter out trains with 0 delay (cancelled or no timing info)
            const trainsWithDelay = delay.trains.filter(train => train.delayMinutes > 0)
            
            if (trainsWithDelay.length > 0) {
              // Calculate average from trains that have actual delay values
              const routeAvgDelay = trainsWithDelay.reduce((sum, train) => sum + train.delayMinutes, 0) / trainsWithDelay.length
              totalDelay += routeAvgDelay
            } else {
              // All trains are cancelled or have no delay info - assume moderate delay
              totalDelay += 10
            }
          } else {
            // If no train details, assume moderate delay
            totalDelay += 10
          }
        }
      }
      
      // Calculate average delay across all routes (including those with no delays)
      const averageDelay = totalRoutes > 0 ? totalDelay / totalRoutes : 0
      
      // Determine status level based on average delay
      let statusLevel: 'Good Service' | 'Minor Delays' | 'Severe Delays'
      if (averageDelay < 5) {
        statusLevel = 'Good Service'
      } else if (averageDelay <= 15) {
        statusLevel = 'Minor Delays'
      } else {
        statusLevel = 'Severe Delays'
      }
      
      airports.push({
        airport: airportName,
        statusLevel,
        averageDelay: Math.round(averageDelay),
        totalRoutes,
        delayedRoutes
      })
    }
    
    return {
      airports,
      timestamp: new Date()
    }
  }
}
