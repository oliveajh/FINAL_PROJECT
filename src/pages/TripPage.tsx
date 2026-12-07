import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ActivityMap } from '../components/ActivityMap'
import { DisplayPrice } from '../components/DisplayPrice'
import type { AppState, Plan, TravelMode } from '../domain/models'
import type { ExploreResult } from '../domain/explore'
import { activityInstants, clockLabel, dateLabel, shiftDate, totals } from '../domain/planning'
import { createIcs } from '../domain/calendar'
import { calculateItineraryRoutes, DemoRouteProvider, OpenStreetMapRouteProvider, orderedActivities, routeStops } from '../services/routing'
import type { RouteResult } from '../domain/models'

export type TripState = Pick<
  AppState,
  'plans' | 'selectedPlanId' | 'calendarTombstones' | 'timeFormat'
>

interface Props {
  state: TripState
  demo: boolean
  onChange: (patch: Partial<TripState>) => void
  onViewPlan: () => void
}

const noTripDays: string[] = []

export function TripPage({ state, demo, onChange, onViewPlan }: Props) {
  const plan = state.plans.find((item) => item.id === state.selectedPlanId) ?? state.plans[0]
  const [route, setRoute] = useState<{ key: string; result: RouteResult } | null>(null)
  const [routeError, setRouteError] = useState<{ key: string; message: string } | null>(null)
  const [routeLoadingKey, setRouteLoadingKey] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<{ key: string; order: string[]; durationSeconds: number } | null>(null)
  const [suggestionMessage, setSuggestionMessage] = useState('')
  const [returnToOrigin, setReturnToOrigin] = useState(false)
  const [calendarMessage, setCalendarMessage] = useState('')
  const routeRequestId = useRef(0)
  const suggestionRequestId = useRef(0)

  const availableDates = useMemo(() => {
    if (!plan) return []
    return Array.from({ length: plan.dateRange.lengthDays }, (_, index) =>
      shiftDate(plan.dateRange.startDate, index))
  }, [plan])

  const selectedDays = plan?.tripPreferences.selectedDays ?? noTripDays
  const routeInputKey = plan ? JSON.stringify({
    planId: plan.id,
    dateRange: plan.dateRange,
    selectedDays,
    travelMode: plan.tripPreferences.travelMode,
    returnToOrigin,
    routeOrderByDate: plan.routeOrderByDate,
    stops: plan.scheduledActivities.map((activity) =>
      [activity.id, activity.date, activity.startTime, activity.coordinates?.latitude, activity.coordinates?.longitude]),
  }) : ''
  const routeInputKeyRef = useRef(routeInputKey)

  const invalidateRouteState = useCallback(() => {
    routeRequestId.current += 1
    suggestionRequestId.current += 1
    setRoute(null)
    setRouteError(null)
    setRouteLoadingKey(null)
    setSuggestion(null)
    setSuggestionMessage('')
  }, [])

  const updatePlanTripPreferences = useCallback((patch: Partial<Plan['tripPreferences']>) => {
    if (!plan) return
    invalidateRouteState()
    const tripPreferences = { ...plan.tripPreferences, ...patch }
    onChange({
      plans: state.plans.map((item) => item.id === plan.id ? { ...item, tripPreferences } : item),
    })
  }, [invalidateRouteState, onChange, plan, state.plans])

  useLayoutEffect(() => {
    routeInputKeyRef.current = routeInputKey
    routeRequestId.current += 1
    suggestionRequestId.current += 1
  }, [routeInputKey])

  if (!plan) {
    return (
      <section className="trip-empty" role="status">
        <h2>No trip plan yet</h2>
        <p>Create a plan in Plan to schedule activities and see it here.</p>
        <button type="button" onClick={onViewPlan}>Open Plan</button>
      </section>
    )
  }

  const visibleDates = availableDates.filter((date) =>
    selectedDays.length === 0 || selectedDays.includes(date))
  const allVisibleActivities = visibleDates.flatMap((date) =>
    orderedActivities(plan, date),
  )
  const hasVisibleActivities = allVisibleActivities.length > 0
  const hasVisibleRouteStops = visibleDates.some((date) => routeStops(plan, date).length > 0)
  const routeProvider = demo ? new DemoRouteProvider() : new OpenStreetMapRouteProvider()
  const mapPlaces: ExploreResult[] = allVisibleActivities
    .filter((activity) => activity.coordinates)
    .map((activity) => ({
      providerPlaceId: activity.savedActivityId ?? activity.id,
      name: activity.name,
      category: 'Scheduled activity',
      categoryId: 'scheduled',
      address: activity.location,
      coordinates: activity.coordinates!,
      providerOffers: activity.availableOffers ?? [],
      distanceMeters: 0,
    }))
  const mapCenter = mapPlaces.length
    ? { label: plan.name, ...mapPlaces[0].coordinates }
    : null

  const visibleRoute = route?.key === routeInputKey ? route.result : null
  const visibleRouteError = routeError?.key === routeInputKey ? routeError.message : ''
  const visibleSuggestion = suggestion?.key === routeInputKey ? suggestion : null
  const routeLoading = routeLoadingKey === routeInputKey
  const stopNames = new Map(plan.scheduledActivities.map((activity) => [activity.id, activity.name]))

  async function calculateRoutes() {
    const requestId = ++routeRequestId.current
    const requestKey = routeInputKey
    setRouteLoadingKey(requestKey)
    setRouteError(null)
    setSuggestionMessage('')
    setRoute(null)
    try {
      const { result, error } = await calculateItineraryRoutes(routeProvider, visibleDates.map((date) => ({
        stops: routeStops(plan, date),
        travelMode: plan.tripPreferences.travelMode,
        returnToOrigin,
      })))
      if (requestId !== routeRequestId.current || routeInputKeyRef.current !== requestKey) return
      setRoute({ key: requestKey, result })
      if (result.legs.length === 0) {
        setRouteError({ key: requestKey, message: error ?? 'No route leg could be calculated. Confirm activity locations and try again.' })
      }
    } catch (error) {
      if (requestId === routeRequestId.current && routeInputKeyRef.current === requestKey) {
        setRouteError({
          key: requestKey,
          message: error instanceof Error ? error.message : 'Route data could not be loaded.',
        })
      }
    } finally {
      if (requestId === routeRequestId.current) setRouteLoadingKey(null)
    }
  }

  async function requestSuggestion() {
    const requestId = ++suggestionRequestId.current
    const requestKey = routeInputKey
    setSuggestionMessage('')
    setSuggestion(null)
    if (visibleDates.length !== 1) {
      setSuggestionMessage('Choose one day before requesting a route-order suggestion.')
      return
    }
    const stops = routeStops(plan, visibleDates[0])
    if (stops.length < 3) {
      setSuggestionMessage('Add at least three located stops to request a suggestion.')
      return
    }
    try {
      const next = await routeProvider.suggestOrder({
        stops,
        travelMode: plan.tripPreferences.travelMode,
        returnToOrigin,
      })
      if (requestId !== suggestionRequestId.current || routeInputKeyRef.current !== requestKey) return
      if (!next) {
        setSuggestionMessage('Route order suggestions unavailable.')
      } else {
        const preview = await routeProvider.getRoute({
          stops: next.map((id) => stops.find((stop) => stop.id === id)!),
          travelMode: plan.tripPreferences.travelMode,
          returnToOrigin,
        })
        if (requestId !== suggestionRequestId.current || routeInputKeyRef.current !== requestKey) return
        const expectedLegs = next.length - (returnToOrigin ? 0 : 1)
        if (preview.legs.length !== expectedLegs) {
          setSuggestionMessage('Route order suggestions unavailable.')
          return
        }
        setSuggestion({ key: requestKey, order: next, durationSeconds: preview.totalDurationSeconds })
      }
    } catch {
      if (requestId === suggestionRequestId.current && routeInputKeyRef.current === requestKey) {
        setSuggestionMessage('Route order suggestions unavailable.')
      }
    }
  }

  function applySuggestion() {
    if (!visibleSuggestion || visibleDates.length !== 1) return
    const date = visibleDates[0]
    invalidateRouteState()
    onChange({
      plans: state.plans.map((item) => item.id === plan.id
        ? { ...item, routeOrderByDate: { ...item.routeOrderByDate, [date]: visibleSuggestion.order } }
        : item),
    })
    setSuggestion(null)
    setSuggestionMessage('Suggested route order applied.')
  }

  function moveStop(date: string, activityId: string, direction: -1 | 1) {
    const activities = orderedActivities(plan, date)
    const index = activities.findIndex((activity) => activity.id === activityId)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= activities.length) return
    const reordered = [...activities]
    const [item] = reordered.splice(index, 1)
    reordered.splice(nextIndex, 0, item)
    invalidateRouteState()
    onChange({
      plans: state.plans.map((candidate) => candidate.id === plan.id
        ? { ...candidate, routeOrderByDate: {
          ...candidate.routeOrderByDate,
          [date]: reordered.map((activity) => activity.id),
        } }
        : candidate),
    })
  }

  function downloadIcs() {
    const result = createIcs(plan)
    const blob = new Blob([result.content], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${plan.name.replace(/[^a-z0-9_-]+/gi, '-') || 'near-me-trip'}.ics`
    anchor.click()
    URL.revokeObjectURL(url)
    setCalendarMessage(result.unresolved.length
      ? `Downloaded .ics with ${plan.scheduledActivities.length - result.unresolved.length} activities. ${result.unresolved.length} activities could not be resolved.`
      : `Downloaded .ics for ${plan.scheduledActivities.length} activities. This is a one-time import, not calendar synchronization.`)
  }

  function simulateCalendarSave() {
    setCalendarMessage(`Demo: No real Google Calendar event was created for ${plan.name}.`)
  }

  return (
    <section className="trip-page" aria-label={`${plan.name} trip`}>
      {demo && <p className="demo-data-label">Demo data</p>}
      <div className="trip-toolbar">
        <label>
          Selected plan
          <select value={plan.id} onChange={(event) => {
            invalidateRouteState()
            onChange({ selectedPlanId: event.target.value })
          }}>
            {state.plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>
          Travel mode
          <select value={plan.tripPreferences.travelMode} onChange={(event) =>
            updatePlanTripPreferences({ travelMode: event.target.value as TravelMode })}>
            <option value="driving">Driving</option>
            <option disabled={!demo} value="walking">Walking{demo ? '' : ' (Demo only)'}</option>
            <option disabled={!demo} value="bicycling">Bicycling{demo ? '' : ' (Demo only)'}</option>
            <option disabled={!demo} value="transit">Transit{demo ? '' : ' (Demo only)'}</option>
          </select>
        </label>
        <label className="trip-return">
          <input type="checkbox" checked={returnToOrigin} onChange={(event) => {
            invalidateRouteState()
            setReturnToOrigin(event.target.checked)
          }} />
          Return to starting location
        </label>
      </div>
      {!demo && <p className="field-note">Live routing supports driving only. Walking, bicycling, and transit are available in Demo.</p>}

      <fieldset className="trip-day-controls">
        <legend>Days to display</legend>
        <button type="button" onClick={() => updatePlanTripPreferences({ selectedDays: availableDates })}>All days</button>
        {availableDates.map((date) => (
          <label key={date}>
            <input
              type="checkbox"
              checked={visibleDates.includes(date)}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...visibleDates, date].filter((item, index, list) => list.indexOf(item) === index).sort()
                  : visibleDates.filter((item) => item !== date)
                updatePlanTripPreferences({ selectedDays: next })
              }}
            />
            {dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric' })}
          </label>
        ))}
      </fieldset>

      <div className="trip-workspace">
        <div className="trip-map" aria-label="Trip locations map">
          <ActivityMap
            showTiles={!demo}
            center={mapCenter}
            radiusMeters={25_000}
            distanceUnit="miles"
            places={mapPlaces}
            selectedPlaceId={null}
            onSelectPlace={() => undefined}
          />
        </div>
        <aside className="trip-itinerary" aria-label="Trip itinerary">
          {visibleDates.map((date) => {
            const activities = orderedActivities(plan, date)
            const dayCost = totals(activities)
            return (
              <section className="trip-day-card" key={date}>
                <h2>{dateLabel(date)}</h2>
                {activities.length === 0 && <p>No activities in this plan date range.</p>}
                {activities.map((activity, index) => (
                  <article className="trip-stop" key={activity.id}>
                    <div className="trip-stop-heading">
                      <strong>{index + 1}. {activity.name}</strong>
                      <span>{clockLabel(activity.startTime, state.timeFormat)}</span>
                    </div>
                    <p>{activity.location}</p>
                    {activity.coordinates
                      ? <small>{activity.coordinates.latitude.toFixed(4)}, {activity.coordinates.longitude.toFixed(4)} · confirmed location</small>
                      : <small className="trip-warning">Location not confirmed · routing unavailable</small>}
                    {activityInstants(activity) === null && <p className="trip-warning">Stored time could not be resolved.</p>}
                    <div className="trip-stop-controls">
                      <button type="button" aria-label={`Move ${activity.name} earlier`} disabled={index === 0}
                        onClick={() => moveStop(date, activity.id, -1)}>Move up</button>
                      <button type="button" aria-label={`Move ${activity.name} later`} disabled={index === activities.length - 1}
                        onClick={() => moveStop(date, activity.id, 1)}>Move down</button>
                    </div>
                  </article>
                ))}
                <p className="trip-day-budget">
                  Day known cost: {dayCost.unknown ? 'Cost unknown' : <DisplayPrice usd={dayCost.usd} />}
                  {dayCost.unknown > 0 && ` · ${dayCost.unknown} activities with unknown costs`}
                </p>
              </section>
            )
          })}
          <p className="trip-total">Trip known cost: <DisplayPrice usd={totals(allVisibleActivities).usd} /></p>
        </aside>
      </div>

      <div className="trip-actions">
        <button type="button" onClick={() => void calculateRoutes()} disabled={routeLoading || !hasVisibleRouteStops}>
          {routeLoading ? 'Calculating route…' : 'Calculate route'}
        </button>
        <button type="button" onClick={() => void requestSuggestion()} disabled={!hasVisibleRouteStops}>Suggest route order</button>
        {visibleSuggestion && <button type="button" onClick={applySuggestion}>Apply suggested order</button>}
      </div>
      {visibleSuggestion && <p className="trip-route-status" role="status">
        Suggested order: {visibleSuggestion.order.map((id) => plan.scheduledActivities.find((activity) => activity.id === id)?.name).join(' → ')}
        {' · '}{formatDuration(visibleSuggestion.durationSeconds)}
      </p>}
      <p className="trip-route-status" role="status">
        {!hasVisibleRouteStops
          ? !hasVisibleActivities
            ? 'Add activities to this plan first to calculate a route or suggest an order.'
            : 'Confirm a scheduled activity location before calculating or suggesting a route.'
          : routeLoading
          ? 'Loading route data…'
          : visibleRouteError
            ? visibleRouteError
            : visibleRoute
              ? `Route estimate · ${formatDistance(visibleRoute.totalDistanceMeters)} · ${formatDuration(visibleRoute.totalDurationSeconds)} · ${visibleRoute.legs.length} calculated legs${visibleRoute.unavailableLegs?.length ? ` · ${visibleRoute.unavailableLegs.length} unavailable legs` : ''}`
              : suggestionMessage}
      </p>

      {visibleRoute && (visibleRoute.legs.length > 0 || Boolean(visibleRoute.unavailableLegs?.length)) && (
        <ul aria-label="Estimated route legs">
          {visibleRoute.legs.map((leg, index) => (
            <li key={index}>{stopNames.get(leg.fromStopId)} → {stopNames.get(leg.toStopId)} · {formatDistance(leg.distanceMeters)} · {formatDuration(leg.durationSeconds)}</li>
          ))}
          {visibleRoute.unavailableLegs?.map((leg, index) => (
            <li key={index}>{stopNames.get(leg.fromStopId)} → {stopNames.get(leg.toStopId)} · Route unavailable</li>
          ))}
        </ul>
      )}

      <div className="trip-calendar-actions">
        {demo
          ? <button type="button" onClick={simulateCalendarSave}>Simulate Google Calendar save (Demo)</button>
          : <p className="field-note">Live Google Calendar authorization, synchronization, and event management are out of scope. Use .ics for a one-time calendar import.</p>}
        <button type="button" onClick={downloadIcs}>Download .ics file</button>
        {calendarMessage && <p role="status">{calendarMessage}</p>}
        {!demo && (state.calendarTombstones.length > 0 || Object.keys(plan.calendarEvents).length > 0) &&
          <p className="field-note">Previously saved external calendar references are preserved but not synchronized or reconciled in this release.</p>}
      </div>
    </section>
  )
}

function formatDistance(meters: number) {
  return `${(meters / 1609.344).toFixed(1)} miles`
}

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  return `${minutes} minutes`
}
