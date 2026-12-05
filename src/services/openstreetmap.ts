import type { SearchLocation } from '../domain/models'
import type { PlaceSearchRequest, PlaceSearchResponse, PlaceSearchResult } from './contracts'
import { haversineMeters, isValidCoordinates } from '../domain/explore'

const photonUrl = 'https://photon.komoot.io/api/'
const overpassUrls = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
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
    return label ? [{ label, latitude, longitude }] : []
  })
}

export async function searchOpenStreetMap(request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
  const radius = Math.min(request.radiusMeters, maximumOverpassRadius)
  const queryText = request.activityQuery?.trim()
  const nameFilter = queryText ? `['name'~"${escapeOverpassRegex(queryText)}",i]` : ''
  const query = `[out:json][timeout:20];(nwr(around:${Math.round(radius)},${request.center.latitude},${request.center.longitude})[amenity]${nameFilter};nwr(around:${Math.round(radius)},${request.center.latitude},${request.center.longitude})[tourism]${nameFilter};nwr(around:${Math.round(radius)},${request.center.latitude},${request.center.longitude})[leisure]${nameFilter};nwr(around:${Math.round(radius)},${request.center.latitude},${request.center.longitude})[natural]${nameFilter};);out center tags 100;`
  let response: Response | undefined
  for (const url of overpassUrls) {
    try {
      const candidate = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: new URLSearchParams({ data: query }) })
      if (candidate.ok) { response = candidate; break }
      if (candidate.status === 429 || candidate.status === 502 || candidate.status === 503 || candidate.status === 504) continue
      throw new Error('Nearby place search returned an error. Please try again.')
    } catch (error) {
      if (error instanceof Error && error.message.includes('returned an error')) throw error
    }
  }
  if (!response) throw new Error('OpenStreetMap place search is temporarily busy. Please try again in a moment.')
  const data: unknown = await response.json()
  if (!isOverpassResponse(data)) throw new Error('Nearby place search returned an unexpected response.')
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

function escapeOverpassRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 80)
}

function isFeatureCollection(value: unknown): value is { features: Array<{ geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }> } {
  return !!value && typeof value === 'object' && 'features' in value && Array.isArray(value.features) &&
    value.features.every((feature) => !!feature && typeof feature === 'object' && 'geometry' in feature &&
      !!feature.geometry && typeof feature.geometry === 'object' && 'coordinates' in feature.geometry &&
      Array.isArray(feature.geometry.coordinates) && 'properties' in feature && !!feature.properties && typeof feature.properties === 'object')
}

function isOverpassResponse(value: unknown): value is { elements: Array<{ id: number; type: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Record<string, string> }> } {
  return !!value && typeof value === 'object' && 'elements' in value && Array.isArray(value.elements) &&
    value.elements.every((element) => !!element && typeof element === 'object' && typeof element.id === 'number' &&
      typeof element.type === 'string' && !!element.tags && typeof element.tags === 'object')
}
