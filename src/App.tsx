import { startTransition, useEffect, useState } from 'react'
import { hasGoogleMapsApiKey } from './config/env'
import { MapView } from './components/MapView'
import { RestaurantList } from './components/RestaurantList'
import { SearchBar } from './components/SearchBar'
import { getSuggestedLocations, searchNearbyRestaurants } from './services/places'
import type { Coordinates, PlaceQuery, Restaurant } from './types/restaurant'
import './App.css'

const DEFAULT_CENTER: Coordinates = { lat: 25.0478, lng: 121.517 }

function App() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [searchCenter, setSearchCenter] = useState<Coordinates>(DEFAULT_CENTER)
  const [mapCenter, setMapCenter] = useState<Coordinates>(DEFAULT_CENTER)
  const [locationName, setLocationName] = useState<string | null>(null)
  const [activeQuery, setActiveQuery] = useState<string | null>('台北車站')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const apiReady = hasGoogleMapsApiKey()
  const suggestions = getSuggestedLocations()

  useEffect(() => {
    if (!apiReady) {
      setError('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰')
      return
    }
    void handleSearch({ query: '台北車站', locationName: '台北車站' })
    // Mount-only initial search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady])

  async function handleSearch(params: PlaceQuery) {
    if (!apiReady) {
      setError('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰')
      return
    }

    const label = params.locationName || params.query || ''
    setLoading(true)
    setError(null)
    setSelectedId(null)
    if (label) setActiveQuery(label)

    try {
      const result = await searchNearbyRestaurants({
        ...params,
        radiusMeters: 1500,
      })
      startTransition(() => {
        setSearchCenter(result.location)
        setMapCenter(result.location)
        setLocationName(result.locationName)
        setRestaurants(result.restaurants)
        setHasSearched(true)
        setSelectedId(null)
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '搜尋失敗，請稍後再試')
      setRestaurants([])
      setHasSearched(true)
    } finally {
      setLoading(false)
    }
  }

  function handleSelect(id: string) {
    setSelectedId(id)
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
            initialQuery="台北車站"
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
              ? '使用 Google Autocomplete + Geocoding + Places Nearby Search'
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
              <h1>探索你身邊的味道</h1>
              <p>選擇地點後，點右側餐廳即可在地圖標記</p>
            </div>
          )}
          <MapView
            center={mapCenter}
            searchCenter={searchCenter}
            restaurants={restaurants}
            selectedId={selectedId}
            onSelect={handleSelect}
          />
        </section>

        <RestaurantList
          restaurants={restaurants}
          locationName={locationName}
          selectedId={selectedId}
          loading={loading}
          onSelect={handleSelect}
        />
      </main>
    </div>
  )
}

export default App
