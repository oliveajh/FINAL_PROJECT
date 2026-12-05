import type { SearchLocation } from '../domain/models'
import type { PlaceSearchRequest, PlaceSearchResponse, PlaceSearchResult } from './contracts'
import { haversineMeters, isValidCoordinates } from '../domain/explore.ts'

const photonUrl = 'https://photon.komoot.io/api/'
const overpassBase = 'https://ovp.dresel.systems/api-'
const maximumOverpassRadius = 50_000

export async function geocodeLocation(query: string): Promise<SearchLocation[]> {
  const parameters = new URLSearchParams({ q: query, limit: '5' })
  const response = await fetch(photonUrl + '?' + parameters)
  if (!response.ok) throw new Error('Location search is temporarily unavailable. Please try again.')
  const data: unknown = await response.json()
  if (!isFeatureCollection(data)) throw new Error('Location search returned an unexpected response.')
  return data.features.flatMap((feature) => {
    const [longitude, latitude] = feature.geometry.coordinates
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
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

export async function searchOpenStreetMap(request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
  const radius = Math.min(request.radiusMeters, maximumOverpassRadius)
  const queryText = request.activityQuery?.trim()
  const selectors = queryText
    ? ['name', 'amenity', 'tourism', 'leisure', 'natural', 'sport']
      .map((tag) => `nwr(around:${Math.round(radius)},${request.center.latitude},${request.center.longitude})[${tag}~"${escapeOverpassRegex(queryText)}",i];`).join('')
    : ['amenity', 'tourism', 'leisure', 'natural']
      .map((tag) => `nwr(around:${Math.round(radius)},${request.center.latitude},${request.center.longitude})[${tag}];`).join('')
  const query = `[out:json][timeout:20];(${selectors});out center tags 100;`
  const endpoint = overpassBase + overpassRegion(request.center) + '/interpreter'
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25_000)
  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ data: query }),
      signal: controller.signal,
    })
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('Nearby place search took too long. Please retry.')
    }
    throw new Error('Nearby place search could not connect. Check your connection and retry.', { cause: error })
  } finally {
    clearTimeout(timeout)
  }
  if (response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504) {
    throw new Error('OpenStreetMap place search is temporarily busy. Please try again in a moment.')
  }
  if (!response.ok) throw new Error('Nearby place search returned an error. Please try again.')
  let data: unknown
  try {
    data = await response.json()
  } catch (error) {
    throw new Error('Nearby place search returned unreadable data. Please retry.', { cause: error })
  }
  if (!isOverpassResponse(data)) throw new Error('Nearby place search returned an unexpected response.')
  if ('remark' in data && typeof data.remark === 'string' && data.remark.trim()) {
    throw new Error('Nearby place search failed. Please retry.')
  }
  const places = data.elements.flatMap((element): PlaceSearchResult[] => {
    const coordinates = element.lat !== undefined && element.lon !== undefined
      ? { latitude: element.lat, longitude: element.lon }
      : element.center ? { latitude: element.center.lat, longitude: element.center.lon } : null
    if (!coordinates || !isValidCoordinates(coordinates) || !element.tags.name) return []
    const tags = element.tags
    const categoryId = tags.amenity ?? tags.tourism ?? tags.leisure ?? tags.natural ?? 'activity'
    const category = categoryId.replaceAll('_', ' ')
    const address = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(Boolean).join(' ') || 'Address unavailable'
    return [{
      providerPlaceId: `osm:${element.type}:${element.id}`,
      name: tags.name,
      description: (tags.description ?? tags['description:en'] ?? tags['short_description'])?.slice(0, 500),
      category: category[0]?.toUpperCase() + category.slice(1),
      categoryId,
      address,
      coordinates,
      providerOffers: [],
    }]
  })
  const unique = new Map(places.map((place) => [place.providerPlaceId, place]))
  return {
    places: [...unique.values()].filter((place) => haversineMeters(request.center, place.coordinates) <= radius),
    coveragePartial: request.radiusMeters > maximumOverpassRadius,
    failedQueryCount: 0,
  }
}

function overpassRegion(center: { latitude: number; longitude: number }) {
  if (center.longitude < -30 && center.longitude > -170) return 'na'
  if (center.longitude <= -170 || center.longitude >= 150) return 'oc'
  if (center.longitude >= 110) return 'as'
  if (center.longitude >= 20 && center.longitude < 110) return 'as'
  if (center.longitude >= -30 && center.longitude < 60 && center.latitude < 35) return 'af'
  if (center.longitude >= -30 && center.longitude < 60) return 'eu'
  return 'sa'
}

function escapeOverpassRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 80)
}

function isFeatureCollection(value: unknown): value is { features: Array<{ geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }> } {
  return !!value && typeof value === 'object' && 'features' in value && Array.isArray(value.features) &&
    value.features.every((feature) => !!feature && typeof feature === 'object' && 'geometry' in feature &&
      !!feature.geometry && typeof feature.geometry === 'object' && 'coordinates' in feature.geometry &&
      Array.isArray(feature.geometry.coordinates) && 'properties' in feature && !!feature.properties && typeof feature.properties === 'object')
}

function isOverpassResponse(value: unknown): value is {
  elements: Array<{ id: number; type: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Record<string, string> }>
  remark?: string
} {
  return !!value && typeof value === 'object' && 'elements' in value && Array.isArray(value.elements) &&
    value.elements.every((element) => !!element && typeof element === 'object' && typeof element.id === 'number' &&
      typeof element.type === 'string' && !!element.tags && typeof element.tags === 'object')
}
