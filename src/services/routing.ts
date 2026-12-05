import type { RouteLeg, RouteResult } from '../domain/models'
import type { RouteProvider, RouteRequest } from './contracts'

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
  async getRoute(request: RouteRequest): Promise<RouteResult> {
    if (request.travelMode !== 'driving') {
      throw new Error('Live OpenStreetMap directions currently support driving only.')
    }
    const stops = request.returnToOrigin && request.stops.length > 1
      ? [...request.stops, request.stops[0]] : request.stops
    if (stops.length < 2) return { legs: [], totalDistanceMeters: 0, totalDurationSeconds: 0 }
    const coordinates = stops.map((stop) => `${stop.coordinates.longitude},${stop.coordinates.latitude}`).join(';')
    const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=false&steps=false`)
    if (!response.ok) throw new Error('OpenStreetMap routing is temporarily unavailable. Try again later.')
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !('routes' in data) || !Array.isArray(data.routes) || !data.routes[0] || !('legs' in data.routes[0]) || !Array.isArray(data.routes[0].legs)) {
      throw new Error('OpenStreetMap routing returned no route.')
    }
    const routeLegs = data.routes[0].legs as Array<{ distance: number; duration: number }>
    const legs = routeLegs.flatMap((leg, index) => {
      const from = stops[index]
      const to = stops[index + 1]
      return from && to && Number.isFinite(leg.distance) && Number.isFinite(leg.duration)
        ? [{ fromStopId: from.id, toStopId: to.id, distanceMeters: leg.distance, durationSeconds: leg.duration }] : []
    })
    return { legs, totalDistanceMeters: legs.reduce((sum, leg) => sum + leg.distanceMeters, 0),
      totalDurationSeconds: legs.reduce((sum, leg) => sum + leg.durationSeconds, 0) }
  }

  async suggestOrder(request: RouteRequest): Promise<string[] | null> {
    if (request.stops.length < 3) return request.stops.map((stop) => stop.id)
    if (request.travelMode !== 'driving') return null
    const coords = request.stops.map((stop) => `${stop.coordinates.longitude},${stop.coordinates.latitude}`).join(';')
    const response = await fetch(`https://router.project-osrm.org/trip/v1/driving/${coords}?roundtrip=false&source=first&destination=last&overview=false`)
    if (!response.ok) return null
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !('trips' in data) || !Array.isArray(data.trips) || !data.trips[0] || !('waypoints' in data) || !Array.isArray(data.waypoints)) return null
    const order = (data.waypoints as Array<{ waypoint_index: number }>).map((point) => point.waypoint_index)
    if (order.length !== request.stops.length || new Set(order).size !== order.length || order.some((index) => !Number.isInteger(index) || index < 0 || index >= request.stops.length)) return null
    return order.map((index) => request.stops[index].id)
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
