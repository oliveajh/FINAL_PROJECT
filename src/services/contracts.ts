import type {
  Coordinates,
  Plan,
  ProviderOffer,
  RouteResult,
  TravelMode,
  WeatherForecast,
} from '../domain/models'

export interface PlaceSearchResult {
  providerPlaceId: string
  name: string
  category: string
  address: string
  coordinates: Coordinates
  rating?: { value: number; source: string }
  priceLevel?: 0 | 1 | 2 | 3 | 4
}

export interface PlaceSearchRequest {
  center: Coordinates
  radiusMeters: number
  activityQuery?: string
  categoryIds: string[]
  openOnDate?: string
}

export interface PlacesProvider {
  search(request: PlaceSearchRequest): Promise<PlaceSearchResult[]>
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
  getRoute(request: RouteRequest): Promise<RouteResult>
  suggestOrder(request: RouteRequest): Promise<string[] | null>
}

export interface ActivityOfferRequest {
  placeId: string
  activityDate?: string
  travelerCounts: Record<string, number>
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
  syncPlan(plan: Plan): Promise<{ createdEventCount: number; updatedEventCount: number }>
}
