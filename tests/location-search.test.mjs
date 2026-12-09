import assert from 'node:assert/strict'
import { test } from 'node:test'
import { geocodeLocation } from '../src/services/location-search.ts'

const city = { label: 'Provo, Utah, United States', latitude: 40.23, longitude: -111.66, countryCode: 'US' }

test('configured Geoapify handles location lookup and drops invalid matches', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    const request = new URL(url)
    assert.equal(request.pathname, '/v1/geocode/search')
    assert.equal(request.searchParams.get('text'), 'Provo')
    return Response.json({ features: [
      { properties: { formatted: city.label, lat: city.latitude, lon: city.longitude, country_code: 'us' } },
      { properties: { formatted: 'Invalid', lat: 100, lon: city.longitude } },
    ] })
  })
  assert.deepEqual(await geocodeLocation('Provo', undefined, 'fixture'), [city])
  assert.equal(fetch.mock.callCount(), 1)
})

test('an unauthorized Geoapify key falls back to city search without waiting for Photon', async (t) => {
  const hosts = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { hostname } = new URL(url)
    hosts.push(hostname)
    if (hostname === 'api.geoapify.com') return new Response('', { status: 401 })
    if (hostname === 'photon.komoot.io') return new Response('', { status: 503 })
    return Response.json({ results: [{
      name: 'Provo', admin1: 'Utah', country: 'United States',
      latitude: city.latitude, longitude: city.longitude, country_code: 'US',
    }] })
  })
  assert.deepEqual(await geocodeLocation('Provo', undefined, 'fixture'), [city])
  assert.deepEqual(hosts, ['api.geoapify.com', 'geocoding-api.open-meteo.com'])
})

test('cancelling a configured lookup prevents fallbacks', async (t) => {
  const controller = new AbortController()
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    controller.abort()
    return new Response('', { status: 503 })
  })
  await assert.rejects(geocodeLocation('Provo', controller.signal, 'fixture'), { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 1)
})

test('a Geoapify outage still allows Photon to resolve a street address', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).hostname === 'api.geoapify.com') return new Response('', { status: 503 })
    return Response.json({ features: [{
      geometry: { coordinates: [city.longitude, city.latitude] },
      properties: { street: 'University Avenue', housenumber: '100', city: 'Provo', countrycode: 'US' },
    }] })
  })
  assert.deepEqual(await geocodeLocation('100 University Avenue', undefined, 'fixture'), [
    { ...city, label: 'University Avenue, 100, Provo' },
  ])
  assert.equal(fetch.mock.callCount(), 2)
})

test('keeps a verified empty result if the backup providers cannot help', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).hostname === 'api.geoapify.com') return Response.json({ features: [] })
    return new Response('', { status: 503 })
  })
  assert.deepEqual(await geocodeLocation('Unknown location', undefined, 'fixture'), [])
})

test('Photon still handles city lookups when Geoapify and Open-Meteo fail', async (t) => {
  const hosts = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { hostname } = new URL(url)
    hosts.push(hostname)
    if (hostname !== 'photon.komoot.io') return new Response('', { status: 503 })
    return Response.json({ features: [{
      geometry: { coordinates: [city.longitude, city.latitude] },
      properties: { name: city.label, countrycode: 'US' },
    }] })
  })
  assert.deepEqual(await geocodeLocation('Provo', undefined, 'fixture'), [city])
  assert.deepEqual(hosts, ['api.geoapify.com', 'geocoding-api.open-meteo.com', 'photon.komoot.io'])
})
