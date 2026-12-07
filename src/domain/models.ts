export const APP_TABS = ['Explore', 'Saved', 'Plan', 'Trip'] as const

export type AppTab = (typeof APP_TABS)[number]
export type DistanceUnit = 'miles' | 'kilometers'
export type TravelMode = 'driving' | 'walking' | 'bicycling' | 'transit'
export type WeatherProfile = 'any' | 'sunny-outdoor' | 'rainy-indoor'
export type ActivitySetting = 'indoor' | 'outdoor' | 'flexible'
export type PriceStatus = 'exact' | 'starting' | 'unavailable'
export type FeeStatus = 'included' | 'excluded' | 'unknown'
export type ApplicabilityStatus = 'confirmed' | 'unknown'
export type OpeningHoursStatus = 'variable' | 'unknown'
export type TimeFormatPreference = 'device' | '12-hour' | '24-hour'
export type CalendarAuthorizationState = 'unauthorized' | 'authorized'
export type CalendarSyncStatus =
  | 'current'
  | 'decision-required'
  | 'kept-outside-plan'
  | 'deletion-failed'

export interface Coordinates {
  latitude: number
  longitude: number
}

export interface SearchLocation extends Coordinates {
  label: string
  countryCode?: string
}

export interface WeatherDay {
  date: string
  precipitationProbabilityPct?: number
  highTemperatureF?: number
  windSpeedMph?: number
  precipitationInches?: number
}

export interface WeatherHour {
  time: string
  precipitationProbabilityPct?: number
  temperatureF?: number
  windSpeedMph?: number
  precipitationInches?: number
}

export interface CurrentWeather {
  time: string
  temperatureF?: number
  precipitationInches?: number
  windSpeedMph?: number
  weatherCode?: number
}

export interface WeatherForecast {
  availableStartDate: string
  availableEndDate: string
  current?: CurrentWeather
  daily: WeatherDay[]
  hourly: WeatherHour[]
}

export interface RouteLeg {
  fromStopId: string
  toStopId: string
  distanceMeters: number
  durationSeconds: number
}

export interface RouteResult {
  legs: RouteLeg[]
  totalDistanceMeters: number
  totalDurationSeconds: number
  unavailableLegs?: Array<{ fromStopId: string; toStopId: string }>
}

export interface DateRange {
  startDate: string
  lengthDays: number
}

export interface SavedSearch {
  id: string
  name: string
  locationText: string
  countryCode?: string
  coordinates: Coordinates
  activitySearchText?: string
  otherCategoryText?: string
  radius: number
  distanceUnit: DistanceUnit
  categoryIds: string[]
  minimumRating?: number
  maximumPriceLevel?: 0 | 1 | 2 | 3 | 4
  maximumExactPriceUsdPerPerson?: number
  providerIds: string[]
  includeUnknownPriceInformation: boolean
  openOnDate?: string
  openFromTime?: string
  openUntilTime?: string
  sortBy: 'closest' | 'alphabetical' | 'category' | 'highest-rated' | 'lowest-price-level' | 'lowest-exact-price'
}

export interface OpeningInterval {
  opensAt: string
  closesAt: string
}

export interface SavedActivity {
  id: string
  placesProviderId: string
  name: string
  category: string
  address: string
  description?: string
  coordinates: Coordinates
  rating?: {
    value: number
    source: string
  }
  priceLevel?: 0 | 1 | 2 | 3 | 4
  regularOpeningHours?: Record<number, OpeningInterval[]>
  openingHoursByDate?: Record<string, OpeningInterval[]>
  openingHoursStatusByDate?: Record<string, OpeningHoursStatus>
  providerOffers?: ProviderOffer[]
  reservationRequirement?: string
  reservationUrl?: string
  timeZone?: string
  userCostEstimateUsd?: number
  durationMinutes?: number
  setting?: ActivitySetting
  listIds: string[]
  providerOfferIds: string[]
}

export interface ProviderOffer {
  id: string
  providerName: string
  providerActivityId: string
  providerOfferId: string
  ticketType: string
  pricePerPerson: number | null
  originalCurrency: string | null
  originalAmount: number | null
  priceStatus: PriceStatus
  applicability: ApplicabilityStatus
  applicableDate?: string
  applicableTravelerCounts?: Record<string, number>
  applicableTravelerAges?: Record<string, number | number[]>
  ageRequired?: boolean
  minimumAge?: number
  maximumAge?: number
  taxesAndFees: FeeStatus
  quotedAt: string
  providerUrl?: string
  usdConversion?: {
    amount: number
    source: string
    rate: number
    rateTimestamp: string
  }
}

export interface ProviderOfferSnapshot extends ProviderOffer {
  snapshotTakenAt: string
}

export interface SavedList {
  id: string
  name: string
  activityIds: string[]
}

export interface CalendarEventMapping {
  eventId: string
  syncStatus: CalendarSyncStatus
}

export interface CalendarTombstone {
  id: string
  planName: string
  activityName: string
  eventId: string
  syncStatus: 'decision-required' | 'deletion-failed'
}

export interface ScheduledActivity {
  id: string
  savedActivityId?: string
  providerPlaceId?: string
  availableOffers?: ProviderOffer[]
  name: string
  location: string
  coordinates?: Coordinates
  date: string
  startTime: string
  timeZone: string
  timeOccurrence?: 0 | 1
  durationMinutes: number
  setting: ActivitySetting
  selectedOfferSnapshots: ProviderOfferSnapshot[]
  unmatchedQuoteIds?: string[]
  ticketCounts: Record<string, number>
  ticketAges?: Record<string, number | number[]>
  userCostEstimateUsd?: number
  reservationRequirement?: string
  reservationUrl?: string
  regularOpeningHours?: Record<number, OpeningInterval[]>
  openingHoursByDate?: Record<string, OpeningInterval[]>
  openingHoursStatusByDate?: Record<string, OpeningHoursStatus>
}

export interface Plan {
  id: string
  name: string
  dateRange: DateRange
  tripPreferences: {
    selectedDays: string[]
    travelMode: TravelMode
  }
  weatherProfile: WeatherProfile
  travelerCounts: Record<string, number>
  scheduledActivities: ScheduledActivity[]
  routeOrderByDate: Record<string, string[]>
  calendarEvents: Record<string, CalendarEventMapping>
  tripBudgetUsd?: number
  budgetWarningState: 'none' | 'over-budget' | 'incomplete' | 'over-budget-incomplete'
}

export interface AppState {
  schemaVersion: 3
  selectedTab: AppTab
  selectedPlanId: string | null
  selectedCalendarDate: string | null
  displayCurrency: string
  timeFormat: TimeFormatPreference
  calendarAuthorizationState: CalendarAuthorizationState
  calendarTombstones: CalendarTombstone[]
  demoMode: boolean
  calendarView?: 'seven' | 'week' | 'month'
  demoPlanning?: { plans: Plan[]; selectedPlanId: string | null; selectedCalendarDate: string | null }
  measurementSystem: 'us' | 'metric'
  savedSearches: SavedSearch[]
  savedActivities: SavedActivity[]
  lists: SavedList[]
  plans: Plan[]
}
