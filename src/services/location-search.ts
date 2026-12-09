import { isValidCoordinates } from '../domain/explore.ts'
import type { SearchLocation } from '../domain/models'
import { geoapifyKey } from './geoapify.ts'
import { geocodeLocation as geocodePhoton } from './openstreetmap.ts'
import { requestJson } from './request-json.ts'

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function matchingLocation(label: unknown, latitude: unknown, longitude: unknown, country: unknown): SearchLocation[] {
  if (typeof label !== 'string' || !label.trim() || typeof latitude !== 'number' ||
    typeof longitude !== 'number' || !isValidCoordinates({ latitude, longitude })) return []
  return [{ label, latitude, longitude, countryCode: typeof country === 'string' ? country.toUpperCase() : undefined }]
}

function checkResponse(response: Response) {
  if (!response.ok) throw new Error('Location search is temporarily unavailable. Please try again.')
}

export async function geocodeLocation(query: string, signal?: AbortSignal, key = geoapifyKey): Promise<SearchLocation[]> {
  signal?.throwIfAborted()
  let geoapifyFoundNoMatches = false
  if (key) {
    try {
      const params = new URLSearchParams({ text: query, limit: '5', format: 'geojson', apiKey: key })
      const data = record(await requestJson('https://api.geoapify.com/v1/geocode/search?' + params,
        { signal }, 'Geoapify location search', 5_000, checkResponse))
      if (!Array.isArray(data.features)) throw new Error('Unexpected Geoapify geocoding response.')
      geoapifyFoundNoMatches = data.features.length === 0
      const matches = data.features.flatMap((feature) => {
        const properties = record(record(feature).properties)
        return matchingLocation(properties.formatted, properties.lat, properties.lon, properties.country_code)
      })
      if (matches.length) return matches
    } catch {
      signal?.throwIfAborted()
    }
  }

  // Use the city and postal-code service before waiting on a second address geocoder.
  if (!/^\d+\s+\S/.test(query)) {
    try {
      const params = new URLSearchParams({ name: query, count: '5', language: 'en' })
      const data = record(await requestJson('https://geocoding-api.open-meteo.com/v1/search?' + params,
        { signal }, 'Open-Meteo location search', 4_000, checkResponse))
      const matches = Array.isArray(data.results) ? data.results.flatMap((result) => {
        const { name, admin1, country, latitude, longitude, country_code } = record(result)
        const label = [...new Set([name, admin1, country].filter((part) => typeof part === 'string' && part))].join(', ')
        return matchingLocation(label, latitude, longitude, country_code)
      }) : []
      if (matches.length) return matches
    } catch {
      signal?.throwIfAborted()
    }
  }

  try {
    return await geocodePhoton(query, signal)
  } catch (error) {
    signal?.throwIfAborted()
    if (geoapifyFoundNoMatches) return []
    throw error
  }
}
