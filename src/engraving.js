/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Join short notes into beat groups, while retaining individual edit targets. */
(() => {
  "use strict";
  function beams(svg, add, meter) {
    const groupBeats = meter[1] === 8 ? 1.5 : 1;
    const stems = [...svg.querySelectorAll("[data-flags]")]
      .filter((s) => +s.dataset.flags > 0)
      .sort((a, b) => +a.dataset.start - +b.dataset.start);
    const groups = [];
    for (const stem of stems) {
      const start = +stem.dataset.start,
        staff = stem.dataset.staff,
        down = stem.dataset.down;
      let group = groups.find(
        (g) =>
          g.staff === staff &&
          g.down === down &&
          Math.floor((g[0].dataset.start * 1 + 1e-6) / groupBeats) ===
            Math.floor((start + 1e-6) / groupBeats) &&
          Math.abs(
            +g.at(-1).dataset.start + +g.at(-1).dataset.duration - start,
          ) < 1e-6,
      );
      if (!group) {
        group = [];
        group.staff = staff;
        group.down = down;
        groups.push(group);
      }
      group.push(stem);
    }
    for (const group of groups) {
      if (group.length < 2) continue;
      const down = group.down === "true",
        attribute = down ? "y1" : "y2",
        beam = down
          ? Math.max(...group.map((s) => +s.getAttribute(attribute)))
          : Math.min(...group.map((s) => +s.getAttribute(attribute)));
      for (const stem of group) {
        stem.setAttribute(attribute, beam);
        for (const flag of svg.querySelectorAll(".individual-flag"))
          if (flag.dataset.stemId === stem.dataset.stemId) flag.remove();
      }
      const max = Math.max(...group.map((s) => +s.dataset.flags)),
        ids = group.flatMap((s) => s.dataset.practiceIds.split(",")).join(",");
      for (let level = 0; level < max; level++)
        for (let i = 0; i < group.length - 1; i++) {
          const a = group[i],
            b = group[i + 1],
            aHas = +a.dataset.flags > level,
            bHas = +b.dataset.flags > level;
          if (!aHas && !bHas) continue;
          let x1 = +a.getAttribute("x1"),
            x2 = +b.getAttribute("x1");
          if (!aHas) x1 = x2 - 7;
          else if (!bHas) x2 = x1 + 7;
          add("line", {
            x1,
            x2,
            y1: beam + (down ? -1 : 1) * level * 6,
            y2: beam + (down ? -1 : 1) * level * 6,
            stroke: "#171717",
            "stroke-width": 3.5,
            class: "score-beam",
            "data-practice-ids": ids,
          });
        }
    }
  }
  function tuplets(svg, add) {
    const labels = [...svg.querySelectorAll(".tuplet-number")].sort(
        (a, b) => +a.dataset.start - +b.dataset.start,
      ),
      groups = [];
    for (const label of labels) {
      let group = groups.find(
        (g) =>
          g.length < 3 &&
          g[0].dataset.staff === label.dataset.staff &&
          Math.abs(+g[0].dataset.duration - +label.dataset.duration) < 1e-6 &&
          Math.abs(
            +g.at(-1).dataset.start +
              +g.at(-1).dataset.duration -
              +label.dataset.start,
          ) < 1e-6,
      );
      if (!group) {
        group = [];
        groups.push(group);
      }
      group.push(label);
    }
    for (const group of groups) {
      const x1 = +group[0].getAttribute("x") - 8,
        x2 = +group.at(-1).getAttribute("x") + 8,
        y = Math.min(...group.map((el) => +el.getAttribute("y"))) - 2;
      group.forEach((el) => el.remove());
      if (group.length > 1) {
        add("path", {
          d: "M " + x1 + " " + (y + 5) + " v -5 H " + x2 + " v 5",
          fill: "none",
          stroke: "#171717",
          "stroke-width": 0.8,
          class: "tuplet-bracket",
        });
        add("rect", {
          x: (x1 + x2) / 2 - 5,
          y: y - 8,
          width: 10,
          height: 12,
          fill: "#fff",
        });
      }
      add(
        "text",
        {
          x: (x1 + x2) / 2,
          y: y + 3,
          "font-size": 10,
          "text-anchor": "middle",
          class: "tuplet-number",
        },
        "3",
      );
    }
  }
  globalThis.ScoreEngraving = { beams, tuplets };
})();
