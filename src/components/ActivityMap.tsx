import { useEffect, useRef, useState } from 'react'
import type { DistanceUnit, SearchLocation } from '../domain/models'
import type { ExploreResult } from '../domain/explore'
import {
  isGoogleMapsConfigured,
  loadGoogleMapsLibraries,
} from '../services/google-maps'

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

export function ActivityMap(props: ActivityMapProps) {
  if (!props.center) {
    return (
      <div className="map-empty" role="status">
        Search for a location to see nearby activities on the map.
      </div>
    )
  }

  if (props.demoMode) {
    return <DemoMap {...props} center={props.center} />
  }

  if (!isGoogleMapsConfigured) {
    return (
      <div className="map-empty map-setup-message">
        <p>Live maps need a restricted Google Maps API key.</p>
        <p>Use the offline demo now, or configure the key in your local environment.</p>
        <button className="secondary-button" onClick={props.onEnableDemo} type="button">
          Try offline demo
        </button>
      </div>
    )
  }

  return (
    <GoogleMapCanvas
      {...props}
      center={props.center}
      key={`${props.center.latitude},${props.center.longitude}`}
    />
  )
}

function GoogleMapCanvas({
  center,
  radiusMeters,
  places,
  selectedPlaceId,
  onSelectPlace,
}: ActivityMapProps & { center: SearchLocation }) {
  const elementRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const circleRef = useRef<google.maps.Circle | null>(null)
  const markersRef = useRef<google.maps.Marker[]>([])
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    loadGoogleMapsLibraries()
      .then(({ maps }) => {
        if (cancelled || !elementRef.current) {
          return
        }

        mapRef.current = new maps.Map(elementRef.current, {
          center: { lat: center.latitude, lng: center.longitude },
          zoom: 12,
          mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || undefined,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
        })
        setMapReady(true)
      })
      .catch(() => {
        if (!cancelled) {
          setMapError('Google Maps could not be loaded. Check the local API-key setup and retry.')
        }
      })

    return () => {
      cancelled = true
      markersRef.current.forEach((marker) => marker.setMap(null))
      circleRef.current?.setMap(null)
      markersRef.current = []
      circleRef.current = null
      mapRef.current = null
      setMapReady(false)
    }
  }, [center.latitude, center.longitude])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) {
      return
    }

    circleRef.current?.setMap(null)
    markersRef.current.forEach((marker) => marker.setMap(null))
    markersRef.current = []

    circleRef.current = new google.maps.Circle({
      map,
      center: { lat: center.latitude, lng: center.longitude },
      radius: radiusMeters,
      strokeColor: '#be6243',
      strokeOpacity: 0.8,
      strokeWeight: 2,
      fillColor: '#be6243',
      fillOpacity: 0.08,
    })
    map.setZoom(zoomForRadius(radiusMeters))

    markersRef.current = places.map((place, index) => {
      const marker = new google.maps.Marker({
        map,
        position: {
          lat: place.coordinates.latitude,
          lng: place.coordinates.longitude,
        },
        title: `${index + 1}. ${place.name}`,
        icon: activityPinIcon(selectedPlaceId === place.providerPlaceId),
        label: {
          text: String(index + 1),
          color: '#28333d',
          fontWeight: '700',
          fontSize: '11px',
        },
      })
      marker.addListener('click', () => onSelectPlace(place.providerPlaceId))
      return marker
    })
  }, [center, mapReady, onSelectPlace, places, radiusMeters, selectedPlaceId])

  return (
    <div className="google-map-frame">
      {mapError ? (
        <div className="map-error" role="alert">{mapError}</div>
      ) : (
        <div
          aria-label={`Map centered near ${center.label}`}
          className="google-map"
          ref={elementRef}
          role="application"
        />
      )}
    </div>
  )
}

function DemoMap({
  center,
  radiusMeters,
  distanceUnit,
  places,
  selectedPlaceId,
  onSelectPlace,
}: ActivityMapProps & { center: SearchLocation }) {
  const radiusInSelectedUnit = distanceUnit === 'miles'
    ? radiusMeters / 1609.344
    : radiusMeters / 1000
  const unitLabel = distanceUnit === 'miles' ? 'miles' : 'kilometers'
  const scale = 155 / Math.max(radiusInSelectedUnit, 0.1)
  const latitudeScale = 69.0
  const longitudeScale = 69.0 * Math.cos((center.latitude * Math.PI) / 180)

  return (
    <div className="demo-map-frame">
      <svg
        aria-label={`Illustrative demo map around ${center.label}, with a ${radiusInSelectedUnit.toFixed(1)} ${unitLabel} search radius`}
        className="demo-map"
        role="img"
        viewBox="0 0 640 420"
      >
        <rect width="640" height="420" fill="#e7e5d5" />
        <path className="map-park" d="M25 35h160v108H25zM395 54h200v120H395zM74 277h176v101H74zM422 264h168v112H422z" />
        <path className="map-water" d="M0 221c87-24 112 18 179 2 65-15 93-57 157-30s105 51 164 26 88-38 140-29v74c-60-8-94 18-155 38-71 24-113-21-170-32-66-13-102 44-177 35-58-7-84-30-138-15z" />
        <path className="map-road" d="M-20 177 660 119M-12 340 657 204M84-18 205 444M475-10 355 440" />
        <circle
          className="map-radius"
          cx="320"
          cy="210"
          r={Math.min(190, radiusInSelectedUnit * scale)}
        />
        <circle className="map-center" cx="320" cy="210" r="8" />
        <text className="map-caption" x="24" y="397">
          Illustrative demo map · search area {radiusInSelectedUnit.toFixed(1)} {unitLabel}
        </text>
      </svg>
      {places.map((place, index) => {
        const latitudeDelta = place.coordinates.latitude - center.latitude
        const longitudeDelta = place.coordinates.longitude - center.longitude
        const x = 320 + longitudeDelta * longitudeScale * scale
        const y = 210 - latitudeDelta * latitudeScale * scale
        const left = `${(x / 640) * 100}%`
        const top = `${(y / 420) * 100}%`

        return (
          <button
            aria-label={`Show ${place.name} on the map`}
            aria-pressed={selectedPlaceId === place.providerPlaceId}
            className={`demo-map-marker${selectedPlaceId === place.providerPlaceId ? ' is-selected' : ''}`}
            key={place.providerPlaceId}
            onClick={() => onSelectPlace(place.providerPlaceId)}
            style={{ left, top }}
            type="button"
          >
            <span aria-hidden="true">{index + 1}</span>
          </button>
        )
      })}
      <span className="demo-map-center-label">{center.label}</span>
    </div>
  )
}

function activityPinIcon(isSelected: boolean): google.maps.Icon {
  const fill = isSelected ? '#28333d' : '#be6243'
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="44" viewBox="0 0 36 44">
      <path d="M18 1C8.6 1 1 8.6 1 18c0 12 17 25 17 25s17-13 17-25C35 8.6 27.4 1 18 1Z" fill="${fill}" stroke="#fff" stroke-width="2"/>
      <circle cx="18" cy="17" r="11" fill="#fff"/>
    </svg>
  `
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(36, 44),
    anchor: new google.maps.Point(18, 43),
    labelOrigin: new google.maps.Point(18, 17),
  }
}

function zoomForRadius(radiusMeters: number): number {
  return Math.max(2, Math.min(15, 15 - Math.log2(Math.max(radiusMeters / 1000, 1))))
}
