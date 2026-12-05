import test from 'node:test'
import assert from 'node:assert/strict'
import { activityDraft, budgetStatus, localOccurrences, newPlan, openingStatus, totals } from '../src/domain/planning.ts'
import { filterAndSortPlaces } from '../src/domain/explore.ts'
import {
  APP_STATE_STORAGE_KEY,
  createInitialAppState,
  loadAppState,
  saveAppState,
} from '../src/storage/app-state.ts'
import { createAppBackup, readAppBackup } from '../src/storage/app-backup.ts'

const date = '2026-12-04'
const adult = { id: 'adult', providerName: 'Fixture', providerActivityId: 'activity', providerOfferId: 'adult',
  ticketType: 'Adult', pricePerPerson: 50, originalAmount: 50, originalCurrency: 'USD', priceStatus: 'exact',
  applicability: 'confirmed', applicableDate: date, taxesAndFees: 'included', quotedAt: date }
const coordinates = { latitude: 40, longitude: -111 }
const filters = { radius: 10, distanceUnit: 'miles', activitySearchText: '', minimumRating: null, maximumPriceLevel: null,
  maximumExactPriceUsdPerPerson: 40, providerIds: [], includeUnknownPriceInformation: false, openOnDate: date,
  openFromTime: '', openUntilTime: '', sortBy: 'closest' }
const search = (offers, overrides = {}) => filterAndSortPlaces([{ coordinates, providerOffers: offers,
  openingHoursByDate: { [date]: [{ opensAt: '09:00', closesAt: '18:00' }] } }], coordinates, { ...filters, ...overrides })

test('converted subtotals retain their precision through the budget decision', () => {
  const plan = { ...newPlan('Test'), tripBudgetUsd: .06 }
  const quote = { ...adult, originalAmount: .01, originalCurrency: 'EUR', usdConversion: { rate: 1.4 } }
  plan.scheduledActivities = Array.from({ length: 5 }, () => ({
    ...activityDraft(plan, date), selectedOfferSnapshots: [quote],
  }))
  assert.equal(totals(plan.scheduledActivities).usd, .07)
  assert.equal(budgetStatus(plan).state, 'over-budget')
  assert.equal(budgetStatus(plan).over, .01)
})

test('adult price cap rejects child, stale, unconfirmed, and unusable quotes', () => {
  assert.equal(search([adult, { ...adult, ticketType: 'Child', originalAmount: 15 }]).length, 0)
  for (const offer of [
    { ...adult, originalAmount: 15, applicableDate: '2026-12-05' },
    { ...adult, originalAmount: 15, applicability: 'unknown' },
    { ...adult, originalAmount: 15, originalCurrency: 'EUR', usdConversion: { amount: 15, rate: 0 } },
    { ...adult, originalAmount: -1 },
  ]) {
    assert.equal(search([offer]).length, 0)
    assert.equal(search([offer], { includeUnknownPriceInformation: true }).length, 1)
  }
  assert.equal(search([{ ...adult, originalAmount: 40 }]).length, 1)
})

test('new plans keep their Trip preferences independent', () => {
  const planA = newPlan('Plan A')
  const planB = newPlan('Plan B')
  planA.tripPreferences.selectedDays.push(date)
  planA.tripPreferences.travelMode = 'walking'

  assert.deepEqual(planB.tripPreferences, { selectedDays: [], travelMode: 'driving' })
})

test('invalid nested live and Demo plans are rejected without rewriting storage', () => {
  const valid = createInitialAppState()
  for (const patch of [{ plans: [{}] }, { plans: [{ ...newPlan('Broken'), scheduledActivities: [{}] }] },
    { demoPlanning: { plans: null, selectedPlanId: null, selectedCalendarDate: null } }]) {
    const payload = JSON.stringify({ ...valid, ...patch })
    globalThis.window = { localStorage: { getItem: () => payload, setItem: () => assert.fail('Storage was modified') } }
    assert.equal(loadAppState().status, 'error')
    assert.equal(window.localStorage.getItem(), payload)
  }
  const plan = newPlan('Valid')
  globalThis.window = { localStorage: { getItem: () => JSON.stringify({ ...valid, plans: [plan] }) } }
  assert.equal(loadAppState().status, 'ready')
})

test('version-one data migrates to version three with US customary and plan Trip defaults', () => {
  const legacyState = createInitialAppState()
  const plan = newPlan('Legacy plan')
  delete plan.tripPreferences
  legacyState.plans = [plan]
  legacyState.selectedPlanId = plan.id
  legacyState.selectedTripDays = ['2026-12-05']
  legacyState.selectedTravelMode = 'walking'
  delete legacyState.measurementSystem
  legacyState.schemaVersion = 1
  const storage = new Map([[APP_STATE_STORAGE_KEY, JSON.stringify(legacyState)]])
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  }

  const result = loadAppState()
  assert.equal(result.status, 'ready')
  assert.equal(result.state.measurementSystem, 'us')
  assert.equal(result.state.schemaVersion, 3)
  assert.deepEqual(result.state.plans[0].tripPreferences, {
    selectedDays: ['2026-12-05'],
    travelMode: 'walking',
  })
  assert.equal('selectedTripDays' in result.state, false)
  assert.equal(JSON.parse(storage.get(APP_STATE_STORAGE_KEY)).schemaVersion, 3)
})

test('version-two global Trip settings migrate only to the active plan', () => {
  const legacyState = createInitialAppState()
  const planA = newPlan('Plan A')
  const planB = newPlan('Plan B')
  delete planA.tripPreferences
  delete planB.tripPreferences
  legacyState.schemaVersion = 2
  legacyState.plans = [planA, planB]
  legacyState.selectedPlanId = planB.id
  legacyState.selectedTripDays = ['2026-12-06']
  legacyState.selectedTravelMode = 'bicycling'
  delete legacyState.calendarTombstones
  const storage = new Map([[APP_STATE_STORAGE_KEY, JSON.stringify(legacyState)]])
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  }

  const result = loadAppState()
  assert.equal(result.status, 'ready')
  assert.deepEqual(result.state.plans[0].tripPreferences, { selectedDays: [], travelMode: 'driving' })
  assert.deepEqual(result.state.plans[1].tripPreferences, {
    selectedDays: ['2026-12-06'],
    travelMode: 'bicycling',
  })
  assert.deepEqual(result.state.calendarTombstones, [])
  assert.equal(JSON.parse(storage.get(APP_STATE_STORAGE_KEY)).schemaVersion, 3)
  assert.equal('selectedTravelMode' in JSON.parse(storage.get(APP_STATE_STORAGE_KEY)), false)
})

test('Calendar tombstones accept only decision and retry states', () => {
  const originalWindow = globalThis.window
  const state = createInitialAppState()
  const tombstone = {
    id: 'deleted-plan:activity',
    planName: 'Deleted plan',
    activityName: 'Museum visit',
    eventId: 'calendar-event-id',
    syncStatus: 'decision-required',
  }
  try {
    globalThis.window = { localStorage: { getItem: () => JSON.stringify({
      ...state,
      calendarTombstones: [tombstone],
    }) } }
    const valid = loadAppState()
    assert.equal(valid.status, 'ready')
    assert.deepEqual(valid.state.calendarTombstones, [tombstone])

    globalThis.window = { localStorage: { getItem: () => JSON.stringify({
      ...state,
      calendarTombstones: [{ ...tombstone, syncStatus: 'current' }],
    }) } }
    assert.equal(loadAppState().status, 'error')
  } finally {
    globalThis.window = originalWindow
  }
})

test('failed migration preserves the original and malformed or future data is not rewritten', () => {
  const legacyState = createInitialAppState()
  delete legacyState.measurementSystem
  legacyState.schemaVersion = 1
  const legacy = JSON.stringify(legacyState)
  const storage = new Map([[APP_STATE_STORAGE_KEY, legacy]])
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: () => { throw new DOMException('Storage full', 'QuotaExceededError') },
    },
  }
  assert.equal(loadAppState().kind, 'migration')
  assert.equal(storage.get(APP_STATE_STORAGE_KEY), legacy)

  for (const savedValue of [
    '{invalid json',
    JSON.stringify({ ...createInitialAppState(), schemaVersion: 4 }),
  ]) {
    let writes = 0
    globalThis.window = {
      localStorage: {
        getItem: () => savedValue,
        setItem: () => { writes += 1 },
      },
    }
    assert.equal(loadAppState().status, 'error')
    assert.equal(writes, 0)
  }
})

test('failed saves report storage errors without overwriting existing data', () => {
  const original = JSON.stringify(createInitialAppState())
  globalThis.window = {
    localStorage: {
      getItem: () => original,
      setItem: () => { throw new DOMException('Storage full', 'QuotaExceededError') },
    },
  }
  const result = saveAppState(createInitialAppState())
  assert.equal(result.success, false)
  assert.match(result.message, /could not save/i)
  assert.equal(window.localStorage.getItem(APP_STATE_STORAGE_KEY), original)
})

test('backup round-trip excludes credential fields and invalid data cannot be saved', () => {
  const state = {
    ...createInitialAppState(),
    accessToken: 'oauth-test-token',
    provider: { apiKey: 'provider-test-secret' },
  }
  const backup = createAppBackup(state, '2026-12-04T12:00:00.000Z')
  assert.equal(backup.includes('oauth-test-token'), false)
  assert.equal(backup.includes('provider-test-secret'), false)
  assert.equal(readAppBackup(backup).status, 'ready')

  const invalidBackup = JSON.stringify({
    format: 'near-me-app-backup',
    backupVersion: 1,
    exportedAt: '2026-12-04T12:00:00.000Z',
    appState: { ...createInitialAppState(), selectedTab: 'Unknown' },
  })
  const storage = new Map([[APP_STATE_STORAGE_KEY, JSON.stringify(createInitialAppState())]])
  const original = storage.get(APP_STATE_STORAGE_KEY)
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  }
  assert.equal(readAppBackup(invalidBackup).status, 'error')
  assert.equal(saveAppState({ ...createInitialAppState(), selectedTab: 'Unknown' }).success, false)
  assert.equal(storage.get(APP_STATE_STORAGE_KEY), original)
})

test('IANA-only resolution and continuous overnight hours', () => {
  assert.deepEqual(localOccurrences(date, '12:00', '+01:00'), [])
  const activity = { ...activityDraft(newPlan('Night'), date), timeZone: 'America/New_York', startTime: '23:30',
    durationMinutes: 120, openingHoursByDate: { [date]: [{ opensAt: '22:00', closesAt: '24:00' }],
      '2026-12-05': [{ opensAt: '00:00', closesAt: '02:00' }] } }
  assert.equal(openingStatus(activity), 'Open')
  assert.equal(openingStatus({ ...activity, openingHoursByDate: { [date]: activity.openingHoursByDate[date] } }), 'Hours unknown')
})

test('quote replacement uses supplier product identity and refuses ambiguous or withdrawn matches', async () => {
  const { replacementQuote } = await import('../src/domain/quotes.ts')
  const next = { ...adult, id: 'new-response-id' }
  assert.equal(replacementQuote(adult, [next]), next)
  assert.equal(replacementQuote(adult, [{ ...next, priceStatus: 'unavailable' }]), undefined)
  assert.equal(replacementQuote(adult, [next, { ...next, id: 'duplicate-product' }]), undefined)
})

test('weather cache retains separate locations and marks stale data after a failed refresh', async () => {
  const { loadWeatherForecast } = await import('../src/services/open-meteo.ts')
  const cache = new Map()
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const previousNow = Date.now
  let now = Date.parse('2026-12-04T10:00Z')
  let online = true
  try {
    globalThis.window = { localStorage: { getItem: (key) => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) } }
    Date.now = () => now
    globalThis.fetch = async (url) => {
      if (!online) throw Error('Controlled offline fixture')
      const latitude = Number(new URL(url).searchParams.get('latitude'))
      return Response.json({ daily: { time: [date], precipitation_probability_max: [latitude] } })
    }
    const second = { ...coordinates, latitude: coordinates.latitude + 1 }
    assert.equal((await loadWeatherForecast(coordinates, date, date)).freshness, 'fresh')
    await loadWeatherForecast(second, date, date)
    online = false
    assert.equal((await loadWeatherForecast(coordinates, date, date)).freshness, 'cached')
    assert.equal((await loadWeatherForecast(second, date, date)).forecast.daily[0].precipitationProbabilityPct, second.latitude)
    now += 7 * 60 * 60 * 1000
    assert.equal((await loadWeatherForecast(coordinates, date, date)).freshness, 'stale')
    await assert.rejects(loadWeatherForecast({ ...second, latitude: 50 }, date, date))
  } finally {
    globalThis.window = previousWindow
    globalThis.fetch = previousFetch
    Date.now = previousNow
  }
})

test('calendar arithmetic stays within supported four-digit date keys', async () => {
  const { shiftDate } = await import('../src/domain/planning.ts')
  assert.equal(shiftDate('9999-12-31', 1), '9999-12-31')
  assert.equal(shiftDate('0001-01-01', -1), '0001-01-01')
})

test('age-sensitive quotes require an eligible age for every traveler of that ticket type', async () => {
  const { applicable } = await import('../src/domain/planning.ts')
  const activity = { ...activityDraft(newPlan('Family'), date), ticketCounts: { child: 2 },
    ticketAges: { child: [8, 12] } }
  const offer = { ...adult, ticketType: 'Child', ageRequired: true, minimumAge: 5, maximumAge: 12,
    applicableTravelerAges: { child: [12, 8] } }
  assert.equal(applicable(offer, activity), true)
  assert.equal(applicable(offer, { ...activity, ticketAges: { child: [8] } }), false)
  assert.equal(applicable({ ...offer, maximumAge: 11 }, activity), false)
})

test('supplier response validation rejects malformed money, rates, and applicability fields', async () => {
  const { validOffer } = await import('../src/domain/validation.ts')
  assert.equal(validOffer(adult), true)
  for (const patch of [{ originalAmount: '50' }, { originalCurrency: 'invalid currency' },
    { applicableDate: 'tomorrow' }, { applicableTravelerAges: { child: [8, '12'] } },
    { usdConversion: { amount: 55, rate: 0, source: 'Fixture', rateTimestamp: date } }]) {
    assert.equal(validOffer({ ...adult, ...patch }), false)
  }
})

test('a 24-hour activity can span three local dates on the spring DST transition', () => {
  const activity = { ...activityDraft(newPlan('Long overnight'), '2026-03-07'),
    timeZone: 'America/New_York', startTime: '23:30', durationMinutes: 1440,
    regularOpeningHours: Object.fromEntries([0, 1, 6].map((day) => [day, [{ opensAt: '00:00', closesAt: '24:00' }]])) }
  assert.equal(openingStatus(activity), 'Open')
})
