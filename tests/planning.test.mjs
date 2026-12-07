import assert from 'node:assert/strict'
import test from 'node:test'
import { activityCost, activityDraft, activityEnd, budgetStatus, dateKey, localOccurrences, newPlan, openingStatus, planWeather, totals, weatherFit } from '../src/domain/planning.ts'

const date = '2026-01-03'

function quote(type, amount, currency = 'USD') {
  return {
    id: type, ticketType: type, originalAmount: amount, originalCurrency: currency, priceStatus: 'exact',
    applicableDate: date, applicability: 'confirmed', taxesAndFees: 'included',
    usdConversion: currency === 'EUR' ? { rate: 1.1, source: 'Fixture', rateTimestamp: date } : undefined,
  }
}

test('new plans default to today without changing an existing plan date or schedule', () => {
  const existingActivity = { ...activityDraft(newPlan('Plan A'), '2026-12-04'), name: 'Existing activity' }
  const existingPlan = { ...newPlan('Plan A'), dateRange: { startDate: '2026-12-04', lengthDays: 7 },
    scheduledActivities: [existingActivity] }
  const plans = [existingPlan, newPlan('Plan B')]
  assert.equal(plans[1].dateRange.startDate, dateKey())
  assert.equal(plans[0].dateRange.startDate, '2026-12-04')
  assert.equal(plans[0].scheduledActivities[0].name, 'Existing activity')
})

test('multiplies ticket counts, uses stored rates and keeps a complete total', () => {
  const plan = { ...newPlan('Mixed tickets'), tripBudgetUsd: 140, travelerCounts: { adult: 2, child: 1 } }
  const a = { ...activityDraft(plan, date), selectedOfferSnapshots: [quote('Adult', 30), quote('Child', 15)] }
  const b = { ...activityDraft(plan, date), selectedOfferSnapshots: [quote('Adult', 20, 'EUR'), quote('Child', 10, 'EUR')] }
  plan.scheduledActivities = [a, b]
  assert.equal(totals([a]).usd, 75)
  assert.equal(totals([b]).usd, 55)
  assert.deepEqual([...activityCost(b).originalTotals], [['EUR', 50]])
  assert.deepEqual(totals([a, b]), { usd: 130, unknown: 0, fees: false, estimated: false, converted: true })
  assert.deepEqual(budgetStatus(plan), { incomplete: false, over: -10, state: 'none' })
})

test('new activity drafts default to Denver but preserve a valid saved activity time zone', () => {
  const plan = newPlan('Time zones')
  assert.equal(activityDraft(plan, date).timeZone, 'America/Denver')
  assert.equal(activityDraft(plan, date, { timeZone: 'Europe/Paris' }).timeZone, 'Europe/Paris')
  assert.equal(activityDraft(plan, date, { timeZone: '' }).timeZone, 'America/Denver')
  assert.equal(activityDraft(plan, date, { timeZone: 'Invalid/Zone' }).timeZone, 'America/Denver')
})

test('incomplete and over-budget warnings can coexist', () => {
  const plan = { ...newPlan('Budget'), tripBudgetUsd: 60 }
  plan.scheduledActivities = [
    { ...activityDraft(plan, date), userCostEstimateUsd: 70 },
    { ...activityDraft(plan, date), selectedOfferSnapshots: [{ ...quote('Adult', 25), priceStatus: 'starting' }] },
  ]
  assert.equal(totals(plan.scheduledActivities).usd, 70)
  assert.equal(totals(plan.scheduledActivities).unknown, 1)
  assert.deepEqual(budgetStatus(plan), { incomplete: true, over: 10, state: 'over-budget-incomplete' })
})

test('a stale quote, missing exchange rate and excluded fees remain incomplete', () => {
  const plan = newPlan('Incomplete')
  const activity = activityDraft(plan, date)
  const noRate = { ...quote('Adult', 20, 'EUR'), usdConversion: undefined }
  assert.equal(totals([{ ...activity, selectedOfferSnapshots: [noRate] }]).unknown, 1)
  assert.equal(totals([{ ...activity, date: '2026-01-04', selectedOfferSnapshots: [quote('Adult', 10)] }]).unknown, 1)
  const withFees = { ...activity, selectedOfferSnapshots: [{ ...quote('Adult', 20), taxesAndFees: 'excluded' }] }
  assert.equal(totals([withFees]).usd, 20)
  assert.equal(totals([withFees]).fees, true)
})

test('wall times distinguish daylight-saving gaps and both repeated occurrences', () => {
  const zone = 'America/New_York'
  assert.deepEqual(localOccurrences('2026-03-08', '02:30', zone), [])
  assert.deepEqual(localOccurrences('2026-11-01', '01:30', zone).map((instant) => new Date(instant).toISOString()),
    ['2026-11-01T05:30:00.000Z', '2026-11-01T06:30:00.000Z'])
  const activity = { ...activityDraft(newPlan('Time'), '2026-11-01'), startTime: '01:30', timeZone: zone }
  assert.deepEqual(activityEnd({ ...activity, timeOccurrence: 0 }), { date: '2026-11-01', time: '01:30' })
  assert.deepEqual(activityEnd({ ...activity, timeOccurrence: 1 }), { date: '2026-11-01', time: '02:30' })
})

test('opening hours require the full activity to fit one interval', () => {
  const activity = { ...activityDraft(newPlan('Opening hours'), date), timeZone: 'America/Denver',
    startTime: '11:00', openingHoursByDate: { [date]: [{ opensAt: '09:00', closesAt: '12:00' }, { opensAt: '13:00', closesAt: '17:00' }] } }
  assert.equal(openingStatus(activity), 'Open')
  assert.equal(openingStatus({ ...activity, durationMinutes: 135 }), 'May be closed during the scheduled time')
  assert.equal(openingStatus({ ...activity, openingHoursByDate: {} }), 'Hours unknown')
  assert.equal(openingStatus({ ...activity, openingHoursStatusByDate: { [date]: 'variable' } }), 'Hours vary')
})

test('hourly weather takes precedence and adverse weather takes priority over unknown', () => {
  const activity = { ...activityDraft(newPlan('Weather'), date), setting: 'outdoor' }
  const fit = (hourly, profile = 'sunny-outdoor') => weatherFit(activity, profile, {
    availableStartDate: date, availableEndDate: date, daily: [{ date, precipitationProbabilityPct: 70 }], hourly,
  })
  const fixture = (precipitationProbabilityPct) => [{ time: date + 'T10:00', precipitationProbabilityPct }]
  assert.equal(fit(fixture(30)).label, 'Weather fit')
  assert.equal(fit(fixture(35)).label, '')
  assert.equal(fit(fixture(40)).label, '')
  assert.equal(fit(fixture(41)).label, 'Not weather fit')
  assert.equal(fit(fixture(70), 'any').label, '')
  assert.equal(fit([]).hourlyUnavailable, true)
  assert.equal(planWeather(['Weather unknown', fit([]).label]), 'Not weather fit')
  assert.equal(weatherFit(activity, 'any').label, 'Weather unknown')
})

test('separate sunny and rainy plans classify exactly the specification precipitation probabilities', () => {
  const plan = newPlan('Weather validation')
  const outdoor = { ...activityDraft(plan, date), setting: 'outdoor' }
  const indoor = { ...activityDraft(plan, date), setting: 'indoor' }
  function labels(precipitationProbabilityPct) {
    const forecast = {
      availableStartDate: date, availableEndDate: date,
      daily: [{ date, precipitationProbabilityPct: 15 }],
      hourly: [{ time: date + 'T10:00', precipitationProbabilityPct }],
    }
    return [weatherFit(outdoor, 'sunny-outdoor', forecast).label, weatherFit(indoor, 'rainy-indoor', forecast).label]
  }
  assert.deepEqual(labels(80), ['Not weather fit', 'Weather fit'])
  assert.deepEqual(labels(20), ['Weather fit', ''])
  assert.deepEqual(labels(35), ['', ''])
  assert.deepEqual(labels(40), ['', ''])
})

test('three exact quotes give USD 70 known with one unknown and a USD 10 budget overage', () => {
  const plan = { ...newPlan('Budget validation'), tripBudgetUsd: 60 }
  plan.scheduledActivities = [
    ...[20, 35, 15].map((amount) => ({ ...activityDraft(plan, date), selectedOfferSnapshots: [quote('Adult', amount)] })),
    activityDraft(plan, date),
  ]
  const total = totals(plan.scheduledActivities)
  assert.equal(total.usd, 70)
  assert.equal(total.unknown, 1)
  assert.deepEqual(budgetStatus(plan), { incomplete: true, over: 10, state: 'over-budget-incomplete' })
})
