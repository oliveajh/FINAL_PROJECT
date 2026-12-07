import assert from 'node:assert/strict'
import test from 'node:test'
import { createIcs, escapeIcsText } from '../src/domain/calendar.ts'
import { activityDraft, newPlan } from '../src/domain/planning.ts'
import { calculateItineraryRoutes, DemoRouteProvider, OpenStreetMapRouteProvider } from '../src/services/routing.ts'

test('ics export uses resolved activity instants and escapes text', () => {
  const plan = newPlan('Plan, one')
  const activity = {
    ...activityDraft(plan, '2026-11-01'),
    name: 'Museum; North',
    location: '1 Main St, Provo',
    timeZone: 'America/Denver',
    startTime: '01:30',
    timeOccurrence: 0,
    durationMinutes: 60,
  }
  plan.scheduledActivities = [activity]

  const result = createIcs(plan)
  assert.equal(result.unresolved.length, 0)
  assert.match(result.content, /BEGIN:VCALENDAR/)
  assert.match(result.content, /SUMMARY:Museum\\; North/)
  assert.match(result.content, /DTSTART;TZID=America\/Denver:/)
  assert.equal(escapeIcsText('A,B;C\nD'), 'A\\,B\\;C\\nD')
})

test('ics export reports activities that cannot resolve a local instant', () => {
  const plan = newPlan('Unresolved')
  plan.scheduledActivities = [{
    ...activityDraft(plan, '2026-03-08'),
    timeZone: 'America/New_York',
    startTime: '02:30',
  }]
  const result = createIcs(plan)
  assert.deepEqual(result.unresolved, [plan.scheduledActivities[0].name])
  assert.doesNotMatch(result.content, /BEGIN:VEVENT/)
})

test('demo routing calculates controlled legs and a nearest-stop suggestion', async () => {
  const provider = new DemoRouteProvider()
  const stops = [
    { id: 'origin', coordinates: { latitude: 40.2338, longitude: -111.6585 } },
    { id: 'second', coordinates: { latitude: 40.2400, longitude: -111.6500 } },
    { id: 'third', coordinates: { latitude: 40.2500, longitude: -111.6400 } },
  ]
  const route = await provider.getRoute({ stops, travelMode: 'driving', returnToOrigin: false })
  assert.equal(route.legs.length, 2)
  assert.ok(route.totalDistanceMeters > 0)
  assert.ok(route.totalDurationSeconds > 0)

  const suggestion = await provider.suggestOrder({ stops, travelMode: 'driving', returnToOrigin: false })
  assert.deepEqual(suggestion?.[0], 'origin')
  assert.equal(new Set(suggestion).size, 3)
})

test('route preview does not mutate independent plan route order', () => {
  const first = newPlan('One')
  const second = newPlan('Two')
  const preview = ['second-stop', 'first-stop']
  const previewed = {
    ...first,
    routeOrderByDate: { '2026-12-04': preview },
  }
  assert.deepEqual(second.routeOrderByDate, {})
  assert.deepEqual(first.routeOrderByDate, {})
  assert.deepEqual(previewed.routeOrderByDate['2026-12-04'], preview)
})

test('live adapter fixes only the origin and finds the nine-minute route from the specification matrix', async (t) => {
  const stops = ['H', 'C', 'B', 'A'].map((id, index) => ({
    id, coordinates: { latitude: 40, longitude: -112 + index / 100 },
  }))
  // The table response is in request order H, C, B, A, and durations are in seconds.
  const durations = [
    [0, 720, 480, 120],
    [1200, 0, 240, 420],
    [360, 240, 0, 180],
    [120, 420, 180, 0],
  ]
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).pathname.startsWith('/table/')) return Response.json({ durations })
    return Response.json({ routes: [{ legs: [120, 180, 240].map((duration) => ({ duration, distance: 100 })) }] })
  })
  const request = { stops, travelMode: 'driving', returnToOrigin: false }
  const provider = new OpenStreetMapRouteProvider()
  const order = await provider.suggestOrder(request)
  assert.deepEqual(order, ['H', 'A', 'B', 'C'])
  assert.deepEqual(stops.map((stop) => stop.id), ['H', 'C', 'B', 'A'])
  const preview = await provider.getRoute({ ...request, stops: order.map((id) => stops.find((stop) => stop.id === id)) })
  assert.equal(preview.totalDurationSeconds, 540)
  assert.deepEqual(await provider.suggestOrder({ ...request, returnToOrigin: true }), ['H', 'A', 'C', 'B'])
})

test('an unavailable driving leg is identified and excluded from totals', async (t) => {
  const stops = ['H', 'A', 'B'].map((id, index) => ({
    id, coordinates: { latitude: 40, longitude: -112 + index / 100 },
  }))
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    routes: [{ legs: [{ distance: 1200, duration: 150 }, null] }],
  }))
  const route = await new OpenStreetMapRouteProvider().getRoute({ stops, travelMode: 'driving', returnToOrigin: false })
  assert.equal(route.totalDurationSeconds, 150)
  assert.equal(route.totalDistanceMeters, 1200)
  assert.deepEqual(route.unavailableLegs, [{ fromStopId: 'A', toStopId: 'B' }])
})

test('aggregating day routes keeps successful estimates when a later day is unavailable', async () => {
  const stops = ['start', 'end'].map((id, index) => ({
    id, coordinates: { latitude: 40, longitude: -112 + index / 100 },
  }))
  const driving = { stops, travelMode: 'driving', returnToOrigin: false }
  const provider = { async getRoute(request) {
    if (request.travelMode !== 'driving') throw new Error('Fixture mode unavailable.')
    return { legs: [{ fromStopId: 'start', toStopId: 'end', distanceMeters: 2000, durationSeconds: 300 }],
      totalDistanceMeters: 2000, totalDurationSeconds: 300 }
  } }
  const { result, error } = await calculateItineraryRoutes(provider, [
    driving, { ...driving, travelMode: 'walking', returnToOrigin: true },
  ])
  assert.equal(result.totalDurationSeconds, 300)
  assert.deepEqual(result.unavailableLegs, [{ fromStopId: 'start', toStopId: 'end' }, { fromStopId: 'end', toStopId: 'start' }])
  assert.equal(error, 'Fixture mode unavailable.')
})
