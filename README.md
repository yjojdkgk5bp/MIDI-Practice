# MIDI 力道監測器 (MIDI Velocity Bar Monitor)

透過瀏覽器的 **Web MIDI API** 連接電鋼琴，即時以柱狀圖視覺化每個音符的彈奏力道（Velocity 1–127），協助練習力道平均度與強弱控制。無須安裝任何軟體，純靜態 HTML/CSS/JS，可直接部署至 GitHub Pages。

## 功能特色

- **自動偵測 MIDI 裝置**：支援熱插拔，可監聽全部或指定單一電鋼琴裝置。
- **即時力道柱狀圖**：專注顯示力道高低變化（不佔空間的鍵盤畫面），支援捲動顯示最近 15–150 個音符。
- **自訂目標範圍與顏色**：
  - 設定下限與上限（內建 `pp`、`p`、`mp`、`mf`、`f`、`ff` 快速預設）。
  - 偏輕 / 目標範圍 / 偏重三區段各自可自訂顏色，設定會自動儲存於瀏覽器。
- **力道均勻度統計**：即時顯示最新力道、平均力道、目標範圍達標率與標準差（均勻度）。
- **模擬彈奏模式**：尚未接上電鋼琴時，可點「模擬彈奏」或按空白鍵測試圖表。

## 部署到 GitHub Pages

1. 將此資料夾中的 `index.html`、`style.css`、`app.js` 推送至 GitHub Repository（例如 `main` 分支根目錄）。
2. 前往 Repository 的 **Settings → Pages**。
3. 在 **Build and deployment → Source** 選擇 **Deploy from a branch**，分支選擇 `main` / `/ (root)` 並儲存。
4. 等待數十秒後，用 **Chrome / Edge / Opera** 開啟 `https://<你的帳號>.github.io/<專案名稱>/` 即可連接電鋼琴使用（Web MIDI API 需要 HTTPS 或 `localhost`）。
