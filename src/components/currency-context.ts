import { createContext } from 'react'
import { usdCurrency } from '../services/pricing'

export const CurrencyContext = createContext({ code: 'USD', catalog: usdCurrency })

export function money(amount: number, currency = 'USD') {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }).format(amount)
}
