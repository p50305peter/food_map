import { hasGoogleMapsApiKey } from '../config/env'
import type {
  Coordinates,
  LocationSuggestion,
  PlaceQuery,
  Restaurant,
  SearchResult,
} from '../types/restaurant'
import { loadGoogleMapsLibraries } from './googleMaps'

const DEFAULT_RADIUS = 2000
const MAX_RESULTS = 20

/** Shortcut chips only — restaurants always come from Google Nearby Search. */
export const SUGGESTED_LOCATIONS = [
  '台北車站',
  '西門町',
  '信義區',
  '士林夜市',
  '台中高鐵站',
  '台中車站',
  '員林火車站',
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
 * Significant tokens from a Taiwan place query.
 * e.g.「員林火車站」→ ["員林", "火車", "火車站"]
 */
export function extractQueryTokens(query: string): string[] {
  const cleaned = query
    .replace(/[，,。.\s]+/g, ' ')
    .replace(/[市縣區鄉鎮村里路街巷弄號樓棟之]/g, ' ')
    .trim()

  const parts = cleaned.split(/\s+/).filter(Boolean)
  const tokens = new Set<string>()

  for (const part of parts) {
    if (part.length >= 2) tokens.add(part)
    // Also keep leading 2-3 chars for compound words like 員林火車站
    if (part.length >= 4) {
      tokens.add(part.slice(0, 2))
      tokens.add(part.slice(0, 3))
    }
  }

  return [...tokens]
}

export function tokenMatchScore(query: string, haystack: string): number {
  const tokens = extractQueryTokens(query)
  if (!tokens.length) return 0

  let score = 0
  let strongHits = 0
  for (const token of tokens) {
    if (haystack.includes(token)) {
      score += token.length >= 3 ? 3 : 2
      if (token.length >= 2) strongHits += 1
    }
  }

  // Must hit at least one meaningful token (prevents Taipei fallback for 員林).
  if (strongHits === 0) return -1
  return score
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

  return (suggestions ?? [])
    .flatMap((suggestion, index) => {
      const prediction = suggestion.placePrediction
      if (!prediction) return []

      const primaryText =
        prediction.mainText?.text || prediction.text?.text || trimmed
      const secondaryText = prediction.secondaryText?.text || ''
      const haystack = `${primaryText} ${secondaryText}`
      const score = tokenMatchScore(trimmed, haystack)
      if (score < 0) return []

      return [
        {
          id: prediction.placeId || `suggestion-${index}`,
          primaryText,
          secondaryText,
          placeId: prediction.placeId || undefined,
          score,
        },
      ]
    })
    .sort((a, b) => b.score - a.score)
    .map((item) => ({
      id: item.id,
      primaryText: item.primaryText,
      secondaryText: item.secondaryText,
      placeId: item.placeId,
    }))
}

export type ResolvedLocation = {
  name: string
  coordinates: Coordinates
  placeId?: string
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
 * Resolve an arbitrary address/place, then fetch real nearby restaurants.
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
  const checkQuery = (query || locationName || '').trim()

  if (coordinates) {
    const resolved = {
      name: locationName?.trim() || query?.trim() || '選取位置',
      coordinates,
      placeId,
    }
    if (checkQuery) {
      assertTokensMatch(checkQuery, resolved.name)
    }
    return resolved
  }

  if (placeId) {
    const resolved = await resolveByPlaceId(libs, placeId, locationName || query)
    assertTokensMatch(checkQuery, resolved.name)
    return resolved
  }

  const trimmed = checkQuery
  if (!trimmed) {
    throw new Error('請輸入或選擇一個地點')
  }

  // Always prefer Places Autocomplete for arbitrary Taiwan addresses.
  const fromAutocomplete = await resolveByAutocomplete(libs, trimmed)
  if (fromAutocomplete) return fromAutocomplete

  const fromText = await resolveByPlaceTextSearch(libs, trimmed)
  if (fromText) return fromText

  const fromGeocode = await geocodeQuery(libs.Geocoder, trimmed)
  if (fromGeocode) return fromGeocode

  throw new Error(
    `找不到符合「${trimmed}」的地點。請改選下拉建議，或輸入更完整的地址（例如：彰化縣員林市員林火車站）`,
  )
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

  const name =
    place.displayName?.trim() ||
    place.formattedAddress ||
    fallbackName ||
    '選取位置'

  return {
    name,
    placeId,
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

    const ranked = (suggestions ?? [])
      .map((suggestion) => {
        const prediction = suggestion.placePrediction
        if (!prediction?.placeId) return null
        const haystack = `${prediction.text?.text || ''} ${prediction.mainText?.text || ''} ${prediction.secondaryText?.text || ''}`
        const score = tokenMatchScore(query, haystack)
        if (score < 0) return null
        return { prediction, score }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.score - a.score)

    const best = ranked[0]
    if (!best) return null

    const resolved = await resolveByPlaceId(
      libs,
      best.prediction.placeId,
      best.prediction.text?.text || query,
    )
    assertTokensMatch(query, `${resolved.name}`)
    return resolved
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
      maxResultCount: 8,
      language: 'zh-TW',
      region: 'tw',
      locationBias: {
        west: 119.3,
        south: 21.7,
        east: 122.1,
        north: 25.4,
      },
    })

    const ranked = (places ?? [])
      .map((place) => {
        if (!place.location) return null
        const name = place.displayName?.trim() || place.formattedAddress || query
        const haystack = `${name} ${place.formattedAddress || ''}`
        const score = tokenMatchScore(query, haystack)
        if (score < 0) return null
        return {
          score,
          resolved: {
            name,
            placeId: place.id || undefined,
            coordinates: {
              lat: toLatLngNumber(place.location.lat),
              lng: toLatLngNumber(place.location.lng),
            },
          } satisfies ResolvedLocation,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.score - a.score)

    return ranked[0]?.resolved ?? null
  } catch {
    return null
  }
}

async function geocodeQuery(
  Geocoder: typeof google.maps.Geocoder,
  query: string,
): Promise<ResolvedLocation | null> {
  const geocoder = new Geocoder()
  const response = await geocoder.geocode({
    address: query,
    region: 'tw',
    language: 'zh-TW',
    componentRestrictions: { country: 'TW' },
  })

  const ranked = (response.results ?? [])
    .map((result) => {
      if (!result.geometry?.location) return null
      const name = result.formatted_address || query
      const score = tokenMatchScore(query, name)
      if (score < 0) return null
      return {
        score,
        resolved: {
          name,
          coordinates: {
            lat: result.geometry.location.lat(),
            lng: result.geometry.location.lng(),
          },
        } satisfies ResolvedLocation,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.score - a.score)

  return ranked[0]?.resolved ?? null
}

function assertTokensMatch(query: string, haystack: string): void {
  if (!query.trim()) return
  if (tokenMatchScore(query, haystack) < 0) {
    throw new Error(
      `定位結果「${haystack}」與搜尋「${query}」不符。請從下拉建議選擇正確地點。`,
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
