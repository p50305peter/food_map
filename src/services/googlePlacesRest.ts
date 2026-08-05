import { getApiKeyErrorMessage, getGoogleMapsApiKey } from '../config/env'
import type { Coordinates } from '../types/restaurant'

const GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json'
const PLACES_AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete'
const PLACES_NEARBY_URL = 'https://places.googleapis.com/v1/places:searchNearby'
const PLACES_DETAILS_URL = 'https://places.googleapis.com/v1/places'

export type RestPlacePrediction = {
  placeId: string
  primaryText: string
  secondaryText: string
}

export type RestResolvedPlace = {
  placeId?: string
  name: string
  formattedAddress?: string
  coordinates: Coordinates
}

export type RestNearbyPlace = {
  id: string
  name: string
  formattedAddress?: string
  coordinates: Coordinates
  rating?: number
  userRatingCount?: number
  priceLevel?: string
  types?: string[]
  businessStatus?: string
}

function requireKey(): string {
  const key = getGoogleMapsApiKey()
  if (!key) {
    throw new Error(getApiKeyErrorMessage())
  }
  return key
}

/**
 * Autocomplete an arbitrary Taiwan address/place via Places API (New) REST.
 */
export async function restAutocomplete(input: string): Promise<RestPlacePrediction[]> {
  const key = requireKey()
  const response = await fetch(PLACES_AUTOCOMPLETE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
    },
    body: JSON.stringify({
      input,
      languageCode: 'zh-TW',
      includedRegionCodes: ['tw'],
    }),
  })

  const data = (await response.json()) as {
    error?: { message?: string; status?: string }
    suggestions?: Array<{
      placePrediction?: {
        placeId?: string
        text?: { text?: string }
        structuredFormat?: {
          mainText?: { text?: string }
          secondaryText?: { text?: string }
        }
      }
    }>
  }

  if (!response.ok) {
    throw new Error(
      data.error?.message ||
        `Places Autocomplete 失敗（HTTP ${response.status}）。請確認 Places API (New) 已啟用。`,
    )
  }

  return (data.suggestions ?? [])
    .map((item) => {
      const prediction = item.placePrediction
      if (!prediction?.placeId) return null
      return {
        placeId: prediction.placeId,
        primaryText:
          prediction.structuredFormat?.mainText?.text ||
          prediction.text?.text ||
          input,
        secondaryText: prediction.structuredFormat?.secondaryText?.text || '',
      } satisfies RestPlacePrediction
    })
    .filter((item): item is RestPlacePrediction => item !== null)
}

/**
 * Resolve a Places placeId to coordinates via Places Details REST.
 */
export async function restPlaceDetails(placeId: string): Promise<RestResolvedPlace> {
  const key = requireKey()
  const id = placeId.startsWith('places/') ? placeId.slice('places/'.length) : placeId
  const url = `${PLACES_DETAILS_URL}/${encodeURIComponent(id)}`
  const response = await fetch(url, {
    headers: {
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'id,displayName,formattedAddress,location',
    },
  })

  const data = (await response.json()) as {
    error?: { message?: string }
    id?: string
    displayName?: { text?: string }
    formattedAddress?: string
    location?: { latitude?: number; longitude?: number }
  }

  if (!response.ok) {
    throw new Error(data.error?.message || `Place Details 失敗（HTTP ${response.status}）`)
  }

  if (
    typeof data.location?.latitude !== 'number' ||
    typeof data.location?.longitude !== 'number'
  ) {
    throw new Error('Google 回傳的地點沒有座標')
  }

  return {
    placeId: data.id || id,
    name: data.displayName?.text || data.formattedAddress || id,
    formattedAddress: data.formattedAddress,
    coordinates: {
      lat: data.location.latitude,
      lng: data.location.longitude,
    },
  }
}

/**
 * Geocode an address via Geocoding API REST (Taiwan only).
 */
export async function restGeocode(address: string): Promise<RestResolvedPlace[]> {
  const key = requireKey()
  const url = new URL(GEOCODE_URL)
  url.searchParams.set('address', address)
  url.searchParams.set('key', key)
  url.searchParams.set('language', 'zh-TW')
  url.searchParams.set('region', 'tw')
  url.searchParams.set('components', 'country:TW')

  const response = await fetch(url)
  const data = (await response.json()) as {
    status: string
    error_message?: string
    results?: Array<{
      place_id?: string
      formatted_address?: string
      geometry?: { location?: { lat: number; lng: number } }
    }>
  }

  if (data.status === 'REQUEST_DENIED') {
    throw new Error(
      data.error_message ||
        'Geocoding API 被拒絕。請啟用 Geocoding API，並確認 API Key 可用。',
    )
  }

  if (data.status === 'ZERO_RESULTS' || !data.results?.length) {
    return []
  }

  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    throw new Error(data.error_message || `Geocoding 失敗：${data.status}`)
  }

  return (data.results ?? []).flatMap((result) => {
    const location = result.geometry?.location
    if (!location) return []
    return [
      {
        placeId: result.place_id,
        name: result.formatted_address || address,
        formattedAddress: result.formatted_address,
        coordinates: { lat: location.lat, lng: location.lng },
      } satisfies RestResolvedPlace,
    ]
  })
}

/**
 * Nearby restaurants via Places API (New) searchNearby REST.
 * Uses a hard circle restriction around the resolved coordinates.
 */
export async function restSearchNearbyRestaurants(
  center: Coordinates,
  radiusMeters: number,
): Promise<RestNearbyPlace[]> {
  const key = requireKey()
  const response = await fetch(PLACES_NEARBY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.priceLevel,places.types,places.businessStatus',
    },
    body: JSON.stringify({
      includedTypes: ['restaurant', 'cafe', 'bakery', 'meal_takeaway'],
      maxResultCount: 20,
      rankPreference: 'DISTANCE',
      languageCode: 'zh-TW',
      regionCode: 'TW',
      locationRestriction: {
        circle: {
          center: {
            latitude: center.lat,
            longitude: center.lng,
          },
          radius: radiusMeters,
        },
      },
    }),
  })

  const data = (await response.json()) as {
    error?: { message?: string; status?: string }
    places?: Array<{
      id?: string
      displayName?: { text?: string }
      formattedAddress?: string
      location?: { latitude?: number; longitude?: number }
      rating?: number
      userRatingCount?: number
      priceLevel?: string
      types?: string[]
      businessStatus?: string
    }>
  }

  if (!response.ok) {
    throw new Error(
      data.error?.message ||
        `Places Nearby 失敗（HTTP ${response.status}）。請確認 Places API (New) 已啟用。`,
    )
  }

  return (data.places ?? []).flatMap((place) => {
    if (
      typeof place.location?.latitude !== 'number' ||
      typeof place.location?.longitude !== 'number'
    ) {
      return []
    }
    const name = place.displayName?.text?.trim()
    if (!name) return []
    return [
      {
        id: place.id || `${name}-${place.location.latitude}-${place.location.longitude}`,
        name,
        formattedAddress: place.formattedAddress,
        coordinates: {
          lat: place.location.latitude,
          lng: place.location.longitude,
        },
        rating: place.rating,
        userRatingCount: place.userRatingCount,
        priceLevel: place.priceLevel,
        types: place.types,
        businessStatus: place.businessStatus,
      } satisfies RestNearbyPlace,
    ]
  })
}
