export interface Coordinates {
  lat: number
  lng: number
}

export interface Restaurant {
  id: string
  name: string
  category: string
  rating: number
  reviewCount: number
  priceLevel: 1 | 2 | 3 | 4
  address: string
  distanceMeters: number
  coordinates: Coordinates
  openNow: boolean
  photoUrl?: string
}

export interface PlaceQuery {
  query?: string
  /** When user picks an autocomplete suggestion / known place. */
  placeId?: string
  coordinates?: Coordinates
  locationName?: string
  radiusMeters?: number
}

export interface LocationSuggestion {
  id: string
  primaryText: string
  secondaryText: string
  placeId?: string
}

export interface SearchResult {
  location: Coordinates
  locationName: string
  restaurants: Restaurant[]
}
