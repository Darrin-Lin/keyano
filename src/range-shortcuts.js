/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Range positions only: per-key pitch/Hz and row assignments stay independent. */
(() => {
  "use strict";
  const keys = Object.freeze(["F2", "F8", "F9"]);
  const defaults = () => ({
    enabled: true,
    target: "both",
    step: 12,
    presets: {},
  });
  function clean(raw) {
    const out = defaults();
    if (!raw || typeof raw !== "object") return out;
    out.enabled = raw.enabled !== false;
    if (["left", "right", "both"].includes(raw.target)) out.target = raw.target;
    if ([1, 12].includes(raw.step)) out.step = raw.step;
    for (const key of keys) {
      const p = raw.presets?.[key];
      if (
        p &&
        [p.left, p.right].every(
          (n) => KeyboardMapping.isPianoPitch(n) && !KeyboardMapping.isBlack(n),
        )
      )
        out.presets[key] = { left: p.left, right: p.right };
    }
    return out;
  }
  function shift(left, right, config, shortcuts, direction) {
    const move = (pitch) => {
      pitch += direction * shortcuts.step;
      if (shortcuts.step === 1)
        while (KeyboardMapping.isBlack(pitch)) pitch += direction;
      return pitch;
    };
    const next = {
      left: shortcuts.target === "right" ? left : move(left),
      right: shortcuts.target === "left" ? right : move(right),
    };
    return KeyboardMapping.validRanges(next.left, next.right, config)
      ? next
      : null;
  }
  globalThis.RangeShortcuts = Object.freeze({ keys, defaults, clean, shift });
})();
