import { useEffect, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { Coordinates, Restaurant } from '../types/restaurant'
import 'leaflet/dist/leaflet.css'

const userIcon = L.divIcon({
  className: 'map-marker map-marker--user',
  html: '<span class="map-marker__pulse"></span><span class="map-marker__dot"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

function restaurantIcon(selected: boolean) {
  return L.divIcon({
    className: `map-marker map-marker--restaurant${selected ? ' is-selected' : ''}`,
    html: '<span class="map-marker__pin"></span>',
    iconSize: [28, 36],
    iconAnchor: [14, 34],
  })
}

function MapController({
  center,
  zoom,
}: {
  center: Coordinates
  zoom: number
}) {
  const map = useMap()

  useEffect(() => {
    map.flyTo([center.lat, center.lng], zoom, { duration: 0.85 })
  }, [center.lat, center.lng, zoom, map])

  return null
}

interface MapViewProps {
  center: Coordinates
  searchCenter: Coordinates
  restaurants: Restaurant[]
  selectedId: string | null
  onSelect: (id: string) => void
}

export function MapView({
  center,
  searchCenter,
  restaurants,
  selectedId,
  onSelect,
}: MapViewProps) {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setReady(true)
  }, [])

  if (!ready) {
    return <div className="map-shell map-shell--loading" aria-hidden />
  }

  return (
    <div className="map-shell">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={15}
        className="map-canvas"
        zoomControl={false}
        attributionControl={false}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>'
        />
        <MapController center={center} zoom={15} />
        <Marker position={[searchCenter.lat, searchCenter.lng]} icon={userIcon}>
          <Popup>搜尋中心</Popup>
        </Marker>
        {restaurants.map((restaurant) => (
          <Marker
            key={restaurant.id}
            position={[restaurant.coordinates.lat, restaurant.coordinates.lng]}
            icon={restaurantIcon(restaurant.id === selectedId)}
            eventHandlers={{
              click: () => onSelect(restaurant.id),
            }}
          >
            <Popup>
              <strong>{restaurant.name}</strong>
              <br />
              {restaurant.category} · ★ {restaurant.rating}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}
