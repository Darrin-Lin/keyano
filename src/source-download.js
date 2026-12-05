/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
(() => {
  "use strict";
  for (const link of document.querySelectorAll("[data-source-download]")) {
    link.addEventListener("click", async (event) => {
      const invoke =
        globalThis.__TAURI__?.core?.invoke ||
        globalThis.__TAURI_INTERNALS__?.invoke;
      if (!invoke) return;
      event.preventDefault();
      try {
        await invoke("save_source", { language: I18n.locale });
      } catch (error) {
        alert(I18n.t(String(error)));
      }
    });
  }
})();
