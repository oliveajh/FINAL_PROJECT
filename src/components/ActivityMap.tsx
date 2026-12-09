import { useEffect, useState } from 'react'
import { Circle, GeoJSON, MapContainer, Marker, Pane, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { FeatureCollection } from 'geojson'
import { DEMO_LOCATIONS } from '../demo/demo-data'
import demoBasemaps from '../demo/basemap.json'
import { haversineMeters, type ExploreResult } from '../domain/explore'
import 'leaflet/dist/leaflet.css'
import type { DistanceUnit, SearchLocation } from '../domain/models'

interface ActivityMapProps {
  center: SearchLocation | null
  radiusMeters: number
  distanceUnit: DistanceUnit
  demo: boolean
  places: ExploreResult[]
  selectedPlaceId: string | null
  onSelectPlace: (placeId: string) => void
}

const censusAttribution = '<a href="https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html">U.S. Census Bureau TIGER/Line</a>'
const basemaps: Record<string, FeatureCollection> = demoBasemaps as Record<string, FeatureCollection>

export function ActivityMap({ center, radiusMeters, distanceUnit, demo, places, selectedPlaceId, onSelectPlace }: ActivityMapProps) {
  const mapCenter = center ?? { label: 'Provo, Utah', latitude: 40.2338, longitude: -111.6585 }
  const [demoTilesAvailable, setDemoTilesAvailable] = useState(() => navigator.onLine)
  useEffect(() => {
    if (!demo) return
    const updateConnection = () => setDemoTilesAvailable(navigator.onLine)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    return () => {
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [demo])
  const showTiles = !demo || demoTilesAvailable
  const demoArea = demo ? DEMO_LOCATIONS.find((area) => haversineMeters(area, mapCenter) < 25_000) : undefined
  const demoBasemap = demoArea ? basemaps[demoArea.label] : null
  const radius = distanceUnit === 'miles' ? `${(radiusMeters / 1609.344).toFixed(1)} miles` : `${(radiusMeters / 1000).toFixed(1)} kilometers`
  return <>
    <div className="osm-map-frame">
      <MapContainer center={[mapCenter.latitude, mapCenter.longitude]} zoom={center ? zoomForRadius(radiusMeters) : 11}
        scrollWheelZoom className={demo ? 'openstreetmap-map offline-basemap' : 'openstreetmap-map'}>
        {showTiles && <TileLayer
          eventHandlers={demo ? { tileerror: () => setDemoTilesAvailable(false) } : undefined}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />}
        {demoBasemap && <Pane name="offline-geography" style={{ zIndex: 190, pointerEvents: 'none' }}>
          <GeoJSON key={demoArea?.label} data={demoBasemap} attribution={censusAttribution} interactive={false}
            style={(feature) => {
              if (feature?.properties.kind === 'water') return { stroke: false, fillColor: '#8abbd1', fillOpacity: 0.8 }
              return feature?.properties.kind === 'primary'
                ? { color: '#c08749', weight: 2.5, opacity: 0.85 }
                : { color: '#aa9e84', weight: 1.25, opacity: 0.8 }
            }}
          />
        </Pane>}
        <MapViewport center={mapCenter} radiusMeters={center ? radiusMeters : 0} />
        {center && <Circle center={[center.latitude, center.longitude]} radius={radiusMeters} pathOptions={{ color: '#be6243', fillOpacity: 0.08 }} />}
        {places.map((place, index) => <Marker
          key={place.providerPlaceId}
          position={[place.coordinates.latitude, place.coordinates.longitude]}
          icon={activityIcon(index + 1, selectedPlaceId === place.providerPlaceId)}
          eventHandlers={{ click: () => onSelectPlace(place.providerPlaceId) }}
        ><Popup><strong>{index + 1}. {place.name}</strong><br />{place.category}</Popup></Marker>)}
      </MapContainer>
    </div>
    <div className="osm-map-caption">
      {center ? `Requested search area: ${radius} around ${center.label}` : 'Map ready · Search a location to find nearby activities'}
      {!showTiles && ' · Offline map of Demo areas'}
    </div>
  </>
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
