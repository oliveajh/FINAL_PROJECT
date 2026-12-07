import assert from 'node:assert/strict'
import test from 'node:test'
import { geocodeLocation, searchOpenStreetMap } from '../src/services/openstreetmap.ts'

test('Photon resolves typed location searches without an API key', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    type: 'FeatureCollection',
    features: [{ geometry: { coordinates: [-111.6585, 40.2338] }, properties: {
      name: 'Provo', state: 'Utah', country: 'United States', countrycode: 'us',
    } }],
  }), { status: 200 })
  try {
    assert.deepEqual(await geocodeLocation('Provo, Utah'), [{
      label: 'Provo, Utah, United States', latitude: 40.2338, longitude: -111.6585, countryCode: 'US',
    }])
  } finally { globalThis.fetch = originalFetch }
})

test('Overpass returns nearby named places and uses the regional no-key endpoint', async () => {
  const originalFetch = globalThis.fetch
  let requestedUrl = ''
  globalThis.fetch = async (input) => {
    requestedUrl = String(input)
    return new Response(JSON.stringify({ elements: [
      { type: 'node', id: 123, lat: 40.234, lon: -111.659, tags: { name: 'City Museum', tourism: 'museum' } },
      { type: 'node', id: 456, lat: 41, lon: -111, tags: { tourism: 'museum' } },
    ] }), { status: 200 })
  }
  try {
    const result = await searchOpenStreetMap({ center: { latitude: 40.2338, longitude: -111.6585 }, radiusMeters: 1000 })
    assert.match(requestedUrl, /ovp\.dresel\.systems\/api-na\/interpreter/)
    assert.equal(result.places.length, 1)
    assert.equal(result.places[0].name, 'City Museum')
    assert.equal(result.places[0].providerPlaceId, 'osm:node:123')
    assert.equal(result.coveragePartial, false)
  } finally { globalThis.fetch = originalFetch }
})

test('Overpass rejects live searches above 50 kilometers before requesting the provider', async () => {
  const originalFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = async () => {
    requests += 1
    return Response.json({ elements: [] })
  }
  try {
    await assert.rejects(searchOpenStreetMap({
      center: { latitude: 52, longitude: 21 },
      radiusMeters: 50_001,
    }), /valid location and search radius/)
    assert.equal(requests, 0)
  } finally { globalThis.fetch = originalFetch }
})

test('place search returns provider descriptions with each result', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ elements: [
    { type: 'node', id: 123, lat: 40.234, lon: -111.659,
      tags: { name: 'City Museum', tourism: 'museum', description: 'A local history museum.' } },
  ] })
  try {
    const result = await searchOpenStreetMap({
      center: { latitude: 40.2338, longitude: -111.6585 }, radiusMeters: 1000,
    })
    assert.equal(result.places[0].description, 'A local history museum.')
  } finally { globalThis.fetch = originalFetch }
})

test('place search does not treat an Overpass error response as an empty result', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ elements: [], remark: 'runtime error: timeout' })
  try {
    await assert.rejects(searchOpenStreetMap({
      center: { latitude: 40.2338, longitude: -111.6585 }, radiusMeters: 1000,
    }), /failed.*retry/i)
  } finally { globalThis.fetch = originalFetch }
})

test('place search gives a retryable timeout error when the provider stalls', async () => {
  const originalFetch = globalThis.fetch
  const originalSetTimeout = globalThis.setTimeout
  globalThis.setTimeout = (callback) => {
    queueMicrotask(callback)
    return 1
  }
  globalThis.fetch = async (_input, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
  })
  try {
    await assert.rejects(searchOpenStreetMap({
      center: { latitude: 40.2338, longitude: -111.6585 }, radiusMeters: 1000,
    }), /took too long.*retry/i)
  } finally {
    globalThis.fetch = originalFetch
    globalThis.setTimeout = originalSetTimeout
  }
})

test('activity text matches OSM category tags as well as names', async () => {
  const originalFetch = globalThis.fetch
  let query = ''
  globalThis.fetch = async (_input, init) => {
    query = new URLSearchParams(init.body).get('data')
    return new Response(JSON.stringify({ elements: [] }), { status: 200 })
  }
  try {
    await searchOpenStreetMap({ center: { latitude: 40.3, longitude: -110 }, radiusMeters: 1000, activityQuery: 'museum' })
    assert.match(query, /\[name~/)
    assert.match(query, /\[tourism~/)
    assert.match(query, /\[leisure~/)
  } finally { globalThis.fetch = originalFetch }
})

test('Overpass exposes explicitly tagged hiking routes without classifying generic paths as hikes', async () => {
  const originalFetch = globalThis.fetch
  let query = ''
  globalThis.fetch = async (_input, init) => {
    query = new URLSearchParams(init.body).get('data')
    return Response.json({ elements: [
      { type: 'relation', id: 22, center: { lat: 40.3, lon: -110 }, tags: { name: 'Named Hiking Route', route: 'hiking' } },
      { type: 'way', id: 23, center: { lat: 40.301, lon: -110 }, tags: { name: 'Generic Path', highway: 'path' } },
    ] })
  }
  try {
    const result = await searchOpenStreetMap({
      center: { latitude: 40.3, longitude: -110 }, radiusMeters: 1000,
    })
    assert.match(query, /\[route="hiking"\]\[name\]/)
    assert.equal(result.places[0].categoryId, 'hiking')
    assert.equal(result.places[0].category, 'Hikes and trails')
    assert.notEqual(result.places[1].categoryId, 'hiking')
  } finally { globalThis.fetch = originalFetch }
})
