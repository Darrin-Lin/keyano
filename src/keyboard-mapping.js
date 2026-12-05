/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Physical key positions, independent of the OS keyboard language. */
(() => {
  "use strict";
  const pianoRange = Object.freeze({ start: 21, end: 108 });
  const isPianoPitch = (p) =>
    Number.isInteger(p) && p >= pianoRange.start && p <= pianoRange.end;
  const rows = {
    function: {
      name: "F1–F12",
      codes: Array.from({ length: 12 }, (_, i) => "F" + (i + 1)),
    },
    number: {
      name: "1–=",
      codes: [
        "Backquote",
        ...Array.from({ length: 9 }, (_, i) => "Digit" + (i + 1)),
        "Digit0",
        "Minus",
        "Equal",
      ],
    },
    top: {
      name: "Q–]",
      codes: [..."QWERTYUIOP"]
        .map((k) => "Key" + k)
        .concat("BracketLeft", "BracketRight", "Backslash"),
    },
    home: {
      name: "A–'",
      codes: [..."ASDFGHJKL"]
        .map((k) => "Key" + k)
        .concat("Semicolon", "Quote"),
    },
    bottom: {
      name: "Z–/",
      codes: [..."ZXCVBNM"]
        .map((k) => "Key" + k)
        .concat("Comma", "Period", "Slash"),
    },
  };
  const lanes = {
    lowerWhite: { name: "下排白鍵", hand: "left", black: false },
    lowerBlack: { name: "下排黑鍵", hand: "left", black: true },
    upperWhite: { name: "上排白鍵", hand: "right", black: false },
    upperBlack: { name: "上排黑鍵", hand: "right", black: true },
  };
  const defaults = () => ({
    rows: {
      lowerWhite: "bottom",
      lowerBlack: "home",
      upperWhite: "top",
      upperBlack: "number",
    },
    reverse: { left: false, right: false },
    keys: {},
  });
  const allCodes = Object.values(rows).flatMap((r) => r.codes);
  const text = (code) =>
    ({
      Backquote: "`",
      Minus: "-",
      Equal: "=",
      BracketLeft: "[",
      BracketRight: "]",
      Backslash: "\\",
      Semicolon: ";",
      Quote: "'",
      Comma: ",",
      Period: ".",
      Slash: "/",
    })[code] || code.replace(/^(Key|Digit)/, "");
  const isBlack = (pitch) => [1, 3, 6, 8, 10].includes(pitch % 12);
  function clean(raw) {
    const out = defaults();
    if (!raw || typeof raw !== "object") return out;
    const chosen = Object.keys(lanes).map((k) => raw.rows?.[k]);
    if (
      chosen.every((k) => Object.hasOwn(rows, k)) &&
      new Set(chosen).size === 4
    )
      for (const k of Object.keys(lanes)) out.rows[k] = raw.rows[k];
    for (const h of ["left", "right"])
      out.reverse[h] = raw.reverse?.[h] === true;
    for (const code of allCodes) {
      const v = raw.keys?.[code];
      if (!v || typeof v !== "object") continue;
      if (v.disabled === true) out.keys[code] = { disabled: true };
      else if (
        Number.isInteger(v.pitch) &&
        v.pitch >= 0 &&
        v.pitch <= 127 &&
        ["left", "right"].includes(v.hand) &&
        (v.hz == null || (Number.isFinite(v.hz) && v.hz >= 20 && v.hz <= 20000))
      )
        out.keys[code] = { pitch: v.pitch, hz: v.hz ?? null, hand: v.hand };
    }
    return out;
  }
  function laneCodes(row, black) {
    let codes = rows[row].codes;
    if (row === "number") codes = codes.slice(1);
    if (row === "top") codes = codes.slice(0, 12);
    return black
      ? codes.filter((_, i) => [1, 2, 4, 5, 6, 8, 9, 11].includes(i))
      : [...codes];
  }
  function automatic(config, left, right) {
    return Object.entries(lanes).flatMap(([lane, { hand, black }]) => {
      const codes = laneCodes(config.rows[lane], black),
        pitches = [];
      let pitch = hand === "left" ? left : right;
      for (const code of codes) {
        while (isBlack(pitch) !== black) pitch++;
        pitches.push(pitch++);
      }
      if (config.reverse[hand]) pitches.reverse();
      return codes.map((code, i) => ({
        code,
        pitch: pitches[i],
        hand,
        lane,
        text: text(code),
        direct: false,
      }));
    });
  }
  function bindings(config, left, right) {
    const result = new Map(
      automatic(config, left, right).map((k) => [k.code, k]),
    );
    for (const [code, v] of Object.entries(config.keys)) {
      if (v.disabled) result.delete(code);
      else result.set(code, { code, ...v, text: text(code), direct: true });
    }
    return [...result.values()];
  }
  function validRanges(left, right, config) {
    return (
      [left, right].every((p) => isPianoPitch(p) && !isBlack(p)) &&
      automatic(config, left, right).every((k) => isPianoPitch(k.pitch))
    );
  }
  function chooseRow(config, lane, row) {
    const next = clean(config),
      old = next.rows[lane];
    if (!Object.hasOwn(lanes, lane) || !Object.hasOwn(rows, row)) return next;
    const occupied = Object.keys(lanes).find(
      (k) => k !== lane && next.rows[k] === row,
    );
    if (occupied) next.rows[occupied] = old;
    next.rows[lane] = row;
    return next;
  }
  globalThis.KeyboardMapping = {
    pianoRange,
    isPianoPitch,
    rows,
    lanes,
    allCodes,
    defaults,
    clean,
    text,
    isBlack,
    automatic,
    bindings,
    validRanges,
    chooseRow,
  };
})();
