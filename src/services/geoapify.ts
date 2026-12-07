import {
  haversineMeters,
  isValidCoordinates,
  maximumLiveRadiusMeters,
  withinRadius,
} from '../domain/explore.ts'
import { pilotCategories, pilotCategoryForGeo } from '../domain/pilot-categories.ts'
import { safeWebsite } from '../domain/place-fields.ts'
import type { Coordinates } from '../domain/models'
import type { PlaceSearchRequest, PlaceSearchResponse, PlaceSearchResult } from './contracts'
import { requestJson } from './request-json.ts'

const configuredKey = import.meta.env?.VITE_GEOAPIFY_API_KEY?.trim()
export const geoapifyKey = configuredKey === 'YOUR_ACTUAL_API_KEY' ? undefined : configuredKey

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export async function searchGeoapify(
  request: PlaceSearchRequest,
  signal?: AbortSignal,
  key = geoapifyKey,
): Promise<PlaceSearchResponse> {
  if (!key) throw new Error('Geoapify requires a configured browser key.')
  const { center, radiusMeters } = request
  if (!isValidCoordinates(center) || !Number.isFinite(radiusMeters) || radiusMeters <= 0 ||
    radiusMeters > maximumLiveRadiusMeters) {
    throw new Error('Choose a valid location and radius.')
  }
  // Keep small pages to bound both payload size and free-tier credit usage.
  const limit = request.distribute ? 20 : Math.min(40, Math.max(1, request.limit ?? 40))
  const centerPage = await fetchPage(center, center, radiusMeters, limit, key, signal)
  const sampleAroundCenter = request.distribute && centerPage.length >= limit
  const surrounding = sampleAroundCenter
    ? await Promise.allSettled([0, 90, 180, 270].map((direction) =>
      fetchPage(center, pointAtDistance(center, radiusMeters * .72, direction), radiusMeters, limit, key, signal)))
    : []
  signal?.throwIfAborted()
  const pages = [centerPage, ...surrounding.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])]
  const failedQueryCount = surrounding.length + 1 - pages.length
  const resultLimitReached = pages.some((page) => page.length >= limit)
  const features = pages.flat()
  const places: PlaceSearchResult[] = []
  for (const feature of features) {
    const properties = record(record(feature).properties)
    const raw = record(record(properties.datasource).raw)
    const id = text(properties.place_id)
    const name = text(properties.name)
    if (typeof properties.lat !== 'number' || typeof properties.lon !== 'number') continue
    const coordinates = { latitude: properties.lat, longitude: properties.lon }
    if (!id || !name || !isValidCoordinates(coordinates) || !withinRadius(haversineMeters(center, coordinates), radiusMeters)) continue
    const categories = Array.isArray(properties.categories) ? properties.categories.filter((value): value is string => typeof value === 'string') : []
    const category = pilotCategoryForGeo(categories, raw)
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
    scope: sampleAroundCenter ? 'Sampled the center and surrounding areas' : undefined,
    coveragePartial: failedQueryCount > 0 || resultLimitReached,
    resultLimitReached,
    failedQueryCount,
    requestCount: surrounding.length + 1,
    requestedCredits: pages.reduce((total, page) => total + Math.max(1, Math.ceil(page.length / 20)), 0),
  }
}

async function fetchPage(center: Coordinates, bias: Coordinates, radiusMeters: number, limit: number, key: string, signal?: AbortSignal) {
  const params = new URLSearchParams({
    categories: pilotCategories.flatMap((category) => category.geo).join(','),
    filter: `circle:${center.longitude},${center.latitude},${radiusMeters}`,
    bias: `proximity:${bias.longitude},${bias.latitude}`,
    limit: String(limit),
    apiKey: key,
  })
  const response = record(await requestJson('https://api.geoapify.com/v2/places?' + params, { signal },
    'Place search', 9_000, (result) => {
      if (result.status === 429) throw new Error('Place search has reached its usage limit. Try again later.')
      if (result.status === 401 || result.status === 403) throw new Error('Geoapify did not authorize search for this site.')
      if (!result.ok) throw new Error('Place search is temporarily unavailable. Please try again.')
    }))
  if (response.type !== 'FeatureCollection' || !Array.isArray(response.features)) {
    throw new Error('Place search returned unexpected data.')
  }
  return response.features as unknown[]
}

function pointAtDistance(center: Coordinates, meters: number, degrees: number): Coordinates {
  const radians = Math.PI / 180
  const latitude = center.latitude * radians
  const arc = meters / 6_371_008.8
  const bearing = degrees * radians
  const targetLatitude = Math.asin(Math.sin(latitude) * Math.cos(arc) +
    Math.cos(latitude) * Math.sin(arc) * Math.cos(bearing))
  const deltaLongitude = Math.atan2(Math.sin(bearing) * Math.sin(arc) * Math.cos(latitude),
    Math.cos(arc) - Math.sin(latitude) * Math.sin(targetLatitude))
  return {
    latitude: targetLatitude / radians,
    longitude: (center.longitude + deltaLongitude / radians + 540) % 360 - 180,
  }
}
