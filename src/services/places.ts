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

/** Optional location chips only — never used as restaurant data. */
export const SUGGESTED_LOCATIONS = [
  '台北車站',
  '西門町',
  '信義區',
  '士林夜市',
  '台中高鐵站',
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

/** Rough city hints so「台中」不會被解析成台北。 */
const CITY_HINTS: Array<{ keyword: string; test: (c: Coordinates) => boolean }> = [
  {
    keyword: '台中',
    test: (c) => c.lat >= 24.0 && c.lat <= 24.4 && c.lng >= 120.4 && c.lng <= 121.0,
  },
  {
    keyword: '臺中',
    test: (c) => c.lat >= 24.0 && c.lat <= 24.4 && c.lng >= 120.4 && c.lng <= 121.0,
  },
  {
    keyword: '高雄',
    test: (c) => c.lat >= 22.4 && c.lat <= 23.0 && c.lng >= 120.1 && c.lng <= 120.5,
  },
  {
    keyword: '台南',
    test: (c) => c.lat >= 22.8 && c.lat <= 23.2 && c.lng >= 120.1 && c.lng <= 120.4,
  },
  {
    keyword: '臺南',
    test: (c) => c.lat >= 22.8 && c.lat <= 23.2 && c.lng >= 120.1 && c.lng <= 120.4,
  },
  {
    keyword: '台北',
    test: (c) => c.lat >= 24.9 && c.lat <= 25.2 && c.lng >= 121.4 && c.lng <= 121.7,
  },
  {
    keyword: '臺北',
    test: (c) => c.lat >= 24.9 && c.lat <= 25.2 && c.lng >= 121.4 && c.lng <= 121.7,
  },
  {
    keyword: '新北',
    test: (c) => c.lat >= 24.8 && c.lat <= 25.3 && c.lng >= 121.3 && c.lng <= 121.9,
  },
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

    return [
      {
        id: prediction.placeId || `suggestion-${index}`,
        primaryText: prediction.mainText?.text || prediction.text?.text || trimmed,
        secondaryText: prediction.secondaryText?.text || '',
        placeId: prediction.placeId || undefined,
      } satisfies LocationSuggestion,
    ]
  })
}

export type ResolvedLocation = {
  name: string
  coordinates: Coordinates
}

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
 * Live nearby restaurants via Places Nearby Search with a hard radius restriction.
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
  assertLocationMatchesQuery(params.query || params.locationName || '', location)

  const places = await fetchNearbyFoodPlaces(libs, location.coordinates, radiusMeters)
  const restaurants = dedupeRestaurants(
    places
      .map((place) => toRestaurant(place, location.coordinates, radiusMeters))
      .filter((restaurant): restaurant is Restaurant => restaurant !== null)
      .sort((a, b) => a.distanceMeters - b.distanceMeters),
  )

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
  // Hard restriction only — soft locationBias previously leaked Taipei results.
  const { places } = await libs.Place.searchNearby({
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
    ],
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
    const resolved = {
      name: locationName?.trim() || query?.trim() || '選取位置',
      coordinates,
    }
    assertLocationMatchesQuery(query || locationName || '', resolved)
    return resolved
  }

  if (placeId) {
    return resolveByPlaceId(libs, placeId, locationName || query)
  }

  const trimmed = query?.trim()
  if (!trimmed) {
    throw new Error('請輸入或選擇一個地點')
  }

  // 1) Autocomplete top hit (best for「台中高鐵站」這類站名)
  const fromAutocomplete = await resolveByAutocomplete(libs, trimmed)
  if (fromAutocomplete) {
    assertLocationMatchesQuery(trimmed, fromAutocomplete)
    return fromAutocomplete
  }

  // 2) Places text search for the place itself
  const fromText = await resolveByPlaceTextSearch(libs, trimmed)
  if (fromText) {
    assertLocationMatchesQuery(trimmed, fromText)
    return fromText
  }

  // 3) Geocoding with TW restriction + city hint scoring
  return geocodeQuery(libs.Geocoder, trimmed)
}

async function resolveByPlaceId(
  libs: Awaited<ReturnType<typeof loadGoogleMapsLibraries>>,
  placeId: string,
  fallbackName?: string | null,
): Promise<ResolvedLocation> {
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
      fallbackName ||
      '選取位置',
    coordinates: {
      lat: toLatLngNumber(place.location.lat),
      lng: toLatLngNumber(place.location.lng),
    },
  }
}

async function resolveByAutocomplete(
  libs: Awaited<ReturnType<typeof loadGoogleMapsLibraries>>,
  query: string,
): Promise<ResolvedLocation | null> {
  try {
    const token = await getSessionToken(libs.AutocompleteSessionToken)
    const { suggestions } =
      await libs.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: query,
        language: 'zh-TW',
        region: 'tw',
        includedRegionCodes: ['tw'],
        sessionToken: token,
      })

    const prediction = suggestions?.[0]?.placePrediction
    if (!prediction?.placeId) return null

    return resolveByPlaceId(libs, prediction.placeId, prediction.text?.text || query)
  } catch {
    return null
  }
}

async function resolveByPlaceTextSearch(
  libs: Awaited<ReturnType<typeof loadGoogleMapsLibraries>>,
  query: string,
): Promise<ResolvedLocation | null> {
  try {
    const { places } = await libs.Place.searchByText({
      textQuery: query,
      fields: ['id', 'displayName', 'formattedAddress', 'location'],
      maxResultCount: 5,
      language: 'zh-TW',
      region: 'tw',
      locationBias: {
        // Bias to Taiwan island, not a city.
        west: 119.3,
        south: 21.7,
        east: 122.1,
        north: 25.4,
      },
    })

    const candidates = (places ?? [])
      .map((place) => {
        if (!place.location) return null
        return {
          name: place.displayName?.trim() || place.formattedAddress || query,
          coordinates: {
            lat: toLatLngNumber(place.location.lat),
            lng: toLatLngNumber(place.location.lng),
          },
        } satisfies ResolvedLocation
      })
      .filter((item): item is ResolvedLocation => item !== null)

    return pickBestLocationCandidate(query, candidates)
  } catch {
    return null
  }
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
    componentRestrictions: { country: 'TW' },
  })

  const candidates = (response.results ?? [])
    .map((result) => {
      if (!result.geometry?.location) return null
      return {
        name: result.formatted_address || query,
        coordinates: {
          lat: result.geometry.location.lat(),
          lng: result.geometry.location.lng(),
        },
      } satisfies ResolvedLocation
    })
    .filter((item): item is ResolvedLocation => item !== null)

  const best = pickBestLocationCandidate(query, candidates)
  if (!best) {
    throw new Error(`找不到地點「${query}」，請換個關鍵字或從建議清單選擇`)
  }
  return best
}

function pickBestLocationCandidate(
  query: string,
  candidates: ResolvedLocation[],
): ResolvedLocation | null {
  if (!candidates.length) return null

  const scored = candidates
    .map((candidate) => ({
      candidate,
      score: scoreLocationCandidate(query, candidate),
    }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score)

  return scored[0]?.candidate ?? null
}

function scoreLocationCandidate(query: string, candidate: ResolvedLocation): number {
  const hint = CITY_HINTS.find((item) => query.includes(item.keyword))
  if (hint && !hint.test(candidate.coordinates)) {
    // Hard reject mismatched city (e.g. query has 台中 but point is Taipei).
    return -1
  }

  let score = 1
  const name = candidate.name.toLowerCase()
  const normalizedQuery = query.toLowerCase()

  if (name.includes(normalizedQuery)) score += 5
  for (const token of query.split(/\s+/).filter(Boolean)) {
    if (candidate.name.includes(token)) score += 2
  }
  if (hint && hint.test(candidate.coordinates)) score += 8
  return score
}

function assertLocationMatchesQuery(query: string, location: ResolvedLocation): void {
  const hint = CITY_HINTS.find((item) => query.includes(item.keyword))
  if (hint && !hint.test(location.coordinates)) {
    throw new Error(
      `「${query}」定位結果不在預期城市（目前落到 ${location.coordinates.lat.toFixed(3)}, ${location.coordinates.lng.toFixed(3)}）。請改從下拉建議選擇完整地名。`,
    )
  }
}

function toRestaurant(
  place: google.maps.places.Place,
  center: Coordinates,
  radiusMeters: number,
): Restaurant | null {
  const location = place.location
  if (!location) return null

  const coordinates: Coordinates = {
    lat: toLatLngNumber(location.lat),
    lng: toLatLngNumber(location.lng),
  }

  const distance = Math.round(haversineMeters(center, coordinates))
  if (distance > radiusMeters) return null

  const name = place.displayName?.trim()
  if (!name) return null

  return {
    id: place.id || `${name}-${coordinates.lat.toFixed(5)}-${coordinates.lng.toFixed(5)}`,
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

function dedupeRestaurants(restaurants: Restaurant[]): Restaurant[] {
  const byId = new Set<string>()
  const byNameCoord = new Set<string>()
  const unique: Restaurant[] = []

  for (const restaurant of restaurants) {
    const idKey = restaurant.id.trim()
    const nameKey = `${restaurant.name.trim().toLowerCase()}|${restaurant.coordinates.lat.toFixed(4)}|${restaurant.coordinates.lng.toFixed(4)}`

    if (byId.has(idKey) || byNameCoord.has(nameKey)) continue
    byId.add(idKey)
    byNameCoord.add(nameKey)
    unique.push(restaurant)
  }

  return unique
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
