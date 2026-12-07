import { useContext, useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react'
import { ActivityEditor, QuoteDetails } from '../components/ActivityEditor'
import { DisplayPrice } from '../components/DisplayPrice'
import { CurrencyContext, money } from '../components/currency-context'
import { DEMO_WEATHER, demoTravelMinutes } from '../demo/demo-data'
import type { AppState, Plan, SavedActivity, ScheduledActivity } from '../domain/models'
import { activityCost, activityDraft, activityEnd, budgetStatus, clockLabel, dateKey, dateLabel, localOccurrences,
  newPlan, openingStatus, planWeather, shiftDate, ticketKey, totals, weatherFit } from '../domain/planning'
import { loadWeatherForecast, type WeatherLoadResult } from '../services/open-meteo'
import { displayRate, displayToUsd, usdToDisplay } from '../services/pricing'
import { calculateItineraryRoutes, OpenStreetMapRouteProvider, orderedActivities, routeStops } from '../services/routing'
import type { RouteRequest } from '../services/contracts'
import { formatCurrencyInput } from '../domain/currency'

export type PlanningState = Pick<AppState, 'plans' | 'selectedPlanId' | 'selectedCalendarDate' |
  'calendarView' | 'timeFormat' | 'calendarTombstones'>

interface Props {
  state: PlanningState
  activities: SavedActivity[]
  lists: AppState['lists']
  demo: boolean
  pendingActivity: SavedActivity | null
  onPendingHandled: () => void
  onChange: (patch: Partial<PlanningState>) => void
  onViewTrip: (plan: Plan) => void
}

const profiles = { any: 'Any', 'sunny-outdoor': 'Sunny / outdoor', 'rainy-indoor': 'Rainy / indoor' }
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone

function dateWindow(selected: string, view: NonNullable<AppState['calendarView']>) {
  if (view === 'seven') return [...new Set(Array.from({ length: 7 }, (_, index) => shiftDate(selected, index)))]
  const first = view === 'month' ? selected.slice(0, 7) + '-01' : selected
  const start = shiftDate(first, -new Date(first + 'T12:00Z').getUTCDay())
  const nextMonth = new Date(first + 'T00:00Z')
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
  const days = view === 'week' ? 7 : Math.ceil((nextMonth.getTime() - Date.parse(start)) / (7 * 86_400_000)) * 7
  return [...new Set(Array.from({ length: days }, (_, index) => shiftDate(start, index)))]
}

function weatherKey(activity: ScheduledActivity) {
  return activity.coordinates ? `${activity.coordinates.latitude},${activity.coordinates.longitude}` : ''
}

function demoTravelSummary(plan: Plan) {
  let minutes = 0
  let missing = 0
  let known = 0
  for (const date of new Set(plan.scheduledActivities.map((activity) => activity.date))) {
    const stops = orderedActivities(plan, date)
    stops.slice(1).forEach((stop, index) => {
      const leg = demoTravelMinutes(stops[index].savedActivityId, stop.savedActivityId)
      if (leg === undefined) missing += 1
      else { minutes += leg; known += 1 }
    })
  }
  if (missing && !known) return 'Estimated travel time unavailable'
  return `Estimated travel time · ${minutes} minutes${missing ? ` · ${missing} route legs unavailable` : ''}`
}

function Cost({ activities, hideUnknown = false }: { activities: ScheduledActivity[]; hideUnknown?: boolean }) {
  const cost = totals(activities)
  return <>{cost.unknown && activities.every((activity) => !activityCost(activity).known)
    ? 'Cost unknown' : <DisplayPrice usd={cost.usd} />}
    {cost.estimated && ' · Includes manual estimates'}{cost.converted && ' · Estimated USD equivalent'}
    {cost.fees && ' · Fees excluded or unknown'}{(cost.unknown > 0 && !hideUnknown) && ` · ${cost.unknown} activities with unknown costs`}</>
}

function Budget({ plan }: { plan: Plan }) {
  const { incomplete, over, state } = budgetStatus(plan)
  const overBudget = state === 'over-budget' || state === 'over-budget-incomplete'
  return <>{plan.tripBudgetUsd === undefined ? 'No budget set' :
    overBudget ? over > 0 ? <>Over budget by at least <DisplayPrice usd={over} /></> : 'Over budget by less than USD 0.01' : !incomplete ? 'Within budget' : null}
    {incomplete && <>{(plan.tripBudgetUsd === undefined || overBudget) && ' · '}Budget total incomplete</>}
    {plan.tripBudgetUsd !== undefined && totals(plan.scheduledActivities).converted && ' · Estimated USD equivalent'}</>
}

export function PlanPage({ state, activities, lists, demo, pendingActivity, onPendingHandled, onChange, onViewTrip }: Props) {
  const { code: displayCurrency, catalog: currencies } = useContext(CurrencyContext)
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [comparison, setComparison] = useState(false)
  const [routeSummaries, setRouteSummaries] = useState<{ key: string; summaries: Record<string, string> }>()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editor, setEditor] = useState<{ activity: ScheduledActivity; place?: SavedActivity } | null>(null)
  const [pendingPlanId, setPendingPlanId] = useState(() =>
    state.plans.find((item) => item.id === state.selectedPlanId)?.id ?? state.plans[0]?.id ?? '')
  const [pendingPlanConfirmed, setPendingPlanConfirmed] = useState(false)
  const [forecastByLocation, setForecastByLocation] = useState<Record<string, WeatherLoadResult>>({})
  const [weatherResult, setWeatherResult] = useState<{ key: string; error: boolean }>()
  const [weatherRetry, setWeatherRetry] = useState(0)
  const drawer = useRef<HTMLDialogElement>(null)
  const pendingPlanDialog = useRef<HTMLDialogElement>(null)
  const drawerTrigger = useRef<HTMLButtonElement>(null)
  const focusReturn = useRef<HTMLElement | null>(null)
  const calendar = useRef<HTMLDivElement>(null)
  const [fallbackPlan] = useState(() => newPlan('Plan A'))
  const plan = state.plans.find((item) => item.id === state.selectedPlanId) ?? state.plans[0] ?? fallbackPlan
  const plans = state.plans.length ? state.plans : [plan]
  const comparisonRoutes = comparison && !demo ? JSON.stringify(plans.map((item) => {
    const dates = [...new Set(item.scheduledActivities.map((activity) => activity.date))].sort()
    let missing = 0
    const requests = dates.map((date) => {
      const stops = routeStops(item, date)
      const scheduled = item.scheduledActivities.filter((activity) => activity.date === date).length
      missing += Math.max(0, scheduled - 1) - Math.max(0, stops.length - 1)
      return { stops, travelMode: item.tripPreferences.travelMode, returnToOrigin: false }
    })
    return { id: item.id, requests, missing }
  })) : ''
  useEffect(() => {
    if (!comparisonRoutes) return
    const controller = new AbortController()
    const inputs: Array<{ id: string; requests: RouteRequest[]; missing: number }> = JSON.parse(comparisonRoutes)
    const provider = new OpenStreetMapRouteProvider()
    void (async () => {
      const summaries: Record<string, string> = {}
      for (const { id, requests, missing } of inputs) {
        const { result } = await calculateItineraryRoutes(provider, requests, controller.signal)
        if (controller.signal.aborted) return
        const unavailable = missing + result.unavailableLegs.length
        summaries[id] = unavailable && !result.legs.length ? 'Estimated travel time unavailable' :
          `Estimated travel time · ${Math.round(result.totalDurationSeconds / 60)} minutes${unavailable ? ` · ${unavailable} route legs unavailable` : ''}`
        setRouteSummaries({ key: comparisonRoutes, summaries: { ...summaries } })
      }
    })().catch(() => {
      if (!controller.signal.aborted) setRouteSummaries({ key: comparisonRoutes, summaries: Object.fromEntries(inputs.map(({ id }) => [id, 'Estimated travel time unavailable'])) })
    })
    return () => controller.abort()
  }, [comparisonRoutes])
  const selected = state.selectedCalendarDate ?? plan.dateRange.startDate
  const view = state.calendarView ?? 'seven'
  const days = dateWindow(selected, view)
  const forecastInputs = JSON.stringify([...new Map((comparison ? plans : [plan]).flatMap((item) =>
    item.scheduledActivities.filter((activity) => activity.coordinates)
      .map((activity) => [weatherKey(activity), activity.coordinates!] as const))).values()])
  const forecastDate = JSON.stringify((comparison ? plans : [plan]).flatMap((item) => [
    item.dateRange.startDate, shiftDate(item.dateRange.startDate, item.dateRange.lengthDays - 1),
    ...item.scheduledActivities.map((activity) => activity.date),
  ]).sort())
  const today = dateKey()
  const forecastEnd = shiftDate(today, 15)
  const dates: string[] = JSON.parse(forecastDate)
  const start = dates.find((date) => date >= today && date <= forecastEnd)
  const end = dates.filter((date) => date <= forecastEnd).at(-1)
  const requestKey = !demo && forecastInputs !== '[]' && start && end ? JSON.stringify([forecastInputs, start, end, weatherRetry]) : null
  const weatherLoading = Boolean(requestKey && weatherResult?.key !== requestKey)
  const weatherError = Boolean(requestKey && weatherResult?.key === requestKey && weatherResult?.error)
  useEffect(() => {
    if (!requestKey || !start || !end) return
    const coordinates: NonNullable<ScheduledActivity['coordinates']>[] = JSON.parse(forecastInputs)
    let active = true
    void Promise.allSettled(coordinates.map(async (point) => {
      const result = await loadWeatherForecast(point, start, end)
      return [`${point.latitude},${point.longitude}`, result] as const
    })).then((results) => {
      if (!active) return
      setForecastByLocation(Object.fromEntries(
        results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []),
      ))
      setWeatherResult({ key: requestKey, error: results.some((result) => result.status === 'rejected' || result.value[1].freshness === 'stale') })
    })
    return () => { active = false }
  }, [requestKey, start, end, forecastInputs])

  useEffect(() => {
    if (drawerOpen && !drawer.current?.open) drawer.current?.showModal()
  }, [drawerOpen])

  useEffect(() => {
    const node = pendingPlanDialog.current
    if (pendingActivity && !pendingPlanConfirmed) node?.showModal()
    else node?.close()
  }, [pendingActivity, pendingPlanConfirmed])

  function writePlan(next: Plan, text: string) {
    const updated = { ...next, budgetWarningState: budgetStatus(next).state }
    onChange({ plans: plans.map((item) => item.id === updated.id ? updated : item), selectedPlanId: updated.id })
    setMessage(text)
  }

  function selectPlan(next: Plan, nextPlans = plans) {
    onChange({ plans: nextPlans, selectedPlanId: next.id, selectedCalendarDate: next.dateRange.startDate })
    setMessage(`${next.name} selected.`)
  }

  function createPlan() {
    let index = 0
    const name = () => index < 26 ? `Plan ${String.fromCharCode(65 + index)}` : `Plan ${index + 1}`
    while (plans.some((item) => item.name === name())) index += 1
    const next = newPlan(name())
    selectPlan(next, [...plans, next])
  }

  function duplicatePlan() {
    const ids = new Map(plan.scheduledActivities.map((activity) => [activity.id, crypto.randomUUID()]))
    const next = structuredClone(plan)
    next.id = crypto.randomUUID()
    next.name = plan.name.slice(0, 35) + ' copy'
    next.calendarEvents = {}
    next.scheduledActivities.forEach((activity) => { activity.id = ids.get(activity.id)! })
    next.routeOrderByDate = Object.fromEntries(Object.entries(next.routeOrderByDate).map(([date, order]) =>
      [date, order.flatMap((id) => ids.get(id) ?? [])]))
    selectPlan(next, [...plans, next])
    setMessage(`${plan.name} duplicated.`)
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    if (!name) { setMessage('Enter a plan name.'); return }
    const dateRange = { startDate: String(data.get('start')), lengthDays: Number(data.get('length')) }
    const availableTripDays = Array.from({ length: dateRange.lengthDays }, (_, index) =>
      shiftDate(dateRange.startDate, index))
    const retainedTripDays = plan.tripPreferences.selectedDays.filter((date) => availableTripDays.includes(date))
    const tripPreferences = {
      ...plan.tripPreferences,
      selectedDays: plan.tripPreferences.selectedDays.length && retainedTripDays.length
        ? retainedTripDays
        : [],
    }
    const travelerCounts = Object.fromEntries(ticketTypes.map((type) => [type, Number(data.get('ticket-' + type))]))
    const scheduledActivities = plan.scheduledActivities.map((activity) => ({
      ...activity,
      ticketCounts: { ...activity.ticketCounts, ...Object.fromEntries(Object.entries(travelerCounts)
        .filter(([type, count]) => count !== plan.travelerCounts[type] &&
          (activity.ticketCounts[type] ?? 0) === (plan.travelerCounts[type] ?? 0))) },
    }))
    const budgetInput = data.get('budget')
    const budgetCurrency = displayCurrency === 'USD' || displayRate(currencies, displayCurrency)
      ? displayCurrency
      : 'USD'
    const tripBudgetUsd = budgetInput === '' ? undefined
      : displayToUsd(Number(budgetInput), currencies, budgetCurrency)
    if (budgetInput !== '' && tripBudgetUsd === undefined) {
      setMessage('Exchange-rate conversion is unavailable. Enter the trip budget in USD.')
      return
    }
    writePlan({ ...plan, name, dateRange, tripPreferences, travelerCounts, scheduledActivities,
      weatherProfile: data.get('profile') as Plan['weatherProfile'],
      tripBudgetUsd }, 'Plan settings saved. Customized activity traveler counts were kept.')
  }

  function closeDrawer() {
    drawer.current?.close()
    setDrawerOpen(false)
    drawerTrigger.current?.focus()
  }

  function openEditor(activity: ScheduledActivity, place?: SavedActivity) {
    if (drawerOpen) closeDrawer()
    focusReturn.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setEditor({ activity, place })
  }

  function closeEditor() {
    setEditor(null)
    if (pendingActivity) onPendingHandled()
    requestAnimationFrame(() => (focusReturn.current?.isConnected ? focusReturn.current :
      pendingActivity ? document.querySelector<HTMLElement>('[aria-current=page]') : calendar.current?.querySelector('button'))?.focus())
  }

  function saveActivity(activity: ScheduledActivity) {
    const previous = plan.scheduledActivities.find((item) => item.id === activity.id)
    const routeOrderByDate = previous && previous.date !== activity.date
      ? { ...plan.routeOrderByDate, [previous.date]: (plan.routeOrderByDate[previous.date] ?? []).filter((id) => id !== activity.id) }
      : plan.routeOrderByDate
    const scheduledActivities = previous
      ? plan.scheduledActivities.map((item) => item.id === activity.id ? activity : item)
      : [...plan.scheduledActivities, activity]
    writePlan({ ...plan, scheduledActivities, routeOrderByDate }, `${activity.name} ${!previous ? 'scheduled' : previous.date !== activity.date ? 'moved' : 'updated'}.`)
    closeEditor()
  }

  function removeActivity(activity: ScheduledActivity) {
    if (!window.confirm(`Remove ${activity.name} from ${plan.name}?`)) return
    const calendarEvents = { ...plan.calendarEvents }
    if (calendarEvents[activity.id]?.syncStatus === 'current') {
      calendarEvents[activity.id] = { ...calendarEvents[activity.id], syncStatus: 'decision-required' }
    }
    writePlan({ ...plan, calendarEvents,
      scheduledActivities: plan.scheduledActivities.filter((item) => item.id !== activity.id),
      routeOrderByDate: { ...plan.routeOrderByDate, [activity.date]: (plan.routeOrderByDate[activity.date] ?? []).filter((id) => id !== activity.id) },
    }, `${activity.name} removed.`)
    calendar.current?.querySelector('button')?.focus()
  }

  function drop(event: DragEvent, date: string) {
    event.preventDefault()
    const id = event.dataTransfer.getData('application/x-near-me-saved')
    const place = activities.find((activity) => activity.id === id)
    const scheduled = plan.scheduledActivities.find((activity) => activity.id === event.dataTransfer.getData('application/x-near-me-scheduled'))
    if (!place && !scheduled) return
    const next = scheduled ? { ...scheduled, date, timeOccurrence: date === scheduled.date ? scheduled.timeOccurrence : undefined } :
      { ...activityDraft(plan, date, place), durationMinutes: 60 }
    try {
      if (next.timeZone && localOccurrences(next.date, next.startTime, next.timeZone).length === 1) {
        saveActivity(next)
        return
      }
    } catch {
      // The editor asks for a valid location time zone.
    }
    openEditor(next, place ?? activities.find((item) => item.id === next.savedActivityId))
  }

  function calendarKeys(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const next = shiftDate(date, offset)
    if (!days.includes(next)) onChange({ selectedCalendarDate: next })
    requestAnimationFrame(() => calendar.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus())
  }

  function moveWindow(direction: number) {
    if (view === 'month') {
      const first = selected.slice(0, 7) + '-01'
      onChange({ selectedCalendarDate: direction > 0 ? shiftDate(first, 32).slice(0, 7) + '-01' : shiftDate(first, -1).slice(0, 7) + '-01' })
      return
    }
    onChange({ selectedCalendarDate: shiftDate(selected, direction * 7) })
  }

  function forecastFor(activity: ScheduledActivity) {
    return demo && activity.coordinates ? DEMO_WEATHER : forecastByLocation[weatherKey(activity)]?.forecast
  }

  function weather(activity: ScheduledActivity, currentPlan = plan) {
    const latest = forecastByLocation[weatherKey(activity)]
    return weatherFit(activity, currentPlan.weatherProfile, !demo && latest?.freshness === 'stale' ? undefined : forecastFor(activity))
  }

  const ticketTypes = [...new Set([...Object.keys(plan.travelerCounts), ...activities.flatMap((activity) =>
    (activity.providerOffers ?? []).map((offer) => ticketKey(offer.ticketType)))])]
  const filtered = activities.filter((activity) => [activity.name, activity.address, activity.category,
    ...lists.filter((list) => list.activityIds.includes(activity.id)).map((list) => list.name)]
    .some((value) => value.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim())))
  const groups = [...lists.map((list) => ({ id: list.id, name: list.name,
    items: filtered.filter((activity) => list.activityIds.includes(activity.id)) })),
  { id: 'unlisted', name: 'Unlisted activities', items: filtered.filter((activity) => !lists.some((list) => list.activityIds.includes(activity.id))) }]
  const visible = plan.scheduledActivities.filter((activity) => days.includes(activity.date))
  const panel = <><label>Find saved activities<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    {filtered.length === 0 && <p>No saved activities match. Save places in Explore to add them here.</p>}
    {groups.filter((group) => group.items.length).map((group) => <section key={group.id}>
      <h3>{group.name}</h3>
      {group.items.map((place) => <details key={place.id} className="plan-saved-item" draggable onDragStart={(event) =>
        event.dataTransfer.setData('application/x-near-me-saved', place.id)}>
        <summary>{place.name}</summary>
        <p>{place.category} · {place.address}</p>
        {place.reservationRequirement && <p>{place.reservationRequirement}</p>}
        <button type="button" onClick={() => openEditor(activityDraft(plan, selected, place), place)}>Schedule {place.name}</button>
      </details>)}
    </section>)}</>

  const activeEditor = editor ?? (pendingActivity && pendingPlanConfirmed
    ? { activity: activityDraft(plan, selected, pendingActivity), place: pendingActivity } : null)

  return <div className="plan-page">
    {demo && <p className="demo-banner"><strong>Demo data</strong><span>Sample plans, quotes, and forecasts.</span></p>}
    {pendingActivity && !pendingPlanConfirmed && <dialog ref={pendingPlanDialog} className="plan-dialog"
      aria-labelledby="pending-plan-title" onCancel={(event) => {
        event.preventDefault()
        onPendingHandled()
      }}>
      <form onSubmit={(event) => {
        event.preventDefault()
        const destination = plans.find((item) => item.id === (pendingPlanId || plan.id))
        if (!destination) {
          setMessage('Choose an available plan before scheduling this activity.')
          return
        }
        selectPlan(destination)
        setPendingPlanConfirmed(true)
      }}>
        <div className="section-heading-row"><h2 id="pending-plan-title">Choose a plan for {pendingActivity.name}</h2>
          <button type="button" onClick={onPendingHandled}>Cancel</button></div>
        <p>Select the destination plan before setting this activity’s date and time. Other plans will stay unchanged.</p>
        <label>Destination plan<select id="pending-plan-target" value={pendingPlanId || plan.id} onChange={(event) => setPendingPlanId(event.target.value)}>
          {plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <div className="plan-actions">
          <button className="primary-button" type="submit">Continue to schedule</button>
          <button type="button" onClick={onPendingHandled}>Cancel</button>
        </div>
      </form>
    </dialog>}
    <div className="plan-card plan-actions">
      <label>Selected plan<select value={plan.id} onChange={(event) => selectPlan(plans.find((item) => item.id === event.target.value)!)}>
        {plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <button type="button" onClick={createPlan}>New plan</button>
      <button type="button" onClick={duplicatePlan}>Duplicate plan</button>
      <button type="button" onClick={() => {
        if (!window.confirm(`Delete ${plan.name} and its scheduled activities?`)) return
        const next = plans.filter((item) => item.id !== plan.id)
        if (!next.length) next.push(newPlan('Plan A'))
        const unresolvedEvents: AppState['calendarTombstones'] = Object.entries(plan.calendarEvents)
          .filter(([, mapping]) => mapping.syncStatus !== 'kept-outside-plan')
          .map(([activityId, mapping]) => ({
            id: crypto.randomUUID(),
            planName: plan.name,
            activityName: plan.scheduledActivities.find((activity) => activity.id === activityId)?.name ??
              'Removed activity',
            eventId: mapping.eventId,
            syncStatus: mapping.syncStatus === 'deletion-failed' ? 'deletion-failed' : 'decision-required',
          }))
        onChange({
          plans: next,
          selectedPlanId: next[0].id,
          selectedCalendarDate: next[0].dateRange.startDate,
          calendarTombstones: [...state.calendarTombstones, ...unresolvedEvents],
        })
        setMessage(unresolvedEvents.length
          ? `${plan.name} deleted. ${unresolvedEvents.length} external calendar reference${unresolvedEvents.length === 1 ? ' was' : 's were'} preserved; synchronization and reconciliation are out of scope.`
          : `${plan.name} deleted.`)
      }}>Delete plan</button>
      <button type="button" aria-expanded={comparison} onClick={() => setComparison(!comparison)}>{comparison ? 'Close comparison' : 'Compare Plans'}</button>
      <button type="button" onClick={() => {
        onViewTrip(plan)
      }}>View Trip</button>
    </div>
    <p className="plan-status" role="status">{message}</p>
    {comparison && <section className="plan-card" aria-label="Plan comparison">
      <h2>Compare plans</h2>{demo && <p>Demo data</p>}
      <div className="plan-comparison">{plans.map((item) => <article key={item.id}>
        <h3>{item.name}</h3><p>{profiles[item.weatherProfile]}{planWeather(item.scheduledActivities.map((activity) => weather(activity, item).label)) &&
          ' · ' + planWeather(item.scheduledActivities.map((activity) => weather(activity, item).label))}</p>
        <p>{item.scheduledActivities.length} scheduled activities</p>
        <p>Known cost · <Cost activities={item.scheduledActivities} /></p>
        <p role="status">{demo ? demoTravelSummary(item) :
          (routeSummaries?.key === comparisonRoutes ? routeSummaries.summaries[item.id] : undefined) ?? 'Calculating estimated travel time…'}</p>
        <p><Budget plan={item} /></p>
      </article>)}</div>
    </section>}
    <form className="plan-card" key={JSON.stringify([plan.id, plan.name, plan.dateRange, plan.weatherProfile, plan.tripBudgetUsd, plan.travelerCounts, displayCurrency, currencies.timestamp])} onSubmit={saveSettings}>
      <h2>Plan settings</h2><p className="field-note">Traveler changes apply to new activities and matching counts on existing activities.</p>
      <div className="plan-fields">
        <label>Plan name<input name="name" required maxLength={40} defaultValue={plan.name} /></label>
        <label>Trip start date<input name="start" required type="date" min="1900-01-01" max="9999-12-01" defaultValue={plan.dateRange.startDate} /></label>
        <label>Trip length (days)<input name="length" required type="number" min={1} max={30} defaultValue={plan.dateRange.lengthDays} /></label>
        <label>Weather profile<select name="profile" defaultValue={plan.weatherProfile}>{Object.entries(profiles).map(([value, label]) =>
          <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Trip budget ({displayCurrency === 'USD' || displayRate(currencies, displayCurrency) ? displayCurrency : 'USD'})
          <input name="budget" type="number" min={0}
            max={100000 * (displayRate(currencies, displayCurrency)?.unitsPerUnit ?? 1)}
            step={10 ** -(new Intl.NumberFormat(undefined, {
              style: 'currency',
              currency: displayRate(currencies, displayCurrency) ? displayCurrency : 'USD',
            }).resolvedOptions().maximumFractionDigits ?? 2)}
            defaultValue={plan.tripBudgetUsd === undefined ? undefined : formatCurrencyInput(
              usdToDisplay(plan.tripBudgetUsd, currencies, displayCurrency) ?? plan.tripBudgetUsd,
              displayRate(currencies, displayCurrency) ? displayCurrency : 'USD',
            )} />
          {displayCurrency !== 'USD' && !displayRate(currencies, displayCurrency) &&
            <small>Conversion unavailable; enter the budget in USD.</small>}
          {plan.tripBudgetUsd !== undefined && <small><DisplayPrice usd={plan.tripBudgetUsd} /></small>}</label>
        {ticketTypes.map((type) => <label key={type}>Plan {type} travelers<input required name={'ticket-' + type} type="number" min={0} defaultValue={plan.travelerCounts[type] ?? 0} /></label>)}
      </div>
      <button className="primary-button" type="submit">Save plan settings</button>
    </form>
    <div className="plan-workspace">
      <aside className="plan-card plan-saved-desktop" aria-label="Saved activities"><h2>Saved activities</h2>{panel}</aside>
      <button ref={drawerTrigger} className="plan-saved-trigger" type="button" aria-haspopup="dialog" onClick={() => setDrawerOpen(true)}>Open saved activities</button>
      {drawerOpen && <dialog ref={drawer} className="plan-dialog" aria-labelledby="saved-drawer-title" onCancel={(event) => {
        event.preventDefault(); closeDrawer()
      }}><div className="section-heading-row"><h2 id="saved-drawer-title">Saved activities</h2><button type="button" onClick={closeDrawer}>Close</button></div>{panel}</dialog>}
      <section className="plan-card plan-calendar" aria-label="Planning calendar">
        <div className="plan-actions">
          <button type="button" onClick={() => moveWindow(-1)}>Previous</button>
          <button type="button" onClick={() => onChange({ selectedCalendarDate: dateKey() })}>Today</button>
          <button type="button" onClick={() => moveWindow(1)}>Next</button>
          <label>Calendar date<input type="date" min="1900-01-01" max="9999-12-01" value={selected}
            onChange={(event) => { if (event.target.validity.valid && event.target.value) onChange({ selectedCalendarDate: event.target.value }) }} /></label>
          <label>Calendar view<select value={view} onChange={(event) => onChange({ calendarView: event.target.value as typeof view })}>
            <option value="seven">7-day</option><option value="week">Week</option><option value="month">Month</option></select></label>
          <label>Time format<select value={state.timeFormat} onChange={(event) => onChange({ timeFormat: event.target.value as AppState['timeFormat'] })}>
            <option value="device">Device default</option><option value="12-hour">12-hour</option><option value="24-hour">24-hour</option></select></label>
          <button className="primary-button" type="button" onClick={() => openEditor(activityDraft(plan, selected))}>Add activity</button>
        </div>
        <h2>{dateLabel(days[0])} – {dateLabel(days.at(-1)!)}</h2>
        <p>{profiles[plan.weatherProfile]}{planWeather(plan.scheduledActivities.map((item) => weather(item).label)) &&
          ' · ' + planWeather(plan.scheduledActivities.map((item) => weather(item).label))}</p>
        {weatherLoading && <p role="status">Loading weather…</p>}
        {weatherError && <p role="status">Some forecasts could not load. <button type="button" onClick={() => setWeatherRetry((value) => value + 1)}>Retry weather</button></p>}
        <div className="plan-days" ref={calendar}>{days.map((date) => <section className="plan-day" key={date}
          onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, date)}>
          <button className="plan-day-button" type="button" data-day={date} aria-label={`Add activity on ${dateLabel(date, { dateStyle: 'full' })}`}
            aria-current={date === selected ? 'date' : undefined} onKeyDown={(event) => calendarKeys(event, date)} onClick={() => {
              openEditor(activityDraft(plan, date))
            }}>{dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric' })}</button>
          {visible.filter((activity) => activity.date === date).sort((a, b) => a.startTime.localeCompare(b.startTime)).map((activity) => {
            const end = activityEnd(activity)
            const fit = weather(activity)
            const forecast = forecastFor(activity)
            const originalTotals = activityCost(activity).originalTotals
            return <article key={activity.id} className="plan-event" draggable onDragStart={(event) =>
              event.dataTransfer.setData('application/x-near-me-scheduled', activity.id)}>
              <button type="button" className="plan-event-title" aria-label={`Edit ${activity.name}`} onClick={() =>
                openEditor(activity, activities.find((place) => place.id === activity.savedActivityId))}>{activity.name}</button>
              <small>{clockLabel(activity.startTime, state.timeFormat)}{end && ` – ${clockLabel(end.time, state.timeFormat)}${end.date !== activity.date ? ' (+ ' + dateLabel(end.date) + ')' : ''}`}
                {activity.timeZone !== browserZone && ` · ${activity.timeZone}`} · {activity.durationMinutes} minutes</small>
              <small>{activity.location}</small>
              <details><summary>Details</summary>
                <p>{openingStatus(activity)}</p>
                {activity.reservationRequirement && <p>{activity.reservationRequirement}
                  {!demo && activity.reservationUrl && /^https?:\/\//i.test(activity.reservationUrl) && <> · <a href={activity.reservationUrl}>Reservation information</a></>}</p>}
                <p>{[fit.label, fit.chance === undefined ? '' : `${fit.chance}% precipitation probability`].filter(Boolean).join(' · ')}</p>
                {fit.rain && <p>Rain notice for outdoor activity</p>}
                {fit.hourlyUnavailable && <p>Hourly forecast unavailable</p>}
                 {!demo && <p>{forecastByLocation[weatherKey(activity)]?.freshness === 'stale' ? 'Stale forecast saved from an earlier request' :
                  forecastByLocation[weatherKey(activity)]?.freshness === 'cached' ? 'Cached forecast' :
                    forecast ? 'Fresh forecast' : 'Forecast unavailable'}</p>}
                {forecast && <p>Forecast coverage {dateLabel(forecast.availableStartDate)} – {dateLabel(forecast.availableEndDate)}</p>}
                <p><Cost activities={[activity]} hideUnknown /></p>
                {[...originalTotals].map(([currency, amount]) =>
                  <p key={currency}>Known quoted total in {currency}: {money(amount, currency)}</p>)}
                {activity.selectedOfferSnapshots.map((offer) => <div key={offer.id}>
                  {activity.unmatchedQuoteIds?.includes(offer.id) && <p>Historical quote · No confirmed replacement found</p>}
                  <QuoteDetails offer={offer} count={activity.ticketCounts[ticketKey(offer.ticketType)]} />
                </div>)}
                {activity.availableOffers?.filter((offer) => offer.priceStatus === 'starting' &&
                  !activity.selectedOfferSnapshots.some((snapshot) => snapshot.id === offer.id)).map((offer) =>
                  <QuoteDetails key={offer.id} offer={offer} />)}
              </details>
              <button className="plan-remove-button" type="button" onClick={() => removeActivity(activity)}>Remove from plan</button>
            </article>
          })}
        </section>)}</div>
        <section className="plan-totals" aria-label="Activity costs">
          <h3>Activity costs</h3>
          <ul>{days.map((date) => <li key={date}>{dateLabel(date)} · <Cost activities={visible.filter((activity) => activity.date === date)} /></li>)}</ul>
          {view === 'month' && days.filter((_, index) => index % 7 === 0).map((start) => {
            const end = shiftDate(start, 6)
            return <p key={start}>Week of {dateLabel(start)} known subtotal · <Cost activities={visible.filter((activity) =>
              activity.date >= start && activity.date <= end)} /></p>
          })}
          <p>Visible {view === 'month' ? 'calendar' : 'week'} known subtotal · <Cost activities={visible} /></p>
          <p>Whole-trip known total · <Cost activities={plan.scheduledActivities} /></p>
          <p><Budget plan={plan} /></p>
        </section>
      </section>
    </div>
    {activeEditor && <ActivityEditor initial={activeEditor.activity} place={activeEditor.place} demo={demo} onClose={closeEditor} onSave={saveActivity} />}
  </div>
}
