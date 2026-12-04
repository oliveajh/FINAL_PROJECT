import type { ProviderOffer } from './models'

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const textValue = (value: unknown): value is string => typeof value === 'string'
export const nonempty = (value: unknown): value is string => textValue(value) && value.trim().length > 0
export const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
export const inRange = (value: unknown, min: number, max: number): value is number =>
  finite(value) && value >= min && value <= max
export const whole = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number =>
  inRange(value, min, max) && Number.isInteger(value)
export const currencyCode = (value: unknown): value is string => textValue(value) && /^[A-Z]{3}$/.test(value)
export const validCounts = (value: unknown) => isRecord(value) && Object.values(value).every((count) => whole(count, 0))
export const validAges = (value: unknown) => isRecord(value) && Object.values(value).every((age) =>
  Array.isArray(age) ? age.length > 0 && age.every((item) => whole(item, 0, 130)) : whole(age, 0, 130))
export const dateTime = (value: unknown) => textValue(value) && Number.isFinite(Date.parse(value))
export const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value)
export const oneOf = (value: unknown, choices: string[]) => textValue(value) && choices.includes(value)
export const clock = (value: unknown): value is string => textValue(value) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
export const coordinates = (value: unknown) => isRecord(value) &&
  inRange(value.latitude, -90, 90) && inRange(value.longitude, -180, 180)

export function validOffer(value: unknown): value is ProviderOffer {
  if (!isRecord(value)) return false
  const rate = value.usdConversion
  return [value.id, value.providerName, value.providerActivityId, value.providerOfferId, value.ticketType].every(nonempty) &&
    (value.pricePerPerson === null || inRange(value.pricePerPerson, 0, Number.MAX_SAFE_INTEGER)) &&
    (value.originalAmount === null || inRange(value.originalAmount, 0, Number.MAX_SAFE_INTEGER)) &&
    (value.originalCurrency === null || currencyCode(value.originalCurrency)) &&
    oneOf(value.priceStatus, ['exact', 'starting', 'unavailable']) &&
    oneOf(value.applicability, ['confirmed', 'unknown']) &&
    oneOf(value.taxesAndFees, ['included', 'excluded', 'unknown']) &&
    dateTime(value.quotedAt) && optional(value.applicableDate, (date) => textValue(date) && /^\d{4}-\d{2}-\d{2}$/.test(date) && dateTime(date)) &&
    optional(value.applicableTravelerCounts, validCounts) && optional(value.applicableTravelerAges, validAges) &&
    optional(value.ageRequired, (flag) => typeof flag === 'boolean') &&
    optional(value.minimumAge, (age) => whole(age, 0, 130)) && optional(value.maximumAge, (age) => whole(age, 0, 130)) &&
    optional(value.providerUrl, textValue) &&
    (rate === undefined || (isRecord(rate) && finite(rate.rate) && rate.rate > 0 &&
      finite(rate.amount) && rate.amount >= 0 && nonempty(rate.source) && dateTime(rate.rateTimestamp)))
}
