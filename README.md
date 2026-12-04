<p align="center"><img src="src/brand/icon.svg" width="88" height="88" alt="Keyano" /></p>

# Keyano

把電腦鍵盤變成鋼琴。黑白灰介面的 88 鍵鋼琴、步進編譜與節奏練習工具，提供網頁與 Rust / Tauri 桌面版本。

[預定網站：keyano.darrin.cc](https://keyano.darrin.cc) · [完整使用說明](docs/USAGE.zh-TW.md) · [授權與署名](THIRD_PARTY_NOTICES.md)

> 網站尚待 Cloudflare Pages 首次部署。原始碼與離線網頁資產均包含在此 repo。

## 功能

- **88 鍵 A0–C8**，滑鼠、多點觸控與電腦鍵盤演奏；可切換鋼琴或黑白鍵帽視圖。
- **完整按鍵客製化**：上下排、F1–F12、列配置、反向、重疊音域，以及逐鍵 MIDI 音高／Hz。
- **8 種音色**，含真實鋼琴採樣，支援音準、殘響、明亮度、起音與放音調整。
- **步進編譜**：修飾鍵控制時值、和弦、休止、三連音、調號、變音、反覆與分段結尾；覆蓋、復原、重做及自動保存。
- **播放與演奏核對**：指定起點、可調預備拍、節拍器、循環、單手練習與音高／節奏評分。
- **匯入與輸出**：MIDI、MusicXML／MXL、JSON 專案；MP3 等音訊可在本機轉為待校正音符。
- **PDF／圖片琴譜辨識**：網頁預覽與校正，辨識需同一台電腦的本機 Audiveris 引擎。

音訊與圖片辨識都在本機執行；作品不會由應用程式上傳。網站主機仍會接收一般網頁請求。作品與設定保存在目前瀏覽器／App，請匯出專案備份。

## 本機使用

需要 Python 3.11 或更新版本；一般網頁建置不需要 Node.js、Rust 或帳號。

```sh
git clone https://github.com/Darrin-Lin/keyano.git
cd keyano
python3 build.py
python3 -m http.server 8765 --directory dist --bind 127.0.0.1
```

開啟 <http://127.0.0.1:8765>。也能直接開啟 `index.html`；HTTP 適合開發及測試。

**快速操作**：按琴鍵啟用聲音；錄音後按音鍵逐拍編譜，Tab 輸入休止符，Backspace 刪除，Space 切換延音。Ctrl／Shift／Alt 的拍數對應可在設定修改。圖示支援滑過與鍵盤焦點說明。

## 開發與測試

網頁以原生 JavaScript、SVG 與 Web Audio 實作；Rust 負責桌面容器、檔案對話框及本機辨識工作。共用同一套編輯、音訊與評分程式。

```sh
python3 build.py
python3 scripts/check-release.py
python3 -m http.server 8765 --bind 127.0.0.1
```

瀏覽 <http://127.0.0.1:8765/tests/quality.html> 執行瀏覽器測試。琴譜辨識測試需要本機引擎。測試範圍與已知限制見 [使用說明](docs/USAGE.zh-TW.md) 及 [工程 review](docs/REVIEW.zh-TW.md)。

模型、PDF 讀取器、字型與採樣已隨 repo 提供，不依賴 CDN。要重新產生第三方 bundle：

```sh
npm ci --ignore-scripts
npm run build:transcriber
npm run build:score
```

**macOS Apple Silicon**：先安裝 Rust、Xcode Command Line Tools 與 Python，再執行：

```sh
python3 scripts/setup-omr.py
./build-desktop.sh
open build/Keyano.app
```

設定腳本下載並驗證官方 Audiveris 與 OCR 資料。本機 App 使用 ad-hoc 簽章，尚未做 Developer ID 簽署／公證；目前不提供預編譯下載。其他平台需另行建置與驗證。

## Cloudflare Pages

從 GitHub 連接此 repo，production branch 選 `main`，framework 選 `None`，build command 填 `python3 build.py`，output directory 填 `dist`。部署後在 Pages 的 Custom domains 加入 `keyano.darrin.cc`。

## 授權

Keyano 自有程式碼採 [MIT](LICENSE)。第三方採樣、字型、模型與函式庫保留自己的授權，不能全部當成 MIT；詳見 [第三方清單](THIRD_PARTY_NOTICES.md)、[NOTICE](NOTICE) 與 [版權檢查紀錄](docs/COPYRIGHT.md)。

Salamander Grand Piano 採樣由 Alexander Holm 提供，CC BY 3.0；Bravura 字型由 Steinberg 提供，OFL 1.1。本機可選辨識引擎 Audiveris 為 AGPL-3.0-or-later，未包含在網頁輸出中。發佈含引擎的桌面二進位檔前，須另外完成相應原始碼與所有附帶元件的散布義務。

請僅匯入、轉譜及分享你有權使用的音樂或琴譜；本專案授權不授予使用者內容的權利。
