/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Resolve a notated score position to its first occurrence in a repeat route.
 * Runtime clipping keeps the saved score intact, including sustained notes. */
(() => {
  "use strict";
  function plan(project, position = 0, range = null) {
    if (!Number.isFinite(position) || position < 0 || position > 10000)
      throw Error("起點須在 0–10,000 拍內");
    let full,
      start,
      scoreStart,
      reset = false;
    if (range) {
      if (
        !Number.isFinite(range.start) ||
        !Number.isFinite(range.end) ||
        range.start < 0 ||
        range.end > 10000 ||
        range.end <= range.start
      )
        throw Error("循環終點須大於起點");
      scoreStart =
        position >= range.start && position < range.end
          ? position
          : range.start;
      start = scoreStart;
      full = {
        notes: project.notes,
        route: [{ scoreStart: 0, playStart: 0, duration: range.end, pass: 1 }],
        duration: range.end,
      };
    } else {
      full = ScoreNotation.playback(project);
      const end = Math.max(
        0,
        ...full.route.map((s) => s.scoreStart + s.duration),
      );
      scoreStart = position < end ? position : 0;
      reset = position >= end && position > 0;
      const section = full.route.find(
        (s) =>
          scoreStart >= s.scoreStart - 1e-7 &&
          scoreStart < s.scoreStart + s.duration - 1e-7,
      );
      if (!section) throw Error("此位置未包含在反覆演奏路徑內，請選擇其他起點");
      start = section.playStart + scoreStart - section.scoreStart;
    }
    const notes = full.notes
      .filter(
        (n) =>
          n.start + n.duration > start + 1e-7 && n.start < full.duration - 1e-7,
      )
      .map((n) => {
        const from = Math.max(start, n.start),
          end = Math.min(full.duration, n.start + n.duration);
        return {
          ...n,
          start: from,
          duration: end - from,
          sourceId: n.sourceId ?? n.id,
          sourceStart: ScoreNotation.scorePosition(full, from),
        };
      });
    return { ...full, notes, start, scoreStart, reset };
  }
  globalThis.ScoreTransport = { plan };
})();
