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
    assert.equal(params.get('filter'), 'circle:-111.891,40.7608,3219')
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
  await assert.rejects(searchGeoapify(request, undefined, ''), /free-tier key/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(searchGeoapify(request, undefined, 'controlled-fixture'), /rate limited or out of pilot credits/)
  assert.equal(fetch.mock.callCount(), 1)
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
})
