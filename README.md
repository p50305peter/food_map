# 覓食 — 美食地圖

探索指定地點周邊的餐廳。使用 Google Geocoding + Places Nearby Search。

## 開發

```bash
npm install
cp .env.example .env
# 在 .env 填入 VITE_GOOGLE_MAPS_API_KEY
npm run dev
```

`.env` 已列入 `.gitignore`，請勿把 API key 提交到 GitHub。可提交的只有 `.env.example`（不含真實金鑰）。

## Google Cloud 設定

在 Google Cloud Console 啟用這 3 個即可（同一個 `VITE_GOOGLE_MAPS_API_KEY`）：

1. **Maps JavaScript API** — 載入 JS SDK
2. **Geocoding API** — 地名 → 座標
3. **Places API (New)** — 周邊餐廳搜尋

地圖上的標記位置是用 **Leaflet + OpenStreetMap** 畫的，不需要再啟用 Maps Static / Embed 等標記專用 API。

金鑰請加上 HTTP referrer 與 API 限制（只開上面 3 個）。

## Cloud Agent 環境

Cloud Agents 使用 `.cursor/environment.json`：

- Dockerfile 安裝 Node.js 22
- `install` 執行 `npm install`
- 啟動後自動開 Vite dev server（port `5173`）

## 功能

- 熱門地點 chips + Google Autocomplete 可點選搜尋
- 右側周邊餐廳可點選，地圖標記 / popup 同步
- Places 服務：`src/services/places.ts`（Google Places API New）
