/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* An optional, separate grand staff for held manual input. It never writes notes. */
(() => {
  "use strict";
  const cache = new WeakMap(),
    ns = "http://www.w3.org/2000/svg";
  function render(root, inputs, signature) {
    const unique = [
      ...new Map(inputs.map((n) => [n.pitch + ":" + n.hand, n])).values(),
    ].sort((a, b) => a.pitch - b.pitch);
    const stamp = JSON.stringify([signature, unique]);
    if (cache.get(root) === stamp) return;
    cache.set(root, stamp);
    const svg = root.querySelector("svg"),
      output = root.querySelector("output");
    svg.replaceChildren();
    const add = (tag, attrs, text) => {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      if (text !== undefined) I18n.text(el, text);
      svg.append(el);
      return el;
    };
    const notes = unique.map((n) => {
      const w = ScoreNotation.spelling(n.pitch, signature),
        treble = n.hand ? n.hand === "right" : n.pitch >= 60,
        step = ScoreNotation.steps.indexOf(w.step) + 7 * (w.octave + 1);
      return {
        ...n,
        w,
        treble,
        y: treble ? 90 - (step - 35) * 5 : 155 - (step - 28) * 5,
      };
    });
    const low = Math.min(10, ...notes.map((n) => n.y - 35)),
      high = Math.max(185, ...notes.map((n) => n.y + 25));
    svg.setAttribute("viewBox", `0 ${low} 360 ${high - low}`);
    svg.style.height = Math.min(220, high - low) + "px";
    for (const top of [40, 130])
      for (let i = 0; i < 5; i++)
        add("line", {
          x1: 12,
          x2: 348,
          y1: top + i * 10,
          y2: top + i * 10,
          stroke: "#a3a3a3",
          "stroke-width": 0.7,
        });
    add("text", { x: 18, y: 70, class: "music", "font-size": 40 }, "\uE050");
    add("text", { x: 18, y: 140, class: "music", "font-size": 40 }, "\uE062");
    const positions =
      signature.fifths > 0
        ? [40, 55, 35, 50, 65, 45, 60]
        : [60, 45, 65, 50, 70, 55, 75];
    for (let i = 0; i < Math.abs(signature.fifths); i++)
      for (const offset of [0, 100])
        add(
          "text",
          {
            x: 54 + i * 10,
            y: positions[i] + offset,
            class: "music",
            "font-size": 40,
          },
          signature.fifths > 0 ? "\uE262" : "\uE260",
        );
    // Put seconds on opposite sides of the stem so their noteheads stay legible.
    for (const treble of [true, false]) {
      const chord = notes
        .filter((n) => n.treble === treble)
        .sort((a, b) => b.y - a.y);
      let prior = null,
        shift = false;
      for (const n of chord) {
        shift = prior !== null && Math.abs(n.y - prior) <= 5 ? !shift : false;
        prior = n.y;
        const x = 206 + (shift ? 11 : 0),
          top = treble ? 40 : 130,
          bottom = top + 40;
        for (let y = bottom + 10; y <= n.y; y += 10)
          add("line", {
            x1: x - 11,
            x2: x + 11,
            y1: y,
            y2: y,
            stroke: "#171717",
          });
        for (let y = top - 10; y >= n.y; y -= 10)
          add("line", {
            x1: x - 11,
            x2: x + 11,
            y1: y,
            y2: y,
            stroke: "#171717",
          });
        add("ellipse", {
          cx: x,
          cy: n.y,
          rx: 6,
          ry: 4,
          fill: "#171717",
          class: "live-note",
          "data-pitch": n.pitch,
          "data-staff": treble ? 1 : 2,
        });
        if (n.w.alter !== ScoreNotation.keyAlter(signature)[n.w.step])
          add(
            "text",
            {
              x: x - 22,
              y: n.y + 4,
              "font-size": 15,
              class: "live-accidental",
            },
            { "-2": "𝄫", "-1": "♭", 0: "♮", 1: "♯", 2: "𝄪" }[n.w.alter],
          );
      }
      if (chord.length)
        add("line", {
          x1: 212,
          x2: 212,
          y1: Math.max(...chord.map((n) => n.y)),
          y2: Math.min(...chord.map((n) => n.y)) - 28,
          stroke: "#171717",
        });
    }
    const names = notes.map(
      (n) =>
        ScoreNotation.writtenName(n.w) +
        (n.hz ? " · " + Math.round(n.hz * 100) / 100 + " Hz" : ""),
    );
    I18n.text(output, names.join("、") || "按下音鍵預覽");
    I18n.attribute(
      svg,
      "aria-label",
      names.length
        ? "目前按音：" + names.join("、")
        : "按音位置五線譜，尚未按音",
    );
  }
  globalThis.LiveNotation = { render };
})();
