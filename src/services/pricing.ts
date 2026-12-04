import { currencyCode, dateTime, finite, isRecord, nonempty, validOffer } from '../domain/validation'
import type { ProviderOffer } from '../domain/models'
import type { ActivityOfferRequest, ExchangeRate } from './contracts'

const endpoint = import.meta.env.VITE_PRICING_API_URL?.replace(/\/$/, '')

export interface CurrencyCatalog {
  source: string
  timestamp: string
  currencies: string[]
  rates: Record<string, number>
}

const demoRates = { USD: 1, EUR: 1 / 1.1, JPY: 150 } as const
export const demoCurrencies: CurrencyCatalog = {
  source: 'Demo exchange rates',
  timestamp: '2026-01-01T00:00:00Z',
  currencies: Object.keys(demoRates),
  rates: demoRates,
}

export const usdCurrency: CurrencyCatalog = { source: '', timestamp: '', currencies: ['USD'], rates: { USD: 1 } }
export const pricingConfigured = Boolean(endpoint)

async function request(path: string, parameters: URLSearchParams) {
  const response = await fetch(endpoint + path + '?' + parameters)
  if (!response.ok) throw new Error('Pricing service unavailable.')
  return response.json()
}

export async function loadCurrencies(): Promise<CurrencyCatalog> {
  if (!endpoint) return usdCurrency
  const data: unknown = await request('/rates', new URLSearchParams({ base: 'USD' }))
  if (!isRecord(data) || !Array.isArray(data.currencies) || !isRecord(data.rates) ||
    !nonempty(data.source) || !nonempty(data.timestamp) || !dateTime(data.timestamp)) {
    throw new Error('Currency rates unavailable.')
  }
  const rates = Object.fromEntries(Object.entries(data.rates).flatMap(([code, value]) =>
    currencyCode(code) && finite(value) && value > 0 ? [[code, value] as const] : []))
  return { source: data.source, timestamp: data.timestamp, rates,
    currencies: [...new Set(['USD', ...data.currencies.filter(currencyCode)])] }
}

export async function refreshActivityOffers(input: ActivityOfferRequest): Promise<ProviderOffer[]> {
  if (!endpoint) return []
  const data: unknown = await request('/offers', new URLSearchParams({
    placeId: input.placeId, date: input.activityDate ?? '', travelers: JSON.stringify(input.travelerCounts),
    ages: JSON.stringify(input.travelerAges ?? {}),
  }))
  if (!Array.isArray(data) || !data.every(validOffer)) throw new Error('Invalid quote response.')
  if (new Set(data.map((offer) => offer.id)).size !== data.length) throw new Error('Duplicate quote IDs.')
  return data.map((offer) =>
    offer.applicability === 'confirmed'
      ? { ...offer, applicableDate: offer.applicableDate ?? input.activityDate,
        applicableTravelerCounts: input.travelerCounts, applicableTravelerAges: input.travelerAges ?? {} }
      : offer)
}

export function displayRate(catalog: CurrencyCatalog, code: string): ExchangeRate | undefined {
  const units = catalog.rates[code]
  if (!Number.isFinite(units) || units <= 0) return undefined
  return { fromCurrency: 'USD', toCurrency: code, unitsPerUnit: units, source: catalog.source, timestamp: catalog.timestamp }
}
