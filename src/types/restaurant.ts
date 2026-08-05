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
  query: string
  radiusMeters?: number
}

export interface SearchResult {
  location: Coordinates
  locationName: string
  restaurants: Restaurant[]
}
