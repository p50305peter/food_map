import { hasGoogleMapsApiKey } from '../config/env'
import type { Coordinates, PlaceQuery, Restaurant, SearchResult } from '../types/restaurant'
import { loadGoogleMapsLibraries } from './googleMaps'

const DEFAULT_RADIUS = 1500
const MAX_RESULTS = 20

/** Search suggestions only (not mock restaurant data). */
export const SUGGESTED_LOCATIONS = [
  '台北車站',
  '西門町',
  '信義區',
  '東區',
  '士林夜市',
  '中山區',
  '大安區',
  '板橋',
  '台中車站',
  '高雄駁二',
] as const

export function getSuggestedLocations(): string[] {
  return [...SUGGESTED_LOCATIONS]
}

/**
 * Geocode a place name, then search nearby restaurants via Google Places API (New).
 */
export async function searchNearbyRestaurants(
  params: PlaceQuery,
): Promise<SearchResult> {
  const { query, radiusMeters = DEFAULT_RADIUS } = params
  const trimmed = query.trim()

  if (!trimmed) {
    throw new Error('請輸入地點名稱')
  }

  if (!hasGoogleMapsApiKey()) {
    throw new Error('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰')
  }

  const { Geocoder, Place, SearchNearbyRankPreference } =
    await loadGoogleMapsLibraries()

  const location = await geocodeQuery(Geocoder, trimmed)
  const { places } = await Place.searchNearby({
    fields: [
      'id',
      'displayName',
      'location',
      'formattedAddress',
      'rating',
      'userRatingCount',
      'priceLevel',
      'businessStatus',
      'types',
      'regularOpeningHours',
    ],
    locationRestriction: {
      center: location.coordinates,
      radius: radiusMeters,
    },
    includedPrimaryTypes: ['restaurant'],
    maxResultCount: MAX_RESULTS,
    rankPreference: SearchNearbyRankPreference.DISTANCE,
    language: 'zh-TW',
    region: 'tw',
  })

  const restaurants = (places ?? [])
    .map((place) => toRestaurant(place, location.coordinates))
    .filter((restaurant): restaurant is Restaurant => restaurant !== null)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)

  return {
    location: location.coordinates,
    locationName: location.name,
    restaurants,
  }
}

async function geocodeQuery(
  Geocoder: typeof google.maps.Geocoder,
  query: string,
): Promise<{ name: string; coordinates: Coordinates }> {
  const geocoder = new Geocoder()
  const response = await geocoder.geocode({
    address: query,
    region: 'tw',
    language: 'zh-TW',
  })

  const result = response.results[0]
  if (!result?.geometry?.location) {
    throw new Error(`找不到地點「${query}」，請換個關鍵字試試`)
  }

  return {
    name: result.formatted_address || query,
    coordinates: {
      lat: result.geometry.location.lat(),
      lng: result.geometry.location.lng(),
    },
  }
}

function toRestaurant(
  place: google.maps.places.Place,
  center: Coordinates,
): Restaurant | null {
  const location = place.location
  if (!location) return null

  const coordinates: Coordinates = {
    lat: toLatLngNumber(location.lat),
    lng: toLatLngNumber(location.lng),
  }

  const name = place.displayName?.trim() || '未命名餐廳'

  return {
    id: place.id || `${coordinates.lat},${coordinates.lng}`,
    name,
    category: pickCategory(place.types),
    rating: place.rating ?? 0,
    reviewCount: place.userRatingCount ?? 0,
    priceLevel: mapPriceLevel(place.priceLevel),
    address: place.formattedAddress || '地址未提供',
    distanceMeters: Math.round(distanceMeters(center, coordinates)),
    coordinates,
    openNow: isOpenNow(place),
  }
}

function pickCategory(types?: string[] | null): string {
  if (!types?.length) return '餐廳'
  const skip = new Set([
    'point_of_interest',
    'establishment',
    'food',
    'restaurant',
  ])
  const specific = types.find((type) => !skip.has(type))
  return formatType(specific ?? 'restaurant')
}

function formatType(type: string): string {
  const labels: Record<string, string> = {
    restaurant: '餐廳',
    cafe: '咖啡廳',
    bakery: '烘焙',
    bar: '酒吧',
    meal_takeaway: '外帶',
    meal_delivery: '外送',
    sushi_restaurant: '壽司',
    ramen_restaurant: '拉麵',
    chinese_restaurant: '中式料理',
    japanese_restaurant: '日式料理',
    korean_restaurant: '韓式料理',
    thai_restaurant: '泰式料理',
    italian_restaurant: '義式料理',
    seafood_restaurant: '海鮮',
    vegetarian_restaurant: '素食',
    fast_food_restaurant: '速食',
  }
  return labels[type] ?? type.replaceAll('_', ' ')
}

function mapPriceLevel(
  level?: google.maps.places.PriceLevelString | null,
): 1 | 2 | 3 | 4 {
  switch (level) {
    case 'FREE':
    case 'INEXPENSIVE':
      return 1
    case 'MODERATE':
      return 2
    case 'EXPENSIVE':
      return 3
    case 'VERY_EXPENSIVE':
      return 4
    default:
      return 2
  }
}

function isOpenNow(place: google.maps.places.Place): boolean {
  const status = place.businessStatus
  if (status === 'CLOSED_PERMANENTLY' || status === 'CLOSED_TEMPORARILY') {
    return false
  }
  return status === 'OPERATIONAL' || status == null
}

function toLatLngNumber(value: number | (() => number)): number {
  return typeof value === 'function' ? value() : value
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function distanceMeters(a: Coordinates, b: Coordinates): number {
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
