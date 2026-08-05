import { getApiKeyErrorMessage, hasGoogleMapsApiKey } from '../config/env'
import type {
  Coordinates,
  LocationSuggestion,
  PlaceQuery,
  Restaurant,
  SearchResult,
} from '../types/restaurant'
import {
  restAutocomplete,
  restGeocode,
  restPlaceDetails,
  restSearchNearbyRestaurants,
} from './googlePlacesRest'

export const DATA_SOURCE = 'Google Places REST'

const DEFAULT_RADIUS = 2000

/** Shortcut chips only — never restaurant data. */
export const SUGGESTED_LOCATIONS = [
  '台北車站',
  '西門町',
  '台中高鐵站',
  '台中車站',
  '員林火車站',
  '高雄駁二',
] as const

export function getSuggestedLocations(): string[] {
  return [...SUGGESTED_LOCATIONS]
}

export type ResolvedLocation = {
  name: string
  coordinates: Coordinates
  placeId?: string
  formattedAddress?: string
}

export function extractQueryTokens(query: string): string[] {
  const cleaned = query
    .replace(/[，,。.\s]+/g, ' ')
    .replace(/[市縣區鄉鎮村里路街巷弄號樓棟之]/g, ' ')
    .trim()

  const parts = cleaned.split(/\s+/).filter(Boolean)
  const tokens = new Set<string>()

  for (const part of parts) {
    if (part.length >= 2) tokens.add(part)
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
      strongHits += 1
    }
  }

  if (strongHits === 0) return -1
  return score
}

function assertHasApiKey(): void {
  if (!hasGoogleMapsApiKey()) {
    throw new Error(getApiKeyErrorMessage())
  }
}

export async function fetchLocationSuggestions(
  input: string,
): Promise<LocationSuggestion[]> {
  const trimmed = input.trim()
  if (!trimmed) return []
  assertHasApiKey()

  const predictions = await restAutocomplete(trimmed)
  return predictions
    .flatMap((item) => {
      const haystack = `${item.primaryText} ${item.secondaryText}`
      const score = tokenMatchScore(trimmed, haystack)
      if (score < 0) return []
      return [
        {
          id: item.placeId,
          primaryText: item.primaryText,
          secondaryText: item.secondaryText,
          placeId: item.placeId,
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

export async function resolveLocation(
  params: Pick<PlaceQuery, 'query' | 'placeId' | 'coordinates' | 'locationName'>,
): Promise<ResolvedLocation> {
  assertHasApiKey()
  return resolveSearchLocation(params)
}

export async function searchNearbyRestaurants(
  params: PlaceQuery,
): Promise<SearchResult> {
  const { radiusMeters = DEFAULT_RADIUS } = params
  assertHasApiKey()

  const location = await resolveSearchLocation(params)
  const places = await restSearchNearbyRestaurants(location.coordinates, radiusMeters)

  const restaurants = dedupeRestaurants(
    places
      .map((place) => toRestaurant(place, location.coordinates, radiusMeters))
      .filter((restaurant): restaurant is Restaurant => restaurant !== null)
      .sort((a, b) => a.distanceMeters - b.distanceMeters),
  )

  return {
    location: location.coordinates,
    locationName: location.formattedAddress || location.name,
    restaurants,
  }
}

async function resolveSearchLocation(
  params: Pick<PlaceQuery, 'query' | 'placeId' | 'coordinates' | 'locationName'>,
): Promise<ResolvedLocation> {
  const { query, placeId, coordinates, locationName } = params
  const checkQuery = (query || locationName || '').trim()

  if (placeId) {
    const details = await restPlaceDetails(placeId)
    const haystack = `${details.name} ${details.formattedAddress || ''}`
    if (checkQuery) assertTokensMatch(checkQuery, haystack)
    return {
      placeId: details.placeId,
      name: details.name,
      formattedAddress: details.formattedAddress,
      coordinates: details.coordinates,
    }
  }

  if (coordinates) {
    const resolved = {
      name: locationName?.trim() || query?.trim() || '選取位置',
      coordinates,
      placeId,
    }
    if (checkQuery) assertTokensMatch(checkQuery, resolved.name)
    return resolved
  }

  if (!checkQuery) {
    throw new Error('請輸入或選擇一個地點')
  }

  // 1) Places Autocomplete → Details (best for 員林火車站 / 台中高鐵站)
  const suggestions = await restAutocomplete(checkQuery)
  const rankedSuggestions = suggestions
    .map((item) => ({
      item,
      score: tokenMatchScore(checkQuery, `${item.primaryText} ${item.secondaryText}`),
    }))
    .filter((row) => row.score >= 0)
    .sort((a, b) => b.score - a.score)

  for (const row of rankedSuggestions.slice(0, 3)) {
    try {
      const details = await restPlaceDetails(row.item.placeId)
      const haystack = `${details.name} ${details.formattedAddress || ''} ${row.item.primaryText} ${row.item.secondaryText}`
      if (tokenMatchScore(checkQuery, haystack) < 0) continue
      return {
        placeId: details.placeId,
        name: details.name,
        formattedAddress: details.formattedAddress,
        coordinates: details.coordinates,
      }
    } catch {
      // try next suggestion
    }
  }

  // 2) Geocoding REST fallback with token scoring
  const geocoded = await restGeocode(checkQuery)
  const bestGeocode = geocoded
    .map((item) => ({
      item,
      score: tokenMatchScore(
        checkQuery,
        `${item.name} ${item.formattedAddress || ''}`,
      ),
    }))
    .filter((row) => row.score >= 0)
    .sort((a, b) => b.score - a.score)[0]

  if (bestGeocode) {
    return {
      placeId: bestGeocode.item.placeId,
      name: bestGeocode.item.name,
      formattedAddress: bestGeocode.item.formattedAddress,
      coordinates: bestGeocode.item.coordinates,
    }
  }

  throw new Error(
    `Google 找不到符合「${checkQuery}」的台灣地點。請改輸入更完整地址，或從下拉建議選擇。`,
  )
}

function assertTokensMatch(query: string, haystack: string): void {
  if (!query.trim()) return
  if (tokenMatchScore(query, haystack) < 0) {
    throw new Error(
      `定位結果「${haystack}」與搜尋「${query}」不符（可能被解析到錯誤城市）。請從下拉建議選擇。`,
    )
  }
}

function toRestaurant(
  place: {
    id: string
    name: string
    formattedAddress?: string
    coordinates: Coordinates
    rating?: number
    userRatingCount?: number
    priceLevel?: string
    types?: string[]
    businessStatus?: string
  },
  center: Coordinates,
  radiusMeters: number,
): Restaurant | null {
  const distance = Math.round(haversineMeters(center, place.coordinates))
  if (distance > radiusMeters) return null

  return {
    id: place.id,
    name: place.name,
    category: pickCategory(place.types),
    rating: place.rating ?? 0,
    reviewCount: place.userRatingCount ?? 0,
    priceLevel: mapPriceLevel(place.priceLevel),
    address: place.formattedAddress || '地址未提供',
    distanceMeters: distance,
    coordinates: place.coordinates,
    openNow: place.businessStatus !== 'CLOSED_PERMANENTLY' &&
      place.businessStatus !== 'CLOSED_TEMPORARILY',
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
  }
  return labels[type] ?? type.replaceAll('_', ' ')
}

function mapPriceLevel(level?: string | null): 1 | 2 | 3 | 4 {
  switch (level) {
    case 'PRICE_LEVEL_FREE':
    case 'PRICE_LEVEL_INEXPENSIVE':
    case 'FREE':
    case 'INEXPENSIVE':
      return 1
    case 'PRICE_LEVEL_MODERATE':
    case 'MODERATE':
      return 2
    case 'PRICE_LEVEL_EXPENSIVE':
    case 'EXPENSIVE':
      return 3
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
    case 'VERY_EXPENSIVE':
      return 4
    default:
      return 2
  }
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
