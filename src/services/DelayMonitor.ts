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
   * Check for delays at a specific station.
   * 
   * @param stationCode - Three-letter station code (e.g., "CLJ")
   * @returns DelayInfo if delays detected, null if no delays or error occurred
   */
  async checkDelays(stationCode: string): Promise<DelayInfo | null> {
    try {
      // Construct API URL
      const baseUrl = this.config.getOnRailsBaseUrl()
      const accessToken = this.config.getOnRailsAccessToken()
      const numRows = this.config.getNumRows()
      const url = `${baseUrl}/delays/${stationCode}/to/LON/${numRows}?accessToken=${accessToken}&expand=true`
      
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
      
      // Extract origin, destination, and delay reason from first delayed train
      const firstTrain = delayedTrains[0]
      const originName = firstTrain.origin?.[0]?.locationName
      const destinationName = firstTrain.destination?.[0]?.locationName
      const delayReason = firstTrain.delayReason
      
      // Create and return DelayInfo object
      return {
        stationCode,
        destination: 'LON',
        delayedCount,
        disruptionType,
        timestamp: new Date(),
        originName,
        destinationName,
        delayReason
      }
      
    } catch (error) {
      // Handle HTTP non-200 responses
      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError
        
        if (axiosError.response) {
          // HTTP error response
          console.error(`[Error] HTTP request failed for station ${stationCode}: Status ${axiosError.response.status}`)
          
          // Check if this is a JSON parsing error (response received but invalid JSON)
          if (axiosError.message.includes('JSON')) {
            const responseText = typeof axiosError.response.data === 'string' 
              ? axiosError.response.data 
              : JSON.stringify(axiosError.response.data)
            const preview = responseText.substring(0, 120)
            console.error(`[Error] JSON parsing failed for station ${stationCode}: ${preview}`)
          }
        } else if (axiosError.code === 'ECONNABORTED' || axiosError.message.includes('timeout')) {
          // Network timeout
          console.error(`[Error] Request timeout for station ${stationCode}`)
        } else {
          // Other network errors
          console.error(`[Error] Network error for station ${stationCode}: ${axiosError.message}`)
        }
      } else if (error instanceof SyntaxError) {
        // JSON parsing error (shouldn't happen with axios, but just in case)
        console.error(`[Error] JSON parsing failed for station ${stationCode}`)
      } else {
        // Other errors
        console.error(`[Error] Unexpected error for station ${stationCode}: ${error}`)
      }
      
      return null
    }
  }
}
