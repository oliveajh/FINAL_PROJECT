import type { DistanceUnit, SearchLocation } from '../domain/models'
import type { ExploreResult } from '../domain/explore'

interface ActivityMapProps {
  center: SearchLocation | null
  radiusMeters: number
  distanceUnit: DistanceUnit
  places: ExploreResult[]
  selectedPlaceId: string | null
  demoMode: boolean
  onSelectPlace: (placeId: string) => void
  onEnableDemo: () => void
}

export function ActivityMap({ center, radiusMeters, distanceUnit }: ActivityMapProps) {
  if (!center) return <div className="map-empty" role="status">Search for a location to see the area on the map.</div>
  const latitudeDelta = Math.max(0.025, radiusMeters / 111_000 * 1.25)
  const longitudeDelta = Math.max(0.025, latitudeDelta / Math.max(0.15, Math.cos(center.latitude * Math.PI / 180)))
  const bbox = [center.longitude - longitudeDelta, center.latitude - latitudeDelta,
    center.longitude + longitudeDelta, center.latitude + latitudeDelta].join('%2C')
  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${center.latitude}%2C${center.longitude}`
  const radius = distanceUnit === 'miles' ? `${(radiusMeters / 1609.344).toFixed(1)} miles` : `${(radiusMeters / 1000).toFixed(1)} kilometers`
  return <div className="google-map-frame osm-map-frame">
    <iframe title={`OpenStreetMap near ${center.label}`} src={embedUrl} loading="lazy" />
    <div className="osm-map-caption">Search area: {radius} · © OpenStreetMap contributors</div>
  </div>
}
