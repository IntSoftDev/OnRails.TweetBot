import axios, { AxiosError } from 'axios'
import { IDelayMonitor } from '../models/IDelayMonitor'
import { IConfigurationService } from '../models/IConfigurationService'
import { DelayInfo } from '../models/DelayInfo'
import { OnRailsApiResponse } from '../models/OnRailsApiResponse'

/**
 * Service for monitoring train delays from the OnRails API.
 * 
 * Responsibilities:
 * - Poll the OnRails API for delay information
 * - Parse API responses and extract delay data
 * - Determine disruption type (delays vs cancellations)
 * - Handle API errors gracefully
 */
export class DelayMonitor implements IDelayMonitor {
  private readonly config: IConfigurationService
  
  constructor(config: IConfigurationService) {
    this.config = config
  }
  
  /**
   * Calculate delay in minutes between scheduled and estimated departure times.
   * Handles midnight crossover (e.g., std "23:45", etd "00:10" = 25 minutes delay).
   * 
   * @param std - Scheduled departure time (e.g., "21:35")
   * @param etd - Estimated departure time (e.g., "21:45" or "00:10")
   * @returns Delay in minutes
   */
  private calculateDelayMinutes(std: string, etd: string): number {
    // Parse time strings to minutes since midnight
    const parseTime = (time: string): number => {
      const [hours, minutes] = time.split(':').map(Number)
      return hours * 60 + minutes
    }
    
    const stdMinutes = parseTime(std)
    let etdMinutes = parseTime(etd)
    
    // Handle midnight crossover: if etd is earlier in the day than std, add 24 hours
    if (etdMinutes < stdMinutes) {
      etdMinutes += 24 * 60
    }
    
    return etdMinutes - stdMinutes
  }
  
  /**
   * Check for delays at a specific station with bidirectional routing.
   * 
   * @param stationCode - Three-letter station code (e.g., "RDG")
   * @returns DelayInfo if delays detected, null if no delays or error occurred
   */
  async checkDelays(stationCode: string): Promise<DelayInfo | null> {
    try {
      // Get station routes and determine direction
      const routes = this.config.getStationRoutes()
      const terminalCode = routes[stationCode]
      
      if (!terminalCode) {
        console.error(`[Error] No terminal mapping found for station ${stationCode}`)
        return null
      }
      
      // Determine origin and destination based on time of day
      const isOutbound = this.config.isOutboundPeriod()
      const originCode = isOutbound ? stationCode : terminalCode
      const destinationCode = isOutbound ? terminalCode : stationCode
      
      return this.checkRoute(originCode, destinationCode)
      
    } catch (error) {
      console.error(`[Error] Unexpected error for station ${stationCode}: ${error}`)
      return null
    }
  }
  
  /**
   * Check for delays on a specific route (origin to destination).
   * 
   * @param originCode - Three-letter origin station code
   * @param destinationCode - Three-letter destination station code
   * @returns DelayInfo if delays detected, null if no delays or error occurred
   */
  async checkRoute(originCode: string, destinationCode: string): Promise<DelayInfo | null> {
    try {
      // Construct API URL with specific origin and destination
      const baseUrl = this.config.getOnRailsBaseUrl()
      const accessToken = this.config.getOnRailsAccessToken()
      const numRows = this.config.getNumRows()
      const url = `${baseUrl}/delays/${originCode}/to/${destinationCode}/${numRows}?accessToken=${accessToken}&expand=true`
      
      console.log(`[DEBUG] Checking route: ${originCode} → ${destinationCode}`)
      
      // Make HTTP GET request with 10-second timeout
      const response = await axios.get<OnRailsApiResponse>(url, {
        headers: {
          'Accept': 'application/json'
        },
        timeout: 10000
      })
      
      // Parse JSON response and extract delayedTrains array
      const data = response.data
      const delayedTrains = data.delayedTrains
      
      // Return null if delayedTrains is null, undefined, or empty
      if (!delayedTrains || delayedTrains.length === 0) {
        return null
      }
      
      // Count delayed trains
      const delayedCount = delayedTrains.length
      
      // Analyze message field to determine disruption type
      const hasCancellations = delayedTrains.some(train => 
        train.message && train.message.toLowerCase().includes('cancel')
      )
      const disruptionType = hasCancellations ? 'cancellations' : 'delays'
      
      // Extract station location name (e.g., "Reading" for RDG)
      const stationLocationName = data.locationName
      
      // Extract all delayed trains into TrainDelay array
      const trains = delayedTrains.map(train => {
        const serviceId = train.serviceID || `${train.std || train.sta}-${train.destination?.[0]?.crs || 'UNK'}`
        const destinationName = train.destination?.[0]?.locationName || 'Unknown'
        const destinationCode = train.destination?.[0]?.crs || undefined
        const scheduledDeparture = train.std || null
        const scheduledArrival = train.sta || null
        const estimatedArrival = train.eta || null
        const isCancelled = train.isCancelled || false
        const operatorCode = train.operatorCode || undefined
        
        // Get reason - use cancelReason if cancelled, otherwise delayReason
        const delayReason = train.delayReason || undefined
        const cancelReason = train.cancelReason || undefined
        
        // Calculate delay in minutes if not cancelled and we have the necessary data
        let delayMinutes = 0
        if (!isCancelled) {
          // Only calculate delay if we have std and etd as valid time strings (HH:MM)
          if (train.std && train.etd && /^\d{2}:\d{2}$/.test(train.etd)) {
            delayMinutes = this.calculateDelayMinutes(train.std, train.etd)
            // Guard against NaN from unexpected parsing issues
            if (isNaN(delayMinutes) || delayMinutes < 0) {
              delayMinutes = 0
            }
          }
          // If etd is "On time", "Delayed", "Cancelled", or absent → delayMinutes stays 0
        }
        
        return {
          serviceId,
          destinationName,
          destinationCode,
          scheduledDeparture,
          scheduledArrival,
          estimatedArrival,
          delayMinutes,
          delayReason,
          isCancelled,
          cancelReason,
          operatorCode
        }
      })
      
      // Create and return DelayInfo object
      // Use the origin station code as the stationCode (the one we're monitoring from)
      return {
        stationCode: originCode,
        destination: destinationCode,
        delayedCount,
        disruptionType,
        timestamp: new Date(),
        originName: stationLocationName,
        trains
      }
      
    } catch (error) {
      // Handle HTTP non-200 responses
      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError
        
        if (axiosError.response) {
          // HTTP error response
          console.error(`[Error] HTTP request failed for route ${originCode}→${destinationCode}: Status ${axiosError.response.status}`)
          
          // Check if this is a JSON parsing error (response received but invalid JSON)
          if (axiosError.message.includes('JSON')) {
            const responseText = typeof axiosError.response.data === 'string' 
              ? axiosError.response.data 
              : JSON.stringify(axiosError.response.data)
            const preview = responseText.substring(0, 120)
            console.error(`[Error] JSON parsing failed for route ${originCode}→${destinationCode}: ${preview}`)
          }
        } else if (axiosError.code === 'ECONNABORTED' || axiosError.message.includes('timeout')) {
          // Network timeout
          console.error(`[Error] Request timeout for route ${originCode}→${destinationCode}`)
        } else {
          // Other network errors
          console.error(`[Error] Network error for route ${originCode}→${destinationCode}: ${axiosError.message}`)
        }
      } else if (error instanceof SyntaxError) {
        // JSON parsing error (shouldn't happen with axios, but just in case)
        console.error(`[Error] JSON parsing failed for route ${originCode}→${destinationCode}`)
      } else {
        // Other errors
        console.error(`[Error] Unexpected error for route ${originCode}→${destinationCode}: ${error}`)
      }
      
      return null
    }
  }
}
