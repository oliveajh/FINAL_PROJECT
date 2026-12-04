import type { ProviderOffer } from './models'

export const ticketKey = (name: string) => name.trim().toLowerCase()

export function quoteDateApplies(offer: ProviderOffer, date?: string) {
  return offer.applicability === 'confirmed' &&
    (offer.applicableDate ? offer.applicableDate === date : offer.providerName === 'Demo provider')
}

export function quoteUsd(offer: ProviderOffer) {
  if (offer.originalAmount === null || !Number.isFinite(offer.originalAmount) || offer.originalAmount < 0 ||
    !offer.originalCurrency || !/^[A-Z]{3}$/.test(offer.originalCurrency)) return undefined
  if (offer.originalCurrency === 'USD') return offer.originalAmount
  const rate = offer.usdConversion?.rate
  if (!rate || !Number.isFinite(rate) || rate <= 0) return undefined
  const converted = offer.originalAmount * rate
  return Number.isFinite(converted) ? converted : undefined
}

export function replacementQuote(previous: ProviderOffer, offers: ProviderOffer[]) {
  const matches = offers.filter((offer) => offer.providerName === previous.providerName &&
    offer.providerActivityId === previous.providerActivityId && offer.providerOfferId === previous.providerOfferId &&
    ticketKey(offer.ticketType) === ticketKey(previous.ticketType) && offer.priceStatus !== 'unavailable')
  return matches.length === 1 ? matches[0] : undefined
}
