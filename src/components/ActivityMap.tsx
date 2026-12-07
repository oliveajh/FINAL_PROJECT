import { useEffect } from 'react'
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { DistanceUnit, SearchLocation } from '../domain/models'
import type { ExploreResult } from '../domain/explore'

interface ActivityMapProps {
  center: SearchLocation | null
  radiusMeters: number
  distanceUnit: DistanceUnit
  showTiles: boolean
  places: ExploreResult[]
  selectedPlaceId: string | null
  onSelectPlace: (placeId: string) => void
}

export function ActivityMap({ center, radiusMeters, distanceUnit, showTiles, places, selectedPlaceId, onSelectPlace }: ActivityMapProps) {
  const mapCenter = center ?? { label: 'Provo, Utah', latitude: 40.2338, longitude: -111.6585 }
  const radius = distanceUnit === 'miles' ? `${(radiusMeters / 1609.344).toFixed(1)} miles` : `${(radiusMeters / 1000).toFixed(1)} kilometers`
  return <div className="google-map-frame osm-map-frame">
    <MapContainer center={[mapCenter.latitude, mapCenter.longitude]} zoom={center ? zoomForRadius(radiusMeters) : 11} scrollWheelZoom className="openstreetmap-map">
      {showTiles && <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />}
      <MapViewport center={mapCenter} radiusMeters={center ? radiusMeters : 0} />
      {center && <Circle center={[center.latitude, center.longitude]} radius={radiusMeters} pathOptions={{ color: '#be6243', fillOpacity: 0.08 }} />}
      {places.map((place, index) => <Marker
        key={place.providerPlaceId}
        position={[place.coordinates.latitude, place.coordinates.longitude]}
        icon={activityIcon(index + 1, selectedPlaceId === place.providerPlaceId)}
        eventHandlers={{ click: () => onSelectPlace(place.providerPlaceId) }}
      ><Popup><strong>{index + 1}. {place.name}</strong><br />{place.category}</Popup></Marker>)}
    </MapContainer>
    <div className="osm-map-caption">{center ? `Requested search area: ${radius} around ${center.label}` : 'Map ready · Search a location to find nearby activities'}{showTiles && ' · © OpenStreetMap contributors'}</div>
  </div>
}

function MapViewport({ center, radiusMeters }: { center: SearchLocation; radiusMeters: number }) {
  const map = useMap()
  useEffect(() => {
    map.setView([center.latitude, center.longitude], radiusMeters > 0 ? zoomForRadius(radiusMeters) : 11)
  }, [center.latitude, center.longitude, map, radiusMeters])
  return null
}

function activityIcon(number: number, selected: boolean) {
  return L.divIcon({
    className: `osm-activity-marker${selected ? ' is-selected' : ''}`,
    html: `<span>${number}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

function zoomForRadius(radiusMeters: number) {
  return Math.max(2, Math.min(16, Math.round(15 - Math.log2(Math.max(radiusMeters / 1000, 1)))))
}
