import assert from 'node:assert/strict'
import test from 'node:test'
import { newPlan } from '../src/domain/planning.ts'
import { GoogleCalendarProvider } from '../src/services/google-calendar.ts'

function makePlan() {
  const plan = newPlan('Calendar test')
  plan.scheduledActivities = [{
    id: 'a347e89c-6511-402f-a32c-79f89167cd16',
    date: '2026-12-05',
    startTime: '10:00',
    durationMinutes: 60,
    timeZone: 'America/Los_Angeles',
    name: 'Museum visit',
    location: '100 Main Street',
    coordinates: { latitude: 40.2, longitude: -111.6 },
    setting: 'indoor',
    selectedOfferSnapshots: [],
    ticketCounts: { adult: 1 },
  }]
  return plan
}

function installCalendarAuth() {
  globalThis.window = {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: ({ callback }) => ({
            requestAccessToken: () => callback({ access_token: 'test-token' }),
          }),
        },
      },
    },
  }
}

test('calendar sync reconciles a lost create response with a deterministic event ID', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  const plan = makePlan()
  const activity = plan.scheduledActivities[0]
  const calls = []
  let firstPost = true
  installCalendarAuth()
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input)
    const method = init.method ?? 'GET'
    calls.push({ url, method, body: init.body ? JSON.parse(init.body) : undefined })
    if (method === 'POST' && firstPost) {
      firstPost = false
      throw new Error('Connection lost after event creation')
    }
    if (method === 'POST') return new Response(null, { status: 409 })
    if (method === 'GET') {
      return Response.json({
        id: calls[1].body.id,
        extendedProperties: { private: { nearMePlanId: plan.id, nearMeActivityId: activity.id } },
      })
    }
    if (method === 'PUT') return Response.json({ id: calls[1].body.id })
    throw new Error(`Unexpected Calendar request: ${method} ${url}`)
  }
  try {
    const provider = new GoogleCalendarProvider('test-client')
    await assert.rejects(provider.syncPlan(plan), /Connection lost/)
    const result = await provider.syncPlan(plan)
    assert.equal(result.createdEventCount, 1)
    assert.equal(result.updatedEventCount, 0)
    assert.equal(calls[0].body.id, calls[1].body.id)
    assert.match(calls[0].body.id, /^nearme[0-9a-f]+$/)
    assert.equal(result.eventIds[activity.id], calls[0].body.id)
    assert.deepEqual(calls.map((call) => call.method), ['POST', 'POST', 'GET', 'PUT'])
  } finally {
    globalThis.fetch = originalFetch
    globalThis.window = originalWindow
  }
})

test('calendar sync refuses to adopt a conflicting deterministic event ID', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  const plan = makePlan()
  installCalendarAuth()
  globalThis.fetch = async (_input, init = {}) => {
    if (init.method === 'POST') return new Response(null, { status: 409 })
    return Response.json({
      id: 'existing-event',
      extendedProperties: { private: { nearMePlanId: 'another-plan', nearMeActivityId: 'another-activity' } },
    })
  }
  try {
    await assert.rejects(new GoogleCalendarProvider('test-client').syncPlan(plan), /event ID conflict/i)
  } finally {
    globalThis.fetch = originalFetch
    globalThis.window = originalWindow
  }
})

test('calendar deletion treats an already-absent event as complete', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = globalThis.window
  installCalendarAuth()
  globalThis.fetch = async () => new Response(null, { status: 404 })
  try {
    await new GoogleCalendarProvider('test-client').deleteEvent('already-deleted')
  } finally {
    globalThis.fetch = originalFetch
    globalThis.window = originalWindow
  }
})
