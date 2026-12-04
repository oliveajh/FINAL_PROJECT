import { useContext } from 'react'
import { displayRate } from '../services/pricing'
import { CurrencyContext, money } from './currency-context'

export function DisplayPrice({ usd }: { usd: number }) {
  const { code, catalog } = useContext(CurrencyContext)
  const rate = code === 'USD' ? undefined : displayRate(catalog, code)
  return <>{money(usd)}{code !== 'USD' && (rate
    ? <> · estimated {money(usd * rate.unitsPerUnit, code)} ({rate.source}, {rate.timestamp.slice(0, 10)}, {rate.unitsPerUnit} {code} per USD)</>
    : ' · Conversion unavailable')}</>
}
