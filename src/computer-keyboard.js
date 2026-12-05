/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Playable physical-key layout. Key colors follow the resulting MIDI pitch. */
(() => {
  "use strict";
  const cache = new WeakMap();
  function render(root, bindings, map, { down, up, label }) {
    const stamp = JSON.stringify([bindings, map]);
    if (cache.get(root) === stamp) return;
    cache.set(root, stamp);
    const focused = root.contains(document.activeElement)
      ? document.activeElement.dataset.code
      : null;
    const list = new Map(bindings.map((b) => [b.code, b]));
    root.replaceChildren();
    const rows = Object.entries(KeyboardMapping.rows);
    for (const [rowIndex, [row, data]] of rows.entries()) {
      const line = document.createElement("div");
      line.className = "computer-row " + row;
      line.setAttribute("role", "group");
      I18n.attribute(line, "aria-label", data.name + " 列");
      line.style.width = (data.codes.length / 13.5) * 100 + "%";
      line.style.marginLeft =
        ({ function: 0, number: 0, top: 0.5, home: 0.75, bottom: 1.25 }[row] /
          13.5) *
          100 +
        "%";
      line.style.gridTemplateColumns = `repeat(${data.codes.length},minmax(0,1fr))`;
      for (const [column, code] of data.codes.entries()) {
        const binding = list.get(code),
          custom = binding && !binding.direct ? map[binding.pitch] : null,
          pitch = binding ? (custom?.pitch ?? binding.pitch) : null,
          hz = custom?.hz || binding?.hz,
          button = document.createElement("button"),
          name = document.createElement("span"),
          note = document.createElement("small");
        I18n.text(name, KeyboardMapping.text(code));
        I18n.text(note, binding ? label(pitch) : "—");
        button.className =
          "computer-key " +
          (binding
            ? KeyboardMapping.isBlack(pitch)
              ? "black"
              : "white"
            : "unmapped");
        button.dataset.code = code;
        if (binding) button.dataset.pitch = pitch;
        button.tabIndex = code === (focused || "KeyZ") ? 0 : -1;
        button.setAttribute("aria-disabled", String(!binding));
        button.setAttribute("aria-pressed", "false");
        I18n.attribute(
          button,
          "aria-label",
          name.textContent +
            "，" +
            (binding
              ? (binding.hand === "left" ? "下排 " : "上排 ") +
                note.textContent +
                (hz ? "，" + hz + " Hz" : "")
              : "未使用"),
        );
        I18n.attribute(button, "title", I18n.source(button, "aria-label"));
        button.append(name, note);
        button.onpointerdown = (event) => {
          event.preventDefault();
          if (!binding) return;
          button.setPointerCapture(event.pointerId);
          down("board-pointer" + event.pointerId, binding, event);
        };
        button.onpointerup =
          button.onpointercancel =
          button.onlostpointercapture =
            (event) => up("board-pointer" + event.pointerId);
        button.onkeydown = (event) => {
          let next;
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
            const index =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? data.codes.length - 1
                  : Math.max(
                      0,
                      Math.min(
                        data.codes.length - 1,
                        column + (event.key === "ArrowRight" ? 1 : -1),
                      ),
                    );
            next = data.codes[index];
          } else if (["ArrowUp", "ArrowDown"].includes(event.key)) {
            const target =
              rows[
                Math.max(
                  0,
                  Math.min(
                    rows.length - 1,
                    rowIndex + (event.key === "ArrowDown" ? 1 : -1),
                  ),
                )
              ][1];
            next = target.codes[Math.min(column, target.codes.length - 1)];
          } else if (["Enter", " "].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat && binding)
              down("board-focus" + code, binding, event);
          }
          if (next) {
            event.preventDefault();
            event.stopPropagation();
            root
              .querySelectorAll("button")
              .forEach((b) => (b.tabIndex = b.dataset.code === next ? 0 : -1));
            root.querySelector(`[data-code="${next}"]`).focus();
          }
        };
        button.onkeyup = (event) => {
          if (["Enter", " "].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            up("board-focus" + code);
          }
        };
        button.onblur = () => up("board-focus" + code);
        line.append(button);
      }
      root.append(line);
    }
    if (focused) root.querySelector(`[data-code="${focused}"]`)?.focus();
  }
  function paint(root, voices, targets, now) {
    const codes = new Set(),
      pitches = new Set();
    for (const voice of voices) {
      if (
        (voice.startAt ?? 0) > now ||
        (voice.releaseAt !== undefined && now >= voice.releaseAt)
      )
        continue;
      if (voice.inputCode) codes.add(voice.inputCode);
      else pitches.add(voice.previewPitch);
    }
    for (const button of root.querySelectorAll(".computer-key")) {
      const mapped = button.dataset.pitch !== undefined,
        active =
          mapped &&
          (codes.has(button.dataset.code) ||
            pitches.has(+button.dataset.pitch));
      button.classList.toggle("active", active);
      button.classList.toggle(
        "target",
        mapped && targets.has(+button.dataset.pitch),
      );
      if (button.getAttribute("aria-pressed") !== String(active))
        button.setAttribute("aria-pressed", String(active));
    }
  }
  globalThis.ComputerKeyboard = { render, paint };
})();
