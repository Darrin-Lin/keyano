/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Local SVG icons. Button names stay available to assistive technology and tooltips. */
(() => {
  "use strict";
  const paths = {
    source:
      '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M6 7v10M18 7v1a5 5 0 0 1-5 5H6"/>',
    piano:
      '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18"/><path d="M9 3v10m6-10v10" stroke-width="4"/>',
    "lower-rows":
      '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M5 8h14M5 12h14M5 16h14"/><path d="M5 12h14M5 16h14" stroke-width="3"/>',
    "upper-rows":
      '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M5 8h14M5 12h14M5 16h14"/><path d="M5 8h14M5 12h14" stroke-width="3"/>',
    "score-file":
      '<path d="M14 2H5v20h14V7ZM14 2v5h5M8 11h8m-8 3h8m-8 3h8M11 10v8"/>',
    "live-staff":
      '<path d="M2 5h20M2 9h20M2 13h20M2 17h20M2 21h20M15 4v11"/><ellipse cx="12" cy="16" rx="3" ry="2" fill="currentColor"/>',
    start: '<path d="M6 4v16m14-15-10 7 10 7Z"/>',
    previous: '<path d="m15 5-7 7 7 7"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    "audio-file": '<path d="M14 2H5v20h14V7ZM14 2v5h5M9 11v7m3-9v11m3-7v3"/>',
    tune: '<path d="M4 3v18M12 3v18M20 3v18M1 8h6M9 16h6M17 7h6"/>',
    loop: '<path d="M4 8h13l-3-3m3 3-3 3M20 16H7l3 3m-3-3 3-3M4 8v8m16 0V8"/>',
    redo: '<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .4c0 1.8-2.5 2.1-2.5 4M12 17h.01"/>',
    settings:
      '<path d="m9 3-.6 2.2-2 .9-2-.7-2 3.4 1.6 1.6v2.3l-1.6 1.6 2 3.4 2-.7 2 .9L9 21h4l.6-2.2 2-.9 2 .7 2-3.4-1.6-1.6v-2.3l1.6-1.6-2-3.4-2 .7-2-.9L13 3Z"/><circle cx="11" cy="12" r="3"/>',
    import: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
    export: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
    save: '<path d="M5 3h12l4 4v14H3V3Zm2 0v6h10V3M7 21v-8h10v8M14 5v2"/>',
    folder: '<path d="M3 7V4h7l2 3h9v3M3 7h7l2 3h9l-3 10H2Z"/>',
    demo: '<path d="M9 17V4l11-2v13M9 8l11-2"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/>',
    record:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
    "record-stop":
      '<circle cx="12" cy="12" r="9"/><rect x="8" y="8" width="8" height="8" rx="1" fill="currentColor" stroke="none"/>',
    play: '<path d="m8 4 13 8L8 20Z" fill="currentColor" stroke="none"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" stroke="none"/>',
    perform:
      '<path d="M4 14V3l11-1v9M4 7l11-1"/><ellipse cx="3.5" cy="15" rx="2.5" ry="2"/><path d="m15 13 7 4.5-7 4.5Z" fill="currentColor" stroke="none"/>',
    metronome:
      '<path d="M8 3h8l5 18H3Zm4 15 6-14M10 10h4M7 21h10"/><path d="M13 8h4" stroke-width="3"/>',
    end: '<path d="m4 5 10 7L4 19ZM18 4v16"/>',
    undo: '<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12"/>',
    reset: '<path d="M4 5v6h6M4 11a8 8 0 1 1 1 7"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
    add: '<path d="M9 17V3h8M9 7h8M18 12v8m-4-4h8"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/>',
    finger:
      '<path d="M8 12V4a2 2 0 0 1 4 0v7l4 1a3 3 0 0 1 2 3l-1 6H9l-6-8a2 2 0 0 1 3-2l2 2Z"/>',
    hand: '<path d="M7 11V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v6l-3 6H8l-6-7a2 2 0 0 1 3-2l2 2Z"/>',
    "left-hand":
      '<g transform="translate(24 0) scale(-1 1)"><path d="M7 11V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v6l-3 6H8l-6-7a2 2 0 0 1 3-2l2 2Z"/></g>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    pedal: '<path d="M4 17h16v4H4ZM8 17l3-12h5l-1 12M10 9h5"/>',
    keyboard:
      '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M6 16h12"/>',
    sound:
      '<path d="M4 10h4l5-5v14l-5-5H4ZM17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  };
  function svg(name) {
    return (
      '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (paths[name] || paths.settings) +
      "</svg>"
    );
  }
  function set(el, name, label) {
    if (!el) return;
    const caption = I18n.source(el, "data-caption");
    for (const node of [...el.childNodes])
      if (!(node.nodeType === 1 && node.tagName === "INPUT")) node.remove();
    el.insertAdjacentHTML("afterbegin", svg(name));
    if (caption) {
      const span = document.createElement("span");
      span.className = "icon-caption";
      I18n.text(span, caption);
      el.append(span);
    }
    el.dataset.icon = name;
    el.classList.add("icon-button");
    I18n.attribute(el, "aria-label", label);
    I18n.attribute(el, "title", label);
  }
  function init(root = document) {
    for (const el of root.querySelectorAll("[data-icon]")) {
      const label = I18n.source(el, "aria-label") || el.textContent.trim();
      set(el, el.dataset.icon, label);
      if (el.tagName === "LABEL") {
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.code === "Space") {
            e.preventDefault();
            e.stopPropagation();
            el.querySelector("input")?.click();
          }
        });
      }
    }
  }
  globalThis.UIIcons = { svg, set, init };
  init();
})();
