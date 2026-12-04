/* Local PDF raster preview and bounded MusicXML/MXL decoding. */
(() => {
  "use strict";
  const base = new URL("score/", document.currentScript.src),
    loaded = new Map();
  function script(name) {
    if (!loaded.has(name))
      loaded.set(
        name,
        new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = new URL(name, base).href;
          s.onload = resolve;
          s.onerror = () => {
            loaded.delete(name);
            s.remove();
            reject(Error("無法載入離線琴譜讀取器"));
          };
          document.head.append(s);
        }),
      );
    return loaded.get(name);
  }
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  async function deadline(promise, message, cancel = () => {}) {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(Error(message));
            cancel();
          }, 30000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  async function xml(data) {
    if (data.length > 10e6) throw Error("MusicXML／MXL 上限 10 MB");
    if (data[0] !== 80 || data[1] !== 75) return new TextDecoder().decode(data);
    await script("zip.js");
    let total = 0;
    const files = KeylightZip.unzipSync(data, {
      filter: (f) => {
        total += f.originalSize;
        if (total > 20e6 || f.originalSize > 10e6)
          throw Error("MXL 解壓縮超過大小限制");
        return !f.name.endsWith("/");
      },
    });
    const container = files["META-INF/container.xml"];
    if (!container) throw Error("MXL 缺少 container.xml");
    const doc = MusicXML.documentXML(KeylightZip.strFromU8(container)),
      roots = [...doc.querySelectorAll("rootfile")];
    const entry =
      roots.find(
        (r) =>
          r.getAttribute("media-type") ===
          "application/vnd.recordare.musicxml+xml",
      ) || roots[0];
    const path = entry?.getAttribute("full-path");
    if (!path || !files[path]) throw Error("MXL 找不到樂譜內容");
    return KeylightZip.strFromU8(files[path]);
  }
  async function open(file) {
    if (!file?.size || file.size > 32e6)
      throw Error("琴譜檔案上限 32 MB，且不能為空");
    const ext = file.name.split(".").at(-1).toLowerCase();
    if (["xml", "musicxml", "mxl"].includes(ext))
      return {
        kind: "xml",
        pages: 0,
        xml: await xml(new Uint8Array(await file.arrayBuffer())),
        destroy() {},
      };
    if (ext === "pdf") {
      await script("pdf.js");
      const pdfData = new Uint8Array(await file.arrayBuffer());
      const url = URL.createObjectURL(
          new Blob([KeylightPDFWorker], { type: "text/javascript" }),
        ),
        port = new Worker(url);
      const worker = new KeylightPDF.PDFWorker({ port });
      class Fonts {
        async fetch({ filename }) {
          const data = KeylightPDFFonts[filename];
          if (!data) throw Error("PDF 標準字型遺失");
          return bytes(data);
        }
      }
      const task = KeylightPDF.getDocument({
        data: pdfData,
        worker,
        isEvalSupported: false,
        useWorkerFetch: false,
        StandardFontDataFactory: Fonts,
        isOffscreenCanvasSupported: false,
        disableFontFace: true,
        maxImageSize: 40e6,
      });
      task.onPassword = () => {
        task.destroy();
      };
      let pdf, timer;
      try {
        pdf = await Promise.race([
          task.promise,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error("PDF 讀取逾時")), 30000);
            port.addEventListener(
              "error",
              (e) => reject(Error("PDF Worker: " + e.message)),
              { once: true },
            );
          }),
        ]);
      } catch (e) {
        worker.destroy();
        port.terminate();
        URL.revokeObjectURL(url);
        throw Error(
          e.name === "PasswordException"
            ? "請先移除 PDF 密碼再匯入"
            : "無法讀取 PDF，請確認檔案完整且未加密",
          { cause: e },
        );
      } finally {
        clearTimeout(timer);
      }
      if (pdf.numPages > 500) {
        await pdf.destroy();
        port.terminate();
        URL.revokeObjectURL(url);
        throw Error("PDF 最多 500 頁，請先分割");
      }
      return {
        kind: "pdf",
        pages: pdf.numPages,
        async canvas(number) {
          const p = await deadline(
              pdf.getPage(number),
              "PDF 頁面讀取逾時，請改用較小的琴譜或圖片",
            ),
            natural = p.getViewport({ scale: 1 }),
            scale = Math.min(2, 1800 / natural.width, 2400 / natural.height),
            viewport = p.getViewport({ scale }),
            c = document.createElement("canvas");
          c.width = Math.ceil(viewport.width);
          c.height = Math.ceil(viewport.height);
          const rendering = p.render({
            canvasContext: c.getContext("2d"),
            viewport,
            background: "white",
            // Print intent avoids requestAnimationFrame, which WebKit pauses
            // while the native window is in the background. Draw fonts as paths.
            intent: "print",
          });
          await deadline(
            rendering.promise,
            "PDF 預覽逾時，請改用較小的琴譜或圖片",
            () => rendering.cancel(),
          );
          p.cleanup();
          return c;
        },
        destroy() {
          pdf.destroy();
          worker.destroy();
          port.terminate();
          URL.revokeObjectURL(url);
        },
      };
    }
    if (!["jpg", "jpeg", "png"].includes(ext))
      throw Error("請選擇 PDF、JPG、PNG、MusicXML 或 MXL");
    const url = URL.createObjectURL(file),
      image = new Image();
    try {
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 40e6)
        throw Error("圖片上限 4,000 萬像素，請先縮圖");
    } catch (e) {
      URL.revokeObjectURL(url);
      throw Error(e.message.includes("像素") ? e.message : "無法讀取圖片");
    }
    return {
      kind: "image",
      pages: 1,
      async canvas() {
        const scale = Math.min(
            1,
            1800 / image.naturalWidth,
            2400 / image.naturalHeight,
          ),
          c = document.createElement("canvas");
        c.width = Math.round(image.naturalWidth * scale);
        c.height = Math.round(image.naturalHeight * scale);
        const ctx = c.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(image, 0, 0, c.width, c.height);
        return c;
      },
      destroy() {
        URL.revokeObjectURL(url);
        image.src = "";
      },
    };
  }
  globalThis.ScoreIO = { open, xml, bytes };
})();
