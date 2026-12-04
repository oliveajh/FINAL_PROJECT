import test from 'node:test'
import assert from 'node:assert/strict'
import { activityDraft, budgetStatus, localOccurrences, newPlan, openingStatus, totals } from '../src/domain/planning.ts'
import { filterAndSortPlaces } from '../src/domain/explore.ts'
import { createInitialAppState, loadAppState } from '../src/storage/app-state.ts'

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
