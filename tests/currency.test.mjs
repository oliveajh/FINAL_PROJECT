import assert from 'node:assert/strict'
import test from 'node:test'
import { currencyForCountry, formatCurrencyInput } from '../src/domain/currency.ts'
import { displayRate, displayToUsd, loadCurrencies, usdToDisplay } from '../src/services/pricing.ts'

test('destination country selects its local currency when known', () => {
  assert.equal(currencyForCountry('jp'), 'JPY')
  assert.equal(currencyForCountry('FR'), 'EUR')
  assert.equal(currencyForCountry('US'), 'USD')
  assert.equal(currencyForCountry(undefined), undefined)
  assert.equal(formatCurrencyInput(15000, 'JPY'), '15000')
  assert.equal(formatCurrencyInput(12.345, 'KWD'), '12.345')
})

test('exchange-rate source supports searching, display conversion, and USD input conversion', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://open.er-api.com/v6/latest/USD')
    return Response.json({
      result: 'success',
      base_code: 'USD',
      time_last_update_utc: 'Sat, 05 Dec 2026 00:02:31 +0000',
      rates: { USD: 1, EUR: 0.92, JPY: 150 },
    })
  }
  try {
    const catalog = await loadCurrencies()
    assert.equal(catalog.source, 'ExchangeRate-API')
    assert.ok(catalog.currencies.includes('EUR'))
    assert.ok(catalog.currencies.includes('JPY'))
    assert.equal(usdToDisplay(100, catalog, 'EUR'), 92)
    assert.equal(displayToUsd(92, catalog, 'EUR'), 100)
    assert.equal(displayRate(catalog, 'JPY').unitsPerUnit, 150)
    assert.equal(displayToUsd(92, catalog, 'XXX'), undefined)
  } finally {
    globalThis.fetch = originalFetch
  }
})
