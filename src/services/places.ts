import { generateMockRestaurants, PRESET_LOCATIONS } from '../data/mockRestaurants'
import type { PlaceQuery, SearchResult } from '../types/restaurant'

const DEFAULT_RADIUS = 1500

/**
 * Places service abstraction.
 *
 * Currently returns mock data. When wiring Google APIs:
 * 1. Geocode `query` with Google Geocoding / Places Autocomplete
 * 2. Call Places Nearby Search (type=restaurant) with location + radius
 * 3. Map PlaceResult → Restaurant and return
 */
export async function searchNearbyRestaurants(
  params: PlaceQuery,
): Promise<SearchResult> {
  const { query, radiusMeters = DEFAULT_RADIUS } = params
  const trimmed = query.trim()

  // Simulate network latency for a realistic UX while API is not connected.
  await delay(450 + Math.random() * 350)

  if (!trimmed) {
    throw new Error('請輸入地點名稱')
  }

  const matchedKey = findPresetKey(trimmed)
  const preset = matchedKey
    ? PRESET_LOCATIONS[matchedKey]
    : {
        name: trimmed,
        coordinates: {
          // Fallback: Taipei Station-ish with slight jitter so unknown queries still work
          lat: 25.0478 + (hash(trimmed) % 100) / 10000,
          lng: 121.517 + (hash(trimmed + 'lng') % 100) / 10000,
        },
      }

  const restaurants = generateMockRestaurants(
    preset.coordinates,
    matchedKey ?? trimmed,
  ).filter((r) => r.distanceMeters <= radiusMeters)

  return {
    location: preset.coordinates,
    locationName: preset.name,
    restaurants,
  }
}

export function getSuggestedLocations(): string[] {
  return Object.keys(PRESET_LOCATIONS)
}

function findPresetKey(query: string): string | undefined {
  const keys = Object.keys(PRESET_LOCATIONS)
  const exact = keys.find((k) => k === query)
  if (exact) return exact
  return keys.find((k) => k.includes(query) || query.includes(k))
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function hash(input: string): number {
  let h = 0
  for (let i = 0; i < input.length; i += 1) {
    h = (h << 5) - h + input.charCodeAt(i)
    h |= 0
  }
  return Math.abs(h)
}
