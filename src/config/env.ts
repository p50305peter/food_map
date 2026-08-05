/**
 * Google API key helpers.
 * Vite only exposes VITE_* vars, and only when the dev server / build starts.
 */
const PLACEHOLDER_KEYS = new Set([
  '',
  'your_google_maps_api_key_here',
  'YOUR_GOOGLE_MAPS_API_KEY',
  'changeme',
  'xxx',
])

export function getGoogleMapsApiKey(): string | undefined {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) return undefined
  if (PLACEHOLDER_KEYS.has(key)) return undefined
  if (key.length < 20) return undefined
  return key
}

export function hasGoogleMapsApiKey(): boolean {
  return Boolean(getGoogleMapsApiKey())
}

export function getApiKeyErrorMessage(): string {
  const raw = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!raw || PLACEHOLDER_KEYS.has(raw)) {
    return '尚未設定有效的 VITE_GOOGLE_MAPS_API_KEY。請在 .env 填入真實 Google API Key（Places API New 與 Geocoding 共用同一把）後重新執行 npm run dev。'
  }
  return 'Google API Key 無效或權限不足。請確認同一把 key 已啟用 Geocoding API 與 Places API (New)。'
}
