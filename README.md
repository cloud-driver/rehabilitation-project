# 動作觀測

用一台相機估計單人的 3D 骨架，並即時辨識站姿與坐姿。網站也提供坐站示範影片、安全須知，以及每秒一拍的訓練計時器。相機畫面及姿勢推論均在目前裝置處理。

## 線上使用

用 Chrome 或 Edge 開啟 [動作觀測](https://esys.hasaki.idv.tw/rehabilitation-project/)，先閱讀安全須知並觀看示範。按「開始計時」即可跟著每秒一拍的節奏練習，並可暫停、繼續或歸零。要使用骨架追蹤，再按「啟動相機」並允許相機權限。

## 本機啟動

使用 Node.js 22.12 或更新版本。

```sh
npm ci
npm run dev
```

在 Chrome 或 Edge 開啟終端機顯示的網址，通常是 [http://localhost:5173/](http://localhost:5173/)。從「相機來源」選擇裝置並按「啟動相機」。有些瀏覽器會在第一次允許相機權限後才列出全部裝置名稱。追蹤中切換來源會自動重新開啟相機。拖曳骨架或聚焦後按方向鍵可轉動視角。

## 站坐判定

至少讓同一側的肩膀、髖部和膝蓋清楚入鏡。手和腳尖可以出框。腳踝不可見時，系統仍可在軀幹與大腿的角度足夠明確時辨識站坐。關鍵部位遮擋或姿勢介於兩者之間時，畫面會顯示「無法判定」。

綠色骨架表示模型追蹤到的可見關節。橘色關節和虛線表示畫面外或受遮擋的位置，會根據模型、可見關節和當前姿勢推估。站坐結果只使用可見的關節。

骨架使用 MediaPipe Pose Landmarker 的單相機估計座標，原點在兩側髖部之間。骨架下方的網格提供視角參考。這套判定看到的是人體幾何姿勢，深蹲等外觀與坐姿相近的動作可能被辨識為坐姿。[MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)

## 驗證與建置

```sh
npm test
npm run build
npm run preview
```

`dist/` 可由靜態網站伺服器提供。相機功能需要 HTTPS 或 localhost。建置包含模型和 WebAssembly 檔案，執行時從同一網站載入。
