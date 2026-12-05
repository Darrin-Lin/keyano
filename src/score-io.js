/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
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
      async prepare() {
        return prepareImage(image, file);
      },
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
  async function prepareImage(image, original) {
    const width = image.naturalWidth || image.width,
      height = image.naturalHeight || image.height;
    const sample = document.createElement("canvas"),
      ratio = Math.min(1, 1600 / width);
    sample.width = Math.round(width * ratio);
    sample.height = Math.round(height * ratio);
    const sc = sample.getContext("2d", { willReadFrequently: true });
    sc.fillStyle = "white";
    sc.fillRect(0, 0, sample.width, sample.height);
    sc.drawImage(image, 0, 0, sample.width, sample.height);
    const data = sc.getImageData(0, 0, sample.width, sample.height).data,
      peaks = [];
    let inLine = false;
    for (let y = 0; y < sample.height; y++) {
      let dark = 0;
      for (let x = 0; x < sample.width; x++) {
        const i = (y * sample.width + x) * 4;
        if (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114 < 205)
          dark++;
      }
      const line = dark > sample.width * 0.3;
      if (line && !inLine) peaks.push(y);
      inLine = line;
    }
    const gaps = new Map();
    for (let i = 1; i < peaks.length; i++) {
      const gap = peaks[i] - peaks[i - 1];
      if (gap >= 2 && gap <= 30) gaps.set(gap, (gaps.get(gap) || 0) + 1);
    }
    const likely = [...gaps].sort((a, b) => b[1] - a[1])[0];
    const spacing = likely?.[1] >= 5 ? likely[0] / ratio : null;
    const requested = spacing
      ? Math.max(1, Math.ceil(12 / spacing))
      : width < 800
        ? 4
        : 1;
    const scale = Math.min(
      4,
      requested,
      4000 / width,
      Math.sqrt(16e6 / (width * height)),
    );
    if (scale <= 1.05) return { file: original, scale: 1, spacing };
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const c = canvas.getContext("2d");
    c.fillStyle = "white";
    c.fillRect(0, 0, canvas.width, canvas.height);
    // A separable Lanczos filter preserves thin staff lines better than the
    // browser's platform-dependent canvas scaler on small score images.
    const source = document.createElement("canvas");
    source.width = width;
    source.height = height;
    const gc = source.getContext("2d", { willReadFrequently: true });
    gc.fillStyle = "white";
    gc.fillRect(0, 0, width, height);
    gc.drawImage(image, 0, 0);
    const pixels = gc.getImageData(0, 0, width, height).data;
    const gray = new Uint8ClampedArray(width * height);
    for (let i = 0; i < gray.length; i++)
      gray[i] = Math.round(
        pixels[i * 4] * 0.299 +
          pixels[i * 4 + 1] * 0.587 +
          pixels[i * 4 + 2] * 0.114,
      );
    const kernel = (x) => {
      x = Math.abs(x);
      return x < 1e-8
        ? 1
        : x >= 3
          ? 0
          : (3 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 3)) /
            (Math.PI * Math.PI * x * x);
    };
    const weights = (from, to) =>
      Array.from({ length: to }, (_, i) => {
        const center = ((i + 0.5) * from) / to - 0.5,
          items = [];
        let total = 0;
        for (
          let j = Math.max(0, Math.ceil(center - 3));
          j <= Math.min(from - 1, Math.floor(center + 3));
          j++
        ) {
          const w = kernel(center - j);
          items.push([j, w]);
          total += w;
        }
        return items.map(([j, w]) => [j, w / total]);
      });
    const wx = weights(width, canvas.width),
      wy = weights(height, canvas.height),
      horizontal = new Uint8ClampedArray(canvas.width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < canvas.width; x++) {
        let v = 0;
        for (const [j, w] of wx[x]) v += gray[y * width + j] * w;
        horizontal[y * canvas.width + x] = Math.round(v);
      }
    const out = c.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++) {
        let v = 0;
        for (const [j, w] of wy[y]) v += horizontal[j * canvas.width + x] * w;
        const i = (y * canvas.width + x) * 4;
        out.data[i] = out.data[i + 1] = out.data[i + 2] = Math.round(v);
        out.data[i + 3] = 255;
      }
    c.putImageData(out, 0, 0);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob || blob.size > 32e6)
      throw Error("圖片改善後超過大小限制，請改用原圖或縮小範圍");
    return {
      file: new File([blob], "score-enhanced.png", { type: "image/png" }),
      scale,
      spacing,
    };
  }
  globalThis.ScoreIO = { open, xml, bytes, prepareImage };
})();
