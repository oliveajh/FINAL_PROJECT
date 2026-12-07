import type {
  AppState,
  Coordinates,
  Plan,
  ProviderOffer,
  SavedActivity,
  SavedList,
  SearchLocation,
  WeatherForecast,
} from '../domain/models'
import { activityDraft } from '../domain/planning.ts'
import type { PlaceSearchResult } from '../services/contracts'

export const DEMO_LOCATIONS: SearchLocation[] = [
  { label: 'Provo, Utah', latitude: 40.2338, longitude: -111.6585, countryCode: 'US' },
  { label: 'Salt Lake City, Utah', latitude: 40.7608, longitude: -111.891, countryCode: 'US' },
  { label: 'Springfield, Illinois', latitude: 39.7817, longitude: -89.6501, countryCode: 'US' },
  { label: 'Springfield, Missouri', latitude: 37.209, longitude: -93.2923, countryCode: 'US' },
]

export const DEMO_PLACES: Record<string, PlaceSearchResult[]> = {
  'Provo, Utah': [
    place('provo-river-trail', 'Provo River Parkway', 'Hikes and trails', 'hiking', 2.2, 'outdoor', {
      rating: { value: 4.7, source: 'Demo data' },
      priceLevel: 0,
      openingHoursByDate: {},
      reservationRequirement: 'Reservation not indicated',
    }),
    place('byu-museum', 'Museum of Art', 'Museum', 'museum', 5, 'indoor', {
      rating: { value: 4.8, source: 'Demo data' },
      priceLevel: 0,
      providerOffers: [offer('museum-admission', 0, 'exact')],
      reservationRequirement: 'Reservation not indicated',
    }),
    place('scenic-overlook', 'Wasatch Scenic Overlook', 'Scenic viewpoint', 'tourist_attraction', 9.9, 'outdoor', {
      rating: { value: 4.5, source: 'Demo data' },
      priceLevel: 1,
      openingHoursStatusByDate: variableHoursForNextDays(),
      providerOffers: [offer('overlook-tour', 18, 'starting')],
      reservationRequirement: 'Reservation recommended',
    }),
    place('utah-lake', 'Utah Lake Day Area', 'Park', 'park', 10.1, 'outdoor', {
      rating: { value: 4.2, source: 'Demo data' },
      priceLevel: 1,
      reservationRequirement: 'Reservation not indicated',
    }),
    place('provo-play', 'Provo Activity Center', 'Indoor activities', 'amusement_center', 1.4, 'indoor', {
      rating: { value: 4.3, source: 'Demo data' },
      priceLevel: 2,
      providerOffers: [offer('activity-pass', 30, 'exact'),
        { ...offer('child-pass', 15, 'exact'), ticketType: 'Child' }],
      reservationRequirement: 'Reservation required',
      reservationUrl: 'https://example.invalid/demo-reservation',
    }),
  ],
  'Salt Lake City, Utah': [
    place('salt-lake-garden', 'Red Butte Garden', 'Garden', 'botanical_garden', 2.5, 'outdoor', {
      rating: { value: 4.6, source: 'Demo data' },
      priceLevel: 2,
      providerOffers: [offer('garden-entry', 16, 'exact')],
      reservationRequirement: 'Reservation not indicated',
    }, DEMO_LOCATIONS[1]),
    place('salt-lake-museum', 'Natural History Museum', 'Museum', 'museum', 4.8, 'indoor', {
      rating: { value: 4.8, source: 'Demo data' },
      priceLevel: 2,
      providerOffers: [
        { ...offer('museum-ticket', 20, 'exact'), originalCurrency: 'EUR',
          usdConversion: demoUsdConversion(20) },
        { ...offer('museum-child', 10, 'exact'), ticketType: 'Child', originalCurrency: 'EUR',
          usdConversion: demoUsdConversion(10) },
      ],
      reservationRequirement: 'Reservation recommended',
    }, DEMO_LOCATIONS[1]),
    place('salt-lake-park', 'Memory Grove Park', 'Park', 'park', 1.7, 'outdoor', {
      rating: { value: 4.7, source: 'Demo data' },
      priceLevel: 0,
      reservationRequirement: 'Reservation not indicated',
    }, DEMO_LOCATIONS[1]),
  ],
  'Springfield, Illinois': [],
  'Springfield, Missouri': [],
}

export const DEMO_WEATHER = createDemoWeather()

export const DEMO_PLANS: Plan[] = [
  {
    id: 'demo-plan-sunny',
    name: 'Plan A',
    dateRange: { startDate: DEMO_WEATHER.availableStartDate, lengthDays: 2 },
    tripPreferences: { selectedDays: [], travelMode: 'driving' },
    weatherProfile: 'sunny-outdoor',
    travelerCounts: { adult: 1 },
    scheduledActivities: [],
    routeOrderByDate: {},
    calendarEvents: {},
    tripBudgetUsd: 100,
    budgetWarningState: 'none',
  },
  {
    id: 'demo-plan-rainy',
    name: 'Plan B',
    dateRange: { startDate: DEMO_WEATHER.availableStartDate, lengthDays: 2 },
    tripPreferences: { selectedDays: [], travelMode: 'driving' },
    weatherProfile: 'rainy-indoor',
    travelerCounts: { adult: 1 },
    scheduledActivities: [],
    routeOrderByDate: {},
    calendarEvents: {},
    tripBudgetUsd: 100,
    budgetWarningState: 'none',
  },
]

export function createDemoWorkspace(): Pick<
  AppState,
  'savedSearches' | 'savedActivities' | 'lists'
> {
  const savedActivities = DEMO_PLACES['Provo, Utah']
    .map(toSavedActivity)

  const list: SavedList = {
    id: 'demo-list-weekend',
    name: 'Weekend ideas',
    activityIds: savedActivities.map((activity) => activity.id),
  }

  return {
    savedSearches: [
      {
        id: 'demo-search-provo',
        name: 'Provo weekend',
        locationText: DEMO_LOCATIONS[0].label,
        coordinates: DEMO_LOCATIONS[0],
        radius: 10,
        distanceUnit: 'miles',
        categoryIds: [],
        providerIds: [],
        includeUnknownPriceInformation: true,
        sortBy: 'closest',
      },
    ],
    savedActivities: savedActivities.map((activity) => ({
      ...activity,
      listIds: [list.id],
    })),
    lists: [list],
  }
}

export function createDemoPlans(): Plan[] {
  const places = DEMO_PLACES['Provo, Utah']
  return DEMO_PLANS.map((plan, index) => {
    const date = DEMO_WEATHER.daily[index === 0 ? 0 : 2].date
    const activity = activityDraft(plan, date, toSavedActivity(places[index === 0 ? 0 : 1]))
    activity.id = plan.id + '-activity'
    activity.selectedOfferSnapshots = (places[index === 0 ? 0 : 1].providerOffers).map((offer) => ({
      ...offer, snapshotTakenAt: offer.quotedAt,
    }))
    const next = { ...plan, dateRange: { ...plan.dateRange, startDate: date }, scheduledActivities: [activity] }
    if (index === 1) {
      const second = activityDraft(plan, date, toSavedActivity(places[4]))
      second.id = 'demo-plan-rainy-second'
      second.startTime = '13:00'
      second.selectedOfferSnapshots = [{ ...places[4].providerOffers[0], snapshotTakenAt: places[4].providerOffers[0].quotedAt }]
      next.scheduledActivities.push(second)
    }
    return next
  })
}

export function demoTravelMinutes(from?: string, to?: string) {
  const pair = [from, to].sort().join('|')
  return pair === 'demo-byu-museum|demo-provo-play' ? 12 : undefined
}

export function searchDemoLocations(query: string): SearchLocation[] {
  const normalized = query.trim().toLocaleLowerCase()
  if (!normalized) {
    return []
  }

  return DEMO_LOCATIONS.filter((location) =>
    location.label.toLocaleLowerCase().includes(normalized),
  )
}

export function toSavedActivity(placeResult: PlaceSearchResult): SavedActivity {
  return {
    id: placeResult.providerPlaceId,
    placesProviderId: placeResult.providerPlaceId,
    name: placeResult.name,
    category: placeResult.category,
    address: placeResult.address,
    description: placeResult.description,
    coordinates: placeResult.coordinates,
    rating: placeResult.rating,
    priceLevel: placeResult.priceLevel,
    regularOpeningHours: placeResult.regularOpeningHours,
    openingHoursByDate: placeResult.openingHoursByDate,
    openingHoursStatusByDate: placeResult.openingHoursStatusByDate,
    providerOffers: placeResult.providerOffers,
    reservationRequirement: placeResult.reservationRequirement,
    reservationUrl: placeResult.reservationUrl,
    setting: placeResult.setting,
    timeZone: placeResult.providerPlaceId.startsWith('demo-') ? 'America/Denver' : undefined,
    listIds: [],
    providerOfferIds: placeResult.providerOffers.map((item) => item.id),
  }
}

function place(
  id: string,
  name: string,
  category: string,
  categoryId: string,
  distanceMiles: number,
  setting: 'indoor' | 'outdoor',
  details: Partial<PlaceSearchResult>,
  origin: SearchLocation = DEMO_LOCATIONS[0],
): PlaceSearchResult {
  return {
    providerPlaceId: `demo-${id}`,
    name,
    category,
    categoryId,
    address: `Near ${origin.label}`,
    coordinates: coordinatesAtMiles(origin, distanceMiles, (id.length * 47) % 360),
    rating: details.rating,
    priceLevel: details.priceLevel,
    openingHoursByDate:
      details.openingHoursByDate ?? openingHoursForNextDays(id === 'utah-lake' ? 0 : 1),
    openingHoursStatusByDate: details.openingHoursStatusByDate,
    providerOffers: details.providerOffers ?? [],
    setting,
    reservationRequirement: details.reservationRequirement,
    reservationUrl: details.reservationUrl,
  }
}

function demoUsdConversion(amount: number) {
  return { amount: amount * 1.1, source: 'Demo exchange rates', rate: 1.1, rateTimestamp: '2026-01-01T00:00:00Z' }
}

function offer(id: string, amount: number, status: ProviderOffer['priceStatus']): ProviderOffer {
  const now = new Date().toISOString()
  return {
    id: `demo-offer-${id}`,
    providerName: 'Demo provider',
    providerActivityId: `demo-activity-${id}`,
    providerOfferId: `demo-provider-offer-${id}`,
    ticketType: 'Adult',
    pricePerPerson: amount,
    originalCurrency: 'USD',
    originalAmount: amount,
    priceStatus: status,
    applicability: 'confirmed',
    taxesAndFees: 'included',
    quotedAt: now,
  }
}

function coordinatesAtMiles(origin: Coordinates, distanceMiles: number, bearingDegrees: number): Coordinates {
  const distanceRadians = (distanceMiles * 1609.344) / 6_371_008.8
  const bearing = (bearingDegrees * Math.PI) / 180
  const latitude = (origin.latitude * Math.PI) / 180
  const longitude = (origin.longitude * Math.PI) / 180
  const destinationLatitude = Math.asin(
    Math.sin(latitude) * Math.cos(distanceRadians) +
      Math.cos(latitude) * Math.sin(distanceRadians) * Math.cos(bearing),
  )
  const destinationLongitude = longitude + Math.atan2(
    Math.sin(bearing) * Math.sin(distanceRadians) * Math.cos(latitude),
    Math.cos(distanceRadians) - Math.sin(latitude) * Math.sin(destinationLatitude),
  )

  return {
    latitude: (destinationLatitude * 180) / Math.PI,
    longitude: (((destinationLongitude * 180) / Math.PI + 540) % 360) - 180,
  }
}

function openingHoursForNextDays(daysOpen: number): Record<string, Array<{ opensAt: string; closesAt: string }>> {
  const hours: Record<string, Array<{ opensAt: string; closesAt: string }>> = {}
  const today = new Date()

  for (let offset = 0; offset < 14; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
    const key = formatDate(date)
    hours[key] = daysOpen === 0 && offset === 2 ? [] : [{ opensAt: '09:00', closesAt: '18:00' }]
  }

  return hours
}

function variableHoursForNextDays(): Record<string, 'variable'> {
  const statuses: Record<string, 'variable'> = {}
  const today = new Date()

  for (let offset = 0; offset < 14; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
    statuses[formatDate(date)] = 'variable'
  }

  return statuses
}

function createDemoWeather(): WeatherForecast {
  const today = new Date()
  const daily: WeatherForecast['daily'] = []
  const hourly: WeatherForecast['hourly'] = []
  const precipitation = [10, 25, 45, 70, 30, 15, 5]

  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
    const dateKey = formatDate(date)
    daily.push({
      date: dateKey,
      precipitationProbabilityPct: precipitation[offset],
      highTemperatureF: 68 - offset * 2,
      windSpeedMph: 5 + offset,
      precipitationInches: offset % 2 === 0 ? 0 : 0.1,
    })

    for (const hour of [9, 12, 15, 18]) {
      hourly.push({
        time: `${dateKey}T${String(hour).padStart(2, '0')}:00`,
        precipitationProbabilityPct: Math.min(100, precipitation[offset] + (hour === 15 ? 5 : 0)),
        temperatureF: 62 + Math.max(0, 8 - Math.abs(13 - hour)) - offset * 2,
        windSpeedMph: 5 + offset,
        precipitationInches: offset % 2 === 0 ? 0 : 0.03,
      })
    }
  }

  return {
    availableStartDate: daily[0].date,
    availableEndDate: daily[daily.length - 1].date,
    current: {
      time: today.toISOString(),
      temperatureF: 64,
      precipitationInches: 0,
      windSpeedMph: 4,
      weatherCode: 1,
    },
    daily,
    hourly,
  }
}

function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
