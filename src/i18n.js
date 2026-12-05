/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Local, synchronous UI localization. No fetch, external service or reload.
 * Message bindings retain their source text so locale changes never rebuild
 * forms, lose input focus, alter score data or invalidate event handlers. */
(() => {
  "use strict";
  const english = globalThis.KeyanoEnglish;
  const supported = Object.freeze(["zh-Hant", "en"]);
  const storageKey = location.search.includes("test=1")
    ? "keylight.test.language"
    : "keylight.language";
  const normalize = (s) => String(s).replace(/\s+/gu, " ").trim();
  const han = (s) => /\p{Script=Han}/u.test(s);
  const reverse = new Map();
  for (const [source, target] of Object.entries(english))
    if (!reverse.has(target)) reverse.set(target, source);
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const placeholders = (s) => [...s.matchAll(/\{(\d+)\}/g)];
  function compile(source, target) {
    const slots = placeholders(source);
    if (!slots.length) return null;
    let last = 0;
    let expression = "^";
    for (const slot of slots) {
      const suffix = source.slice(slot.index + slot[0].length);
      // Unit-bearing parameters are counts, not arbitrary sentence fragments.
      // This prevents a duration label from matching part of a note's complete
      // accessible description (which also includes pitch and assessment).
      const numeric =
        /^\s*(?:拍|個(?:音符|升號|降號)|音(?:[・，\s]|$)|休止|秒|%)/u.test(
          suffix,
        );
      expression +=
        escape(source.slice(last, slot.index)) +
        (numeric ? "(-?(?:\\d+(?:\\.\\d+)?[¼½¾]?|[¼½¾]))" : "([\\s\\S]*?)");
      last = slot.index + slot[0].length;
    }
    expression += escape(source.slice(last)) + "$";
    return {
      regex: new RegExp(expression, "u"),
      slots: slots.map((s) => s[1]),
      source,
      target,
      specificity: source.replace(/\{\d+\}/g, "").length,
    };
  }
  const patterns = Object.entries(english)
    .map(([source, target]) => compile(source, target))
    .filter(Boolean)
    .sort((a, b) => b.specificity - a.specificity);
  const textSources = new WeakMap();
  const attributeSources = new WeakMap();
  const missing = new Set();
  let locale = "zh-Hant";
  let hasPreference = false;
  try {
    const saved = localStorage.getItem(storageKey);
    hasPreference = supported.includes(saved);
    locale = supported.includes(saved) ? saved : "zh-Hant";
  } catch {
    /* Storage restrictions do not block playing or language switching. */
  }
  const fill = (template, values) =>
    template.replace(/\{(\d+)\}/g, (all, key) => values[key] ?? all);
  function translate(value, selected = locale, depth = 0) {
    if (value == null) return "";
    const raw = String(value),
      source = normalize(raw);
    if (!source || depth > 5) return raw;
    if (raw.includes("\n") && !Object.hasOwn(english, source))
      return raw
        .split(/(\n+)/u)
        .map((part, index) =>
          index % 2 ? part : translate(part, selected, depth + 1),
        )
        .join("");
    let output = source;
    if (selected === "en") {
      if (Object.hasOwn(english, source)) output = english[source];
      else if (han(source)) {
        let matched = false;
        for (const pattern of patterns) {
          const match = pattern.regex.exec(source);
          if (!match) continue;
          const values = {};
          pattern.slots.forEach((key, i) => {
            values[key] = translate(match[i + 1], selected, depth + 1);
          });
          output = fill(pattern.target, values);
          matched = true;
          break;
        }
        if (!matched) {
          // Lists of assessment reasons and tooltip lines are separate messages.
          const parts = raw.split(/(\n+|、|・| · )/u);
          if (parts.length > 1)
            return parts
              .map((p, i) =>
                i % 2
                  ? p === "、"
                    ? ", "
                    : p
                  : translate(p, selected, depth + 1),
              )
              .join("");
          if (missing.size < 200) missing.add(source);
        }
      }
      // English count grammar, including fractional durations.
      output = output.replace(
        /(^|[^\d.])1 (notes|beats|rests|sharps|flats)\b/gu,
        (all, before, unit) => before + "1 " + unit.slice(0, -1),
      );
    } else if (reverse.has(source)) output = reverse.get(source);
    else if (han(source) && !Object.hasOwn(english, source)) {
      for (const pattern of patterns) {
        const match = pattern.regex.exec(source);
        if (!match) continue;
        const values = {};
        pattern.slots.forEach((key, i) => {
          values[key] = translate(match[i + 1], selected, depth + 1);
        });
        output = fill(pattern.source, values);
        break;
      }
    }
    const leading = raw.match(/^\s*/u)[0],
      trailing = raw.match(/\s*$/u)[0];
    return leading + output + trailing;
  }
  const ignored = (el) =>
    !el || !!el.closest("script,style,pre,code,textarea,[data-i18n-ignore]");
  function sourceFor(record, current) {
    return record && current === record.output
      ? record.source
      : reverse.get(normalize(current)) || current;
  }
  function textNode(node) {
    if (ignored(node.parentElement)) return;
    const current = node.nodeValue;
    const source = sourceFor(textSources.get(node), current);
    const output = translate(source);
    textSources.set(node, { source, output });
    if (output !== current) node.nodeValue = output;
  }
  const attrs = ["aria-label", "title", "placeholder", "data-caption"];
  function attribute(el, name, value) {
    if (ignored(el)) {
      if (value !== undefined) el.setAttribute(name, value);
      return;
    }
    const records = attributeSources.get(el) || new Map();
    const current = value === undefined ? el.getAttribute(name) : String(value);
    if (current === null) return;
    const source = sourceFor(records.get(name), current);
    const output = translate(source);
    records.set(name, { source, output });
    attributeSources.set(el, records);
    if (el.getAttribute(name) !== output) el.setAttribute(name, output);
  }
  function scan(root) {
    if (root.nodeType === Node.TEXT_NODE) return textNode(root);
    if (
      root.nodeType !== Node.ELEMENT_NODE &&
      root.nodeType !== Node.DOCUMENT_NODE
    )
      return;
    if (root.nodeType === Node.ELEMENT_NODE && ignored(root)) return;
    if (root.nodeType === Node.ELEMENT_NODE)
      for (const attr of attrs)
        if (root.hasAttribute(attr)) attribute(root, attr);
    for (const el of root.querySelectorAll(
      "[aria-label],[title],[placeholder],[data-caption],meta[name=description]",
    )) {
      for (const attr of attrs) if (el.hasAttribute(attr)) attribute(el, attr);
      if (el.matches('meta[name="description"]')) attribute(el, "content");
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) textNode(walker.currentNode);
  }
  function process(records) {
    for (const record of records) {
      if (record.type === "characterData") textNode(record.target);
      else if (record.type === "attributes")
        attribute(record.target, record.attributeName);
      else for (const node of record.addedNodes) scan(node);
    }
  }
  const observer = new MutationObserver((records) => {
    observer.disconnect();
    try {
      process(records);
    } finally {
      observe();
    }
  });
  function observe() {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...attrs, "content"],
    });
  }
  function text(el, value) {
    const source = String(value ?? "");
    el.textContent = translate(source);
    if (el.firstChild)
      textSources.set(el.firstChild, {
        source,
        output: el.firstChild.nodeValue,
      });
    return el.textContent;
  }
  function html(el, value) {
    el.innerHTML = value;
    scan(el);
    return el.innerHTML;
  }
  function userText(el, value) {
    el.dataset.i18nIgnore = "";
    el.textContent = value;
    return value;
  }
  function setLocale(next, { persist = true } = {}) {
    next = supported.includes(next) ? next : "zh-Hant";
    observer.disconnect();
    locale = next;
    document.documentElement.lang = next;
    if (persist) {
      hasPreference = true;
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        /* Optional persistence. */
      }
    }
    scan(document.documentElement);
    for (const el of document.querySelectorAll("[data-locale]"))
      el.setAttribute("aria-pressed", String(el.dataset.locale === next));
    observe();
    document.dispatchEvent(
      new CustomEvent("keyano:language", { detail: { locale: next } }),
    );
    return next;
  }
  globalThis.I18n = Object.freeze({
    get locale() {
      return locale;
    },
    get hasPreference() {
      return hasPreference;
    },
    supported,
    t: translate,
    text,
    html,
    attribute,
    source: (el, name) =>
      attributeSources.get(el)?.get(name)?.source ?? el.getAttribute(name),
    userText,
    scan,
    setLocale,
    message: (key, ...args) => translate(fill(key, args)),
    number: (value, options) =>
      new Intl.NumberFormat(locale, options).format(value),
    missing,
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-locale]");
    if (button) setLocale(button.dataset.locale);
  });
  setLocale(locale, { persist: false });
})();
