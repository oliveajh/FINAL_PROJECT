import type { RouteLeg, RouteResult } from '../domain/models'
import type { RouteProvider, RouteRequest } from './contracts'
import { loadGoogleMapsLibraries } from './google-maps'

export class GoogleRouteProvider implements RouteProvider {
  async getRoute(request: RouteRequest): Promise<RouteResult> {
    await loadGoogleMapsLibraries()
    const legs: RouteLeg[] = []
    const unavailableLegs: Array<{ fromStopId: string; toStopId: string }> = []
    let totalDistanceMeters = 0
    let totalDurationSeconds = 0
    const pairs = request.stops.slice(1).map((stop, index) => [request.stops[index], stop])
    if (request.returnToOrigin && request.stops.length > 1) {
      pairs.push([request.stops[request.stops.length - 1], request.stops[0]])
    }

    for (const [from, to] of pairs) {
      try {
        const response = await new google.maps.DirectionsService().route({
          origin: { lat: from.coordinates.latitude, lng: from.coordinates.longitude },
          destination: { lat: to.coordinates.latitude, lng: to.coordinates.longitude },
          travelMode: googleTravelMode(request.travelMode),
          provideRouteAlternatives: false,
        })
        const routeLeg = response.routes[0]?.legs[0]
        if (!routeLeg?.distance || !routeLeg.duration) {
          unavailableLegs.push({ fromStopId: from.id, toStopId: to.id })
          continue
        }
        legs.push({
          fromStopId: from.id,
          toStopId: to.id,
          distanceMeters: routeLeg.distance.value,
          durationSeconds: routeLeg.duration.value,
        })
        totalDistanceMeters += routeLeg.distance.value
        totalDurationSeconds += routeLeg.duration.value
      } catch {
        unavailableLegs.push({ fromStopId: from.id, toStopId: to.id })
      }
    }

    return { legs, totalDistanceMeters, totalDurationSeconds, unavailableLegs }
  }

  async suggestOrder(request: RouteRequest): Promise<string[] | null> {
    if (request.stops.length < 3) return request.stops.map((stop) => stop.id)
    await loadGoogleMapsLibraries()
    const response = await new google.maps.DirectionsService().route({
      origin: { lat: request.stops[0].coordinates.latitude, lng: request.stops[0].coordinates.longitude },
      destination: { lat: request.stops[request.stops.length - 1].coordinates.latitude,
        lng: request.stops[request.stops.length - 1].coordinates.longitude },
      waypoints: request.stops.slice(1, -1).map((stop) => ({
        location: { lat: stop.coordinates.latitude, lng: stop.coordinates.longitude },
        stopover: true,
      })),
      optimizeWaypoints: true,
      travelMode: googleTravelMode(request.travelMode),
    })
    const route = response.routes[0]
    if (!route) return null
    const waypointOrder = route.waypoint_order ?? []
    const middle = request.stops.slice(1, -1)
    return [
      request.stops[0].id,
      ...waypointOrder.map((index) => middle[index]?.id).filter((id): id is string => Boolean(id)),
      request.stops[request.stops.length - 1].id,
    ]
  }
}

function googleTravelMode(mode: RouteRequest['travelMode']) {
  if (mode === 'walking') return google.maps.TravelMode.WALKING
  if (mode === 'bicycling') return google.maps.TravelMode.BICYCLING
  if (mode === 'transit') return google.maps.TravelMode.TRANSIT
  return google.maps.TravelMode.DRIVING
}
