/**
 * Client-side env helpers.
 * Google Maps API keys used in the browser should still be restricted
 * (HTTP referrer + enabled APIs) in Google Cloud Console.
 */
export function getGoogleMapsApiKey(): string | undefined {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  return key || undefined
}

export function hasGoogleMapsApiKey(): boolean {
  return Boolean(getGoogleMapsApiKey())
}
