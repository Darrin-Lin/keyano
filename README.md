<p align="center"><img src="src/brand/icon.svg" width="80" height="80" alt="Keyano" /></p>

# Keyano

**把電腦鍵盤變成鋼琴。**

在瀏覽器彈奏 88 鍵鋼琴、逐拍編寫樂譜，並依照樂譜練習音高與節奏。提供繁體中文、English，以及使用相同介面的 macOS App。

[開啟 Keyano](https://keyano.darrin.cc) · [使用說明](docs/USAGE.zh-TW.md) · [回報問題](https://github.com/Darrin-Lin/keyano/issues)

## 功能

- **彈奏與音色** — 電腦鍵盤、滑鼠與多點觸控輸入；鋼琴與黑白鍵帽視圖，8 種音色及音準、殘響、起音與放音調整。
- **自訂鍵盤** — 上下排音域、F 列配置、反向排列及逐鍵音高／Hz；可移動音域、儲存位置並以快捷鍵召回。
- **步進編譜** — 和弦、休止符、三連音、調號、變音、反覆與分段結尾；支援指定位置覆蓋、復原與重做。
- **節奏練習** — 從指定位置播放或練習，可調預備拍、節拍器、循環與單手練習；持續核對按音、拍點與放鍵。
- **檔案與轉譜** — 匯入 MIDI、MusicXML／MXL 與 JSON 專案；匯出 MIDI、MusicXML 與 JSON。MP3 音訊可轉為音符，匯入結果可再編輯校正。

## 開始使用

開啟 [keyano.darrin.cc](https://keyano.darrin.cc)，點一次琴鍵啟用聲音，即可演奏。「錄音」是逐拍輸入音符的編譜模式；「演奏」會依樂譜核對你的按鍵。滑過圖示可查看功能說明。

鍵盤配置與快捷鍵可在設定中調整。完整操作、支援格式與辨識限制見 [使用說明](docs/USAGE.zh-TW.md)。

作品與設定保存在目前瀏覽器或 App；請匯出 JSON 專案備份。音訊轉譜與 MusicXML 讀取在本機執行，應用程式不會上傳匯入的檔案。

## PDF／圖片如何轉成可練習的樂譜

macOS App 內建 **score-reader**，可離線辨識 PDF、JPG 與 PNG，無須另外安裝 Java 或 Python。點 **琴譜** 選檔、選擇頁面並開始辨識；對照原圖校正音高、節奏與和弦，再套用至編輯器。

網頁版可直接匯入 MusicXML／MXL。辨識 PDF／圖片時，需在**同一台電腦**開啟 Keyano App，在琴譜視窗啟用網頁連線，再把配對碼貼到網頁的本機辨識連線設定。檔案只傳給本機 App，不上傳雲端；關閉 App 後配對失效。

辨識仍屬實驗性功能，適合清楚的印刷五線譜；複雜排版、手寫譜、模糊照片與特殊記號可能辨識錯誤。上下譜表也可能被誤認為連續段落，需手動校正時序；不能把辨識結果當成已校對完成的樂譜。已有 MusicXML 時建議直接匯入。

## 本機執行

下載專案後可直接開啟 [index.html](index.html)，或用 Python 3 啟動本機伺服器：

```sh
git clone https://github.com/Darrin-Lin/keyano.git
cd keyano
python3 build.py
python3 -m http.server 8765 --bind 127.0.0.1
```

瀏覽 <http://127.0.0.1:8765>。模型、字型、採樣與 WASM 已隨專案提供，一般使用不需安裝 Node.js 或 Rust。

### macOS App

目前驗證 **macOS Apple Silicon**，需 macOS 14 以上、Rust、Xcode Command Line Tools、CMake、JDK 17 以上與 Python **3.12.14**。從專案目錄執行：

```sh
./build-desktop.sh
open build/Keyano.app
```

第一次建置會下載固定版本的辨識依賴、模型與 Java runtime，並編譯精簡 OpenCV。後續辨識可完全離線。App 內含執行環境及對應原始碼，因此明顯大於靜態網頁；建置快取不會放入 App。本機建置採 ad-hoc 簽章，目前未提供預編譯安裝包。

## 開發

介面與記譜使用 JavaScript／SVG，音訊使用 Web Audio。演奏評分由 [Rust／WASM 核心](crates/keyano-core/src/lib.rs) 處理，網頁與桌面共用；桌面容器採 Tauri。

- [建置、測試與資產重建](docs/USAGE.zh-TW.md#建置與測試)
- [介面翻譯](src/locales/en.js) · [翻譯檢查](scripts/check-i18n.py)
- [問題回報與功能建議](https://github.com/Darrin-Lin/keyano/issues)

## 授權

Keyano 自有程式碼採 [GNU AGPL v3 或更新版本](LICENSE)（AGPL-3.0-or-later）。第三方程式、模型、採樣與字型依各自授權使用，詳見 [第三方授權清單](THIRD_PARTY_NOTICES.md) 與 [NOTICE](NOTICE)。網站與 App 的「對應原始碼」提供該建置版本的原始碼與建置資料。

琴譜辨識採 Apache-2.0 的 score-reader 程式與模型，其他依賴依各自授權保留通知、來源及必要的替換能力；詳見 [辨識引擎授權與重建方式](licenses/omr/NOTICE.md)。不包含 Audiveris 或其 JAI／JJ2000 依賴。
