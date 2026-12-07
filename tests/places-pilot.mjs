// Run directly for OSM. For Geoapify, import via the Vite dev origin in a browser.
import { searchOpenStreetMap } from '../src/services/openstreetmap.ts'
import { geoapifyPilotKey, searchGeoapify } from '../src/services/geoapify.ts'
import { pilotCategories } from '../src/domain/pilot-categories.ts'
import { haversineMeters, milesToMeters, metersToMiles } from '../src/domain/explore.ts'

const cities = [
  ['Salt Lake City', 40.7608, -111.891],
  ['New York City', 40.7128, -74.006],
  ['London', 51.5072, -.1276],
]
const radii = [2, 5, 10, 20]

export async function runPilot(provider = 'overpass', log = console.log, { distribute = false, searchRadii = radii } = {}) {
  if (provider === 'geoapify' && !geoapifyPilotKey) throw new Error('Configure the free-tier Geoapify key in .env.local first.')
  if (!['overpass', 'geoapify'].includes(provider)) throw new Error('Choose overpass or geoapify.')
  const search = provider === 'geoapify' ? searchGeoapify : searchOpenStreetMap
  const reports = []
  for (const [city, latitude, longitude] of cities) {
    for (const requestedMiles of searchRadii) {
      const started = performance.now()
      const request = { center: { latitude, longitude }, radiusMeters: milesToMeters(requestedMiles), pilotCategories: true, limit: 40, distribute }
      try {
        const result = await search(request)
        const places = result.places
        const venues = places.filter((place) => ['museum', 'restaurant', 'attraction', 'landmark'].includes(place.categoryId))
        const count = (fn) => places.filter(fn).length
        reports.push({
          provider, distribute, city, requestedMiles, elapsedMs: Math.round(performance.now() - started),
          effectiveMiles: Number(metersToMiles(result.effectiveRadiusMeters).toFixed(2)), partial: result.coveragePartial,
          scope: result.scope ?? 'Six pilot groups; up to 40 provider records', unique: places.length,
          beyondTwoMiles: count((place) => haversineMeters(request.center, place.coordinates) > milesToMeters(2)),
          farthestMiles: Number(metersToMiles(Math.max(0, ...places.map((place) =>
            haversineMeters(request.center, place.coordinates)))).toFixed(2)),
          requests: result.requestCount, failedQueries: result.failedQueryCount,
          duplicateIds: result.duplicateCount ?? 0,
          possibleDuplicateNames: places.length - new Set(places.map((place) => place.name.toLocaleLowerCase())).size,
          venueCount: venues.length, venueStreetAddress: venues.filter((place) => place.streetAddress).length,
          address: count((place) => place.address !== 'Address unavailable'),
          description: count((place) => place.description), hours: count((place) => place.openingHoursText),
          website: count((place) => place.website), rating: count((place) => place.rating),
          price: count((place) => place.priceLevel !== undefined || place.providerOffers.length),
          wikidata: count((place) => place.wikidataId),
          groups: Object.fromEntries(pilotCategories.map(({ id }) => [id, count((place) => place.categoryId === id)])),
          estimatedCredits: result.requestedCredits ?? 0,
        })
      } catch (error) {
        reports.push({ provider, distribute, city, requestedMiles, elapsedMs: Math.round(performance.now() - started), error: error.message })
      }
      log(JSON.stringify(reports.at(-1)))
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  return reports
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('/places-pilot.mjs')) {
  await runPilot()
}
