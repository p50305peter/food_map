import type { Coordinates, Restaurant } from '../types/restaurant'

/** Preset locations for mock geocoding (swap for Google Geocoding API later). */
export const PRESET_LOCATIONS: Record<string, { name: string; coordinates: Coordinates }> = {
  台北車站: { name: '台北車站', coordinates: { lat: 25.0478, lng: 121.517 } },
  西門町: { name: '西門町', coordinates: { lat: 25.0421, lng: 121.508 } },
  信義區: { name: '信義區', coordinates: { lat: 25.033, lng: 121.5654 } },
  東區: { name: '東區', coordinates: { lat: 25.0418, lng: 121.5505 } },
  士林夜市: { name: '士林夜市', coordinates: { lat: 25.0881, lng: 121.524 } },
  中山區: { name: '中山區', coordinates: { lat: 25.0526, lng: 121.5203 } },
  大安區: { name: '大安區', coordinates: { lat: 25.0267, lng: 121.5436 } },
  板橋: { name: '板橋', coordinates: { lat: 25.0143, lng: 121.4637 } },
  台中車站: { name: '台中車站', coordinates: { lat: 24.1369, lng: 120.685 } },
  高雄駁二: { name: '高雄駁二', coordinates: { lat: 22.6201, lng: 120.2817 } },
}

const CATEGORIES = [
  '台式料理',
  '日式料理',
  '火鍋',
  '咖啡廳',
  '麵食',
  '燒肉',
  '甜點',
  '早午餐',
  '泰式料理',
  '韓式料理',
] as const

const NAME_PREFIXES = [
  '老王',
  '阿美',
  '金福',
  '山海',
  '紅葉',
  '青禾',
  '慢活',
  '巷口',
  '深夜',
  '暖陽',
  '漁火',
  '木葉',
  '里味',
  '灶火',
  '小巷',
]

const NAME_SUFFIXES = [
  '食堂',
  '小館',
  '料理',
  '麵屋',
  '鍋物',
  '燒肉',
  '咖啡',
  '廚房',
  '食堂',
  '居酒屋',
]

function hashString(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

/** Approximate distance in meters between two coordinates. */
export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const R = 6371000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/**
 * Generate deterministic mock restaurants around a center point.
 * Replace this with Google Places Nearby Search later.
 */
export function generateMockRestaurants(
  center: Coordinates,
  locationKey: string,
  count = 12,
): Restaurant[] {
  const rand = seededRandom(hashString(locationKey) + 42)
  const restaurants: Restaurant[] = []

  for (let i = 0; i < count; i += 1) {
    const angle = rand() * Math.PI * 2
    const distKm = 0.08 + rand() * 0.9
    const dLat = (distKm / 111) * Math.cos(angle)
    const dLng = (distKm / (111 * Math.cos(toRad(center.lat)))) * Math.sin(angle)
    const coordinates = {
      lat: center.lat + dLat,
      lng: center.lng + dLng,
    }

    const prefix = NAME_PREFIXES[Math.floor(rand() * NAME_PREFIXES.length)]
    const suffix = NAME_SUFFIXES[Math.floor(rand() * NAME_SUFFIXES.length)]
    const category = CATEGORIES[Math.floor(rand() * CATEGORIES.length)]
    const rating = Math.round((3.6 + rand() * 1.4) * 10) / 10
    const priceLevel = (1 + Math.floor(rand() * 4)) as 1 | 2 | 3 | 4

    restaurants.push({
      id: `${locationKey}-${i}`,
      name: `${prefix}${suffix}`,
      category,
      rating,
      reviewCount: 20 + Math.floor(rand() * 480),
      priceLevel,
      address: `${locationKey}附近 ${Math.floor(rand() * 200) + 1} 號`,
      distanceMeters: Math.round(distanceMeters(center, coordinates)),
      coordinates,
      openNow: rand() > 0.25,
    })
  }

  return restaurants.sort((a, b) => a.distanceMeters - b.distanceMeters)
}
