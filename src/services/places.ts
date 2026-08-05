import { hasGoogleMapsApiKey } from '../config/env'
import type {
  Coordinates,
  LocationSuggestion,
  PlaceQuery,
  Restaurant,
  SearchResult,
} from '../types/restaurant'
import { loadGoogleMapsLibraries } from './googleMaps'

const DEFAULT_RADIUS = 1500
const MAX_RESULTS = 20

/** Optional quick-pick chips only — restaurants themselves always come from Google. */
export const SUGGESTED_LOCATIONS = [
  '台北車站',
  '西門町',
  '信義區',
  '士林夜市',
  '台中車站',
  '高雄駁二',
] as const

const FOOD_PRIMARY_TYPES = [
  'restaurant',
  'cafe',
  'bakery',
  'meal_takeaway',
  'meal_delivery',
  'bar',
]

export function getSuggestedLocations(): string[] {
  return [...SUGGESTED_LOCATIONS]
}

let sessionToken: google.maps.places.AutocompleteSessionToken | null = null

async function getSessionToken(
  AutocompleteSessionToken: typeof google.maps.places.AutocompleteSessionToken,
): Promise<google.maps.places.AutocompleteSessionToken> {
  if (!sessionToken) {
    sessionToken = new AutocompleteSessionToken()
  }
  return sessionToken
}

function refreshSessionToken(
  AutocompleteSessionToken: typeof google.maps.places.AutocompleteSessionToken,
): void {
  sessionToken = new AutocompleteSessionToken()
}

/**
 * Autocomplete place suggestions as the user types.
 */
export async function fetchLocationSuggestions(
  input: string,
): Promise<LocationSuggestion[]> {
  const trimmed = input.trim()
  if (!trimmed || !hasGoogleMapsApiKey()) return []

  const { AutocompleteSuggestion, AutocompleteSessionToken } =
    await loadGoogleMapsLibraries()
  const token = await getSessionToken(AutocompleteSessionToken)

  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input: trimmed,
    language: 'zh-TW',
    region: 'tw',
    includedRegionCodes: ['tw'],
    sessionToken: token,
  })

  return (suggestions ?? []).flatMap((suggestion, index) => {
    const prediction = suggestion.placePrediction
    if (!prediction) return []

    const primaryText =
      prediction.mainText?.text || prediction.text?.text || trimmed
    const secondaryText = prediction.secondaryText?.text || ''

    return [
      {
        id: prediction.placeId || `suggestion-${index}`,
        primaryText,
        secondaryText,
        placeId: prediction.placeId || undefined,
      } satisfies LocationSuggestion,
    ]
  })
}

export type ResolvedLocation = {
  name: string
  coordinates: Coordinates
}

/**
 * Resolve user input / selected place into coordinates (map jump target).
 */
export async function resolveLocation(
  params: Pick<PlaceQuery, 'query' | 'placeId' | 'coordinates' | 'locationName'>,
): Promise<ResolvedLocation> {
  if (!hasGoogleMapsApiKey()) {
    throw new Error('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰')
  }

  const libs = await loadGoogleMapsLibraries()
  return resolveSearchLocation(libs, params)
}

/**
 * Search live nearby food places from Google around a resolved location.
 * Results are never hardcoded — always from Places API.
 */
export async function searchNearbyRestaurants(
  params: PlaceQuery,
): Promise<SearchResult> {
  const { radiusMeters = DEFAULT_RADIUS } = params

  if (!hasGoogleMapsApiKey()) {
    throw new Error('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰')
  }

  const libs = await loadGoogleMapsLibraries()
  const location = await resolveSearchLocation(libs, params)
  const places = await fetchNearbyFoodPlaces(libs, location.coordinates, radiusMeters)

  const restaurants = places
    .map((place) => toRestaurant(place, location.coordinates))
    .filter((restaurant): restaurant is Restaurant => restaurant !== null)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)

  return {
    location: location.coordinates,
    locationName: location.name,
    restaurants,
  }
}

async function fetchNearbyFoodPlaces(
  libs: Awaited<ReturnType<typeof loadGoogleMapsLibraries>>,
  center: Coordinates,
  radiusMeters: number,
): Promise<google.maps.places.Place[]> {
  const fields = [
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
  ]

  // Prefer text search biased to the resolved point — changes clearly with each location.
  try {
    const { places } = await libs.Place.searchByText({
      textQuery: '餐廳',
      fields,
      includedType: 'restaurant',
      locationBias: {
        center,
        radius: radiusMeters,
      },
      maxResultCount: MAX_RESULTS,
      language: 'zh-TW',
      region: 'tw',
      rankPreference: 'DISTANCE',
    })
    if (places?.length) return places
  } catch {
    // Fall through to nearby search.
  }

  const { places } = await libs.Place.searchNearby({
    fields,
    locationRestriction: {
      center,
      radius: radiusMeters,
    },
    includedPrimaryTypes: FOOD_PRIMARY_TYPES,
    maxResultCount: MAX_RESULTS,
    rankPreference: libs.SearchNearbyRankPreference.DISTANCE,
    language: 'zh-TW',
    region: 'tw',
  })

  return places ?? []
}

async function resolveSearchLocation(
  libs: Awaited<ReturnType<typeof loadGoogleMapsLibraries>>,
  params: Pick<PlaceQuery, 'query' | 'placeId' | 'coordinates' | 'locationName'>,
): Promise<ResolvedLocation> {
  const { query, placeId, coordinates, locationName } = params

  if (coordinates) {
    return {
      name: locationName?.trim() || query?.trim() || '選取位置',
      coordinates,
    }
  }

  if (placeId) {
    const place = new libs.Place({ id: placeId })
    await place.fetchFields({
      fields: ['displayName', 'formattedAddress', 'location'],
    })
    refreshSessionToken(libs.AutocompleteSessionToken)

    if (!place.location) {
      throw new Error('無法取得此地點的座標，請換一個選項')
    }

    return {
      name:
        place.displayName?.trim() ||
        place.formattedAddress ||
        locationName ||
        query ||
        '選取位置',
      coordinates: {
        lat: toLatLngNumber(place.location.lat),
        lng: toLatLngNumber(place.location.lng),
      },
    }
  }

  const trimmed = query?.trim()
  if (!trimmed) {
    throw new Error('請輸入或選擇一個地點')
  }

  return geocodeQuery(libs.Geocoder, trimmed)
}

async function geocodeQuery(
  Geocoder: typeof google.maps.Geocoder,
  query: string,
): Promise<ResolvedLocation> {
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

  // Drop far outliers if text search bias leaked distant results.
  const distance = Math.round(haversineMeters(center, coordinates))
  if (distance > DEFAULT_RADIUS * 2) return null

  const name = place.displayName?.trim() || '未命名餐廳'

  return {
    id: place.id || `${coordinates.lat},${coordinates.lng},${name}`,
    name,
    category: pickCategory(place.types),
    rating: place.rating ?? 0,
    reviewCount: place.userRatingCount ?? 0,
    priceLevel: mapPriceLevel(place.priceLevel),
    address: place.formattedAddress || '地址未提供',
    distanceMeters: distance,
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

function haversineMeters(a: Coordinates, b: Coordinates): number {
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
