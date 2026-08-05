import { startTransition, useEffect, useState } from 'react'
import { MapView } from './components/MapView'
import { RestaurantList } from './components/RestaurantList'
import { SearchBar } from './components/SearchBar'
import { getSuggestedLocations, searchNearbyRestaurants } from './services/places'
import type { Coordinates, Restaurant } from './types/restaurant'
import './App.css'

const DEFAULT_CENTER: Coordinates = { lat: 25.0478, lng: 121.517 }

function App() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [searchCenter, setSearchCenter] = useState<Coordinates>(DEFAULT_CENTER)
  const [mapCenter, setMapCenter] = useState<Coordinates>(DEFAULT_CENTER)
  const [locationName, setLocationName] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const suggestions = getSuggestedLocations()

  useEffect(() => {
    void handleSearch('台北車站')
    // Mount-only demo load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSearch(query: string) {
    setLoading(true)
    setError(null)
    setSelectedId(null)

    try {
      const result = await searchNearbyRestaurants({ query, radiusMeters: 1500 })
      startTransition(() => {
        setSearchCenter(result.location)
        setMapCenter(result.location)
        setLocationName(result.locationName)
        setRestaurants(result.restaurants)
        setHasSearched(true)
        if (result.restaurants[0]) {
          setSelectedId(result.restaurants[0].id)
        }
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '搜尋失敗，請稍後再試')
      setRestaurants([])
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
          />
          {error && (
            <p className="search-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <p
          className="api-note"
          title="目前使用模擬資料，之後可接 Google Places API"
        >
          Mock 模式
        </p>
      </header>

      <main className="workspace">
        <section className="map-section" aria-label="地圖">
          {!hasSearched && !loading && (
            <div className="map-hero">
              <h1>探索你身邊的味道</h1>
              <p>輸入地點，立刻看見周邊餐廳</p>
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
