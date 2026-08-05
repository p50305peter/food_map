# 覓食 — 美食地圖

任意輸入地址 → Google 解析座標 → 查該點真實周邊餐廳。

## 重要

沒有有效的 `VITE_GOOGLE_MAPS_API_KEY` **不會**回傳餐廳（也不會用 mock）。
右上角應顯示 `Google Places REST` 與 build stamp `google-rest-v1`。
若仍看到「山海料理／金福料理」，代表瀏覽器還在跑舊 bundle，請硬重新整理。

## 開發

```bash
npm install
cp .env.example .env
# 填入真實 VITE_GOOGLE_MAPS_API_KEY
npm run dev
```

## Google Cloud

啟用：

1. Geocoding API
2. Places API (New)

同一個 key 即可。建議限制 HTTP referrer 與 API。

## 資料流

1. Places Autocomplete REST：把「員林火車站」解析成 placeId  
2. Place Details REST：取得真實 lat/lng  
3. Places Nearby REST：硬半徑查該點餐廳  
4. Geocoding REST：僅作備援
