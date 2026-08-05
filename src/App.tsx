import { useEffect, useRef, useState } from 'react'
import { hasGoogleMapsApiKey } from './config/env'
import { MapView } from './components/MapView'
import { RestaurantList } from './components/RestaurantList'
import { SearchBar } from './components/SearchBar'
import {
  getSuggestedLocations,
  resolveLocation,
  searchNearbyRestaurants,
} from './services/places'
import type { Coordinates, PlaceQuery, Restaurant } from './types/restaurant'
import './App.css'

const DEFAULT_CENTER: Coordinates = { lat: 23.9739, lng: 120.982 }

function App() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [searchCenter, setSearchCenter] = useState<Coordinates>(DEFAULT_CENTER)
  const [mapCenter, setMapCenter] = useState<Coordinates>(DEFAULT_CENTER)
  const [locationName, setLocationName] = useState<string | null>(null)
  const [activeQuery, setActiveQuery] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [focusMode, setFocusMode] = useState<'search' | 'select'>('search')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const requestIdRef = useRef(0)
  const apiReady = hasGoogleMapsApiKey()
  const suggestions = getSuggestedLocations()

  useEffect(() => {
    if (!apiReady) {
      setError('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰後重新啟動 npm run dev')
    }
  }, [apiReady])

  async function handleSearch(params: PlaceQuery) {
    if (!apiReady) {
      setError('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰後重新啟動 npm run dev')
      return
    }

    const requestId = ++requestIdRef.current
    const label = params.locationName || params.query || ''

    setLoading(true)
    setError(null)
    setSelectedId(null)
    setFocusMode('search')
    setRestaurants([])
    if (label) setActiveQuery(label)

    try {
      const location = await resolveLocation(params)
      if (requestId !== requestIdRef.current) return

      setSearchCenter(location.coordinates)
      setMapCenter(location.coordinates)
      setLocationName(location.name)
      setHasSearched(true)

      const result = await searchNearbyRestaurants({
        placeId: params.placeId || location.placeId,
        query: params.query,
        coordinates: location.coordinates,
        locationName: location.name,
        radiusMeters: 2000,
      })
      if (requestId !== requestIdRef.current) return

      setSearchCenter(result.location)
      setMapCenter(result.location)
      setLocationName(result.locationName)
      setRestaurants(result.restaurants)
      setFocusMode('search')
      setSelectedId(null)

      if (result.restaurants.length === 0) {
        setError('此地點附近目前找不到餐廳，可換個更精確的地址再試')
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return
      setError(err instanceof Error ? err.message : '搜尋失敗，請稍後再試')
      setRestaurants([])
      setHasSearched(true)
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }

  function handleSelect(id: string) {
    setSelectedId(id)
    setFocusMode('select')
    const restaurant = restaurants.find((r) => r.id === id)
    if (restaurant) {
      setMapCenter(restaurant.coordinates)
    }
  }

  return (
    <div className="app">
      <div className="atmosphere" aria-hidden />

      <header className="top-bar">
        <div className="brand">
          <span className="brand__mark" aria-hidden />
          <div className="brand__text">
            <p className="brand__name">覓食</p>
            <p className="brand__tagline">美食地圖</p>
          </div>
        </div>

        <div className="top-bar__search">
          <SearchBar
            suggestions={suggestions}
            loading={loading}
            onSearch={handleSearch}
            initialQuery=""
            activeQuery={activeQuery}
          />
          {error && (
            <p className="search-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <p
          className={`api-note${apiReady ? ' is-ready' : ' is-missing'}`}
          title={
            apiReady
              ? '資料來源：Google Places Nearby（非假資料）'
              : '請在 .env 設定 VITE_GOOGLE_MAPS_API_KEY'
          }
        >
          {apiReady ? 'Google Places' : '缺少 API Key'}
        </p>
      </header>

      <main className="workspace">
        <section className="map-section" aria-label="地圖">
          {!hasSearched && !loading && (
            <div className="map-hero">
              <h1>輸入任意地址找真實餐廳</h1>
              <p>例如員林火車站、巷口門牌；定位後再查該點 2 公里內餐廳</p>
            </div>
          )}
          <MapView
            center={mapCenter}
            searchCenter={searchCenter}
            restaurants={restaurants}
            selectedId={selectedId}
            focusMode={focusMode}
            onSelect={handleSelect}
          />
        </section>

        <RestaurantList
          restaurants={restaurants}
          locationName={locationName}
          searchCenter={hasSearched ? searchCenter : null}
          selectedId={selectedId}
          loading={loading}
          onSelect={handleSelect}
        />
      </main>
    </div>
  )
}

export default App
