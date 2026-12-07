import assert from 'node:assert/strict'
import test from 'node:test'
import { searchGeoapify } from '../src/services/geoapify.ts'
import { pilotCategoryForGeo, pilotCategoryForOsm } from '../src/domain/pilot-categories.ts'

const center = { latitude: 40.7608, longitude: -111.891 }
const request = { center, radiusMeters: 3218.688, limit: 3 }
const sample = {
  place_id: 'fixture', name: 'Fixture museum', lat: center.latitude, lon: center.longitude,
  categories: ['entertainment', 'entertainment.museum'],
  formatted: '1 Museum Street', street: 'Museum Street', housenumber: '1',
  datasource: { raw: { opening_hours: 'Mo-Fr 09:00-17:00', description: 'Source text',
    website: 'https://example.org/', wikidata: 'Q123' } },
}

test('Geoapify requests the six pilot groups and carries source fields without creating estimates', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('filter'), 'circle:-111.891,40.7608,3218.688')
    assert.equal(params.get('limit'), '3')
    for (const key of ['entertainment.museum', 'leisure.park', 'tourism.attraction',
      'catering.restaurant', 'tourism.sights', 'natural']) assert.ok(params.get('categories').includes(key))
    return Response.json({ type: 'FeatureCollection', features: [{ properties: sample },
      { properties: sample }, { properties: { ...sample, place_id: 'far', lat: 42 } }] })
  })
  const result = await searchGeoapify(request, undefined, 'controlled-fixture')
  assert.equal(result.effectiveRadiusMeters, request.radiusMeters)
  assert.equal(result.coveragePartial, true)
  assert.equal(result.duplicateCount, 1)
  assert.equal(result.requestedCredits, 1)
  const [place] = result.places
  assert.equal(result.places.length, 1)
  assert.equal(place.categoryId, 'museum')
  assert.equal(place.streetAddress, true)
  assert.equal(place.description, 'Source text')
  assert.equal(place.website, 'https://example.org/')
  assert.equal(place.wikidataId, 'Q123')
  assert.equal(place.openingHoursText, 'Mo-Fr 09:00-17:00')
  assert.equal(place.openingHoursByDate, undefined)
  assert.equal(place.rating, undefined)
  assert.equal(place.priceLevel, undefined)
  assert.deepEqual(place.providerOffers, [])
})

test('missing key and provider failures are explicit and no sample data is substituted', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }))
  await assert.rejects(searchGeoapify(request, undefined, ''), /configured browser key/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(searchGeoapify(request, undefined, 'controlled-fixture'), /usage limit/)
  assert.equal(fetch.mock.callCount(), 1)
})

test('Geoapify rejects live searches above 50 kilometers before requesting the provider', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ type: 'FeatureCollection', features: [] }))
  await assert.rejects(
    searchGeoapify({ ...request, radiusMeters: 50_001 }, undefined, 'controlled-fixture'),
    /valid location and radius/,
  )
  assert.equal(fetch.mock.callCount(), 0)
})

test('provider taxonomy crosswalk keeps operational categories separate', () => {
  for (const [tags, geo, expected] of [
    [{ historic: 'monument' }, 'tourism.sights.memorial.monument', 'landmark'],
    [{ leisure: 'park' }, 'leisure.park.garden', 'park'],
    [{ tourism: 'viewpoint' }, 'tourism.attraction.viewpoint', 'attraction'],
    [{ natural: 'peak' }, 'natural.mountain.peak', 'outdoor'],
    [{ amenity: 'restaurant' }, 'catering.restaurant', 'restaurant'],
  ]) {
    assert.equal(pilotCategoryForOsm(tags)?.id, expected)
    assert.equal(pilotCategoryForGeo([geo])?.id, expected)
  }
  assert.equal(pilotCategoryForOsm({ route: 'hiking' })?.id, 'hiking')
  assert.equal(pilotCategoryForOsm({ highway: 'path' })?.id, undefined)
  assert.equal(pilotCategoryForGeo(['natural.mountain'], { route: 'hiking' })?.id, 'hiking')
  assert.equal(pilotCategoryForGeo(['natural.mountain'])?.id, 'outdoor')
})

test('a capped center triggers four outer samples in the same circle and deduplicates IDs', async (t) => {
  const queries = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const params = new URL(url).searchParams
    const bias = params.get('bias')
    queries.push(bias)
    assert.equal(params.get('limit'), '20')
    assert.equal(params.get('filter'), 'circle:-111.891,40.7608,3218.688')
    if (queries.length === 2) return new Response(null, { status: 503 })
    const properties = queries.length === 1
      ? Array.from({ length: 20 }, (_, i) => ({ ...sample, place_id: String(i) }))
      : [ { ...sample, place_id: '0' }, { ...sample, place_id: bias, lat: center.latitude + .02 } ]
    return Response.json({ type: 'FeatureCollection', features: properties.map((row) => ({ properties: row })) })
  })
  const result = await searchGeoapify({ ...request, distribute: true }, undefined, 'controlled-fixture')
  assert.equal(new Set(queries).size, 5)
  assert.equal(result.places.length, 23)
  assert.equal(result.duplicateCount, 3)
  assert.equal(result.failedQueryCount, 1)
  assert.equal(result.resultLimitReached, true)
  assert.equal(result.requestedCredits, 4)
  assert.equal(result.requestCount, 5)
})

test('an uncapped center uses one request including for an empty result', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ type: 'FeatureCollection', features: [] }))
  const result = await searchGeoapify({ ...request, distribute: true }, undefined, 'controlled-fixture')
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(result.resultLimitReached, false)
  assert.equal(result.coveragePartial, false)
})

test('radius boundary survives rounding and outside or invalid coordinates are excluded', async (t) => {
  const origin = { latitude: 0, longitude: 0 }
  const radiusMeters = 16093.44
  const latitudeAt = (meters) => meters / 6_371_008.8 * 180 / Math.PI
  t.mock.method(globalThis, 'fetch', async () => Response.json({ type: 'FeatureCollection', features: [
    { properties: { ...sample, place_id: 'inside', lat: latitudeAt(radiusMeters - 0.01), lon: 0 } },
    { properties: { ...sample, place_id: 'boundary', lat: latitudeAt(radiusMeters), lon: 0 } },
    { properties: { ...sample, place_id: 'outside', lat: latitudeAt(radiusMeters + 0.01), lon: 0 } },
    { properties: { ...sample, place_id: 'invalid', lat: 91, lon: 0 } },
  ] }))
  const result = await searchGeoapify({ center: origin, radiusMeters }, undefined, 'controlled-fixture')
  assert.deepEqual(result.places.map((place) => place.providerPlaceId), ['geoapify:inside', 'geoapify:boundary'])
})
