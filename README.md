# 覓食 — 美食地圖

探索指定地點周邊的餐廳。目前使用模擬資料，之後可接上 Google Maps / Places API。

## 開發

```bash
npm install
npm run dev
```

## Cloud Agent 環境

Cloud Agents 使用 `.cursor/environment.json`：

- Dockerfile 安裝 Node.js 22
- `install` 執行 `npm install`
- 啟動後自動開 Vite dev server（port `5173`）

## 功能

- 依地點名稱搜尋周邊餐廳
- 地圖標記與側欄列表互動
- Places 服務抽象層（`src/services/places.ts`），之後可替換為 Google API

## 之後接 Google API

1. Geocoding / Places Autocomplete：解析使用者輸入的地點
2. Places Nearby Search：以座標 + radius 查詢 `restaurant`
3. 將回傳結果對應到 `Restaurant` 型別即可
