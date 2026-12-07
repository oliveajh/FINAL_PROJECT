import { quoteDateApplies, quoteUsd, ticketKey } from './quotes.ts'
import type { DistanceUnit, Coordinates, SavedSearch } from './models'
import type { PlaceSearchResult } from '../services/contracts'

export const maximumLiveRadiusMeters = 50_000

export interface SearchFilters {
  radius: number
  distanceUnit: DistanceUnit
  activitySearchText: string
  categoryIds?: string[]
  minimumRating: number | null
  maximumPriceLevel: 0 | 1 | 2 | 3 | 4 | null
  maximumExactPriceUsdPerPerson: number | null
  providerIds: string[]
  includeUnknownPriceInformation: boolean
  openOnDate: string | null
  openFromTime: string
  openUntilTime: string
  sortBy: SavedSearch['sortBy']
}

export interface ExploreResult extends PlaceSearchResult {
  distanceMeters: number
}

export function milesToMeters(miles: number): number {
  return miles * 1609.344
}

export function kilometersToMeters(kilometers: number): number {
  return kilometers * 1000
}

export function metersToMiles(meters: number): number {
  return meters / 1609.344
}

export function metersToKilometers(meters: number): number {
  return meters / 1000
}

export function radiusToMeters(radius: number, unit: DistanceUnit): number {
  return unit === 'miles' ? milesToMeters(radius) : kilometersToMeters(radius)
}

export function isValidRadius(radius: number, unit: DistanceUnit): boolean {
  return Number.isFinite(radius) && radius >= 0.1 &&
    radiusToMeters(radius, unit) <= maximumLiveRadiusMeters
}

export function withinRadius(distanceMeters: number, radiusMeters: number): boolean {
  // Allow for floating-point roundoff when a place lies exactly on the circle.
  return distanceMeters <= radiusMeters + 1e-6
}

export function haversineMeters(origin: Coordinates, destination: Coordinates): number {
  if (!isValidCoordinates(origin) || !isValidCoordinates(destination)) {
    return Number.POSITIVE_INFINITY
  }

  const earthRadiusMeters = 6_371_008.8
  const latitudeDelta = toRadians(destination.latitude - origin.latitude)
  const longitudeDelta = toRadians(destination.longitude - origin.longitude)
  const originLatitude = toRadians(origin.latitude)
  const destinationLatitude = toRadians(destination.latitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(originLatitude) *
      Math.cos(destinationLatitude) *
      Math.sin(longitudeDelta / 2) ** 2

  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(Math.min(1, haversine)))
}

export function isValidCoordinates(coordinates: Coordinates): boolean {
  return (
    Number.isFinite(coordinates.latitude) &&
    coordinates.latitude >= -90 &&
    coordinates.latitude <= 90 &&
    Number.isFinite(coordinates.longitude) &&
    coordinates.longitude >= -180 &&
    coordinates.longitude <= 180
  )
}

export function filterAndSortPlaces(
  places: PlaceSearchResult[],
  center: Coordinates,
  filters: SearchFilters,
): ExploreResult[] {
  const radiusMeters = radiusToMeters(filters.radius, filters.distanceUnit)

  return places
    .filter((place) => isValidCoordinates(place.coordinates))
    .map((place) => ({
      ...place,
      distanceMeters: haversineMeters(center, place.coordinates),
    }))
    .filter((place) => withinRadius(place.distanceMeters, radiusMeters))
    .filter((place) => !filters.categoryIds?.length || filters.categoryIds.includes(place.categoryId))
    .filter((place) => matchesActivitySearch(place, filters.activitySearchText))
    .filter((place) => {
      if (filters.minimumRating === null) {
        return true
      }

      return place.rating !== undefined && place.rating.value >= filters.minimumRating
    })
    .filter((place) => {
      if (filters.maximumPriceLevel === null || place.priceLevel !== undefined) {
        return filters.maximumPriceLevel === null || (place.priceLevel ?? Infinity) <= filters.maximumPriceLevel
      }

      return filters.includeUnknownPriceInformation
    })
    .filter((place) => hasAcceptableExactPrice(place, filters))
    .filter((place) => isOpenOnSelectedDate(
      place,
      filters.openOnDate,
      filters.openFromTime,
      filters.openUntilTime,
    ))
    .sort((left, right) => comparePlaces(left, right, filters.sortBy))
}

function matchesActivitySearch(place: PlaceSearchResult, searchText: string): boolean {
  const query = searchText.trim().toLocaleLowerCase()
  if (!query) {
    return true
  }

  return `${place.name} ${place.category} ${place.address}`.toLocaleLowerCase().includes(query)
}

function hasAcceptableExactPrice(place: PlaceSearchResult, filters: SearchFilters): boolean {
  const limit = filters.maximumExactPriceUsdPerPerson
  if (limit === null) {
    return true
  }

  const offers = filters.providerIds.length === 0
    ? place.providerOffers
    : place.providerOffers.filter((offer) => filters.providerIds.includes(offer.providerName))
  const adultOffers = offers.filter((offer) => ticketKey(offer.ticketType) === 'adult')
  const prices = adultOffers.map((offer) =>
    offer.priceStatus === 'exact' && quoteDateApplies(offer, filters.openOnDate ?? undefined) &&
    !offer.ageRequired && (!offer.applicableTravelerCounts ||
      Object.entries(offer.applicableTravelerCounts).every(([type, count]) => count === (type === 'adult' ? 1 : 0)) &&
      offer.applicableTravelerCounts.adult === 1)
      ? quoteUsd(offer) : undefined)
  return prices.some((price) => price !== undefined && price <= limit) ||
    (filters.includeUnknownPriceInformation && (!prices.length || prices.includes(undefined)))
}

function isOpenOnSelectedDate(
  place: PlaceSearchResult,
  date: string | null,
  startTime: string,
  endTime: string,
): boolean {
  if (date === null) {
    return true
  }

  if (place.openingHoursStatusByDate?.[date] !== undefined) {
    return false
  }

  const hours = place.openingHoursByDate?.[date]
  if (hours === undefined || hours.length === 0) {
    return false
  }

  if (!startTime && !endTime) {
    return true
  }

  const start = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)
  if (start === null || end === null || start >= end) {
    return false
  }

  return hours.some((interval) => {
    const opens = timeToMinutes(interval.opensAt)
    const closes = timeToMinutes(interval.closesAt)
    return opens !== null && closes !== null && opens <= start && closes >= end
  })
}

export function isValidTimeRange(startTime: string, endTime: string): boolean {
  if (!startTime && !endTime) {
    return true
  }

  const start = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)
  return start !== null && end !== null && start < end
}

function timeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function comparePlaces(
  left: ExploreResult,
  right: ExploreResult,
  sortBy: SearchFilters['sortBy'],
): number {
  if (sortBy === 'alphabetical') {
    return left.name.localeCompare(right.name)
  }

  if (sortBy === 'category') {
    return left.category.localeCompare(right.category) || left.name.localeCompare(right.name)
  }

  if (sortBy === 'closest') {
    return left.distanceMeters - right.distanceMeters
  }

  if (sortBy === 'highest-rated') {
    return compareKnownDescending(left.rating?.value, right.rating?.value)
  }

  if (sortBy === 'lowest-price-level') {
    return compareKnownAscending(left.priceLevel, right.priceLevel)
  }

  return compareKnownAscending(exactUsdPrice(left), exactUsdPrice(right))
}

function exactUsdPrice(place: PlaceSearchResult): number | undefined {
  const amounts = place.providerOffers
    .filter((offer) => offer.priceStatus === 'exact' && offer.applicability === 'confirmed')
    .map((offer) =>
      offer.usdConversion?.amount ??
      (offer.originalCurrency === 'USD' ? offer.originalAmount ?? undefined : undefined),
    )
    .filter((amount): amount is number => amount !== undefined && Number.isFinite(amount))

  return amounts.length > 0 ? Math.min(...amounts) : undefined
}

function compareKnownAscending(left: number | undefined, right: number | undefined): number {
  if (left === undefined && right === undefined) {
    return 0
  }
  if (left === undefined) {
    return 1
  }
  if (right === undefined) {
    return -1
  }
  return left - right
}

function compareKnownDescending(left: number | undefined, right: number | undefined): number {
  if (left === undefined || right === undefined) return compareKnownAscending(left, right)
  return right - left
}

function toRadians(degrees: number): number {
  return degrees * (Math.PI / 180)
}
