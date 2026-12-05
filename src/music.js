/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Shared musical values, project validation and a polyphonic MusicXML writer. */
(() => {
  "use strict";
  const values = [
    4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.1875, 0.125, 0.09375, 0.0625,
    0.046875, 0.03125, 0.015625,
  ];
  const dotted = [3, 1.5, 0.75, 0.375, 0.1875, 0.09375, 0.046875];
  const round = (n) => {
    const grid = Math.round(n * 192) / 192;
    return Math.abs(grid - n) < 1e-7 ? grid : Math.round(n * 1e8) / 1e8;
  };
  function segments(start, duration, bar = 4, tuplet = false) {
    const out = [];
    let at = start,
      remaining = duration;
    while (remaining > 1e-7 && out.length < 4096) {
      const room = Math.min(
          remaining,
          (Math.floor((at + 1e-7) / bar) + 1) * bar - at,
        ),
        candidates = tuplet ? values.map((v) => (v * 2) / 3) : values;
      const length = candidates.find((v) => v <= room + 1e-7) ?? room,
        nominal = tuplet ? length * 1.5 : length,
        isDotted = dotted.some((v) => Math.abs(v - nominal) < 1e-6);
      out.push({
        start: round(at),
        duration: round(length),
        base: isDotted ? nominal / 1.5 : nominal,
        dotted: isDotted,
        tuplet,
      });
      at += length;
      remaining -= length;
    }
    return out;
  }
  function validate(data) {
    if (
      !data ||
      typeof data !== "object" ||
      !Array.isArray(data.notes) ||
      data.notes.length > 20000
    )
      throw Error("專案最多 20,000 個音符");
    const notes = data.notes.map((n) => {
      if (
        !n ||
        !Number.isInteger(n.pitch) ||
        n.pitch < 0 ||
        n.pitch > 127 ||
        !Number.isFinite(n.start) ||
        n.start < 0 ||
        !Number.isFinite(n.duration) ||
        n.duration < 1 / 64 ||
        n.start + n.duration > 10000 ||
        !Number.isInteger(n.velocity) ||
        n.velocity < 1 ||
        n.velocity > 127
      )
        throw Error("無效音符：音高 0–127、總長不超過 10,000 拍、最短 1/64 拍");
      if (
        n.hz !== undefined &&
        (!Number.isFinite(n.hz) || n.hz < 20 || n.hz > 20000)
      )
        throw Error("無效的獨立頻率");
      return {
        pitch: n.pitch,
        ...(n.hz ? { hz: n.hz } : {}),
        ...(ScoreNotation.validWritten(n.written, n.pitch)
          ? {
              written: {
                step: n.written.step,
                alter: n.written.alter,
                octave: n.written.octave,
              },
              ...(n.accidental ? { accidental: true } : {}),
            }
          : {}),
        start: round(n.start),
        duration: round(n.duration),
        velocity: n.velocity,
        rest: n.rest === true,
        ...(n.tuplet ? { tuplet: true } : {}),
        ...(["left", "right"].includes(n.hand) ? { hand: n.hand } : {}),
      };
    });
    const meter =
      Array.isArray(data.meter) &&
      [
        [4, 4],
        [3, 4],
        [2, 4],
        [6, 8],
      ].some((m) => m[0] === data.meter[0] && m[1] === data.meter[1])
        ? data.meter
        : [4, 4];
    return {
      version: 4,
      keySignature: ScoreNotation.key(data.keySignature),
      repeats: ScoreNotation.repeats(data.repeats, (meter[0] * 4) / meter[1]),
      notes,
      bpm: Number.isFinite(+data.bpm)
        ? Math.min(240, Math.max(30, +data.bpm))
        : 100,
      meter: [...meter],
    };
  }
  const spelling = ScoreNotation.spelling;
  const type = (base) =>
    base >= 4
      ? "whole"
      : base >= 2
        ? "half"
        : base >= 1
          ? "quarter"
          : base >= 0.5
            ? "eighth"
            : base >= 0.25
              ? "16th"
              : base >= 0.125
                ? "32nd"
                : base >= 0.0625
                  ? "64th"
                  : base >= 0.03125
                    ? "128th"
                    : "256th";
  function musicXML(data) {
    const project = validate(data),
      bar = (project.meter[0] * 4) / project.meter[1],
      end = Math.max(
        bar,
        ...project.notes.map((n) => n.start + n.duration),
        ...project.repeats.flatMap((r) => [
          r.end,
          ...(r.endings || []).map((e) => e.end),
        ]),
      ),
      bars = Math.ceil((end - 1e-7) / bar),
      div = 960;
    // Partition overlapping events into independent voices. Equal-onset, equal-length
    // pitches share a chord; unequal lengths are represented with separate voices.
    const groups = new Map();
    for (const n of project.notes) {
      const staff = n.rest
          ? 1
          : n.hand === "left"
            ? 2
            : n.hand === "right"
              ? 1
              : n.pitch < 60
                ? 2
                : 1,
        key = [n.start, n.duration, staff, n.rest, !!n.tuplet].join(":");
      if (!groups.has(key))
        groups.set(key, {
          start: n.start,
          duration: n.duration,
          staff,
          rest: n.rest,
          tuplet: n.tuplet,
          notes: [],
        });
      groups.get(key).notes.push(n);
    }
    const lanes = [];
    for (const group of [...groups.values()].sort(
      (a, b) => a.start - b.start,
    )) {
      let lane = lanes.find(
        (v) => v.staff === group.staff && v.end <= group.start + 1e-7,
      );
      if (!lane) {
        lane = { staff: group.staff, end: 0, events: [] };
        lanes.push(lane);
      }
      lane.events.push(group);
      lane.end = group.start + group.duration;
    }
    if (!lanes.length) lanes.push({ staff: 1, end: 0, events: [] });
    if (lanes.length > 64) throw Error("MusicXML 最多支援 64 個同時聲部");
    const pieces = lanes.map((lane) => {
      const out = [];
      let at = 0;
      for (const e of lane.events) {
        if (e.start > at + 1e-7)
          out.push(
            ...segments(at, e.start - at, bar).map((s) => ({
              ...s,
              rest: true,
              notes: [],
            })),
          );
        out.push(
          ...segments(e.start, e.duration, bar, e.tuplet).map((s, i, a) => ({
            ...s,
            rest: e.rest,
            notes: e.notes,
            tieIn: i > 0,
            tieOut: i < a.length - 1,
          })),
        );
        at = e.start + e.duration;
      }
      if (at < bars * bar - 1e-7)
        out.push(
          ...segments(at, bars * bar - at, bar).map((s) => ({
            ...s,
            rest: true,
            notes: [],
          })),
        );
      return out;
    });
    // Consecutive triplet events share a visible tuplet bracket in notation apps.
    for (const lane of pieces) {
      let group = [];
      const flush = () => {
        if (group.length) {
          group[0].tupletStart = true;
          group.at(-1).tupletStop = true;
          group = [];
        }
      };
      for (const part of lane) {
        if (!part.tuplet) {
          flush();
          continue;
        }
        if (
          group.length &&
          (group.length === 3 ||
            Math.abs(group.at(-1).start + group.at(-1).duration - part.start) >
              1e-6 ||
            Math.abs(group[0].duration - part.duration) > 1e-6)
        )
          flush();
        group.push(part);
      }
      flush();
    }
    let xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><work><work-title>Keyano</work-title></work><identification><creator type="composer"></creator><encoding><software>Keyano</software></encoding></identification><part-list><score-part id="P1"><part-name>Piano</part-name><part-abbreviation>Pno.</part-abbreviation><score-instrument id="I1"><instrument-name>Piano</instrument-name></score-instrument><midi-instrument id="I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list><part id="P1">';
    for (let b = 0; b < bars; b++) {
      xml += '<measure number="' + (b + 1) + '">';
      if (!b)
        xml +=
          "<attributes><divisions>" +
          div +
          "</divisions><key><fifths>" +
          project.keySignature.fifths +
          "</fifths><mode>" +
          project.keySignature.mode +
          "</mode></key><time><beats>" +
          project.meter[0] +
          "</beats><beat-type>" +
          project.meter[1] +
          '</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' +
          project.bpm +
          '</per-minute></metronome></direction-type><sound tempo="' +
          project.bpm +
          '"/></direction>';
      for (const r of project.repeats) {
        if (Math.abs(r.start - b * bar) < 1e-6)
          xml +=
            '<barline location="left"><repeat direction="forward"/></barline>';
        for (const e of r.endings || [])
          if (Math.abs(e.start - b * bar) < 1e-6)
            xml +=
              '<barline location="left"><ending number="' +
              e.passes.join(",") +
              '" type="start"/></barline>';
      }
      lanes.forEach((lane, i) => {
        if (i)
          xml +=
            "<backup><duration>" +
            Math.round(bar * div) +
            "</duration></backup>";
        for (const s of pieces[i].filter(
          (s) => s.start >= b * bar - 1e-7 && s.start < (b + 1) * bar - 1e-7,
        )) {
          const events = s.rest ? [null] : s.notes;
          const measureRest =
            s.rest &&
            Math.abs(s.duration - bar) < 1e-6 &&
            Math.abs(s.start / bar - Math.round(s.start / bar)) < 1e-6;
          events.forEach((n, j) => {
            xml += "<note>" + (!s.rest && j ? "<chord/>" : "");
            if (s.rest)
              xml += measureRest ? '<rest measure="yes"/>' : "<rest/>";
            else {
              const p = spelling(n.pitch, project.keySignature, n.written);
              xml +=
                "<pitch><step>" +
                p.step +
                "</step>" +
                (p.alter ? "<alter>" + p.alter + "</alter>" : "") +
                "<octave>" +
                p.octave +
                "</octave></pitch>";
            }
            xml += "<duration>" + Math.round(s.duration * div) + "</duration>";
            if (!s.rest) {
              if (s.tieIn) xml += '<tie type="stop"/>';
              if (s.tieOut) xml += '<tie type="start"/>';
            }
            xml +=
              "<voice>" +
              (i + 1) +
              "</voice>" +
              (measureRest
                ? ""
                : "<type>" +
                  type(s.base) +
                  "</type>" +
                  (s.dotted ? "<dot/>" : "")) +
              (!s.rest && n.accidental && !s.tieIn
                ? "<accidental>" +
                  {
                    "-2": "flat-flat",
                    "-1": "flat",
                    0: "natural",
                    1: "sharp",
                    2: "double-sharp",
                  }[spelling(n.pitch, project.keySignature, n.written).alter] +
                  "</accidental>"
                : "") +
              (s.tuplet
                ? "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>"
                : "") +
              "<staff>" +
              lane.staff +
              "</staff>";
            if (s.tieIn || s.tieOut || s.tupletStart || s.tupletStop)
              xml +=
                "<notations>" +
                (!s.rest && s.tieIn ? '<tied type="stop"/>' : "") +
                (!s.rest && s.tieOut ? '<tied type="start"/>' : "") +
                (s.tupletStart
                  ? '<tuplet type="start" bracket="yes" number="1"/>'
                  : "") +
                (s.tupletStop ? '<tuplet type="stop" number="1"/>' : "") +
                "</notations>";
            xml += "</note>";
          });
        }
      });
      for (const r of project.repeats) {
        const stop = Math.abs(r.end - (b + 1) * bar) < 1e-6;
        const endings = (r.endings || []).filter(
          (e) => Math.abs(e.end - (b + 1) * bar) < 1e-6,
        );
        if (stop || endings.length)
          xml +=
            '<barline location="right">' +
            endings
              .map(
                (e) =>
                  '<ending number="' +
                  e.passes.join(",") +
                  '" type="' +
                  (stop ? "stop" : "discontinue") +
                  '"/>',
              )
              .join("") +
            (stop
              ? '<repeat direction="backward" times="' + r.times + '"/>'
              : "") +
            "</barline>";
      }
      xml += "</measure>";
    }
    return xml + "</part></score-partwise>";
  }
  globalThis.MusicTheory = { segments, validate, musicXML, spelling, round };
})();
