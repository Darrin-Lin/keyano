# 公開前版權檢查紀錄

日期：2026-12-04。範圍：公開原始碼與 Cloudflare Pages 靜態網站；未發布桌面安裝包。

## 已檢查與處理

- 專案自有程式碼採 MIT，作者記為 Darrin Lin and contributors；[LICENSE](../LICENSE) 保留完整條文。
- 逐項檢查採樣、字型、模型、PDF／壓縮程式與實際 bundle 依賴。保留各自的版權、完整授權文字及來源，沒有將第三方內容一概改為 MIT。
- Salamander 採樣明確署名 Alexander Holm、連結原始來源與 CC BY 3.0，並說明播放時的移調、濾波與包絡；Bravura 保留 OFL 與 Reserved Font Name。
- 實際 JavaScript bundle 使用 esbuild metafile 盤點；WASM 額外依 TensorFlow.js 3.21.0 的上游建置清單，補上 XNNPACK、FP16、FXdiv、pthreadpool、cpuinfo／clog、psimd 與 Emscripten 的授權。
- [第三方清單](../THIRD_PARTY_NOTICES.md) 與網站 [署名頁](../credits.html) 隨發布資產提供。[授權來源雜湊](../licenses/web-sources.json) 可供核對。
- 逐一檢查要推送的 Git 歷史、檔案大小與常見憑證格式；本機輸入文件、編譯快取、下載的 OMR／Java 與登入資訊不包含在發布內容。忽略規則不會自動移除已追蹤檔案，因此另外檢查 tracked files。
- 測試素材由專案腳本生成；示範旋律沒有使用第三方錄音、現代編曲樂譜或歌詞。

## 保留事項

這是工程上的來源及授權盤點，沒有完成商標檢索，也不保證名稱可在每個司法管轄區註冊或排他使用。圖示由專案製作不等於保證其著作權或商標具有排他性。

網站不包含 Audiveris 或 Java。本機設定腳本下載官方未修改引擎。若要發佈含 Audiveris 的桌面二進位檔，仍須準備與實際版本匹配的相應原始碼／建置資訊、Java 與其他元件 notices，並依 AGPL、MPL、OFL 等實際條件處理。獨立程序不是免除所有 copyleft 義務的通用保證；此處不宣稱已完成桌面二進位發行的法律審核。

使用者自己的琴譜、音檔與辨識結果不因本專案授權而自動取得可公開散布的權利。網站沒有代為上傳這些內容；自行分享前仍應確認來源及權利。

## 一手資料

- [MIT 條文](https://opensource.org/license/mit)
- [Salamander 原始授權](https://github.com/sfzinstruments/SalamanderGrandPiano/blob/master/LICENSE)
- [Bravura 原始授權](https://github.com/steinbergmedia/bravura/blob/master/LICENSE.txt)
- [Basic Pitch 原始授權](https://github.com/spotify/basic-pitch-ts/blob/main/LICENSE)
- [TensorFlow.js 3.21.0 建置來源](https://github.com/tensorflow/tfjs/blob/tfjs-v3.21.0/WORKSPACE)
- [Audiveris 官方原始碼與授權](https://github.com/Audiveris/audiveris/tree/5.11.0)
