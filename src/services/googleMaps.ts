import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { getGoogleMapsApiKey } from '../config/env'

let configured = false

export type GoogleMapsLibraries = {
  Geocoder: typeof google.maps.Geocoder
  Place: typeof google.maps.places.Place
  SearchNearbyRankPreference: typeof google.maps.places.SearchNearbyRankPreference
  AutocompleteSuggestion: typeof google.maps.places.AutocompleteSuggestion
  AutocompleteSessionToken: typeof google.maps.places.AutocompleteSessionToken
}

/**
 * Configure and load Google Maps JS libraries once per session.
 */
export async function loadGoogleMapsLibraries(): Promise<GoogleMapsLibraries> {
  const key = getGoogleMapsApiKey()
  if (!key) {
    throw new Error('尚未設定 VITE_GOOGLE_MAPS_API_KEY，請複製 .env.example 為 .env 並填入金鑰')
  }

  if (!configured) {
    setOptions({
      key,
      v: 'weekly',
      language: 'zh-TW',
      region: 'TW',
    })
    configured = true
  }

  const [
    { Geocoder },
    {
      Place,
      SearchNearbyRankPreference,
      AutocompleteSuggestion,
      AutocompleteSessionToken,
    },
  ] = await Promise.all([importLibrary('geocoding'), importLibrary('places')])

  return {
    Geocoder,
    Place,
    SearchNearbyRankPreference,
    AutocompleteSuggestion,
    AutocompleteSessionToken,
  }
}
