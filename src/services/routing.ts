import type { Plan, RouteLeg, RouteResult } from '../domain/models'
import type { RouteProvider, RouteRequest } from './contracts'
import { requestJson } from './request-json.ts'

const speedMph = {
  driving: 30,
  walking: 3,
  bicycling: 12,
  transit: 20,
}

export class DemoRouteProvider implements RouteProvider {
  async getRoute(request: RouteRequest): Promise<RouteResult> {
    const legs: RouteLeg[] = []
    let totalDistanceMeters = 0
    let totalDurationSeconds = 0

    for (let index = 1; index < request.stops.length; index += 1) {
      const from = request.stops[index - 1]
      const to = request.stops[index]
      const distanceMeters = haversineMeters(from.coordinates, to.coordinates)
      const durationSeconds = Math.max(60, Math.round(distanceMeters / 1609.344 / speedMph[request.travelMode] * 3600))
      legs.push({ fromStopId: from.id, toStopId: to.id, distanceMeters, durationSeconds })
      totalDistanceMeters += distanceMeters
      totalDurationSeconds += durationSeconds
    }

    if (request.returnToOrigin && request.stops.length > 1) {
      const from = request.stops[request.stops.length - 1]
      const to = request.stops[0]
      const distanceMeters = haversineMeters(from.coordinates, to.coordinates)
      const durationSeconds = Math.max(60, Math.round(distanceMeters / 1609.344 / speedMph[request.travelMode] * 3600))
      legs.push({ fromStopId: from.id, toStopId: to.id, distanceMeters, durationSeconds })
      totalDistanceMeters += distanceMeters
      totalDurationSeconds += durationSeconds
    }

    return { legs, totalDistanceMeters, totalDurationSeconds }
  }

  async suggestOrder(request: RouteRequest): Promise<string[] | null> {
    if (request.stops.length < 3) return request.stops.map((stop) => stop.id)
    const remaining = request.stops.slice(1).map((stop) => stop.id)
    const ordered: string[] = [request.stops[0].id]
    const available = new Map(request.stops.map((stop) => [stop.id, stop.coordinates]))
    let current = request.stops[0].coordinates
    while (remaining.length) {
      let nearestIndex = 0
      let nearestDistance = Infinity
      remaining.forEach((id, index) => {
        const distance = haversineMeters(current, available.get(id)!)
        if (distance < nearestDistance) {
          nearestDistance = distance
          nearestIndex = index
        }
      })
      const [nextId] = remaining.splice(nearestIndex, 1)
      ordered.push(nextId)
      current = available.get(nextId)!
    }
    return ordered
  }
}

export class UnavailableRouteProvider implements RouteProvider {
  async getRoute(): Promise<RouteResult> {
    throw new Error('Live routing is unavailable until an authorized route service is configured.')
  }
  async suggestOrder(): Promise<string[] | null> {
    return null
  }
}

export class OpenStreetMapRouteProvider implements RouteProvider {
  async getRoute(request: RouteRequest, signal?: AbortSignal): Promise<RouteResult> {
    if (request.travelMode !== 'driving') {
      throw new Error('Live OpenStreetMap directions currently support driving only.')
    }
    const stops = request.returnToOrigin && request.stops.length > 1
      ? [...request.stops, request.stops[0]] : request.stops
    if (stops.length < 2) return { legs: [], totalDistanceMeters: 0, totalDurationSeconds: 0 }
    const coordinates = stops.map((stop) => `${stop.coordinates.longitude},${stop.coordinates.latitude}`).join(';')
    const data = await requestJson(
      `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=false&steps=false`,
      { signal }, 'Driving route', 12_000, (response) => {
        if (!response.ok) throw new Error('OpenStreetMap routing is temporarily unavailable. Try again later.')
      },
    )
    if (!data || typeof data !== 'object' || !('routes' in data) || !Array.isArray(data.routes) || !data.routes[0] || !('legs' in data.routes[0]) || !Array.isArray(data.routes[0].legs)) {
      throw new Error('OpenStreetMap routing returned no route.')
    }
    const routeLegs = data.routes[0].legs as Array<{ distance: number; duration: number } | null>
    const legs: RouteLeg[] = []
    const unavailableLegs: NonNullable<RouteResult['unavailableLegs']> = []
    stops.slice(1).forEach((to, index) => {
      const pair = { fromStopId: stops[index].id, toStopId: to.id }
      const leg = routeLegs[index]
      if (leg && Number.isFinite(leg.distance) && leg.distance >= 0 && Number.isFinite(leg.duration) && leg.duration >= 0) {
        legs.push({ ...pair, distanceMeters: leg.distance, durationSeconds: leg.duration })
      } else {
        unavailableLegs.push(pair)
      }
    })
    return { legs, unavailableLegs, totalDistanceMeters: legs.reduce((sum, leg) => sum + leg.distanceMeters, 0),
      totalDurationSeconds: legs.reduce((sum, leg) => sum + leg.durationSeconds, 0) }
  }

  async suggestOrder(request: RouteRequest): Promise<string[] | null> {
    if (request.stops.length < 3) return request.stops.map((stop) => stop.id)
    if (request.travelMode !== 'driving') return null
    // A small day can be optimized exactly from pairwise road times.
    // OSRM Trip's open-route mode pins both endpoints, but only our origin is fixed.
    if (request.stops.length > 8) return null
    const coords = request.stops.map((stop) => `${stop.coordinates.longitude},${stop.coordinates.latitude}`).join(';')
    const data = await requestJson(
      `https://router.project-osrm.org/table/v1/driving/${coords}?annotations=duration`,
      {}, 'Route suggestions', 12_000, (response) => {
        if (!response.ok) throw new Error('Route order suggestions unavailable.')
      },
    )
    if (!data || typeof data !== 'object' || !('durations' in data) || !Array.isArray(data.durations)) return null
    const durations = data.durations as unknown[]
    const indices = request.stops.map((_, index) => index)
    let shortest = Infinity
    const best: { order?: number[] } = {}

    function duration(from: number, to: number) {
      const row = durations[from]
      const value: unknown = Array.isArray(row) ? row[to] : undefined
      return typeof value === 'number' && value >= 0 && Number.isFinite(value) ? value : Infinity
    }

    function visit(order: number[], remaining: number[], seconds: number) {
      if (seconds >= shortest) return
      const last = order[order.length - 1]
      if (remaining.length === 0) {
        const total = seconds + (request.returnToOrigin ? duration(last, 0) : 0)
        if (total < shortest) {
          shortest = total
          best.order = order
        }
        return
      }
      for (const next of remaining) {
        visit([...order, next], remaining.filter((index) => index !== next), seconds + duration(last, next))
      }
    }

    visit([0], indices.slice(1), 0)
    return best.order?.map((index) => request.stops[index].id) ?? null
  }
}


export function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const radiusMeters = 6_371_008.8
  const toRadians = (value: number) => value * Math.PI / 180
  const latitude = toRadians(b.latitude - a.latitude)
  const longitude = toRadians(b.longitude - a.longitude)
  const first = Math.sin(latitude / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(longitude / 2) ** 2
  return 2 * radiusMeters * Math.asin(Math.sqrt(first))
}

export function orderedActivities(plan: Plan, date: string) {
  const activities = plan.scheduledActivities.filter((activity) => activity.date === date)
  const order = plan.routeOrderByDate[date] ?? []
  return [...activities].sort((a, b) => {
    const rankA = order.indexOf(a.id)
    const rankB = order.indexOf(b.id)
    return (rankA < 0 ? Number.MAX_SAFE_INTEGER : rankA) -
      (rankB < 0 ? Number.MAX_SAFE_INTEGER : rankB) || a.startTime.localeCompare(b.startTime)
  })
}

export function routeStops(plan: Plan, date: string) {
  return orderedActivities(plan, date)
    .filter((activity) => activity.coordinates)
    .map((activity) => ({
      id: activity.id,
      coordinates: activity.coordinates!,
    }))
}

export async function calculateItineraryRoutes(provider: RouteProvider, requests: RouteRequest[], signal?: AbortSignal) {
  const result: RouteResult & { unavailableLegs: NonNullable<RouteResult['unavailableLegs']> } = {
    legs: [], unavailableLegs: [], totalDistanceMeters: 0, totalDurationSeconds: 0,
  }
  let error: string | undefined
  for (const request of requests) {
    signal?.throwIfAborted()
    if (request.stops.length < 2) continue
    try {
      const day = await provider.getRoute(request, signal)
      result.legs.push(...day.legs)
      result.unavailableLegs.push(...(day.unavailableLegs ?? []))
      result.totalDistanceMeters += day.totalDistanceMeters
      result.totalDurationSeconds += day.totalDurationSeconds
    } catch (failure) {
      signal?.throwIfAborted()
      error ??= failure instanceof Error ? failure.message : 'Route data could not be loaded.'
      const stops = request.returnToOrigin ? [...request.stops, request.stops[0]] : request.stops
      stops.slice(1).forEach((stop, index) => {
        result.unavailableLegs.push({ fromStopId: stops[index].id, toStopId: stop.id })
      })
    }
  }
  return { result, error }
}
