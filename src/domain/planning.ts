import { quoteDateApplies, quoteUsd, ticketKey } from './quotes.ts'
export { quoteUsd, ticketKey } from './quotes.ts'
import type { Plan, ProviderOffer, SavedActivity, ScheduledActivity, TimeFormatPreference, WeatherForecast } from './models'

export const defaultActivityTimeZone = 'America/Denver'

export function dateKey(date = new Date()) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}

export function shiftDate(date: string, days: number) {
  const value = new Date(date + 'T12:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  if (value.getUTCFullYear() < 1) return '0001-01-01'
  if (value.getUTCFullYear() > 9999) return '9999-12-31'
  return value.toISOString().slice(0, 10)
}

export function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(date + 'T12:00Z'))
}

export function clockLabel(time: string, preference: TimeFormatPreference) {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: 'UTC', hour: 'numeric', minute: '2-digit',
    hourCycle: preference === '24-hour' ? 'h23' : preference === '12-hour' ? 'h12' : undefined,
  }).format(new Date('2000-01-01T' + time + 'Z'))
}

export function isIanaTimeZone(value: string) {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value })
    return true
  } catch {
    return false
  }
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || value.startsWith('0000-') || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function localOccurrences(date: string, time: string, timeZone: string) {
  if (!isIanaTimeZone(timeZone) || !isDateKey(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return []
  const local = Date.parse(date + 'T' + time + ':00Z')
  if (!Number.isFinite(local)) return []
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const wallTime = (instant: number) => formatter.format(instant).replace(' ', 'T')
  const offsets = new Set([-36, -12, 0, 12, 36].map((hours) => {
    const sample = local + hours * 3_600_000
    return Date.parse(wallTime(sample) + 'Z') - sample
  }))
  return [...offsets].map((offset) => local - offset)
    .filter((instant) => wallTime(instant) === date + 'T' + time).sort((a, b) => a - b)
}

export function activityInstants(activity: ScheduledActivity) {
  if (!Number.isInteger(activity.durationMinutes) || activity.durationMinutes < 15 ||
    activity.durationMinutes > 1440 || activity.durationMinutes % 15 !== 0) return null
  const occurrences = localOccurrences(activity.date, activity.startTime, activity.timeZone)
  if (occurrences.length > 1 && activity.timeOccurrence === undefined) return null
  const start = occurrences[activity.timeOccurrence ?? 0]
  if (start === undefined) return null
  return { start, end: start + activity.durationMinutes * 60_000 }
}

export function activityEnd(activity: ScheduledActivity) {
  const instants = activityInstants(activity)
  if (!instants) return null
  const end = new Intl.DateTimeFormat('sv-SE', {
    timeZone: activity.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(instants.end)
  const [date, time] = end.split(' ')
  return { date, time }
}

function sameParty(expected: Record<string, number> | undefined, actual: Record<string, number> | undefined) {
  if (!expected) return true
  return [...new Set([...Object.keys(expected), ...Object.keys(actual ?? {})])].every((key) =>
    (expected[key] ?? 0) === (actual?.[key] ?? 0))
}

function agesFor(value: number | number[] | undefined) {
  return Array.isArray(value) ? value : value === undefined ? [] : [value]
}

function sameAges(expected: ProviderOffer['applicableTravelerAges'], actual: ScheduledActivity['ticketAges']) {
  if (!expected) return true
  return [...new Set([...Object.keys(expected), ...Object.keys(actual ?? {})])].every((type) => {
    const left = agesFor(expected[type]).toSorted((a, b) => a - b)
    const right = agesFor(actual?.[type]).toSorted((a, b) => a - b)
    return left.length === right.length && left.every((age, index) => age === right[index])
  })
}

export function applicable(offer: ProviderOffer, activity: ScheduledActivity) {
  const type = ticketKey(offer.ticketType)
  const ages = agesFor(activity.ticketAges?.[type])
  return quoteDateApplies(offer, activity.date) &&
    sameParty(offer.applicableTravelerCounts, activity.ticketCounts) &&
    sameAges(offer.applicableTravelerAges, activity.ticketAges) &&
    (!offer.ageRequired || (ages.length > 0 && ages.length === activity.ticketCounts[type] &&
      ages.every((age) => age >= (offer.minimumAge ?? 0) && age <= (offer.maximumAge ?? Infinity))))
}

export function activityCost(activity: ScheduledActivity) {
  let knownUsd = 0
  const originalTotals = new Map<string, number>()
  let unknown = false
  let fees = false
  let converted = false
  let exact = false
  let known = false
  const tickets = Object.entries(activity.ticketCounts).filter(([, count]) => count > 0)
  for (const [type, count] of tickets) {
    const quote = activity.selectedOfferSnapshots.find((offer) =>
      ticketKey(offer.ticketType) === type && offer.priceStatus === 'exact' && applicable(offer, activity))
    if (!quote) {
      unknown = true
      continue
    }
    exact = true
    fees ||= quote.taxesAndFees !== 'included'
    if (quote.originalCurrency && quote.originalCurrency !== 'USD' && quote.originalAmount !== null &&
      Number.isFinite(quote.originalAmount) && quote.originalAmount >= 0) {
      originalTotals.set(quote.originalCurrency, (originalTotals.get(quote.originalCurrency) ?? 0) + quote.originalAmount * count)
    }
    const usd = quoteUsd(quote)
    if (usd === undefined) {
      unknown = true
      continue
    }
    known = true
    converted ||= quote.originalCurrency !== 'USD'
    knownUsd += usd * count
  }
  const estimated = !exact && activity.userCostEstimateUsd !== undefined
  if (estimated) {
    knownUsd = activity.userCostEstimateUsd!
    unknown = false
  }
  return { knownUsd, originalTotals, known: known || estimated, unknown: unknown || (!exact && !estimated), fees, converted, estimated }
}

function roundUsd(amount: number) {
  const magnitude = Math.abs(amount)
  return (Math.sign(amount) * Math.round((magnitude + Number.EPSILON * Math.max(1, magnitude)) * 100) / 100) || 0
}

function sumCosts(activities: ScheduledActivity[]) {
  const costs = activities.map(activityCost)
  return {
    usd: costs.reduce((sum, item) => sum + item.knownUsd, 0),
    unknown: costs.filter((item) => item.unknown).length,
    fees: costs.some((item) => item.fees),
    estimated: costs.some((item) => item.estimated),
    converted: costs.some((item) => item.converted),
  }
}

export function totals(activities: ScheduledActivity[]) {
  const cost = sumCosts(activities)
  return { ...cost, usd: roundUsd(cost.usd) }
}

export function budgetStatus(plan: Plan) {
  const cost = sumCosts(plan.scheduledActivities)
  const incomplete = Boolean(cost.unknown || cost.fees || cost.estimated)
  const difference = plan.tripBudgetUsd === undefined ? 0 : cost.usd - plan.tripBudgetUsd
  const over = roundUsd(difference)
  const state: Plan['budgetWarningState'] = difference > Number.EPSILON * Math.max(1, cost.usd)
    ? incomplete ? 'over-budget-incomplete' : 'over-budget'
    : incomplete ? 'incomplete' : 'none'
  return { incomplete, over, state }
}

export function openingStatus(activity: ScheduledActivity) {
  const instants = activityInstants(activity)
  const end = activityEnd(activity)
  if (!instants || !end) return 'Hours unknown'
  const lastDate = end.time === '00:00' && end.date !== activity.date ? shiftDate(end.date, -1) : end.date
  const dates = [activity.date]
  while (dates.at(-1)! < lastDate) {
    const next = shiftDate(dates.at(-1)!, 1)
    if (next === dates.at(-1)) return 'Hours unknown'
    dates.push(next)
  }
  let coveredUntil = instants.start
  for (const date of dates) {
    const status = activity.openingHoursStatusByDate?.[date]
    if (status === 'variable') return 'Hours vary'
    const weekday = new Date(date + 'T12:00Z').getUTCDay()
    const hours = activity.openingHoursByDate?.[date] ?? activity.regularOpeningHours?.[weekday]
    if (!hours || status === 'unknown') return 'Hours unknown'
    if (!hours.length && date === activity.date) return 'Closed · May be closed during the scheduled time'
    const intervals = hours.flatMap(({ opensAt, closesAt }) => {
      const starts = localOccurrences(date, opensAt, activity.timeZone)
      const ends = closesAt === '24:00'
        ? localOccurrences(shiftDate(date, 1), '00:00', activity.timeZone)
        : localOccurrences(date, closesAt, activity.timeZone)
      return starts.length && ends.length && starts[0] < ends.at(-1)! ? [{ start: starts[0], end: ends.at(-1)! }] : []
    }).sort((a, b) => a.start - b.start)
    if (hours.length && !intervals.length) return 'Hours unknown'
    for (const interval of intervals) {
      if (interval.start <= coveredUntil) coveredUntil = Math.max(coveredUntil, interval.end)
    }
    if (coveredUntil >= instants.end) return 'Open'
    const midnight = localOccurrences(shiftDate(date, 1), '00:00', activity.timeZone)[0]
    if (date !== dates.at(-1) && coveredUntil < midnight) break
  }
  return 'May be closed during the scheduled time'
}

export function weatherFit(activity: ScheduledActivity, profile: Plan['weatherProfile'], forecast?: WeatherForecast) {
  const daily = forecast && activity.date >= forecast.availableStartDate && activity.date <= forecast.availableEndDate
    ? forecast.daily.find((day) => day.date === activity.date) : undefined
  const hourly = daily && forecast?.hourly.find((hour) => hour.time.slice(0, 13) === (activity.date + 'T' + activity.startTime).slice(0, 13))
  const hourlyChance = hourly?.precipitationProbabilityPct
  const chance = hourlyChance ?? daily?.precipitationProbabilityPct
  const rain = chance !== undefined && chance > 40 && activity.setting === 'outdoor'
  let label = ''
  if (chance === undefined) label = 'Weather unknown'
  else if (rain && profile !== 'any') label = 'Not weather fit'
  else if ((chance <= 30 && profile === 'sunny-outdoor' && activity.setting === 'outdoor') ||
    (chance > 40 && profile === 'rainy-indoor' && activity.setting !== 'outdoor')) label = 'Weather fit'
  return { label, chance, hourlyUnavailable: hourlyChance === undefined && chance !== undefined, rain }
}

export function planWeather(labels: string[]) {
  if (labels.includes('Not weather fit')) return 'Not weather fit'
  if (labels.includes('Weather unknown')) return 'Weather unknown'
  return labels.length && labels.every((label) => label === 'Weather fit') ? 'Weather fit' : ''
}

export function newPlan(name: string): Plan {
  return {
    id: crypto.randomUUID(), name, dateRange: { startDate: dateKey(), lengthDays: 7 }, weatherProfile: 'any',
    tripPreferences: { selectedDays: [], travelMode: 'driving' },
    travelerCounts: { adult: 1 }, scheduledActivities: [], routeOrderByDate: {}, calendarEvents: {}, budgetWarningState: 'none',
  }
}

export function activityDraft(plan: Plan, date: string, saved?: SavedActivity): ScheduledActivity {
  return {
    id: crypto.randomUUID(), date, startTime: '10:00', durationMinutes: saved?.durationMinutes ?? 60,
    name: saved?.name ?? '', location: saved?.address ?? '', coordinates: saved?.coordinates,
    savedActivityId: saved?.id, providerPlaceId: saved?.placesProviderId, availableOffers: saved?.providerOffers,
    timeZone: saved?.timeZone && isIanaTimeZone(saved.timeZone) ? saved.timeZone : defaultActivityTimeZone,
    setting: saved?.setting ?? 'flexible',
    selectedOfferSnapshots: [], ticketCounts: { ...plan.travelerCounts }, userCostEstimateUsd: saved?.userCostEstimateUsd,
    reservationRequirement: saved?.reservationRequirement, reservationUrl: saved?.reservationUrl,
    regularOpeningHours: saved?.regularOpeningHours, openingHoursByDate: saved?.openingHoursByDate, openingHoursStatusByDate: saved?.openingHoursStatusByDate,
  }
}
