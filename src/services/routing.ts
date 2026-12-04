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
