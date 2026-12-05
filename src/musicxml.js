/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* MusicXML score-partwise -> Keyano's editable quarter-note timeline.
 * Read written order; explicitly warn about features the practice model cannot
 * preserve. XML is parsed as data, never inserted into the document as markup. */
(() => {
  "use strict";
  const children = (el, name) =>
    [...el.children].filter((e) => e.localName === name);
  const child = (el, name) => children(el, name)[0];
  const text = (el, name, fallback = "") =>
    child(el, name)?.textContent.trim() ?? fallback;
  const number = (el, name, fallback = 0) => {
    const t = text(el, name);
    return t === "" ? fallback : Number(t);
  };
  const steps = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function tempoOf(el) {
    const direct = Number(
      el.querySelector("sound[tempo]")?.getAttribute("tempo"),
    );
    if (direct > 0 && Number.isFinite(direct)) return direct;
    const met = el.querySelector("metronome");
    if (!met) return null;
    const unit = { whole: 4, half: 2, quarter: 1, eighth: 0.5, "16th": 0.25 }[
      text(met, "beat-unit")
    ];
    const value =
      number(met, "per-minute") *
      unit *
      (child(met, "beat-unit-dot") ? 1.5 : 1);
    return value > 0 && Number.isFinite(value) ? value : null;
  }
  function documentXML(xml) {
    if (typeof xml !== "string" || xml.length > 10e6)
      throw Error("MusicXML 上限 10 MB");
    if (/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(xml))
      throw Error("不支援自訂 XML 實體");
    const doc = new DOMParser().parseFromString(
      xml.replace(/<!DOCTYPE[^>]*>/gi, ""),
      "application/xml",
    );
    if (doc.querySelector("parsererror")) throw Error("MusicXML 格式錯誤");
    return doc;
  }
  function parse(xml, selected = "all", fallbackBpm = 100) {
    const doc = documentXML(xml),
      root = doc.documentElement;
    if (root.localName !== "score-partwise")
      throw Error("請使用 score-partwise MusicXML／MXL 樂譜");
    const warnings = new Set(),
      warn = (t) => warnings.add(t);
    const names = new Map(
      [...root.querySelectorAll("part-list > score-part")].map((p) => [
        p.id,
        text(p, "part-name", p.id),
      ]),
    );
    const parts = children(root, "part").map((p) => ({
      id: p.id,
      name: names.get(p.id) || p.id || "聲部",
    }));
    if (!parts.length || parts.length > 64)
      throw Error("沒有可讀取的聲部，或超過 64 聲部");
    const chosen = children(root, "part").filter(
      (p) => selected === "all" || p.id === selected,
    );
    if (!chosen.length) throw Error("找不到所選聲部");
    let bpm = tempoOf(root),
      meter = null,
      count = 0,
      keySignature = null;
    const measures = [],
      notationBars = [];
    for (const part of chosen) {
      let divisions = 1,
        currentMeter = [4, 4],
        transpose = 0,
        velocity = 85;
      const local = [];
      for (const measure of children(part, "measure")) {
        if (local.length >= 2500) throw Error("樂譜上限 2,500 小節");
        let at = 0,
          extent = 0,
          prior = 0;
        const events = [];
        for (const el of measure.children) {
          switch (el.localName) {
            case "attributes": {
              divisions = number(el, "divisions", divisions);
              if (
                !Number.isFinite(divisions) ||
                divisions <= 0 ||
                divisions > 1e7
              )
                throw Error("無效的 MusicXML divisions");
              const keyElement = child(el, "key");
              if (keyElement && child(keyElement, "fifths")) {
                const candidate = ScoreNotation.key({
                  fifths: number(keyElement, "fifths"),
                  mode:
                    text(keyElement, "mode", "major") === "minor"
                      ? "minor"
                      : "major",
                });
                if (!keySignature) keySignature = candidate;
                else if (keySignature.fifths !== candidate.fifths)
                  warn("變調號暫以首調顯示，實際音高與音名保留");
              }
              const time = child(el, "time");
              if (time) {
                const beats = text(time, "beats")
                    .split("+")
                    .reduce((sum, n) => sum + Number(n), 0),
                  unit = number(time, "beat-type");
                if (
                  !(
                    beats > 0 &&
                    beats <= 32 &&
                    [1, 2, 4, 8, 16, 32, 64].includes(unit)
                  )
                )
                  throw Error("不支援的拍號資料");
                currentMeter = [beats, unit];
                if (!meter) meter = [...currentMeter];
                else if (meter.join("/") !== currentMeter.join("/"))
                  warn("變拍號以原始時間保留，介面顯示初始拍號");
              }
              const trans = child(el, "transpose");
              if (trans)
                transpose =
                  number(trans, "chromatic") +
                  12 * number(trans, "octave-change");
              break;
            }
            case "backup":
            case "forward": {
              const length = number(el, "duration") / divisions;
              if (!Number.isFinite(length) || length < 0)
                throw Error("無效的聲部時間位移");
              at += el.localName === "backup" ? -length : length;
              if (at < -1e-6) throw Error("MusicXML 聲部超出小節起點");
              at = Math.max(0, at);
              extent = Math.max(extent, at);
              break;
            }
            case "direction": {
              const sound = el.querySelector("sound");
              const tempo = tempoOf(el);
              if (tempo > 0 && Number.isFinite(tempo)) {
                if (bpm === null) bpm = tempo;
                else if (Math.abs(bpm - tempo) > 0.01)
                  warn("變速記號未套用，播放使用固定 BPM");
              }
              if (sound?.hasAttribute("dynamics"))
                velocity = Math.max(
                  1,
                  Math.min(
                    127,
                    Math.round(
                      (Number(sound.getAttribute("dynamics")) * 127) / 100,
                    ) || 85,
                  ),
                );
              if (
                sound?.hasAttribute("dacapo") ||
                sound?.hasAttribute("dalsegno") ||
                sound?.hasAttribute("tocoda")
              )
                warn("D.C.／D.S.／Coda 跳奏未展開，依譜面順序匯入");
              break;
            }
            case "barline":
              /* Repeat barlines are collected below, independently of note timing. */
              break;
            case "note": {
              if (child(el, "grace")) {
                warn("裝飾小音符未匯入");
                break;
              }
              let duration = number(el, "duration", NaN) / divisions;
              const rest = !!child(el, "rest"),
                chord = !!child(el, "chord");
              if (
                !Number.isFinite(duration) &&
                rest &&
                child(el, "rest").getAttribute("measure") === "yes"
              )
                duration = (currentMeter[0] * 4) / currentMeter[1];
              if (!(duration > 0) || duration > 10000)
                throw Error("音符缺少有效的 duration");
              const start = chord ? prior : at;
              if (!chord) {
                prior = at;
                at += duration;
              }
              extent = Math.max(extent, start + duration, at);
              const pitch = child(el, "pitch");
              if (!rest && !pitch) {
                warn("無音高打擊樂未匯入");
                break;
              }
              let midi = 60,
                hz;
              if (pitch) {
                const step = text(pitch, "step"),
                  octave = number(pitch, "octave", NaN),
                  alter = number(pitch, "alter");
                if (
                  !(step in steps) ||
                  !Number.isFinite(octave) ||
                  !Number.isFinite(alter)
                )
                  throw Error("無效音高");
                const exact =
                  12 * (octave + 1) + steps[step] + alter + transpose;
                midi = Math.round(exact);
                if (exact !== midi) {
                  hz = 440 * 2 ** ((exact - 69) / 12);
                  warn("微分音以接近音名與獨立 Hz 保留");
                }
              }
              const voice = text(el, "voice", "1"),
                staff = text(el, "staff", "1"),
                ties = [
                  ...children(el, "tie"),
                  ...el.querySelectorAll("notations > tied"),
                ].map((t) => t.getAttribute("type"));
              events.push({
                pitch: midi,
                start,
                duration,
                velocity,
                rest,
                hand:
                  staff === "2"
                    ? "left"
                    : part.querySelector("staves")?.textContent === "2"
                      ? "right"
                      : midi < 60
                        ? "left"
                        : "right",
                ...(hz ? { hz } : {}),
                ...(!rest && pitch && !transpose && !hz
                  ? {
                      written: {
                        step: text(pitch, "step"),
                        alter: number(pitch, "alter"),
                        octave: number(pitch, "octave"),
                      },
                      ...(child(el, "accidental") ? { accidental: true } : {}),
                    }
                  : {}),
                ...(Number(
                  el.querySelector("time-modification actual-notes")
                    ?.textContent,
                ) === 3
                  ? { tuplet: true }
                  : {}),
                _key: `${part.id}/${voice}/${staff}/${midi}`,
                _start: ties.includes("start"),
                _stop: ties.includes("stop"),
              });
              if (++count > 20000) throw Error("樂譜最多 20,000 個音符");
              break;
            }
          }
        }
        local.push({
          events,
          extent,
          nominal: (currentMeter[0] * 4) / currentMeter[1],
          implicit: measure.getAttribute("implicit") === "yes",
          markers:
            part === chosen[0]
              ? children(measure, "barline").map((b) => ({
                  location: b.getAttribute("location") || "right",
                  repeat: child(b, "repeat")?.getAttribute("direction"),
                  times: Number(child(b, "repeat")?.getAttribute("times")) || 2,
                  ending: child(b, "ending")
                    ? {
                        type: child(b, "ending").getAttribute("type"),
                        passes: (
                          child(b, "ending").getAttribute("number") || ""
                        )
                          .split(/[, ]+/)
                          .filter(Boolean)
                          .map(Number),
                      }
                    : null,
                }))
              : [],
        });
      }
      measures.push(local);
    }
    const notes = [],
      ties = new Map();
    let offset = 0;
    for (let i = 0; i < Math.max(...measures.map((m) => m.length)); i++) {
      const bars = measures.map((m) => m[i]).filter(Boolean),
        extent = Math.max(...bars.map((m) => m.extent));
      const nominal = Math.max(...bars.map((m) => m.nominal));
      const pickup =
        bars.every((m) => m.implicit) ||
        (i === 0 && extent > 0 && extent < nominal - 1e-6);
      for (const m of bars)
        for (const e of m.events) {
          const n = { ...e, start: e.start + offset };
          const previous = ties.get(n._key);
          if (
            n._stop &&
            previous &&
            Math.abs(previous.start + previous.duration - n.start) < 1e-6
          ) {
            previous.duration += n.duration;
            if (!n._start) ties.delete(n._key);
          } else {
            notes.push(n);
            if (n._start) ties.set(n._key, n);
            else ties.delete(n._key);
            if (n._stop) warn("部分延音線缺少起點，已保留為獨立音符");
          }
        }
      const length = pickup ? extent : Math.max(extent, nominal);
      notationBars.push({
        start: offset,
        end: offset + length,
        markers: bars[0].markers,
      });
      offset += length;
      if (offset > 10000) throw Error("樂譜總長上限 10,000 拍");
    }
    if (!meter) warn("未辨識到拍號，先以 4/4 預覽，請對照原譜校正");
    if (!keySignature) warn("未辨識到調號，先以 C 大調記譜，請對照原譜校正");
    meter ||= [4, 4];
    if (
      ![
        [4, 4],
        [3, 4],
        [2, 4],
        [6, 8],
      ].some((m) => m.join("/") === meter.join("/"))
    ) {
      warn(`原譜 ${meter.join("/")}，介面以 4/4 預覽；音符時間保留`);
      meter = [4, 4];
    }
    const repeatSections = [],
      endings = [];
    let repeatStart = 0,
      endingStart = null,
      openRepeat = false,
      complexRepeats = false;
    for (const b of notationBars)
      for (const m of b.markers || []) {
        if (m.repeat === "forward") {
          if (openRepeat) complexRepeats = true;
          openRepeat = true;
          repeatStart = b.start;
        }
        if (m.ending?.type === "start")
          endingStart = {
            start: m.location === "right" ? b.end : b.start,
            passes: m.ending.passes,
          };
        if (
          m.ending &&
          ["stop", "discontinue"].includes(m.ending.type) &&
          endingStart
        ) {
          endings.push({
            ...endingStart,
            end: m.location === "left" ? b.start : b.end,
          });
          endingStart = null;
        }
        if (m.repeat === "backward") {
          repeatSections.push({
            start: repeatStart,
            end: b.end,
            times: Math.min(8, Math.max(2, m.times)),
          });
          repeatStart = b.end;
          openRepeat = false;
        }
      }
    for (const r of repeatSections) {
      r.endings = endings.filter((e) => e.start >= r.start && e.start < r.end);
      let edge = r.end;
      for (const e of endings)
        if (e.start === edge && r.endings.length) {
          r.endings.push(e);
          edge = e.end;
        }
      if (!r.endings.length) delete r.endings;
    }
    let repeats = [];
    try {
      if (complexRepeats) throw Error("巢狀反覆");
      repeats = ScoreNotation.repeats(
        repeatSections,
        ((meter?.[0] || 4) * 4) / (meter?.[1] || 4),
      );
    } catch {
      warn("部分反覆為巢狀、未對齊小節或互相重疊，請在調號與反覆設定中校正");
    }
    bpm ||= fallbackBpm;
    if (bpm < 30 || bpm > 240) warn("BPM 已限制於 30～240");
    if (!notes.length) throw Error("未找到可匯入的音符或休止符");
    // Keyano grades rests as silence across the selected parts. A rest in
    // one voice must not demand silence while another voice is sounding.
    const sounding = notes
      .filter((n) => !n.rest)
      .sort((a, b) => a.start - b.start);
    const active = [];
    for (const n of sounding) {
      const last = active.at(-1),
        end = n.start + n.duration;
      if (last && n.start <= last[1] + 1e-8) last[1] = Math.max(last[1], end);
      else active.push([n.start, end]);
    }
    const gaps = [];
    for (const rest of notes.filter((n) => n.rest)) {
      const end = rest.start + rest.duration;
      let cursor = rest.start,
        lo = 0,
        hi = active.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (active[mid][1] <= cursor) lo = mid + 1;
        else hi = mid;
      }
      for (let j = lo; j < active.length && active[j][0] < end; j++) {
        const [a, b] = active[j];
        if (a - cursor >= 1 / 64) gaps.push([cursor, Math.min(a, end)]);
        cursor = Math.max(cursor, b);
        if (cursor >= end) break;
      }
      if (end - cursor >= 1 / 64) gaps.push([cursor, end]);
    }
    gaps.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const span of gaps) {
      const p = merged.at(-1);
      if (p && span[0] <= p[1] + 1e-8) p[1] = Math.max(p[1], span[1]);
      else merged.push([...span]);
    }
    const normalized = sounding.concat(
      merged.map(([a, b]) => ({
        pitch: 60,
        start: a,
        duration: b - a,
        velocity: 90,
        rest: true,
      })),
    );
    return {
      project: MusicTheory.validate({
        bpm,
        meter,
        keySignature: keySignature || { fifths: 0, mode: "major" },
        repeats,
        notes: normalized.sort(
          (a, b) => a.start - b.start || a.pitch - b.pitch,
        ),
      }),
      parts,
      warnings: [...warnings],
      title:
        root.querySelector("work-title,movement-title")?.textContent?.trim() ||
        "",
    };
  }
  globalThis.MusicXML = { parse, documentXML };
})();
