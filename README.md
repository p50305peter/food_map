# 覓食 — 美食地圖

探索指定地點周邊的餐廳。目前使用模擬資料，之後可接上 Google Maps / Places API。

## 開發

```bash
npm install
cp .env.example .env
# 在 .env 填入 VITE_GOOGLE_MAPS_API_KEY
npm run dev
```

`.env` 已列入 `.gitignore`，請勿把 API key 提交到 GitHub。可提交的只有 `.env.example`（不含真實金鑰）。

## Cloud Agent 環境

Cloud Agents 使用 `.cursor/environment.json`：

- Dockerfile 安裝 Node.js 22
- `install` 執行 `npm install`
- 啟動後自動開 Vite dev server（port `5173`）

## 功能

- 依地點名稱搜尋周邊餐廳
- 地圖標記與側欄列表互動
- Places 服務抽象層（`src/services/places.ts`），之後可替換為 Google API

## Google API

1. 複製 `.env.example` 為 `.env`，填入 `VITE_GOOGLE_MAPS_API_KEY`
2. 在 Google Cloud Console 限制金鑰（HTTP referrer、僅啟用 Maps / Places 相關 API）
3. Geocoding / Places Autocomplete：解析使用者輸入的地點
4. Places Nearby Search：以座標 + radius 查詢 `restaurant`
5. 將回傳結果對應到 `Restaurant` 型別（見 `src/services/places.ts`、`src/config/env.ts`）
