import { TrainDelay } from '../src/models/DelayInfo'

describe('Delay Threshold Filtering', () => {
  test('Filter trains with delay >= 10 minutes', () => {
    const trains: TrainDelay[] = [
      {
        serviceId: 'SW12345',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:00',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 15,
        delayReason: 'Signal failure',
        isCancelled: false,
        operatorCode: 'SW'
      },
      {
        serviceId: 'SW12346',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:15',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 5, // Should be filtered out
        delayReason: 'Minor delay',
        isCancelled: false,
        operatorCode: 'SW'
      },
      {
        serviceId: 'SW12347',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:30',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 10, // Exactly 10 - should be included
        delayReason: 'Signal failure',
        isCancelled: false,
        operatorCode: 'SW'
      },
      {
        serviceId: 'SW12348',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:45',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 0, // Unknown delay - should be filtered out
        delayReason: undefined,
        isCancelled: false,
        operatorCode: 'SW'
      },
      {
        serviceId: 'SW12349',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '09:00',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 0, // Cancelled - should be included
        delayReason: undefined,
        isCancelled: true,
        cancelReason: 'Staff shortage',
        operatorCode: 'SW'
      }
    ]

    const tweetedServiceIds = new Set<string>()
    
    // Apply the same filter logic as in src/index.ts
    const filteredTrains = trains.filter(train => {
      const notTweeted = !tweetedServiceIds.has(train.serviceId)
      const meetsThreshold = train.isCancelled || (train.delayMinutes > 0 && train.delayMinutes >= 10)
      return notTweeted && meetsThreshold
    })

    // Should include: SW12345 (15 mins), SW12347 (10 mins), SW12349 (cancelled)
    // Should exclude: SW12346 (5 mins), SW12348 (0 mins/unknown)
    expect(filteredTrains).toHaveLength(3)
    expect(filteredTrains.map(t => t.serviceId)).toEqual(['SW12345', 'SW12347', 'SW12349'])
  })

  test('Filter out trains already tweeted', () => {
    const trains: TrainDelay[] = [
      {
        serviceId: 'SW12345',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:00',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 15,
        delayReason: 'Signal failure',
        isCancelled: false,
        operatorCode: 'SW'
      },
      {
        serviceId: 'SW12346',
        destinationName: 'London Waterloo',
        destinationCode: 'WAT',
        scheduledDeparture: '08:15',
        scheduledArrival: null,
        estimatedArrival: null,
        delayMinutes: 12,
        delayReason: 'Signal failure',
        isCancelled: false,
        operatorCode: 'SW'
      }
    ]

    const tweetedServiceIds = new Set<string>(['SW12345'])
    
    // Apply the same filter logic as in src/index.ts
    const filteredTrains = trains.filter(train => {
      const notTweeted = !tweetedServiceIds.has(train.serviceId)
      const meetsThreshold = train.isCancelled || (train.delayMinutes > 0 && train.delayMinutes >= 10)
      return notTweeted && meetsThreshold
    })

    // Should only include SW12346 (SW12345 already tweeted)
    expect(filteredTrains).toHaveLength(1)
    expect(filteredTrains[0].serviceId).toBe('SW12346')
  })
})
