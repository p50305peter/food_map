import { useEffect, useRef, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { Marker as LeafletMarker } from 'leaflet'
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

function MapFocus({
  center,
  restaurants,
  selectedId,
  mode,
}: {
  center: Coordinates
  restaurants: Restaurant[]
  selectedId: string | null
  mode: 'search' | 'select'
}) {
  const map = useMap()

  useEffect(() => {
    if (mode === 'select' && selectedId) {
      const selected = restaurants.find((item) => item.id === selectedId)
      if (selected) {
        map.flyTo(
          [selected.coordinates.lat, selected.coordinates.lng],
          Math.max(map.getZoom(), 16),
          { duration: 0.7 },
        )
      }
      return
    }

    if (restaurants.length === 0) {
      map.flyTo([center.lat, center.lng], 15, { duration: 0.85 })
      return
    }

    const bounds = L.latLngBounds([
      [center.lat, center.lng],
      ...restaurants.map(
        (restaurant) =>
          [restaurant.coordinates.lat, restaurant.coordinates.lng] as [
            number,
            number,
          ],
      ),
    ])
    map.flyToBounds(bounds.pad(0.18), { duration: 0.85, maxZoom: 16 })
  }, [center.lat, center.lng, restaurants, selectedId, mode, map])

  return null
}

function RestaurantMarker({
  restaurant,
  selected,
  onSelect,
}: {
  restaurant: Restaurant
  selected: boolean
  onSelect: (id: string) => void
}) {
  const markerRef = useRef<LeafletMarker | null>(null)

  useEffect(() => {
    const marker = markerRef.current
    if (!marker) return
    marker.setIcon(restaurantIcon(selected))
    if (selected) {
      marker.openPopup()
    }
  }, [selected])

  return (
    <Marker
      ref={markerRef}
      position={[restaurant.coordinates.lat, restaurant.coordinates.lng]}
      icon={restaurantIcon(selected)}
      eventHandlers={{
        click: () => onSelect(restaurant.id),
      }}
    >
      <Popup>
        <strong>{restaurant.name}</strong>
        <br />
        {restaurant.category}
        {restaurant.rating > 0 ? ` · ★ ${restaurant.rating.toFixed(1)}` : ''}
        <br />
        <span>{restaurant.address}</span>
      </Popup>
    </Marker>
  )
}

interface MapViewProps {
  center: Coordinates
  searchCenter: Coordinates
  restaurants: Restaurant[]
  selectedId: string | null
  focusMode: 'search' | 'select'
  onSelect: (id: string) => void
}

export function MapView({
  center,
  searchCenter,
  restaurants,
  selectedId,
  focusMode,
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
        <MapFocus
          center={searchCenter}
          restaurants={restaurants}
          selectedId={selectedId}
          mode={focusMode}
        />
        <Marker
          key={`search-${searchCenter.lat}-${searchCenter.lng}`}
          position={[searchCenter.lat, searchCenter.lng]}
          icon={userIcon}
        >
          <Popup>搜尋中心</Popup>
        </Marker>
        {restaurants.map((restaurant) => (
          <RestaurantMarker
            key={`${restaurant.id}-${restaurant.coordinates.lat}-${restaurant.coordinates.lng}`}
            restaurant={restaurant}
            selected={restaurant.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </MapContainer>
    </div>
  )
}
