import assert from 'node:assert/strict'
import test from 'node:test'
import { filterAndSortPlaces, haversineMeters, isValidRadius, milesToMeters, radiusToMeters } from '../src/domain/explore.ts'
import { DEMO_LOCATIONS, DEMO_PLACES } from '../src/demo/demo-data.ts'
import { geocodeLocation, searchOpenStreetMap } from '../src/services/openstreetmap.ts'
import { requestJson } from '../src/services/request-json.ts'

const center = { latitude: 40.7608, longitude: -111.891 }

test('live radius validation accepts 50 km in either unit and rejects anything larger', () => {
  const maximumMiles = 50_000 / 1609.344
  assert.equal(isValidRadius(50, 'kilometers'), true)
  assert.equal(isValidRadius(maximumMiles, 'miles'), true)
  assert.equal(isValidRadius(50.001, 'kilometers'), false)
  assert.equal(isValidRadius(maximumMiles + 0.001, 'miles'), false)
  assert.equal(isValidRadius(0.099, 'kilometers'), false)
})

test('sorting, category filters, and unit changes derive results from the same dataset', () => {
  const places = [
    { providerPlaceId: 'museum', categoryId: 'museum', coordinates: center, rating: { value: 4.5 }, providerOffers: [] },
    { providerPlaceId: 'park', categoryId: 'park', coordinates: { ...center, latitude: center.latitude + .1 }, providerOffers: [] },
  ]
  const before = structuredClone(places)
  const filters = { radius: 10, distanceUnit: 'miles', activitySearchText: '', minimumRating: null,
    maximumPriceLevel: null, maximumExactPriceUsdPerPerson: null, providerIds: [], includeUnknownPriceInformation: true,
    openOnDate: null, openFromTime: '', openUntilTime: '', sortBy: 'closest' }
  const ids = (patch = {}) => filterAndSortPlaces(places, center, { ...filters, ...patch }).map((item) => item.providerPlaceId).sort()
  for (const sortBy of ['closest', 'highest-rated', 'lowest-price-level', 'lowest-exact-price']) {
    assert.deepEqual(ids({ sortBy }), ['museum', 'park'])
  }
  assert.deepEqual(ids({ categoryIds: ['museum'] }), ['museum'])
  assert.deepEqual(ids({ categoryIds: [] }), ['museum', 'park'])
  assert.deepEqual(ids({ radius: 5 }), ['museum'])
  assert.equal(radiusToMeters(16.09344, 'kilometers'), milesToMeters(10))
  assert.ok(haversineMeters(center, places[1].coordinates) > milesToMeters(5))
  assert.deepEqual(ids({ radius: 16.09344, distanceUnit: 'kilometers' }), ids())
  assert.deepEqual(places, before)
})

test('the Provo demo hiking result is selectable by its displayed category', () => {
  const filters = { radius: 10, distanceUnit: 'miles', activitySearchText: '', categoryIds: ['hiking'],
    minimumRating: null, maximumPriceLevel: null, maximumExactPriceUsdPerPerson: null, providerIds: [],
    includeUnknownPriceInformation: true, openOnDate: null, openFromTime: '', openUntilTime: '', sortBy: 'closest' }
  const result = filterAndSortPlaces(DEMO_PLACES['Provo, Utah'], DEMO_LOCATIONS[0], filters)
  assert.deepEqual(result.map((place) => place.name), ['Provo River Parkway'])
  assert.equal(result[0].category, 'Hikes and trails')
})

test('the deadline covers a stalled response body and a later request can succeed', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => ({
    status: 200, json: () => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }),
  }))
  await assert.rejects(requestJson('https://fixture.invalid', {}, 'Activity search', 10, () => {}), /took too long/)
  t.mock.restoreAll()
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  assert.deepEqual(await requestJson('https://fixture.invalid', {}, 'Activity search', 100, () => {}), { ok: true })
})

test('geocoding cancellation reaches fetch and invalid coordinate ranges are discarded', async (t) => {
  const request = new AbortController()
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  }))
  const cancelled = geocodeLocation('Old location', request.signal)
  request.abort()
  await assert.rejects(cancelled, { name: 'AbortError' })
  t.mock.restoreAll()
  t.mock.method(globalThis, 'fetch', async () => Response.json({ features: [
    { geometry: { coordinates: [-111, 140] }, properties: { name: 'Invalid' } },
    { geometry: { coordinates: [-111, 40] }, properties: { name: 'Valid' } },
  ] }))
  assert.deepEqual((await geocodeLocation('Next location')).map((location) => location.label), ['Valid'])
})

test('Overpass requests coordinate-bearing output and skips unusable individual elements', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.match(url, /dresel\.systems\/api\/interpreter$/)
    assert.match(body.get('data'), /out body center/)
    assert.match(body.get('data'), /\[name\]/)
    return Response.json({ elements: [
      { id: 1, type: 'node' },
      { id: 2, type: 'node', lat: 52, lon: 21, tags: { name: 'Museum', tourism: 'museum' } },
      { id: 3, type: 'node', lat: 150, lon: 21, tags: { name: 'Invalid' } },
    ] })
  })
  const result = await searchOpenStreetMap({ center: { latitude: 52, longitude: 21 }, radiusMeters: 5000 })
  assert.deepEqual(result.places.map((place) => place.providerPlaceId), ['osm:node:2'])
})

test('an overloaded regional query can return clearly marked partial live results', async (t) => {
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    requests += 1
    if (requests === 1) return Response.json({ elements: [], remark: 'runtime error: query timed out' })
    assert.match(body.get('data'), /node\[tourism\]/)
    return Response.json({ elements: [
      { id: 1, type: 'node', lat: center.latitude, lon: center.longitude, tags: { name: 'Live museum', tourism: 'museum' } },
      { id: 2, type: 'node', lat: center.latitude + .1, lon: center.longitude, tags: { name: 'Outside fallback coverage' } },
    ] })
  })
  const data = await searchOpenStreetMap({ center, radiusMeters: milesToMeters(10) })
  assert.equal(requests, 2)
  assert.equal(data.coveragePartial, true)
  assert.equal(data.failedQueryCount, 1)
  assert.deepEqual(data.places.map((place) => place.name), ['Live museum'])
})

test('unknown ratings, prices and opening hours follow the validation rules', () => {
  const date = '2027-01-01'
  const quote = (originalAmount, priceStatus = 'exact') => ({
    originalAmount, priceStatus, providerName: 'Demo provider', originalCurrency: 'USD', ticketType: 'Adult', applicability: 'confirmed',
  })
  const base = { name: 'Fixture place', coordinates: center, categoryId: 'museum', providerOffers: [] }
  const places = [
    { ...base, providerPlaceId: 'unknown' },
    { ...base, providerPlaceId: 'starting', providerOffers: [quote(25, 'starting')], openingHoursStatusByDate: { [date]: 'variable' } },
    { ...base, providerPlaceId: 'above', priceLevel: 3, rating: { value: 4 }, providerOffers: [quote(45)] },
    { ...base, providerPlaceId: 'qualifies', priceLevel: 1, rating: { value: 5 }, providerOffers: [quote(39)],
      openingHoursByDate: { [date]: [{ opensAt: '09:00', closesAt: '18:00' }] } },
  ]
  const filters = { radius: 10, distanceUnit: 'miles', activitySearchText: '', minimumRating: null,
    maximumPriceLevel: null, maximumExactPriceUsdPerPerson: null, providerIds: [], includeUnknownPriceInformation: true,
    openOnDate: null, openFromTime: '', openUntilTime: '', sortBy: 'closest' }
  const ids = (patch = {}) => filterAndSortPlaces(places, center, { ...filters, ...patch }).map((place) => place.providerPlaceId)
  assert.equal(ids().length, 4)
  assert.deepEqual(ids({ minimumRating: 4 }), ['above', 'qualifies'])
  assert.deepEqual(ids({ maximumPriceLevel: 1 }), ['unknown', 'starting', 'qualifies'])
  assert.deepEqual(ids({ maximumPriceLevel: 1, includeUnknownPriceInformation: false }), ['qualifies'])
  assert.deepEqual(ids({ maximumExactPriceUsdPerPerson: 40 }), ['unknown', 'starting', 'qualifies'])
  assert.deepEqual(ids({ maximumExactPriceUsdPerPerson: 40, includeUnknownPriceInformation: false }), ['qualifies'])
  assert.deepEqual(ids({ includeUnknownPriceInformation: false }), ids())
  for (const sortBy of ['highest-rated', 'lowest-price-level', 'lowest-exact-price']) {
    assert.deepEqual(ids({ sortBy }), ['qualifies', 'above', 'unknown', 'starting'])
  }
  assert.deepEqual(ids({ openOnDate: date }), ['qualifies'])
})
