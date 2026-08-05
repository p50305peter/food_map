import { useEffect, useRef } from 'react'
import type { Coordinates, Restaurant } from '../types/restaurant'

interface RestaurantListProps {
  restaurants: Restaurant[]
  locationName: string | null
  searchCenter: Coordinates | null
  dataSource?: string
  selectedId: string | null
  loading: boolean
  onSelect: (id: string) => void
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m`
  return `${(meters / 1000).toFixed(1)} km`
}

function priceLabel(level: number): string {
  return '$'.repeat(level)
}

export function RestaurantList({
  restaurants,
  locationName,
  searchCenter,
  dataSource = 'Google Places',
  selectedId,
  loading,
  onSelect,
}: RestaurantListProps) {
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  useEffect(() => {
    if (!selectedId) return
    itemRefs.current[selectedId]?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth',
    })
  }, [selectedId])

  return (
    <aside className="restaurant-panel" aria-label="周邊餐廳列表">
      <header className="restaurant-panel__header">
        <h2>周邊餐廳</h2>
        {locationName && (
          <p>
            靠近 <span>{locationName}</span>
            {!loading && ` · ${restaurants.length} 間`}
          </p>
        )}
        {searchCenter && (
          <p className="restaurant-panel__source">
            {dataSource} · {searchCenter.lat.toFixed(5)}, {searchCenter.lng.toFixed(5)}
          </p>
        )}
        {!locationName && <p>輸入任意地址後顯示該點真實周邊餐廳</p>}
        {locationName && !loading && restaurants.length > 0 && (
          <p className="restaurant-panel__source">
            若看到「山海料理／金福料理」代表還在跑舊 mock，請硬重新整理
          </p>
        )}
      </header>

      {loading && (
        <ul className="restaurant-list restaurant-list--skeleton" aria-busy>
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="restaurant-item skeleton" />
          ))}
        </ul>
      )}

      {!loading && restaurants.length === 0 && locationName && (
        <p className="restaurant-panel__empty">
          這附近暫時找不到餐廳，換個地點試試。
        </p>
      )}

      {!loading && restaurants.length > 0 && (
        <ul className="restaurant-list" role="listbox" aria-label="可選擇的餐廳">
          {restaurants.map((restaurant, index) => {
            const selected = selectedId === restaurant.id
            return (
              <li key={restaurant.id} role="presentation">
                <button
                  type="button"
                  ref={(node) => {
                    itemRefs.current[restaurant.id] = node
                  }}
                  className={`restaurant-item${selected ? ' is-selected' : ''}`}
                  onClick={() => onSelect(restaurant.id)}
                  style={{ animationDelay: `${index * 45}ms` }}
                  role="option"
                  aria-selected={selected}
                >
                  <div className="restaurant-item__top">
                    <h3>{restaurant.name}</h3>
                    <span className="restaurant-item__distance">
                      {formatDistance(restaurant.distanceMeters)}
                    </span>
                  </div>
                  <div className="restaurant-item__meta">
                    {restaurant.rating > 0 ? (
                      <>
                        <span className="restaurant-item__rating">
                          ★ {restaurant.rating.toFixed(1)}
                        </span>
                        <span>({restaurant.reviewCount})</span>
                        <span>·</span>
                      </>
                    ) : null}
                    <span>{restaurant.category}</span>
                    <span>·</span>
                    <span className="restaurant-item__price">
                      {priceLabel(restaurant.priceLevel)}
                    </span>
                  </div>
                  <div className="restaurant-item__footer">
                    <span
                      className={`restaurant-item__status${restaurant.openNow ? ' is-open' : ''}`}
                    >
                      {restaurant.openNow ? '營業中' : '休息中'}
                    </span>
                    <span className="restaurant-item__address">
                      {restaurant.address}
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}
