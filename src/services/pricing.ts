import { currencyCode, dateTime, finite, isRecord, nonempty, validOffer } from '../domain/validation.ts'
import type { ProviderOffer } from '../domain/models'
import type { ActivityOfferRequest, ExchangeRate } from './contracts'

const endpoint = import.meta.env?.VITE_PRICING_API_URL?.replace(/\/$/, '')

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
const publicRatesUrl = 'https://open.er-api.com/v6/latest/USD'

async function request(path: string, parameters: URLSearchParams) {
  const response = await fetch(endpoint + path + '?' + parameters)
  if (!response.ok) throw new Error('Pricing service unavailable.')
  return response.json()
}

export async function loadCurrencies(): Promise<CurrencyCatalog> {
  if (!endpoint) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    let response: Response
    try {
      response = await fetch(publicRatesUrl, { signal: controller.signal })
    } catch (error) {
      if (controller.signal.aborted) throw new Error('Exchange-rate lookup timed out. Try again later.')
      throw new Error('Exchange rates could not be reached. Check your connection and try again.', { cause: error })
    } finally {
      clearTimeout(timeout)
    }
    if (!response.ok) throw new Error('Exchange-rate source is unavailable. Try again later.')
    const value: unknown = await response.json()
    if (!isRecord(value) || value.result !== 'success' || value.base_code !== 'USD' ||
      !isRecord(value.rates) || !nonempty(value.time_last_update_utc)) {
      throw new Error('Exchange-rate source returned an invalid response.')
    }
    const rates = Object.fromEntries(Object.entries(value.rates).flatMap(([code, rate]) =>
      currencyCode(code) && finite(rate) && rate > 0 ? [[code, rate] as const] : []))
    const timestamp = new Date(value.time_last_update_utc).toISOString()
    if (!dateTime(timestamp)) throw new Error('Exchange-rate timestamp is invalid.')
    return {
      source: 'ExchangeRate-API',
      timestamp,
      rates: { USD: 1, ...rates },
      currencies: [...new Set(['USD', ...Object.keys(rates)])],
    }
  }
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

export function usdToDisplay(amountUsd: number, catalog: CurrencyCatalog, code: string): number | undefined {
  if (code === 'USD') return amountUsd
  const rate = displayRate(catalog, code)
  return rate ? amountUsd * rate.unitsPerUnit : undefined
}

export function displayToUsd(amount: number, catalog: CurrencyCatalog, code: string): number | undefined {
  if (code === 'USD') return amount
  const rate = displayRate(catalog, code)
  return rate ? amount / rate.unitsPerUnit : undefined
}
