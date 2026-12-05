/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Standard MIDI file codec; times are quarter-note beats. */
window.Midi = (() => {
  function parse(buffer) {
    const d = new DataView(buffer);
    let p = 0;
    const len = d.byteLength;
    const need = (n) => {
      if (p + n > len) throw Error("MIDI 檔案不完整");
    };
    const u8 = () => {
      need(1);
      return d.getUint8(p++);
    };
    const u16 = () => u8() * 256 + u8();
    const u32 = () => u16() * 65536 + u16();
    const str = (n) =>
      Array.from({ length: n }, () => String.fromCharCode(u8())).join("");
    const vlq = () => {
      let n = 0;
      for (let i = 0; i < 4; i++) {
        const b = u8();
        n = n * 128 + (b & 127);
        if (!(b & 128)) return n;
      }
      throw Error("無效的 MIDI 長度");
    };
    if (str(4) !== "MThd") throw Error("請選擇標準 MIDI 檔");
    const h = u32();
    if (h < 6) throw Error("無效的 MIDI 標頭");
    const format = u16(),
      tracks = u16(),
      division = u16();
    if (format > 1 || division & 32768 || !division)
      throw Error("僅支援 MIDI 格式 0/1 與 PPQ 時序");
    need(h - 6);
    p += h - 6;
    const notes = [],
      tempos = [];
    let id = 0,
      meter = [4, 4],
      keySignature = { fifths: 0, mode: "major" },
      lastTick = 0;
    for (let t = 0; t < tracks; t++) {
      if (str(4) !== "MTrk") throw Error("找不到 MIDI 音軌");
      const size = u32(),
        end = p + size;
      if (end > len) throw Error("音軌不完整");
      let tick = 0,
        running = 0;
      const active = new Map();
      while (p < end) {
        tick += vlq();
        let s = u8();
        if (s < 128) {
          if (!running) throw Error("無效 MIDI 狀態");
          p--;
          s = running;
        } else if (s < 240) running = s;
        if (s === 255) {
          const type = u8(),
            n = vlq();
          need(n);
          if (type === 81 && n === 3)
            tempos.push({
              tick,
              bpm:
                60000000 /
                (d.getUint8(p) * 65536 +
                  d.getUint8(p + 1) * 256 +
                  d.getUint8(p + 2)),
            });
          if (type === 88 && n === 4 && tick === 0)
            meter = [d.getUint8(p), 2 ** d.getUint8(p + 1)];
          if (type === 89 && n === 2 && tick === 0) {
            const fifths = d.getInt8(p),
              mode = d.getUint8(p + 1);
            if (Math.abs(fifths) <= 7 && mode <= 1)
              keySignature = { fifths, mode: mode ? "minor" : "major" };
          }
          p += n;
          running = 0;
          continue;
        }
        if (s === 240 || s === 247) {
          const n = vlq();
          need(n);
          p += n;
          running = 0;
          continue;
        }
        if (s >= 240) throw Error("不支援的 MIDI 事件");
        const kind = s >> 4,
          ch = s & 15,
          a = u8(),
          b = kind === 12 || kind === 13 ? 0 : u8(),
          key = ch + ":" + a;
        if (a > 127 || b > 127) throw Error("無效 MIDI 資料");
        if (kind === 9 && b) {
          if (!active.has(key)) active.set(key, []);
          active.get(key).push({ tick, velocity: b });
        }
        if (kind === 8 || (kind === 9 && !b)) {
          const q = active.get(key);
          if (q?.length) {
            const on = q.shift();
            if (ch !== 9)
              notes.push({
                id: id++,
                pitch: a,
                start: on.tick / division,
                duration: Math.max(1 / 64, (tick - on.tick) / division),
                velocity: on.velocity,
              });
          }
        }
      }
      lastTick = Math.max(lastTick, tick);
      if (p !== end) throw Error("音軌長度錯誤");
    }
    tempos.sort((a, b) => a.tick - b.tick);
    // Normalize all tempo segments to the initial BPM, preserving elapsed time.
    const bpm = tempos[0]?.tick === 0 ? tempos[0].bpm : 120;
    const toBeat = (beat) => {
      let prev = 0,
        out = 0,
        current = bpm;
      for (const e of tempos) {
        const at = e.tick / division;
        if (at > beat) break;
        out += ((at - prev) * bpm) / current;
        prev = at;
        current = e.bpm;
      }
      return out + ((beat - prev) * bpm) / current;
    };
    for (const n of notes) {
      const end = toBeat(n.start + n.duration);
      n.start = toBeat(n.start);
      n.duration = end - n.start;
    }
    const lastEnd = Math.max(0, ...notes.map((n) => n.start + n.duration)),
      fileEnd = toBeat(lastTick / division);
    if (fileEnd > lastEnd + 1 / 64)
      notes.push({
        id: id++,
        pitch: 60,
        start: lastEnd,
        duration: fileEnd - lastEnd,
        velocity: 90,
        rest: true,
      });
    return {
      notes: notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch),
      bpm,
      meter,
      keySignature,
    };
  }
  function encode(
    notes,
    bpm,
    meter = [4, 4],
    keySignature = { fifths: 0, mode: "major" },
  ) {
    const vlq = (n) => {
      let a = [n & 127];
      while ((n >>= 7)) a.unshift((n & 127) | 128);
      return a;
    };
    const be = (n, k) =>
      Array.from({ length: k }, (_, i) => (n / 2 ** (8 * (k - i - 1))) & 255);
    const bytes = (s) => Array.from(s, (c) => c.charCodeAt(0));
    const us = Math.round(60000000 / bpm),
      events = [];
    notes
      .filter((n) => !n.rest)
      .forEach((n) => {
        events.push({
          t: Math.round(n.start * 480),
          on: 1,
          p: n.pitch,
          v: n.velocity,
        });
        events.push({
          t: Math.round((n.start + n.duration) * 480),
          on: 0,
          p: n.pitch,
          v: 0,
        });
      });
    events.sort((a, b) => a.t - b.t || a.on - b.on);
    let track = [
        0,
        255,
        81,
        3,
        ...be(us, 3),
        0,
        255,
        88,
        4,
        meter[0],
        Math.round(Math.log2(meter[1])),
        24,
        8,
      ],
      last = 0;
    if (
      Number.isInteger(keySignature.fifths) &&
      Math.abs(keySignature.fifths) <= 7
    )
      track.push(
        0,
        255,
        89,
        2,
        keySignature.fifths & 255,
        keySignature.mode === "minor" ? 1 : 0,
      );
    for (const e of events) {
      track.push(...vlq(e.t - last), e.on ? 144 : 128, e.p, e.v);
      last = e.t;
    }
    const endTick = Math.max(
      last,
      ...notes.map((n) => Math.round((n.start + n.duration) * 480)),
    );
    track.push(...vlq(endTick - last), 255, 47, 0);
    return new Uint8Array([
      ...bytes("MThd"),
      0,
      0,
      0,
      6,
      0,
      0,
      0,
      1,
      1,
      224,
      ...bytes("MTrk"),
      ...be(track.length, 4),
      ...track,
    ]);
  }
  return { parse, encode };
})();
