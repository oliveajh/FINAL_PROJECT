import { useContext } from 'react'
import { displayRate, usdToDisplay } from '../services/pricing'
import { CurrencyContext, money } from './currency-context'

export function DisplayPrice({ usd }: { usd: number }) {
  const { code, catalog } = useContext(CurrencyContext)
  const rate = displayRate(catalog, code)
  const converted = usdToDisplay(usd, catalog, code)
  if (code === 'USD') return <>{money(usd, 'USD')}</>
  if (converted === undefined || !rate) {
    return <>{money(usd, 'USD')} · Conversion to {code} unavailable</>
  }
  return <>{money(converted, code)} estimated · {money(usd, 'USD')} USD equivalent
    ({rate.source}, {rate.timestamp.slice(0, 10)}, {rate.unitsPerUnit} {code} per USD)</>
}
