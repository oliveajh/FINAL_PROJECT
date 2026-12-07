import { safeWebsite } from '../domain/place-fields.ts'

import type { SearchLocation } from '../domain/models'
import type { PlaceSearchRequest, PlaceSearchResponse, PlaceSearchResult } from './contracts'
import { haversineMeters, isValidCoordinates, maximumLiveRadiusMeters } from '../domain/explore.ts'
import { pilotCategories, pilotCategoryForOsm } from '../domain/pilot-categories.ts'
import { requestJson } from './request-json.ts'

const photonUrl = 'https://photon.komoot.io/api/'
const overpassBase = 'https://ovp.dresel.systems/api'
export const maximumOverpassRadius = maximumLiveRadiusMeters

export async function geocodeLocation(query: string, signal?: AbortSignal): Promise<SearchLocation[]> {
  const parameters = new URLSearchParams({ q: query, limit: '5' })
  const data = await requestJson(photonUrl + '?' + parameters, { signal }, 'Location search', 12_000, (response) => {
    if (!response.ok) throw new Error('Location search is temporarily unavailable. Please try again.')
  })
  if (!isFeatureCollection(data)) throw new Error('Location search returned an unexpected response.')
  return data.features.flatMap((feature) => {
    const [longitude, latitude] = feature.geometry.coordinates
    if (!isValidCoordinates({ latitude, longitude })) return []
    const properties = feature.properties
    const label = [properties.name, properties.street, properties.housenumber,
      properties.city ?? properties.locality, properties.state, properties.country]
      .filter((part): part is string => typeof part === 'string' && part.length > 0).join(', ')
    const countryCode = typeof properties.countrycode === 'string'
      ? properties.countrycode.toUpperCase()
      : undefined
    return label ? [{ label, latitude, longitude, countryCode }] : []
  })
}

export async function searchOpenStreetMap(request: PlaceSearchRequest, signal?: AbortSignal): Promise<PlaceSearchResponse> {
  const radius = request.radiusMeters
  if (!isValidCoordinates(request.center) || !Number.isFinite(radius) || radius <= 0 ||
    radius > maximumOverpassRadius) {
    throw new Error('Choose a valid location and search radius before searching.')
  }
  const region = overpassRegion(request.center)
  // The provider's European instance has no regional suffix.
  const endpoint = overpassBase + (region === 'eu' ? '' : '-' + region) + '/interpreter'
  const queryText = request.activityQuery?.trim()
  let searchedRadius = radius
  let data
  let limitedSearch = false
  try {
    data = await fetchNearby(endpoint, overpassBounds(request.center, radius), queryText, false, request, signal)
  } catch (error) {
    if (signal?.aborted || !(error instanceof SearchCapacityError ||
      (error instanceof Error && error.cause instanceof DOMException && error.cause.name === 'TimeoutError'))) throw error
  }
  if (!data || (data.remark && data.elements.length === 0)) {
    // A smaller live query can still show useful places during provider load.
    searchedRadius = Math.min(radius, 3_200)
    limitedSearch = true
    data = await fetchNearby(endpoint, overpassBounds(request.center, searchedRadius), queryText, true, request, signal)
  }
  const incomplete = Boolean(data.remark?.trim())
  const places = data.elements.filter(isOverpassElement).flatMap((element): PlaceSearchResult[] => {
    const coordinates = element.lat !== undefined && element.lon !== undefined
      ? { latitude: element.lat, longitude: element.lon }
      : element.center ? { latitude: element.center.lat, longitude: element.center.lon } : null
    if (!coordinates || !isValidCoordinates(coordinates) || !element.tags.name) return []
    const tags = element.tags
    const pilotCategory = request.pilotCategories ? pilotCategoryForOsm(tags) : undefined
    if (request.pilotCategories && !pilotCategory) return []
    const hikingRoute = tags.route === 'hiking'
    const categoryId = pilotCategory?.id ?? tags.amenity ?? tags.tourism ?? tags.leisure ?? tags.natural ?? 'activity'
    const category = categoryId.replaceAll('_', ' ')
    const address = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean).join(' ') || 'Address unavailable'
    return [{
      providerPlaceId: `osm:${element.type}:${element.id}`,
      name: tags.name,
      description: (tags.description ?? tags['description:en'] ?? tags['short_description'])?.slice(0, 500),
      category: hikingRoute ? 'Hikes and trails' : pilotCategory?.label ?? category[0]?.toUpperCase() + category.slice(1),
      website: safeWebsite(tags.website ?? tags['contact:website']),
      openingHoursText: tags.opening_hours,
      wikidataId: /^Q[1-9]\d*$/.test(tags.wikidata ?? '') ? tags.wikidata : undefined,
      streetAddress: Boolean(tags['addr:street'] && tags['addr:housenumber']),
      categoryId: hikingRoute ? 'hiking' : categoryId,
      address,
      coordinates,
      providerOffers: [],
    }]
  })
  const unique = new Map(places.map((place) => [place.providerPlaceId, place]))
  const nearby = [...unique.values()].filter((place) => haversineMeters(request.center, place.coordinates) <= searchedRadius)
  if ((incomplete || limitedSearch) && !nearby.length) throw new Error('Nearby place search failed to complete. Please retry.')
  return {
    places: nearby,
    coveragePartial: limitedSearch || incomplete || request.radiusMeters > maximumOverpassRadius || data.elements.length >= (limitedSearch ? 40 : request.limit ?? 100),
    effectiveRadiusMeters: searchedRadius,
    scope: limitedSearch ? (request.pilotCategories ? 'Named nodes in pilot categories' : 'Tourism nodes for nearby discovery; named nodes for text searches') : undefined,
    duplicateCount: places.length - unique.size,
    failedQueryCount: limitedSearch || incomplete ? 1 : 0,
  }
}

class SearchCapacityError extends Error {}

async function fetchNearby(endpoint: string, bounds: string, queryText: string | undefined, limited: boolean, request: PlaceSearchRequest, signal?: AbortSignal) {
  const element = limited ? 'node' : 'nwr'
  const tags = limited ? ['tourism'] : ['amenity', 'tourism', 'leisure', 'natural']
  const benchmark = request.pilotCategories ? [...new Set(pilotCategories.flatMap((category) => category.osm))]
    .map((selector) => {
      const [key, value] = selector.split('=')
      return `${element}[${key}${value ? '=' + JSON.stringify(value) : ''}][name](${bounds});`
    }).join('') : null
  const selectors = benchmark ?? (queryText
    ? ['name', ...tags, 'sport', 'route'].map((tag) =>
      `${element}[${tag}~${JSON.stringify(escapeOverpassRegex(queryText))},i][name](${bounds});`).join('')
    : tags.map((tag) => `${element}[${tag}][name](${bounds});`).join('') +
      `${element}[route="hiking"][name](${bounds});`)
  const limit = limited ? Math.min(request.limit ?? 40, 40) : request.limit ?? 100
  const query = `[out:json][timeout:${limited ? 8 : 10}];(${selectors});out body center ${limit};`
  const data = await requestJson(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: new URLSearchParams({ data: query }),
    signal,
  }, 'Nearby place search', limited ? 10_000 : 14_000, (response) => {
    if (response.status === 504) {
      throw new SearchCapacityError('OpenStreetMap place search is temporarily busy. Please retry.')
    }
    if ([429, 502, 503].includes(response.status)) {
      throw new Error('OpenStreetMap place search is temporarily busy. Please try again in a moment.')
    }
    if (!response.ok) throw new Error('Nearby place search returned an error. Please try again.')
  })
  if (!isOverpassResponse(data)) throw new Error('Nearby place search returned an unexpected response.')
  return data
}

function overpassBounds(center: { latitude: number; longitude: number }, radiusMeters: number) {
  const radians = Math.PI / 180
  const angle = radiusMeters / 6_371_008.8
  const latitudeDelta = angle / radians
  const south = Math.max(-90, center.latitude - latitudeDelta)
  const north = Math.min(90, center.latitude + latitudeDelta)
  if (south === -90 || north === 90) return [south, -180, north, 180].join(',')
  const longitudeDelta = Math.asin(Math.sin(angle) / Math.cos(center.latitude * radians)) / radians
  const wrap = (longitude: number) => ((longitude + 540) % 360) - 180
  return [south, wrap(center.longitude - longitudeDelta), north, wrap(center.longitude + longitudeDelta)].join(',')
}

function overpassRegion(center: { latitude: number; longitude: number }) {
  if (center.longitude < -30 && center.longitude > -170) return center.latitude < 12 ? 'sa' : 'na'
  if (center.longitude <= -170 || center.longitude >= 150) return 'oc'
  if (center.longitude >= 110) return 'as'
  if (center.longitude >= -30 && center.longitude < 52 && center.latitude < 35) return 'af'
  if (center.longitude >= -30 && center.longitude < 60) return 'eu'
  return 'as'
}

function escapeOverpassRegex(value: string) {
  return value.slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isFeatureCollection(value: unknown): value is { features: Array<{ geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }> } {
  return !!value && typeof value === 'object' && 'features' in value && Array.isArray(value.features) &&
    value.features.every((feature) => !!feature && typeof feature === 'object' && 'geometry' in feature &&
      !!feature.geometry && typeof feature.geometry === 'object' && 'coordinates' in feature.geometry &&
      Array.isArray(feature.geometry.coordinates) && 'properties' in feature && !!feature.properties && typeof feature.properties === 'object')
}

interface OverpassElement {
  id: number
  type: string
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags: Record<string, string>
}

function isOverpassElement(element: unknown): element is OverpassElement {
  return !!element && typeof element === 'object' && 'id' in element && typeof element.id === 'number' &&
    'type' in element && typeof element.type === 'string' && 'tags' in element &&
    !!element.tags && typeof element.tags === 'object' &&
    Object.values(element.tags).every((tag) => typeof tag === 'string')
}

function isOverpassResponse(value: unknown): value is { elements: unknown[]; remark?: string } {
  return !!value && typeof value === 'object' && 'elements' in value && Array.isArray(value.elements)
}
