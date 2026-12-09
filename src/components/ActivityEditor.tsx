import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ProviderOffer, SavedActivity, ScheduledActivity, SearchLocation } from '../domain/models'
import {
  applicable,
  defaultActivityTimeZone,
  isIanaTimeZone,
  localOccurrences,
  quoteUsd,
  ticketKey,
} from '../domain/planning'
import { replacementQuote } from '../domain/quotes'
import { searchDemoLocations } from '../demo/demo-data'
import { geocodeLocation } from '../services/location-search'
import { refreshActivityOffers } from '../services/pricing'
import { DisplayPrice } from './DisplayPrice'
import { money } from './currency-context'

export function QuoteDetails({ offer, count = 1 }: { offer: ProviderOffer; count?: number }) {
  const usd = quoteUsd(offer)
  return <div className="plan-quote">
    <strong>{offer.providerName} · {offer.ticketType}</strong>
    <div>{offer.priceStatus === 'starting' && 'From '}{offer.priceStatus === 'unavailable' || (offer.originalAmount === null || offer.originalCurrency === null)
      ? 'Cost unknown' : <>{money(offer.originalAmount, offer.originalCurrency ?? 'USD')} per person
        {count > 1 && <> · {money(offer.originalAmount * count, offer.originalCurrency ?? 'USD')} for {count} travelers</>}</>}</div>
    {offer.originalCurrency !== 'USD' && <div>{usd === undefined ? 'USD equivalent unavailable' :
      <>Stored quote conversion ({offer.usdConversion?.source}, {offer.usdConversion?.rate} USD per {offer.originalCurrency}, {offer.usdConversion?.rateTimestamp}): <DisplayPrice usd={usd * count} /></>}</div>}
    {offer.originalCurrency === 'USD' && usd !== undefined && <div><DisplayPrice usd={usd * count} /></div>}
    <small>{offer.priceStatus === 'exact' ? 'Exact quote' : offer.priceStatus === 'starting' ? 'Starting price' : 'Unavailable'} · Date and traveler applicability {offer.applicability}
      {offer.applicableDate && ` for ${offer.applicableDate}`} · Fees {offer.taxesAndFees} · Quoted {offer.quotedAt}</small>
    {offer.providerUrl && /^https?:\/\//i.test(offer.providerUrl) && <div><a href={offer.providerUrl}>Provider details</a></div>}
  </div>
}

export function ActivityEditor({ initial, place, demo, onClose, onSave }: {
  initial: ScheduledActivity
  place?: SavedActivity
  demo: boolean
  onClose: () => void
  onSave: (activity: ScheduledActivity) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [ageInputs, setAgeInputs] = useState(() => Object.fromEntries(
    Object.entries(initial.ticketAges ?? {}).map(([type, ages]) => [type, String(ages)])))
  const [draft, setDraft] = useState(initial)
  const [locationText, setLocationText] = useState(initial.location)
  const [matches, setMatches] = useState<SearchLocation[]>([])
  const [locating, setLocating] = useState(false)
  const locationRequest = useRef(0)
  const locationChanged = locationText.trim() !== draft.location.trim()
  const [offers, setOffers] = useState(initial.availableOffers ?? place?.providerOffers ?? [])
  const [pendingOffers, setPendingOffers] = useState<ProviderOffer[] | null>(null)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const refreshRequest = useRef(0)
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = [...new Set([defaultActivityTimeZone, browserZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort()
  const zoneValid = isIanaTimeZone(draft.timeZone)
  const occurrences = localOccurrences(draft.date, draft.startTime, draft.timeZone)

  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])

  function change(patch: Partial<ScheduledActivity>) {
    refreshRequest.current += 1
    setLoading(false)
    setPendingOffers(null)
    setMessage('')
    setDraft((current) => ({ ...current, ...patch }))
  }

  function confirmLocation(label: string, match?: SearchLocation) {
    const next = label.trim()
    if (!next) return
    setLocationText(next)
    setMatches([])
    setOffers([])
    setAgeInputs({})
    change({
      location: next, coordinates: match ? { latitude: match.latitude, longitude: match.longitude } : undefined,
      savedActivityId: undefined, providerPlaceId: undefined, timeZone: defaultActivityTimeZone, timeOccurrence: undefined,
      availableOffers: undefined, selectedOfferSnapshots: [], unmatchedQuoteIds: undefined, ticketAges: undefined, regularOpeningHours: undefined,
      openingHoursByDate: undefined, openingHoursStatusByDate: undefined,
      reservationRequirement: undefined, reservationUrl: undefined,
    })
    setMessage(match
      ? `Location confirmed. ${defaultActivityTimeZone} is the default; change it if this place uses another time zone.`
      : `Location saved without coordinates. ${defaultActivityTimeZone} is the default; change it if needed.`)
  }

  async function findLocation() {
    if (!locationText.trim() || locating) return
    const request = ++locationRequest.current
    setLocating(true)
    setMatches([])
    setMessage('')
    try {
      const results = demo ? searchDemoLocations(locationText) : await geocodeLocation(locationText.trim())
      if (request !== locationRequest.current) return
      setMatches(results)
      if (!results.length) setMessage('No matching location found. You can keep the entered text without coordinates.')
    } catch {
      if (request === locationRequest.current) setMessage('Location lookup failed. Try again or keep the entered text without coordinates.')
    } finally {
      if (request === locationRequest.current) setLocating(false)
    }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (locationChanged) {
      setMessage('Confirm a matching location or choose to keep the text without coordinates before saving.')
      return
    }
    if (!draft.name.trim() || !draft.location.trim() || !zoneValid || !occurrences.length) {
      setMessage(!zoneValid ? 'Choose the activity’s IANA time zone.' : !occurrences.length
        ? 'That local time does not exist. Choose a valid time.' : 'Enter the activity name and location.')
      return
    }
    if (occurrences.length > 1 && draft.timeOccurrence === undefined) {
      setMessage('Choose which occurrence of this repeated local time to schedule.')
      return
    }
    if (!Number.isInteger(draft.durationMinutes) || draft.durationMinutes < 15 || draft.durationMinutes > 1440 || draft.durationMinutes % 15) {
      setMessage('Enter a duration from 15 to 1,440 minutes in 15-minute increments.')
      return
    }
    onSave({ ...draft, availableOffers: draft.providerPlaceId ? offers : undefined, name: draft.name.trim(), location: draft.location.trim(),
      timeOccurrence: occurrences.length > 1 ? draft.timeOccurrence : undefined })
  }

  async function refresh() {
    if (!draft.providerPlaceId || loading) return
    const request = ++refreshRequest.current
    setLoading(true)
    setMessage('')
    try {
      const updated = demo ? offers.map((offer) => {
        const amount = offer.id === 'demo-offer-activity-pass' ? 31 : offer.originalAmount
        return { ...offer, originalAmount: amount, pricePerPerson: amount, quotedAt: new Date().toISOString() }
      }) :
        await refreshActivityOffers({ placeId: draft.providerPlaceId, activityDate: draft.date,
          travelerCounts: draft.ticketCounts, travelerAges: draft.ticketAges })
      if (request !== refreshRequest.current) return
      setOffers(updated)
      setPendingOffers(updated)
      const unmatchedQuoteIds = draft.selectedOfferSnapshots.filter((old) => !replacementQuote(old, updated)).map((old) => old.id)
      setDraft((current) => ({ ...current, unmatchedQuoteIds }))
      setMessage(unmatchedQuoteIds.length
        ? 'Some saved quotes have no confirmed replacement. They will stay as historical snapshots unless you clear the selection.'
        : 'Review the refreshed offers before replacing saved quotes.')
    } catch {
      if (request === refreshRequest.current) setMessage('Quotes could not be refreshed. Your selected prices are still available.')
    } finally {
      if (request === refreshRequest.current) setLoading(false)
    }
  }

  const visibleOffers = [...offers, ...draft.selectedOfferSnapshots.filter((snapshot) => !offers.some((offer) => offer.id === snapshot.id))]
  const ticketTypes = [...new Set([...Object.keys(draft.ticketCounts), ...visibleOffers.map((offer) => ticketKey(offer.ticketType))])]

  return <dialog ref={dialog} className="plan-dialog" aria-labelledby="activity-editor-title"
    onCancel={(event) => { event.preventDefault(); onClose() }}>
    <form onSubmit={save}>
      <div className="section-heading-row"><h2 id="activity-editor-title">{initial.name || 'New activity'}</h2>
        <button type="button" onClick={onClose}>Close</button></div>
      <div className="plan-fields">
        <label>Name<input required maxLength={80} value={draft.name} onChange={(event) => change({ name: event.target.value })} /></label>
        <div>
          <label>Location<input required value={locationText} onChange={(event) => {
            locationRequest.current += 1
            setLocating(false)
            setMatches([])
            setMessage('')
            setLocationText(event.target.value)
          }} /></label>
          {(locationChanged || (!draft.coordinates && locationText.trim())) && <div className="plan-actions">
            <button type="button" disabled={locating || !locationText.trim()}
              onClick={() => void findLocation()}>{locating ? 'Finding…' : 'Find location'}</button>
            {locationChanged && <button type="button" disabled={!locationText.trim()}
              onClick={() => confirmLocation(locationText)}>Keep without coordinates</button>}
          </div>}
          {matches.length > 0 && <ul aria-label="Matching activity locations">{matches.map((match) =>
            <li key={`${match.label}:${match.latitude}:${match.longitude}`}><button type="button" onClick={() => confirmLocation(match.label, match)}>{match.label}</button></li>)}</ul>}
          {!draft.coordinates && <small>Location coordinates unavailable</small>}
        </div>
        <label>Date<input required type="date" min="1900-01-01" max="9999-12-31" value={draft.date} onChange={(event) => change({ date: event.target.value, timeOccurrence: undefined })} /></label>
        <label>Start time (activity local time)<input required type="time" value={draft.startTime} onChange={(event) => change({ startTime: event.target.value, timeOccurrence: undefined })} /></label>
        <div><label>Location time zone<input required list="planning-time-zones" placeholder="e.g. America/Denver" value={draft.timeZone} onChange={(event) => change({ timeZone: event.target.value, timeOccurrence: undefined })} />
          <datalist id="planning-time-zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist></label>
          <small>New activities default to {defaultActivityTimeZone}. Change this for a location in another time zone.</small></div>
        {occurrences.length > 1 && <label>Repeated local time<select required value={draft.timeOccurrence ?? ''} onChange={(event) => change({ timeOccurrence: Number(event.target.value) as 0 | 1 })}>
          <option value="">Choose an occurrence</option><option value="0">First occurrence</option><option value="1">Second occurrence</option>
        </select></label>}
        <label>Duration (minutes)<input required type="number" min={15} max={1440} step={15} value={draft.durationMinutes || ''} onChange={(event) => change({ durationMinutes: Number(event.target.value) })} /></label>
        <label>Setting<select value={draft.setting} onChange={(event) => change({ setting: event.target.value as ScheduledActivity['setting'] })}>
          <option value="flexible">Flexible</option><option value="indoor">Indoor</option><option value="outdoor">Outdoor</option>
        </select></label>
        <label>Estimated activity total (USD)<input type="number" min={0} step=".01" value={draft.userCostEstimateUsd ?? ''} onChange={(event) => change({ userCostEstimateUsd: event.target.value === '' ? undefined : Number(event.target.value) })} />
          {draft.userCostEstimateUsd !== undefined && <small><DisplayPrice usd={draft.userCostEstimateUsd} /></small>}</label>
      </div>
      <fieldset><legend>Activity costs and quotes</legend>
        <p className="field-note">{demo
          ? 'Demo data · Sample quotes'
          : 'Live supplier ticket pricing is out of scope. Use the user-entered estimate above; any saved quote snapshots remain labeled with their original details.'}</p>
        {(demo || visibleOffers.length > 0) && ticketTypes.map((type) => {
          const options = (draft.providerPlaceId || draft.savedActivityId) ? visibleOffers.filter((offer) => ticketKey(offer.ticketType) === type) : []
          const snapshot = draft.selectedOfferSnapshots.find((offer) => ticketKey(offer.ticketType) === type)
          return <div className="plan-ticket" key={type}>
            <label>{type} travelers<input type="number" min={0} step={1} value={draft.ticketCounts[type] ?? 0}
              onChange={(event) => change({ ticketCounts: { ...draft.ticketCounts, [type]: Number(event.target.value) } })} /></label>
            {options.some((offer) => offer.ageRequired) && <label>{type} traveler ages (years, comma-separated)
              <input inputMode="text" value={ageInputs[type] ?? ''} onChange={(event) => {
                const input = event.target.value
                const values = input.split(',').map((age) => age.trim())
                setAgeInputs((current) => ({ ...current, [type]: input }))
                const ages = { ...draft.ticketAges }
                if (values.every((age) => /^\d{1,3}$/.test(age) && Number(age) <= 130)) {
                  ages[type] = values.map(Number)
                } else delete ages[type]
                change({ ticketAges: ages })
              }} />
              <small>Enter one age per traveler if the supplier requires ages.</small></label>}
            {options.length > 0 && <label>{type} provider offer<select value={snapshot?.id ?? ''} onChange={(event) => {
              const offer = options.find((item) => item.id === event.target.value)
              change({ selectedOfferSnapshots: [
                ...draft.selectedOfferSnapshots.filter((item) => ticketKey(item.ticketType) !== type),
                ...(offer ? [{ ...offer, snapshotTakenAt: new Date().toISOString() }] : []),
              ] })
            }}><option value="">No offer selected</option>{options.map((offer) =>
              <option key={offer.id} value={offer.id}>{offer.providerName} · {offer.priceStatus} · {offer.originalAmount === null || offer.originalCurrency === null ? 'Cost unknown' : money(offer.originalAmount, offer.originalCurrency ?? 'USD')}</option>)}</select></label>}
            {snapshot && <div><small>Selected snapshot · {applicable(snapshot, draft) ? 'Applies to this schedule' : 'Applicability unknown for this schedule'}
              {draft.unmatchedQuoteIds?.includes(snapshot.id) && ' · Historical quote. No confirmed replacement found.'}</small><QuoteDetails offer={snapshot} count={draft.ticketCounts[type]} /></div>}
            {options.map((offer) => <QuoteDetails key={offer.id} offer={offer} />)}
          </div>
        })}
        {demo && (draft.providerPlaceId || place) && <button disabled={loading || !draft.providerPlaceId} type="button" onClick={() => void refresh()}>{loading ? 'Refreshing quotes…' : 'Refresh sample quotes'}</button>}
        {pendingOffers && <div className="plan-actions">
          <button type="button" onClick={() => {
            const snapshots = draft.selectedOfferSnapshots.map((old) => {
              const updated = replacementQuote(old, pendingOffers)
              return updated ? { ...updated, snapshotTakenAt: new Date().toISOString() } : old
            })
            change({ selectedOfferSnapshots: snapshots })
            setMessage('Refreshed quotes will be used when you save this activity.')
          }}>Use refreshed quotes</button>
          <button type="button" onClick={() => { setPendingOffers(null); setMessage('Current price snapshots kept.') }}>Keep current quotes</button>
        </div>}
      </fieldset>
      <p role="status">{message}</p>
      <button className="primary-button" type="submit">Save activity</button>
    </form>
  </dialog>
}
