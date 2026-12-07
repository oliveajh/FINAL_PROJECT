import type {
  Coordinates,
  OpeningHoursStatus,
  Plan,
  ProviderOffer,
  RouteResult,
  TravelMode,
  WeatherForecast,
} from '../domain/models'

export interface PlaceSearchResult {
  providerPlaceId: string
  name: string
  description?: string
  website?: string
  openingHoursText?: string
  wikidataId?: string
  streetAddress?: boolean
  category: string
  categoryId: string
  address: string
  coordinates: Coordinates
  rating?: { value: number; source: string }
  priceLevel?: 0 | 1 | 2 | 3 | 4
  regularOpeningHours?: Record<number, Array<{ opensAt: string; closesAt: string }>>
  openingHoursByDate?: Record<string, Array<{ opensAt: string; closesAt: string }>>
  openingHoursStatusByDate?: Record<string, OpeningHoursStatus>
  providerOffers: ProviderOffer[]
  setting?: 'indoor' | 'outdoor' | 'flexible'
  reservationRequirement?: string
  reservationUrl?: string
}

export interface PlaceSearchResponse {
  places: PlaceSearchResult[]
  coveragePartial: boolean
  failedQueryCount: number
  effectiveRadiusMeters: number
  scope?: string
  duplicateCount?: number
  requestedCredits?: number
  requestCount?: number
  resultLimitReached?: boolean
}

export interface PlaceSearchRequest {
  center: Coordinates
  radiusMeters: number
  activityQuery?: string
  pilotCategories?: boolean
  distribute?: boolean
  limit?: number
  openOnDate?: string
}

export interface PlacesProvider {
  search(request: PlaceSearchRequest): Promise<PlaceSearchResponse>
}

export interface ForecastRequest {
  coordinates: Coordinates
  startDate: string
  endDate: string
}

export interface WeatherProvider {
  getForecast(request: ForecastRequest): Promise<WeatherForecast>
}

export interface RouteRequest {
  stops: Array<{ id: string; coordinates: Coordinates }>
  travelMode: TravelMode
  returnToOrigin: boolean
}

export interface RouteProvider {
  getRoute(request: RouteRequest, signal?: AbortSignal): Promise<RouteResult>
  suggestOrder(request: RouteRequest): Promise<string[] | null>
}

export interface ActivityOfferRequest {
  placeId: string
  activityDate?: string
  travelerCounts: Record<string, number>
  travelerAges?: Record<string, number | number[]>
}

export interface ActivityOfferProvider {
  getOffers(request: ActivityOfferRequest): Promise<ProviderOffer[]>
}

export interface ExchangeRate {
  fromCurrency: string
  toCurrency: string
  unitsPerUnit: number
  source: string
  timestamp: string
}

export interface CurrencyRateProvider {
  getRate(fromCurrency: string, toCurrency: string): Promise<ExchangeRate>
}

export interface CalendarProvider {
  syncPlan(plan: Plan): Promise<{
    createdEventCount: number
    updatedEventCount: number
    eventIds: Record<string, string>
  }>
  deleteEvent?(eventId: string): Promise<void>
}
