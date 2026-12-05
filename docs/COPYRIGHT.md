# 公開前版權檢查紀錄

日期：2026-12-05。範圍：公開原始碼與靜態網站；未發布桌面安裝包。

## 已檢查與處理

- 專案自有程式碼採 AGPL-3.0-or-later，作者記為 Darrin Lin and contributors；[LICENSE](../LICENSE) 保留完整條文。
- 逐項檢查採樣、字型、模型、壓縮程式與實際 bundle 依賴。保留各自的版權、完整授權文字及來源，保留第三方內容原本的授權。
- Salamander 採樣明確署名 Alexander Holm、連結原始來源與 CC BY 3.0，並說明播放時的移調、濾波與包絡；Bravura 保留 OFL 與 Reserved Font Name。
- 實際 JavaScript bundle 使用 esbuild metafile 盤點；WASM 額外依 TensorFlow.js 3.21.0 的上游建置清單，補上 XNNPACK、FP16、FXdiv、pthreadpool、cpuinfo／clog、psimd 與 Emscripten 的授權。
- 演奏評分的 Rust／WASM 核心沒有 Cargo 套件依賴；隨編譯產物保留 Rust 1.100.1 官方工具鏈的標準函式庫版權清單與 MIT／Apache 授權全文，包含配置器及編譯器支援的聲明，見 [工具鏈通知](../licenses/core/NOTICE.txt)。版本、來源與文件雜湊見 [來源紀錄](../licenses/core/sources.json)。
- [第三方清單](../THIRD_PARTY_NOTICES.md) 與網站 [署名頁](../credits.html) 隨發布資產提供。[授權來源雜湊](../licenses/web-sources.json) 可供核對。
- 逐一檢查要推送的 Git 歷史、檔案大小與常見憑證格式；本機輸入文件、編譯快取、建置快取與登入資訊不包含在發布內容。忽略規則不會自動移除已追蹤檔案，因此另外檢查 tracked files。
- 測試素材由專案腳本生成；示範旋律沒有使用第三方錄音、現代編曲樂譜或歌詞。

## 保留事項

這是工程上的來源及授權盤點，沒有完成商標檢索，也不保證名稱可在每個司法管轄區註冊或排他使用。圖示由專案製作不等於保證其著作權或商標具有排他性。

辨識改採 score-reader 固定版本；上游明確對自有程式、合成範例與模型提供 Apache-2.0。macOS App 另附 Python、Temurin Java、RapidOCR、LiteRT、ONNX Runtime、PDFium、Shapely 及自行編譯的精簡 OpenCV。不能用引擎的 Apache 授權代替依賴的條款。固定版本、檔案雜湊、完整通知與對應來源見 [引擎授權紀錄](../licenses/omr/NOTICE.md)。OpenCV 預編譯 wheel 因含額外影片依賴而不納入成品；改為無影片／GUI 功能的原始碼建置。LGPL 的 GEOS 保留可替換動態函式庫與完整對應來源；Java 保留 GPL-2.0／Classpath Exception 與逐模組通知、確切版本原始碼。App 介面提供同一建置的原始碼包。

Audiveris 與其 JAI／JJ2000 依賴仍不包含、不下載或啟動；先前授權疑點的雜湊保留於 [移除紀錄](../licenses/external-omr-audit.json)。Pillow 等獨立函式庫的 OpenJPEG 與 JAI/JJ2000 不同，依其自己的相容授權處理。

Keyano 原創程式碼採 AGPL-3.0-or-later。已盤點網頁套件與 macOS Rust 套件（實際數量以隨附清單及檢查結果為準）；各自的授權全文、固定來源與雜湊保留於清單。MIT／Apache-2.0／BSD／ISC／Zlib 等元件保留原授權；5 個 MPL-2.0 套件已檢查原始碼沒有套用 Exhibit B，依 MPL 3.3 處理組合作品，原始碼及原通知一併提供。音訊與字型作為獨立素材，保留 CC BY／OFL 授權與署名，未重新授權為 AGPL。

網頁「對應原始碼」提供與該次建置輸入一致的完整快照，包含 WASM Rust 原始碼、JavaScript、建置腳本、lockfile、授權及素材；App 原始碼包另外附帶鎖定的 Cargo vendor 原始碼與離線設定。發布檢查逐檔比對快照雜湊，避免原始碼入口只指向不同版本的 GitHub main。舊版已依 MIT 取得的權利不因本次變更而撤回，舊授權全文保留於 [歷史授權](../licenses/legacy/Keyano-MIT.txt)。

檢查範圍為目前靜態網站與 Apple Silicon macOS 輸出。其他平台需另行解析其實際依賴圖；工程檢查不等於律師出具的法律意見。

使用者自己的琴譜、音檔與辨識結果不因本專案授權而自動取得可公開散布的權利。網站沒有代為上傳這些內容；自行分享前仍應確認來源及權利。

## 一手資料

- [AGPL v3 條文](https://www.gnu.org/licenses/agpl-3.0.html)
- [Salamander 原始授權](https://github.com/sfzinstruments/SalamanderGrandPiano/blob/master/LICENSE)
- [Bravura 原始授權](https://github.com/steinbergmedia/bravura/blob/master/LICENSE.txt)
- [Basic Pitch 原始授權](https://github.com/spotify/basic-pitch-ts/blob/main/LICENSE)
- [TensorFlow.js 3.21.0 建置來源](https://github.com/tensorflow/tfjs/blob/tfjs-v3.21.0/WORKSPACE)
- [Audiveris 官方原始碼與授權](https://github.com/Audiveris/audiveris/tree/5.11.0)
