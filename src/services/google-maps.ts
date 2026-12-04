import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import type { Coordinates, SearchLocation } from '../domain/models'
import type {
  PlaceSearchRequest,
  PlaceSearchResponse,
  PlaceSearchResult,
} from './contracts'
import { haversineMeters, isValidCoordinates } from '../domain/explore'

const maximumNearbyRadiusMeters = 50_000
const maximumQueryCount = 80
const maximumResultsPerQuery = 20
const querySpacingMeters = 70_000
const placeFields = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'rating',
  'priceLevel',
  'types',
  'regularOpeningHours',
]

let librariesPromise:
  | Promise<{
      maps: google.maps.MapsLibrary
      places: google.maps.PlacesLibrary
      geocoding: google.maps.GeocodingLibrary
    }>
  | undefined

export const isGoogleMapsConfigured =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim().length ?? 0) > 0

export function loadGoogleMapsLibraries() {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) {
    return Promise.reject(new Error('Google Maps is not configured.'))
  }

  if (!librariesPromise) {
    setOptions({
      key,
      v: 'weekly',
      mapIds: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID
        ? [import.meta.env.VITE_GOOGLE_MAPS_MAP_ID]
        : undefined,
    })
    librariesPromise = Promise.all([
      importLibrary('maps'),
      importLibrary('places'),
      importLibrary('geocoding'),
    ]).then(([maps, places, geocoding]) => ({ maps, places, geocoding }))
  }

  return librariesPromise
}

export async function geocodeLocation(query: string): Promise<SearchLocation[]> {
  const { geocoding } = await loadGoogleMapsLibraries()
  const response = await new geocoding.Geocoder().geocode({ address: query })

  return response.results
    .map((result) => {
      const location = result.geometry.location
      return {
        label: result.formatted_address,
        latitude: location.lat(),
        longitude: location.lng(),
      }
    })
    .filter(isValidCoordinates)
}

export async function searchGooglePlaces(
  request: PlaceSearchRequest,
): Promise<PlaceSearchResponse> {
  const { places: placesLibrary } = await loadGoogleMapsLibraries()
  const radiusMeters = Math.max(0, request.radiusMeters)
  const grid = buildNearbySearchCenters(request.center, radiusMeters)
  const results: PlaceSearchResult[] = []
  let failedQueryCount = 0
  let resultLimitReached = false

  for (let index = 0; index < grid.centers.length; index += 4) {
    const batch = grid.centers.slice(index, index + 4)
    const responses = await Promise.allSettled(
      batch.map((center) => searchAtCenter(placesLibrary, center, request)),
    )

    for (const response of responses) {
      if (response.status === 'rejected') {
        failedQueryCount += 1
        continue
      }
      if (response.value.length >= maximumResultsPerQuery) {
        resultLimitReached = true
      }
      results.push(...response.value)
    }
  }

  const uniquePlaces = new Map<string, PlaceSearchResult>()
  for (const place of results) {
    if (!uniquePlaces.has(place.providerPlaceId)) {
      uniquePlaces.set(place.providerPlaceId, place)
    }
  }

  if (uniquePlaces.size === 0 && failedQueryCount === grid.centers.length) {
    throw new Error('Google Places could not load nearby activities.')
  }

  return {
    places: [...uniquePlaces.values()],
    coveragePartial:
      grid.coveragePartial || failedQueryCount > 0 || resultLimitReached,
    failedQueryCount,
  }
}

export function buildNearbySearchCenters(
  center: Coordinates,
  radiusMeters: number,
  queryLimit = maximumQueryCount,
): { centers: Coordinates[]; coveragePartial: boolean } {
  if (radiusMeters <= maximumNearbyRadiusMeters) {
    return { centers: [center], coveragePartial: false }
  }

  const extent = radiusMeters + maximumNearbyRadiusMeters
  const latitudeStep = querySpacingMeters / 111_320
  const centers: Coordinates[] = []
  const firstLatitude = Math.floor((center.latitude - extent / 111_320) / latitudeStep) * latitudeStep
  const lastLatitude = center.latitude + extent / 111_320

  for (let latitude = firstLatitude; latitude <= lastLatitude; latitude += latitudeStep) {
    const longitudeScale = Math.max(0.01, Math.cos((latitude * Math.PI) / 180))
    const longitudeStep = querySpacingMeters / (111_320 * longitudeScale)
    const longitudeExtent = extent / (111_320 * longitudeScale)
    const firstLongitude =
      Math.floor((center.longitude - longitudeExtent) / longitudeStep) * longitudeStep
    const lastLongitude = center.longitude + longitudeExtent

    for (
      let longitude = firstLongitude;
      longitude <= lastLongitude;
      longitude += longitudeStep
    ) {
      const candidate = {
        latitude: Math.max(-90, Math.min(90, latitude)),
        longitude: Math.max(-180, Math.min(180, longitude)),
      }
      if (
        isValidCoordinates(candidate) &&
        haversineMeters(center, candidate) <= extent + querySpacingMeters
      ) {
        centers.push(candidate)
      }
    }
  }

  if (centers.length <= queryLimit) {
    return { centers, coveragePartial: false }
  }

  const sampled = Array.from({ length: queryLimit }, (_, index) =>
    centers[Math.floor((index * centers.length) / queryLimit)],
  ).filter((candidate): candidate is Coordinates => candidate !== undefined)

  return { centers: sampled, coveragePartial: true }
}

async function searchAtCenter(
  placesLibrary: google.maps.PlacesLibrary,
  center: Coordinates,
  request: PlaceSearchRequest,
): Promise<PlaceSearchResult[]> {
  const radius = Math.min(request.radiusMeters, maximumNearbyRadiusMeters)
  const locationRestriction = {
    center: { lat: center.latitude, lng: center.longitude },
    radius,
  }
  const response = request.activityQuery?.trim()
    ? await placesLibrary.Place.searchByText({
        textQuery: request.activityQuery,
        fields: placeFields,
        locationBias: locationRestriction,
        maxResultCount: maximumResultsPerQuery,
      })
    : await placesLibrary.Place.searchNearby({
        fields: placeFields,
        locationRestriction,
        maxResultCount: maximumResultsPerQuery,
        rankPreference: 'DISTANCE',
      })

  return response.places.flatMap((place): PlaceSearchResult[] => {
    const location = place.location
    const coordinates = location
      ? { latitude: location.lat(), longitude: location.lng() }
      : null
    const id = place.id

    if (!id || !coordinates || !isValidCoordinates(coordinates)) {
      return []
    }

    const regularOpeningHours = weeklyOpeningHours(place.regularOpeningHours)
    const date = request.openOnDate
    return [{
      providerPlaceId: id,
      name: place.displayName ?? 'Unnamed place',
      category: categoryLabel(place.types?.[0]),
      categoryId: place.types?.[0] ?? 'other',
      address: place.formattedAddress ?? 'Address unavailable',
      coordinates,
      rating:
        place.rating === undefined || place.rating === null
          ? undefined
          : { value: place.rating, source: 'Google' },
      priceLevel: priceLevelNumber(place.priceLevel),
      regularOpeningHours,
      openingHoursByDate: date && regularOpeningHours
        ? { [date]: regularOpeningHours[new Date(date + 'T12:00Z').getUTCDay()] } : undefined,
      providerOffers: [],
    }]
  })
}

function weeklyOpeningHours(
  openingHours: google.maps.places.OpeningHours | null | undefined,
): PlaceSearchResult['regularOpeningHours'] {
  if (!openingHours?.periods?.length) return undefined

  const days: NonNullable<PlaceSearchResult['regularOpeningHours']> = {}
  for (let day = 0; day < 7; day += 1) days[day] = []
  for (const { open, close } of openingHours.periods) {
    if (!close) {
      if (open.day !== 0 || open.hour !== 0 || open.minute !== 0) return undefined
      for (const day of Object.keys(days)) days[Number(day)] = [{ opensAt: '00:00', closesAt: '24:00' }]
      continue
    }
    const distance = (close.day - open.day + 7) % 7
    const closesAt = formatTime(close.hour, close.minute)
    for (let offset = 0; offset <= distance; offset += 1) {
      const opensAt = offset === 0 ? formatTime(open.hour, open.minute) : '00:00'
      const end = offset === distance ? closesAt : '24:00'
      if (opensAt < end) days[(open.day + offset) % 7].push({ opensAt, closesAt: end })
    }
  }
  return days
}

function formatTime(hours: number, minutes: number): string {
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function priceLevelNumber(priceLevel: string | null | undefined): 0 | 1 | 2 | 3 | 4 | undefined {
  switch (priceLevel) {
    case 'FREE':
      return 0
    case 'INEXPENSIVE':
      return 1
    case 'MODERATE':
      return 2
    case 'EXPENSIVE':
      return 3
    case 'VERY_EXPENSIVE':
      return 4
    default:
      return undefined
  }
}

function categoryLabel(type: string | undefined): string {
  if (!type) {
    return 'Activity'
  }

  return type
    .split('_')
    .map((word) => `${word.charAt(0).toLocaleUpperCase()}${word.slice(1)}`)
    .join(' ')
}
