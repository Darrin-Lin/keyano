/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Written pitches and repeat routes are independent of sounding MIDI pitches. */
(() => {
  "use strict";
  const steps = ["C", "D", "E", "F", "G", "A", "B"],
    semitones = [0, 2, 4, 5, 7, 9, 11];
  const majors = [
    "C♭",
    "G♭",
    "D♭",
    "A♭",
    "E♭",
    "B♭",
    "F",
    "C",
    "G",
    "D",
    "A",
    "E",
    "B",
    "F♯",
    "C♯",
  ];
  const minors = [
    "A♭",
    "E♭",
    "B♭",
    "F",
    "C",
    "G",
    "D",
    "A",
    "E",
    "B",
    "F♯",
    "C♯",
    "G♯",
    "D♯",
    "A♯",
  ];
  function key(raw = { fifths: 0, mode: "major" }) {
    if (
      !raw ||
      !Number.isInteger(raw.fifths) ||
      Math.abs(raw.fifths) > 7 ||
      !["major", "minor"].includes(raw.mode || "major")
    )
      throw Error("調號須為 0–7 個升降記號");
    return { fifths: raw.fifths, mode: raw.mode || "major" };
  }
  function keyAlter(signature) {
    const fifths = typeof signature === "number" ? signature : signature.fifths,
      out = Object.fromEntries(steps.map((s) => [s, 0]));
    (fifths >= 0
      ? ["F", "C", "G", "D", "A", "E", "B"]
      : ["B", "E", "A", "D", "G", "C", "F"]
    )
      .slice(0, Math.abs(fifths))
      .forEach((s) => (out[s] = Math.sign(fifths)));
    return out;
  }
  const pitchOf = (p) =>
    12 * (p.octave + 1) + semitones[steps.indexOf(p.step)] + p.alter;
  function validWritten(p, pitch) {
    return (
      p &&
      steps.includes(p.step) &&
      Number.isInteger(p.octave) &&
      p.octave >= -2 &&
      p.octave <= 10 &&
      Number.isInteger(p.alter) &&
      Math.abs(p.alter) <= 2 &&
      pitchOf(p) === pitch
    );
  }
  function spelling(pitch, signature = 0, written) {
    if (validWritten(written, pitch)) return { ...written };
    const fifths = typeof signature === "number" ? signature : signature.fifths,
      defaults = keyAlter(fifths),
      options = [];
    for (const step of steps)
      for (
        let octave = Math.floor(pitch / 12) - 2;
        octave <= Math.floor(pitch / 12);
        octave++
      ) {
        const alter = pitch - pitchOf({ step, octave, alter: 0 });
        if (Math.abs(alter) > 2) continue;
        options.push({
          step,
          octave,
          alter,
          score:
            (alter === defaults[step]
              ? 0
              : 3 + Math.abs(alter - defaults[step])) +
            Math.max(0, Math.abs(alter) - 1) * 2 +
            ((fifths < 0 && alter > 0) || (fifths >= 0 && alter < 0) ? 0.1 : 0),
        });
      }
    const best = options.sort((a, b) => a.score - b.score)[0];
    return { step: best.step, alter: best.alter, octave: best.octave };
  }
  const writtenName = (p) =>
    p.step +
    { "-2": "𝄫", "-1": "♭", 0: "", 1: "♯", 2: "𝄪" }[p.alter] +
    p.octave;
  const keyName = (signature) =>
    (signature.mode === "minor" ? minors : majors)[signature.fifths + 7] +
    (signature.mode === "minor" ? " 小調" : " 大調");
  function repeats(raw = [], bar = 4) {
    if (!Array.isArray(raw) || raw.length > 64)
      throw Error("反覆區段最多 64 組");
    const aligned = (n) =>
      Number.isFinite(n) &&
      n >= 0 &&
      n <= 10000 &&
      Math.abs(n / bar - Math.round(n / bar)) < 1e-6;
    const out = raw
      .map((r) => {
        if (
          !r ||
          !aligned(r.start) ||
          !aligned(r.end) ||
          r.end <= r.start ||
          !Number.isInteger(r.times) ||
          r.times < 2 ||
          r.times > 8
        )
          throw Error("反覆須對齊小節，演奏次數為 2–8 次");
        if (r.endings !== undefined && !Array.isArray(r.endings))
          throw Error("反覆結尾格式無效");
        const endings = (r.endings || [])
          .map((e) => {
            if (
              !e ||
              !aligned(e.start) ||
              !aligned(e.end) ||
              e.end <= e.start ||
              e.start < r.start ||
              !Array.isArray(e.passes) ||
              !e.passes.length ||
              e.passes.some((p) => !Number.isInteger(p) || p < 1 || p > r.times)
            )
              throw Error("反覆結尾的範圍或演奏次數無效");
            return {
              start: e.start,
              end: e.end,
              passes: [...new Set(e.passes)].sort((a, b) => a - b),
            };
          })
          .sort((a, b) => a.start - b.start);
        if (
          endings.length > 8 ||
          endings.some((e, i) => i && e.start < endings[i - 1].end)
        )
          throw Error("反覆結尾不可重疊");
        return {
          start: r.start,
          end: r.end,
          times: r.times,
          ...(endings.length ? { endings } : {}),
        };
      })
      .sort((a, b) => a.start - b.start);
    if (
      out.some(
        (r, i) =>
          i &&
          r.start <
            Math.max(
              out[i - 1].end,
              ...(out[i - 1].endings || []).map((e) => e.end),
            ),
      )
    )
      throw Error("反覆區段不可重疊或巢狀，請先拆開區段");
    return out;
  }
  function playback(project) {
    const bar = (project.meter[0] * 4) / project.meter[1],
      rs = repeats(project.repeats, bar);
    const end = Math.max(
      0,
      ...project.notes.map((n) => n.start + n.duration),
      ...rs.flatMap((r) => [r.end, ...(r.endings || []).map((e) => e.end)]),
    );
    if (!rs.length)
      return {
        notes: project.notes,
        route: [{ scoreStart: 0, playStart: 0, duration: end, pass: 1 }],
        duration: end,
      };
    const route = [];
    let time = 0;
    const append = (start, duration, pass = 1) => {
      const prior = route.at(-1);
      if (
        prior &&
        prior.pass === pass &&
        Math.abs(prior.scoreStart + prior.duration - start) < 1e-7
      )
        prior.duration += duration;
      else route.push({ scoreStart: start, playStart: time, duration, pass });
      time += duration;
      if (time > 80000) throw Error("展開反覆後超過 80,000 拍");
    };
    let cursor = 0;
    for (const r of rs) {
      if (r.start > cursor) append(cursor, r.start - cursor);
      const extent = Math.max(r.end, ...(r.endings || []).map((e) => e.end));
      for (let pass = 1; pass <= r.times; pass++)
        for (
          let at = r.start;
          at < (pass === r.times ? extent : r.end) - 1e-7;
          at += bar
        ) {
          const ending = r.endings?.find(
            (e) => e.start <= at + 1e-7 && e.end > at + 1e-7,
          );
          if (!ending || ending.passes.includes(pass)) append(at, bar, pass);
        }
      cursor = extent;
    }
    if (cursor < end) append(cursor, end - cursor);
    const notes = [];
    route.forEach((section, i) =>
      project.notes.forEach((n, index) => {
        const from = Math.max(n.start, section.scoreStart),
          to = Math.min(
            n.start + n.duration,
            section.scoreStart + section.duration,
          );
        if (to - from < 1 / 64 - 1e-8) return;
        notes.push({
          ...n,
          id: String(n.id ?? index) + "@" + i,
          sourceId: n.id,
          sourceStart: from,
          start: section.playStart + from - section.scoreStart,
          duration: to - from,
        });
        if (notes.length > 100000) throw Error("展開反覆後超過 100,000 音");
      }),
    );
    return { notes, route, duration: time };
  }
  function scorePosition(plan, time) {
    if (time < 0) return time;
    const section =
      plan.route.find(
        (s) => time >= s.playStart && time < s.playStart + s.duration,
      ) || plan.route.at(-1);
    return (
      section.scoreStart +
      Math.min(section.duration, Math.max(0, time - section.playStart))
    );
  }
  globalThis.ScoreNotation = {
    steps,
    key,
    keyAlter,
    keyName,
    spelling,
    pitchOf,
    validWritten,
    writtenName,
    repeats,
    playback,
    scorePosition,
  };
})();
