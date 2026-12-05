/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Local audio transcription UI and musical-time conversion. The model runtime
 * is loaded only when analyzing, and runs in a disposable background worker. */
(() => {
  "use strict";
  const runtimeURL = new URL(
    "transcription/runtime.js",
    document.currentScript.src,
  ).href;
  let runtimeReady;
  const abortError = () => new DOMException("已取消辨識", "AbortError");
  function runtime() {
    if (globalThis.KeylightTranscriptionWorker) return Promise.resolve();
    return (runtimeReady ||= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = runtimeURL;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        runtimeReady = null;
        reject(Error("無法載入離線轉譜模型，請確認程式檔案完整"));
      };
      document.head.append(script);
    }));
  }
  class Engine {
    constructor() {
      this.worker = null;
      this.cancelled = false;
      this.pending = null;
    }
    async run(samples, options, onProgress = () => {}) {
      if (this.cancelled) throw abortError();
      if (this.pending) throw Error("辨識仍在進行");
      await runtime();
      if (this.cancelled) throw abortError();
      if (!this.worker) {
        const url = URL.createObjectURL(
          new Blob([KeylightTranscriptionWorker], { type: "text/javascript" }),
        );
        try {
          this.worker = new Worker(url);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      return new Promise((resolve, reject) => {
        this.pending = reject;
        this.worker.onmessage = ({ data }) => {
          if (data.type === "progress")
            return onProgress(data.value, data.stage);
          this.pending = null;
          if (data.type === "result") resolve(data);
          else reject(Error(data.message || "音訊辨識失敗"));
        };
        this.worker.onerror = (e) => {
          this.pending = null;
          reject(Error(e.message || "無法啟動轉譜引擎"));
        };
        const message = {
          type: samples ? "analyze" : "filter",
          samples,
          options,
        };
        this.worker.postMessage(message, samples ? [samples.buffer] : []);
      });
    }
    cancel() {
      this.cancelled = true;
      this.worker?.terminate();
      this.worker = null;
      this.pending?.(abortError());
      this.pending = null;
    }
  }
  async function decode(file) {
    if (!file?.size) throw Error("音檔是空的");
    if (file.size > 50e6) throw Error("音訊檔案上限 50 MB");
    let buffer;
    try {
      buffer = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(
        await file.arrayBuffer(),
      );
    } catch {
      throw Error("無法解碼音訊，請使用有效的 MP3、WAV 或此瀏覽器支援的音檔");
    }
    if (buffer.duration < 0.3) throw Error("音訊至少需要 0.3 秒");
    if (buffer.duration > 1800)
      throw Error("音檔長度上限 30 分鐘，請先裁切檔案");
    return buffer;
  }
  function samples(buffer, start, duration) {
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(duration) ||
      start < 0 ||
      duration < 0.3 ||
      duration > 300 ||
      start >= buffer.duration ||
      start + duration > buffer.duration + 0.05
    )
      throw Error("請選取有效範圍，每次 0.3～300 秒，且不超出音檔長度");
    const first = Math.round(start * buffer.sampleRate),
      length = Math.min(
        Math.round(duration * buffer.sampleRate),
        buffer.length - first,
      ),
      data = new Float32Array(length);
    let peak = 0;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const channel = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++)
        data[i] += channel[first + i] / buffer.numberOfChannels;
    }
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    if (peak < 0.0001) throw Error("選取範圍是靜音，請換一段音訊");
    if (buffer.sampleRate !== 22050) throw Error("音訊取樣率轉換失敗");
    return data;
  }
  function toProject(
    raw,
    { bpm, meter = [4, 4], grid = 0.25, trim = true, seconds },
  ) {
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 240)
      throw Error("BPM 請輸入 30～240");
    if (![0, 0.25, 0.5, 1 / 3].includes(grid)) throw Error("不支援的節奏對齊");
    if (!raw.length) throw Error("沒有辨識到音符，可降低門檻或換一段音訊");
    const sorted = raw
      .map((n) => ({ ...n }))
      .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    const origin = trim ? Math.min(...sorted.map((n) => n.start)) : 0,
      bps = bpm / 60;
    const snap = (n) => (grid ? Math.round(n / grid) * grid : n);
    const minimum = grid || 1 / 64;
    // Close onsets share a chord position, while retaining each note's own end.
    let chordTime = -1,
      chordStart = 0;
    const result = [];
    for (const n of sorted) {
      if (n.start - chordTime > 0.055 || chordTime < 0) {
        chordTime = n.start;
        chordStart = Math.max(0, snap((n.start - origin) * bps));
      }
      const end = snap((n.start + n.duration - origin) * bps);
      result.push({
        pitch: n.pitch,
        start: chordStart,
        duration: Math.max(minimum, end - chordStart),
        velocity: n.velocity,
        hand: n.pitch < 60 ? "left" : "right",
        ...(grid === 1 / 3 ? { tuplet: true } : {}),
      });
    }
    // Merge duplicate quantized pitches, then keep repetitions from overlapping.
    const unique = new Map();
    for (const n of result) {
      const k = n.pitch + ":" + n.start;
      const prior = unique.get(k);
      if (prior) {
        prior.duration = Math.max(prior.duration, n.duration);
        prior.velocity = Math.max(prior.velocity, n.velocity);
      } else unique.set(k, n);
    }
    const notes = [...unique.values()].sort(
        (a, b) => a.start - b.start || a.pitch - b.pitch,
      ),
      last = new Map();
    for (const n of notes) {
      const prior = last.get(n.pitch);
      if (prior && prior.start + prior.duration > n.start)
        prior.duration = n.start - prior.start;
      last.set(n.pitch, n);
    }
    let end = 0;
    const rests = [];
    for (const n of notes) {
      if (n.start - end >= minimum - 1e-8)
        rests.push({
          pitch: 60,
          start: end,
          duration: n.start - end,
          velocity: 90,
          rest: true,
          ...(grid === 1 / 3 ? { tuplet: true } : {}),
        });
      end = Math.max(end, n.start + n.duration);
    }
    const tail = Math.max(0, snap((seconds - origin) * bps));
    if (tail - end >= minimum - 1e-8)
      rests.push({
        pitch: 60,
        start: end,
        duration: tail - end,
        velocity: 90,
        rest: true,
      });
    return MusicTheory.validate({
      version: 3,
      bpm,
      meter,
      notes: notes
        .concat(rests)
        .sort((a, b) => a.start - b.start || a.pitch - b.pitch),
    });
  }
  function estimateBpm(raw, preferred = 100) {
    const starts = [...raw]
        .sort((a, b) => a.start - b.start)
        .map((n) => n.start),
      onsets = [];
    for (const t of starts)
      if (!onsets.length || t - onsets.at(-1) > 0.08) onsets.push(t);
    if (onsets.length < 4) return null;
    let best = null;
    // Align several inter-onset distances to a sixteenth-note lattice. This is
    // a suggestion, not a meter/beat tracker; half/double-tempo remains ambiguous.
    for (let bpm = 60; bpm <= 180; bpm++) {
      let sum = 0,
        count = 0;
      for (let i = 1; i < onsets.length; i++)
        for (let j = Math.max(0, i - 4); j < i; j++) {
          const q = (((onsets[i] - onsets[j]) * bpm) / 60) * 4;
          if (q < 0.5 || q > 32) continue;
          // Compare timing error in seconds, so slower candidates do not win
          // merely because the same onset jitter spans fewer subdivisions.
          const error = ((q - Math.round(q)) * 60) / bpm / 4;
          sum += Math.exp(-((error / 0.03) ** 2));
          count++;
        }
      if (!count) continue;
      const fit = sum / count,
        score = fit - Math.abs(Math.log2(bpm / preferred)) * 0.035;
      if (!best || score > best.score) best = { bpm, fit, score };
    }
    return best?.fit > 0.45 ? best.bpm : null;
  }
  function mount({ onApply, onOpen, getBpm, getMeter, onStatus }) {
    const $ = (id) => document.getElementById(id),
      dialog = $("transcribeDialog"),
      player = $("audioOriginal");
    let buffer,
      url,
      engine,
      raw = [],
      draft,
      grid = 0.25,
      trim = true,
      busy = false,
      token = 0,
      duration = 0;
    let filterDirty = false;
    const message = (text) => {
      I18n.text($("audioMessage"), text);
    };
    const setBusy = (value) => {
      busy = value;
      $("audioProgressArea").hidden = !value;
      $("audioRange").disabled = value || !buffer;
      $("audioAdjust").disabled = value;
      $("audioFile").disabled = value;
      $("audioChoose").disabled = value;
      $("audioApply").disabled = value || !draft;
    };
    const cancel = () => {
      token++;
      engine?.cancel();
      engine = null;
      if (busy) {
        raw = [];
        draft = null;
        $("audioAdjust").hidden = true;
        message("已取消，原樂譜未變更。");
      }
      setBusy(false);
    };
    const close = () => {
      if (busy) cancel();
      player.pause();
      dialog.close();
    };
    $("audioImport").onclick = () => {
      onOpen();
      document
        .querySelectorAll("header details[open]")
        .forEach((d) => (d.open = false));
      if (!dialog.open) dialog.showModal();
    };
    $("audioClose").onclick = close;
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      close();
    });
    dialog.addEventListener("keydown", (e) => e.stopPropagation());
    $("audioCancel").onclick = cancel;
    $("audioChoose").onclick = () => $("audioFile").click();
    $("audioFile").onchange = async () => {
      const file = $("audioFile").files[0];
      if (!file) return;
      cancel();
      const job = ++token;
      buffer = null;
      raw = [];
      draft = null;
      $("audioAdjust").hidden = true;
      player.pause();
      player.removeAttribute("src");
      player.load();
      player.hidden = true;
      if (url) URL.revokeObjectURL(url);
      url = null;
      I18n.userText($("audioName"), file.name);
      message("解碼音訊…");
      setBusy(true);
      $("audioProgress").removeAttribute("value");
      try {
        const decoded = await decode(file);
        if (job !== token) return;
        buffer = decoded;
        url = URL.createObjectURL(file);
        player.src = url;
        player.hidden = false;
        $("audioStart").value = 0;
        $("audioStart").max = Math.max(0, buffer.duration - 0.3);
        $("audioLength").value =
          Math.floor(Math.min(300, buffer.duration) * 1000) / 1000;
        $("audioBpm").value = getBpm();
        $("audioRangeSection").open = true;
        I18n.text($("audioRangeSummary"), "分析範圍");
        message(`音訊 ${buffer.duration.toFixed(1)} 秒。選取範圍後開始辨識。`);
      } catch (e) {
        if (job === token) message(e.message);
      } finally {
        if (job === token) {
          setBusy(false);
          $("audioFile").value = "";
        }
      }
    };
    function preview() {
      draft = null;
      if (filterDirty) {
        $("audioApply").disabled = true;
        I18n.text($("audioSummary"), "辨識調整已變更，請重新篩選。");
        return;
      }
      try {
        draft = toProject(raw, {
          bpm: +$("audioBpm").value,
          meter: getMeter(),
          grid,
          trim,
          seconds: duration,
        });
        const musical = draft.notes.filter((n) => !n.rest),
          rests = draft.notes.length - musical.length;
        const outside = musical.filter(
          (n) => !KeyboardMapping.isPianoPitch(n.pitch),
        ).length;
        I18n.text(
          $("audioSummary"),
          `${musical.length} 音・${rests} 休止${outside ? `・${outside} 音超出 88 鍵音域` : ""}・待校正`,
        );
        const end = Math.max(
          1,
          ...draft.notes.map((n) => n.start + n.duration),
        );
        const low = Math.min(48, ...musical.map((n) => n.pitch)),
          high = Math.max(72, ...musical.map((n) => n.pitch));
        const svg = $("audioPreview");
        svg.replaceChildren();
        for (const n of musical.slice(0, 4000)) {
          const r = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "rect",
          );
          r.setAttribute("x", 8 + (n.start / end) * 624);
          r.setAttribute("y", 8 + ((high - n.pitch) / (high - low + 1)) * 80);
          r.setAttribute("width", Math.max(1, (n.duration / end) * 624));
          r.setAttribute("height", Math.max(1.5, 70 / (high - low + 1)));
          svg.append(r);
        }
        I18n.attribute(
          svg,
          "aria-label",
          `轉譜時間預覽，${musical.length} 個音，${end.toFixed(1)} 拍`,
        );
      } catch (e) {
        I18n.text($("audioSummary"), e.message);
        $("audioPreview").replaceChildren();
      }
      $("audioApply").disabled = !draft || busy;
    }
    const options = () => ({
      threshold: +$("audioThreshold").value,
      minMs: Math.max(40, Math.min(500, +$("audioMin").value || 90)),
    });
    async function analyze(refilter = false) {
      if (busy) return;
      const job = ++token;
      let data;
      try {
        if (!refilter) {
          duration = +$("audioLength").value;
          data = samples(buffer, +$("audioStart").value, duration);
        }
        if (!refilter || !engine) {
          engine?.cancel();
          engine = new Engine();
        }
        draft = null;
        $("audioAdjust").hidden = true;
        player.pause();
        setBusy(true);
        $("audioProgress").value = 0;
        message(refilter ? "重新篩選…" : "準備離線模型…");
        const result = await engine.run(data, options(), (p, stage) => {
          if (job !== token) return;
          $("audioProgress").value = p;
          message(
            stage === "model"
              ? "準備離線模型…"
              : `辨識中 ${Math.min(99, Math.round(p * 100))}%`,
          );
        });
        if (job !== token) return;
        raw = result.notes;
        filterDirty = false;
        $("audioAdjust").hidden = false;
        $("audioRangeSection").open = false;
        I18n.text(
          $("audioRangeSummary"),
          `分析範圍・${(+$("audioStart").value).toFixed(1)}～${(+$("audioStart").value + duration).toFixed(1)} 秒`,
        );
        message(
          raw.length
            ? "辨識完成，請核對 BPM 與音符。"
            : "沒有辨識到音符，可降低起音門檻再篩選。",
        );
        preview();
      } catch (e) {
        if (job === token && e.name !== "AbortError") {
          message(e.message);
          engine?.cancel();
          engine = null;
        }
      } finally {
        if (job === token) setBusy(false);
      }
    }
    $("audioAnalyze").onclick = () => analyze();
    $("audioRefilter").onclick = () => analyze(true);
    $("audioBpm").oninput = preview;
    $("audioTrim").onclick = () => {
      trim = !trim;
      $("audioTrim").setAttribute("aria-pressed", trim);
      preview();
    };
    $("audioGrid").onclick = (e) => {
      const button = e.target.closest("[data-grid]");
      if (!button) return;
      grid = +button.dataset.grid;
      for (const el of $("audioGrid").querySelectorAll("button"))
        el.setAttribute("aria-pressed", el === button);
      preview();
    };
    $("audioEstimate").onclick = () => {
      const bpm = estimateBpm(raw, +$("audioBpm").value || getBpm());
      if (bpm) {
        $("audioBpm").value = bpm;
        preview();
        message(`建議 ${bpm} BPM，請聆聽核對；可能為半速或倍速。`);
      } else message("拍點不夠明確，請手動輸入 BPM。");
    };
    $("audioThreshold").oninput = () => {
      I18n.text(
        $("audioThresholdValue"),
        (+$("audioThreshold").value).toFixed(2),
      );
      filterDirty = true;
      preview();
    };
    $("audioMin").oninput = () => {
      filterDirty = true;
      preview();
    };
    $("audioMin").onchange = () => ($("audioMin").value = options().minMs);
    $("audioApply").onclick = () => {
      if (!draft || busy) return;
      try {
        onApply(draft);
        close();
        onStatus("已載入音訊轉譜，可編輯音符；請核對辨識結果");
      } catch (e) {
        message(e.message);
      }
    };
    $("audioStart").onchange = () => {
      if (buffer)
        player.currentTime = Math.min(
          buffer.duration,
          Math.max(0, +$("audioStart").value || 0),
        );
    };
    for (const id of ["audioStart", "audioLength"])
      $(id).oninput = () => {
        raw = [];
        draft = null;
        engine?.cancel();
        engine = null;
        $("audioAdjust").hidden = true;
        $("audioApply").disabled = true;
        message("範圍已變更，請重新辨識。");
      };
    window.addEventListener("pagehide", () => {
      engine?.cancel();
      if (url) URL.revokeObjectURL(url);
    });
  }
  globalThis.AudioTranscription = {
    Engine,
    decode,
    samples,
    toProject,
    estimateBpm,
    mount,
  };
})();
