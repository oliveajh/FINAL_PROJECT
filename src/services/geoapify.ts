import { haversineMeters, isValidCoordinates } from '../domain/explore.ts'
import { pilotCategories, pilotCategoryForGeo } from '../domain/pilot-categories.ts'
import { safeWebsite } from '../domain/place-fields.ts'
import type { PlaceSearchRequest, PlaceSearchResponse, PlaceSearchResult } from './contracts'
import { requestJson } from './request-json.ts'

export const geoapifyPilotEnabled = Boolean(import.meta.env?.DEV || import.meta.env?.MODE === 'pilot')
export const geoapifyPilotKey = geoapifyPilotEnabled ? import.meta.env.VITE_GEOAPIFY_API_KEY?.trim() : undefined

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export async function searchGeoapify(
  request: PlaceSearchRequest,
  signal?: AbortSignal,
  key = geoapifyPilotKey,
): Promise<PlaceSearchResponse> {
  if (!key) throw new Error('The Geoapify pilot needs an approved free-tier key.')
  const { center, radiusMeters } = request
  if (!isValidCoordinates(center) || !Number.isFinite(radiusMeters) || radiusMeters <= 0) {
    throw new Error('Choose a valid location and radius.')
  }
  const limit = Math.min(40, Math.max(1, request.limit ?? 40))
  const point = `${center.longitude},${center.latitude}`
  const params = new URLSearchParams({
    categories: pilotCategories.flatMap((category) => category.geo).join(','),
    filter: `circle:${point},${Math.ceil(radiusMeters)}`,
    bias: `proximity:${point}`,
    limit: String(limit),
    apiKey: key,
  })
  const response = record(await requestJson('https://api.geoapify.com/v2/places?' + params, { signal },
    'Geoapify pilot search', 12_000, (result) => {
      if (result.status === 429) throw new Error('Geoapify is rate limited or out of pilot credits. Retry later or switch to OpenStreetMap.')
      if (result.status === 401 || result.status === 403) throw new Error('Geoapify rejected the pilot key or this browser origin.')
      if (!result.ok) throw new Error('Geoapify search is unavailable. Retry or switch to OpenStreetMap.')
    }))
  if (response.type !== 'FeatureCollection' || !Array.isArray(response.features)) {
    throw new Error('Geoapify returned an unexpected response.')
  }
  const places: PlaceSearchResult[] = []
  for (const feature of response.features) {
    const properties = record(record(feature).properties)
    const raw = record(record(properties.datasource).raw)
    const id = text(properties.place_id)
    const name = text(properties.name)
    if (typeof properties.lat !== 'number' || typeof properties.lon !== 'number') continue
    const coordinates = { latitude: properties.lat, longitude: properties.lon }
    if (!id || !name || haversineMeters(center, coordinates) > radiusMeters) continue
    const categories = Array.isArray(properties.categories) ? properties.categories.filter((value): value is string => typeof value === 'string') : []
    const category = pilotCategoryForGeo(categories)
    if (!category) continue
    const wikidata = text(raw.wikidata)
    places.push({
      providerPlaceId: 'geoapify:' + id, name, category: category.label, categoryId: category.id, coordinates,
      address: text(properties.formatted) ?? 'Address unavailable',
      streetAddress: Boolean(text(properties.street) && text(properties.housenumber)),
      description: text(properties.description ?? raw.description ?? raw['description:en'] ?? raw.short_description),
      openingHoursText: text(properties.opening_hours ?? raw.opening_hours),
      website: safeWebsite(properties.website ?? raw.website ?? raw['contact:website']),
      wikidataId: wikidata && /^Q[1-9]\d*$/.test(wikidata) ? wikidata : undefined,
      providerOffers: [],
    })
  }
  const unique = new Map(places.map((place) => [place.providerPlaceId, place]))
  return {
    places: [...unique.values()],
    duplicateCount: places.length - unique.size,
    effectiveRadiusMeters: radiusMeters,
    scope: `Six pilot category groups; up to ${limit} provider records`,
    coveragePartial: response.features.length >= limit,
    failedQueryCount: 0,
    requestedCredits: Math.max(1, Math.ceil(response.features.length / 20)),
  }
}
