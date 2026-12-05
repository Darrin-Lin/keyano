/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"],
    label = (n) => names[n % 12] + (Math.floor(n / 12) - 1);
  // Keep the original storage namespace so existing scores and settings survive the rebrand.
  const storageKey = location.search.includes("test=1")
    ? "keylight.test"
    : "keylight";
  const settingsDefaults = {
    language: I18n.locale,
    tuning: 440,
    leftBase: 48,
    rightBase: 60,
    wave: "felt",
    volume: 0.65,
    brightness: 0.4,
    reverb: 0.18,
    attack: 1,
    release: 1,
    touch: 85,
    tolerance: 150,
    latency: 0,
    gradeRelease: true,
    practiceHand: "all",
    loopStart: 0,
    loopEnd: 4,
    clickVolume: 0.5,
    countInBeats: 8,
    showPitchPreview: false,
    keyboardView: "piano",
    showLabels: false,
    showRoll: true,
    showTargets: true,
    scoreZoom: 1,
    map: {},
    keyboard: KeyboardMapping.defaults(),
    rangeShortcuts: RangeShortcuts.defaults(),
  };
  function cleanSettings(raw = {}) {
    const out = { ...settingsDefaults, map: {} };
    for (const k of Object.keys(settingsDefaults))
      if (typeof raw[k] === typeof settingsDefaults[k]) out[k] = raw[k];
    if (!I18n.supported.includes(out.language)) out.language = I18n.locale;
    const ranges = {
      tuning: [400, 480],
      volume: [0, 1],
      brightness: [0, 1],
      reverb: [0, 0.6],
      attack: [0.5, 3],
      release: [0.3, 3],
      touch: [20, 127],
      tolerance: [40, 400],
      latency: [-300, 300],
      loopStart: [0, 9999],
      loopEnd: [0.25, 10000],
      clickVolume: [0, 1],
      scoreZoom: [0.75, 1.5],
      countInBeats: [0, 32],
    };
    for (const [k, [a, b]] of Object.entries(ranges))
      if (!Number.isFinite(out[k]) || out[k] < a || out[k] > b)
        out[k] = settingsDefaults[k];
    out.touch = Math.round(out.touch);
    if (!Number.isInteger(out.countInBeats))
      out.countInBeats = settingsDefaults.countInBeats;
    if (!PianoAudio.presets[out.wave]) out.wave = "felt";
    if (!["all", "left", "right"].includes(out.practiceHand))
      out.practiceHand = "all";
    if (!["piano", "computer"].includes(out.keyboardView))
      out.keyboardView = "piano";
    if (out.loopEnd <= out.loopStart) {
      out.loopStart = 0;
      out.loopEnd = 4;
    }
    out.map = {};
    for (const [key, v] of Object.entries(raw.map || {})) {
      if (
        !/^\d+$/.test(key) ||
        !KeyboardMapping.isPianoPitch(+key) ||
        !v ||
        !Number.isInteger(v.pitch) ||
        v.pitch < 0 ||
        v.pitch > 127 ||
        !(
          v.hz == null ||
          (Number.isFinite(v.hz) && v.hz >= 20 && v.hz <= 20000)
        )
      )
        continue;
      out.map[key] = { pitch: v.pitch, hz: v.hz ?? null };
    }
    out.keyboard = KeyboardMapping.clean(raw.keyboard);
    out.rangeShortcuts = RangeShortcuts.clean(raw.rangeShortcuts);
    out.durationShortcuts = raw.durationShortcuts;
    return out;
  }
  let settings;
  try {
    settings = cleanSettings(
      JSON.parse(localStorage.getItem(storageKey) || "{}"),
    );
  } catch {
    settings = cleanSettings();
  }
  if (I18n.hasPreference) settings.language = I18n.locale;
  I18n.setLocale(settings.language, { persist: false });
  function syncNativeLanguage() {
    const invoke =
      globalThis.__TAURI__?.core?.invoke ||
      globalThis.__TAURI_INTERNALS__?.invoke;
    if (invoke)
      Promise.resolve(
        invoke("set_ui_language", { language: I18n.locale }),
      ).catch(() => {});
  }
  syncNativeLanguage();
  document.addEventListener("keyano:language", ({ detail }) => {
    settings.language = detail.locale;
    saveSettings();
    syncNativeLanguage();
  });
  const defaultDurationShortcuts = {
    0: 1,
    1: 0.5,
    2: 2,
    3: 3,
    4: 4,
    5: 0.25,
    6: 1.5,
    7: 0.75,
  };
  const shortcutValid = (map) =>
    map &&
    Object.keys(map).length === 8 &&
    Object.keys(map).every((k) => /^[0-7]$/.test(k)) &&
    new Set(Object.values(map)).size === 8 &&
    Object.values(map).every((v) =>
      Object.values(defaultDurationShortcuts).includes(v),
    );
  if (!shortcutValid(settings.durationShortcuts))
    settings.durationShortcuts = { ...defaultDurationShortcuts };
  function modifierText(mask) {
    return (
      ["Ctrl", "Shift", "Alt"].filter((_, i) => mask & (1 << i)).join("+") ||
      "直接按音鍵"
    );
  }
  function shortcutForDuration(value) {
    return modifierText(
      +Object.keys(settings.durationShortcuts).find(
        (k) => settings.durationShortcuts[k] === value,
      ),
    );
  }

  const { start: pianoStart, end: pianoEnd } = KeyboardMapping.pianoRange;
  const isBlack = KeyboardMapping.isBlack;
  const trebleFor = (n) => (n.hand ? n.hand === "right" : n.pitch >= 60);
  const rowName = (hand) => (hand === "left" ? "下排" : "上排");
  const handEnd = (hand, base) =>
    Math.max(
      ...KeyboardMapping.automatic(
        settings.keyboard,
        hand === "left" ? base : settings.leftBase,
        hand === "right" ? base : settings.rightBase,
      )
        .filter((k) => k.hand === hand)
        .map((k) => k.pitch),
    );
  function validHands(left, right, config = settings.keyboard) {
    return KeyboardMapping.validRanges(left, right, config);
  }
  if (isBlack(settings.leftBase)) settings.leftBase++;
  if (isBlack(settings.rightBase)) settings.rightBase++;
  if (!validHands(settings.leftBase, settings.rightBase)) {
    settings.leftBase = 48;
    settings.rightBase = 60;
  }
  function bindings() {
    return KeyboardMapping.bindings(
      settings.keyboard,
      settings.leftBase,
      settings.rightBase,
    );
  }

  let performing = false,
    practiceRun = null,
    practiceOrigin = 0,
    practiceRate = 1,
    practiceVersion = -1,
    practiceEnd = 0,
    practiceStart = 0,
    practiceCountIn = 8,
    metroMusicOffset = 0;
  let metroOn = false,
    metroTimer = null,
    metroAnchor = 0,
    metroIndex = 0,
    metroClickRate = 1;
  const metroNodes = new Set(),
    metroPulseTimers = new Set();
  let recordChord = null;
  let recordRenderFrame = null;
  let recording = false,
    recordCursor = 0,
    cursorExplicit = false,
    inputDuration = settings.durationShortcuts[0],
    meter = [4, 4],
    keySignature = { fifths: 0, mode: "major" },
    repeats = [],
    scoreLeft = 120,
    playbackPlan = null,
    practicePlan = null;
  let keyEditing = false,
    physicalSelection = null,
    physicalPicking = false,
    capturingPhysical = false,
    placementHand = null,
    triplet = false,
    loopOn = false,
    draftTimer = null,
    lastDraft = null,
    restoring = false,
    draftBlocked = false,
    auditionTimers = [];
  let notes = [],
    history = [],
    future = [],
    selected = null,
    ctx,
    master,
    soundEngine,
    sustain = false,
    playing = false,
    beat = 0,
    origin = 0,
    raf,
    transportTimer = null,
    voices = new Map(),
    pedaled = [],
    scheduled = new Set(),
    nextId = 1;
  const formatBeat = (n) => String(Math.round(n * 1000) / 1000);
  function status(s) {
    I18n.text($("status"), s);
  }
  function saveSettings() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      status("瀏覽器無法儲存設定");
    }
  }
  function audio() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: "interactive" });
      soundEngine = new PianoAudio(ctx, settings);
      master = soundEngine.input;
    }
    ctx.resume().catch(() => status("請再按一次音鍵以啟用聲音"));
  }
  function release(v) {
    soundEngine?.release(v);
  }
  function press(
    key,
    pitch,
    velocity = settings.touch,
    duration = inputDuration,
    when,
    hz,
    direct = false,
    inputBinding = null,
  ) {
    audio();
    const manual = !key.startsWith("song") && !key.startsWith("preview");
    const hand =
      inputBinding?.hand ??
      bindings().find((k) =>
        key.startsWith("kbd")
          ? "kbd" + k.code === key
          : k.pitch === pitch &&
            (settings.practiceHand === "all" ||
              k.hand === settings.practiceHand),
      )?.hand;
    if (recording && manual)
      recordNote(
        pitch,
        velocity,
        duration,
        false,
        hand,
        direct,
        hz,
        key.startsWith("board-pointer") || key.startsWith("pointer"),
      );
    const custom = manual && !direct ? settings.map[pitch] : null,
      mapped = custom?.pitch ?? pitch;
    if (
      performing &&
      manual &&
      (settings.practiceHand === "all" ||
        (hand || (mapped < 60 ? "left" : "right")) === settings.practiceHand)
    ) {
      practiceRun.down(key, mapped, assessmentBeat());
      paintPractice();
    }
    if (voices.has(key)) release(voices.get(key));
    const freq =
      custom?.hz || hz || settings.tuning * 2 ** ((mapped - 69) / 12);
    const voice = soundEngine.press(
      freq,
      velocity,
      (v) => {
        if (voices.get(key) === v) voices.delete(key);
        pedaled = pedaled.filter((x) => x !== v);
      },
      when,
    );
    voice.pitch = pitch;
    voice.inputPreview = manual;
    voice.previewPitch = mapped;
    voice.previewHand = hand;
    voice.previewHz = custom?.hz || hz || null;
    voice.inputCode =
      inputBinding?.code ?? (key.startsWith("kbd") ? key.slice(3) : null);
    voices.set(key, voice);
    paintKeys();
  }
  function lift(key) {
    if (performing) {
      practiceRun.up(
        key,
        practiceNow() - (settings.latency / 1000) * practiceRate,
      );
      paintPractice();
    }
    const v = voices.get(key);
    if (!v) return;
    voices.delete(key);
    if (sustain) pedaled.push(v);
    else release(v);
    paintKeys();
  }
  function allOff() {
    recordChord = null;
    if (performing && practiceRun)
      for (const key of voices.keys())
        practiceRun.up(
          key,
          practiceNow() - (settings.latency / 1000) * practiceRate,
        );
    for (const v of voices.values()) release(v);
    voices.clear();
    pedaled.forEach(release);
    pedaled = [];
    paintKeys();
  }
  function toggleSustain() {
    sustain = !sustain;
    UIIcons.set(
      $("sustain"),
      "pedal",
      sustain ? "延音開啟 · Space" : "延音關閉 · Space",
    );
    $("sustain").setAttribute("aria-pressed", String(sustain));
    if (!sustain) {
      pedaled.forEach(release);
      pedaled = [];
    }
  }
  function paintKeys() {
    if (settings.showPitchPreview)
      LiveNotation.render(
        $("pitchPreview"),
        [...voices.values()]
          .filter((v) => v.inputPreview)
          .map((v) => ({
            pitch: v.previewPitch,
            hand: v.previewHand,
            hz: v.previewHz,
          })),
        keySignature,
      );
    const direct = new Set(
      bindings()
        .filter((k) => k.direct)
        .map((k) => k.pitch),
    );
    const active = new Set(
        [...voices.values()]
          .filter(
            (v) =>
              (v.startAt ?? 0) <= (ctx?.currentTime ?? 0) &&
              (v.releaseAt === undefined ||
                (ctx?.currentTime ?? 0) < v.releaseAt),
          )
          .map((v) => v.pitch),
      ),
      targets = new Set(
        settings.showTargets
          ? notes
              .filter(
                (n) =>
                  !n.rest && n.start <= beat && n.start + n.duration > beat,
              )
              .map((n) => n.pitch)
          : [],
      );
    document.querySelectorAll(".key").forEach((el) => {
      const p = +el.dataset.pitch;
      el.classList.toggle("active", active.has(p));
      el.classList.toggle(
        "target",
        targets.has(settings.map[p]?.pitch ?? p) ||
          (direct.has(p) && targets.has(p)),
      );
    });
    ComputerKeyboard.paint(
      $("computerKeyboard"),
      voices.values(),
      targets,
      ctx?.currentTime ?? 0,
    );
  }
  function keyboard() {
    const el = $("keyboard");
    const firstRender = el.childElementCount === 0;
    const bindingList = bindings();
    el.replaceChildren();
    const start = pianoStart,
      end = pianoEnd,
      whiteCount = Array.from(
        { length: end - start + 1 },
        (_, i) => start + i,
      ).filter((p) => ![1, 3, 6, 8, 10].includes(p % 12)).length;
    let white = 0;
    for (let p = start; p <= end; p++) {
      const black = [1, 3, 6, 8, 10].includes(p % 12),
        b = document.createElement("button");
      b.className = "key " + (black ? "black" : "white");
      b.dataset.pitch = p;
      b.style.left =
        (black
          ? (white * 100) / whiteCount - (100 / whiteCount) * 0.3
          : (white++ * 100) / whiteCount) + "%";
      b.style.width = (black ? 60 / whiteCount : 100 / whiteCount) + "%";
      b.tabIndex = p === settings.leftBase ? 0 : -1;
      const mapped = settings.map[p];
      I18n.html(
        b,
        "<span class=key-binding>" +
          bindingList
            .filter((k) => k.pitch === p)
            .map((k) => k.text)
            .join(" / ") +
          "</span>" +
          (p % 12 === 0
            ? "<span class=octave-label>" + label(p) + "</span>"
            : ""),
      );
      const binding = bindingList.find((k) => k.pitch === p);
      if (binding) b.classList.add(binding.hand + "-hand");
      if (p === settings.leftBase || p === settings.rightBase) {
        const marker = document.createElement("small");
        marker.className = "start-marker";
        I18n.text(
          marker,
          [
            p === settings.leftBase ? "下" : "",
            p === settings.rightBase ? "上" : "",
          ]
            .filter(Boolean)
            .join("/"),
        );
        b.append(marker);
        b.classList.add("range-start");
      }
      if (mapped) b.classList.add("custom-key");
      I18n.attribute(
        b,
        "aria-label",
        label(p) +
          (mapped
            ? " → " +
              label(mapped.pitch) +
              (mapped.hz ? "，" + mapped.hz + " Hz" : "")
            : "") +
          " " +
          bindingList
            .filter((k) => k.pitch === p)
            .map((k) => rowName(k.hand) + " " + k.text)
            .join(" "),
      );
      b.onpointerdown = (e) => {
        e.preventDefault();
        if (physicalPicking) {
          e.stopPropagation();
          pickPhysicalPitch(p);
          return;
        }
        if (keyEditing) {
          keyEdit(p);
          return;
        }
        if (placementHand) {
          placeHand(p);
          return;
        }
        if (e.shiftKey && !recording && !performing) {
          document.querySelector(".settings").open = true;
          keyEdit(p);
          return;
        }
        b.setPointerCapture(e.pointerId);
        press("pointer" + e.pointerId, p, settings.touch, noteDuration(e));
      };
      b.onpointerup =
        b.onpointercancel =
        b.onlostpointercapture =
          (e) => lift("pointer" + e.pointerId);
      b.onkeydown = (e) => {
        if (
          [
            "ArrowLeft",
            "ArrowRight",
            "ArrowUp",
            "ArrowDown",
            "Home",
            "End",
          ].includes(e.key)
        ) {
          e.preventDefault();
          e.stopPropagation();
          const next =
            e.key === "Home"
              ? pianoStart
              : e.key === "End"
                ? pianoEnd
                : Math.max(
                    pianoStart,
                    Math.min(
                      pianoEnd,
                      p +
                        {
                          ArrowLeft: -1,
                          ArrowRight: 1,
                          ArrowUp: 12,
                          ArrowDown: -12,
                        }[e.key],
                    ),
                  );
          el.querySelectorAll(".key").forEach(
            (k) => (k.tabIndex = +k.dataset.pitch === next ? 0 : -1),
          );
          el.querySelector('[data-pitch="' + next + '"]').focus();
        } else if (["Enter", " "].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat) return;
          if (physicalPicking) {
            pickPhysicalPitch(p);
            return;
          }
          if (placementHand) {
            placeHand(p);
            return;
          }
          if (keyEditing) {
            keyEdit(p);
            return;
          }
          press("focus" + p, p, settings.touch, noteDuration(e));
        }
      };
      b.onkeyup = (e) => {
        if (["Enter", " "].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          lift("focus" + p);
        }
      };
      b.onblur = () => lift("focus" + p);
      I18n.attribute(b, "title", I18n.source(b, "aria-label"));
      el.append(b);
    }
    if (firstRender) {
      const area = el.closest(".keyboard-scroll");
      const center = el.querySelector(
        '[data-pitch="' +
          Math.round((settings.leftBase + settings.rightBase) / 2) +
          '"]',
      );
      if (center && area.scrollWidth > area.clientWidth)
        area.scrollLeft = Math.max(
          0,
          center.offsetLeft + center.offsetWidth / 2 - area.clientWidth / 2,
        );
    }
    ComputerKeyboard.render($("computerKeyboard"), bindingList, settings.map, {
      label,
      down: (key, binding, event) =>
        press(
          key,
          binding.pitch,
          settings.touch,
          noteDuration(event),
          undefined,
          binding.hz,
          binding.direct,
          binding,
        ),
      up: lift,
    });
    refreshKeyboardHelp();
    paintKeys();
  }
  function keyEdit(p) {
    document.querySelector(".settings").open = true;
    $("soundTab").click();
    const box = $("keyEditor");
    I18n.html(
      box,
      "<b>" +
        label(p) +
        '</b><label>MIDI 音高 <input id="keyPitch" type="number" min="0" max="127"></label><label>獨立 Hz（空白使用音高）<input id="keyHz" type="number" min="20" max="20000"></label><button id="applyKey">套用</button>',
    );
    $("keyPitch").value = settings.map[p]?.pitch ?? p;
    $("keyHz").value = settings.map[p]?.hz ?? "";
    UIIcons.set($("applyKey"), "save", "套用琴鍵設定");
    $("applyKey").onclick = () => {
      const pitch = +$("keyPitch").value,
        hz = $("keyHz").value === "" ? null : +$("keyHz").value;
      if (
        !Number.isInteger(pitch) ||
        pitch < 0 ||
        pitch > 127 ||
        (hz !== null && (!Number.isFinite(hz) || hz < 20 || hz > 20000))
      )
        return status("請輸入有效音高或頻率");
      settings.map[p] = { pitch, hz };
      saveSettings();
      keyboard();
      status(label(p) + " 已更新");
    };
  }
  function refreshKeyboardHelp() {
    const root = $("keyboardHelp");
    root.replaceChildren();
    const list = bindings();
    for (const [lane, info] of Object.entries(KeyboardMapping.lanes)) {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      I18n.text(dt, info.name);
      I18n.text(
        dd,
        list
          .filter((k) => k.lane === lane)
          .map((k) => k.text)
          .join(" ") || "—",
      );
      root.append(dt, dd);
    }
    const custom = list.filter((k) => k.direct);
    if (custom.length) {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      I18n.text(dt, "逐鍵指定");
      I18n.text(
        dd,
        custom.map((k) => k.text + " → " + label(k.pitch)).join("、"),
      );
      root.append(dt, dd);
    }
  }
  function commitKeyboard(
    config,
    message,
    left = settings.leftBase,
    right = settings.rightBase,
  ) {
    if (performing) return false;
    if (!validHands(left, right, config)) {
      I18n.text(
        $("keyboardStatus"),
        "音域超出 88 鍵範圍，請先將起點往低音移動。",
      );
      return false;
    }
    allOff();
    settings.keyboard = config;
    settings.leftBase = left;
    settings.rightBase = right;
    saveSettings();
    keyboard();
    drawRoll();
    populateKeyboardSettings();
    I18n.text($("keyboardStatus"), message);
    return true;
  }
  function populateKeyboardSettings() {
    populateRangeShortcuts();
    I18n.text(
      $("keyboardRanges"),
      "下排 " +
        label(settings.leftBase) +
        " · 上排 " +
        label(settings.rightBase),
    );
    for (const [hand, id] of [
      ["left", "lowerDirection"],
      ["right", "upperDirection"],
    ]) {
      I18n.text(
        $(id),
        rowName(hand) +
          (settings.keyboard.reverse[hand] ? " 高 → 低" : " 低 → 高"),
      );
      $(id).setAttribute(
        "aria-pressed",
        String(settings.keyboard.reverse[hand]),
      );
      $(id).disabled = performing;
    }
    const root = $("keyboardLanes");
    root.replaceChildren();
    for (const [lane, info] of Object.entries(KeyboardMapping.lanes)) {
      const field = document.createElement("div"),
        legend = document.createElement("span"),
        buttons = document.createElement("div");
      field.className = "keyboard-lane";
      field.setAttribute("role", "group");
      field.setAttribute("aria-labelledby", "lane-" + lane);
      legend.id = "lane-" + lane;
      I18n.text(legend, info.name);
      buttons.className = "keyboard-row-options";
      for (const [row, data] of Object.entries(KeyboardMapping.rows)) {
        const button = document.createElement("button");
        I18n.text(button, data.name);
        button.dataset.lane = lane;
        button.dataset.row = row;
        button.disabled = performing;
        I18n.attribute(
          button,
          "aria-label",
          info.name + "使用 " + data.name + " 列",
        );
        button.setAttribute(
          "aria-pressed",
          String(settings.keyboard.rows[lane] === row),
        );
        button.onclick = () => {
          if (
            commitKeyboard(
              KeyboardMapping.chooseRow(settings.keyboard, lane, row),
              "已更新列配置；逐鍵指定維持原值。",
            )
          )
            root
              .querySelector(`[data-lane="${lane}"][data-row="${row}"]`)
              .focus();
        };
        buttons.append(button);
      }
      field.append(legend, buttons);
      root.append(field);
    }
    const board = $("physicalKeyboard"),
      list = bindings();
    board.replaceChildren();
    for (const [row, data] of Object.entries(KeyboardMapping.rows)) {
      const line = document.createElement("div");
      line.className = "physical-row";
      line.setAttribute("role", "group");
      I18n.attribute(line, "aria-label", data.name + " 列");
      for (const code of data.codes) {
        const binding = list.find((k) => k.code === code),
          button = document.createElement("button"),
          name = document.createElement("span"),
          note = document.createElement("small");
        I18n.text(name, KeyboardMapping.text(code));
        I18n.text(
          note,
          binding
            ? label(
                binding.direct
                  ? binding.pitch
                  : (settings.map[binding.pitch]?.pitch ?? binding.pitch),
              )
            : "—",
        );
        button.dataset.code = code;
        button.tabIndex = code === (physicalSelection || "KeyZ") ? 0 : -1;
        button.className = binding
          ? isBlack(
              binding.direct
                ? binding.pitch
                : (settings.map[binding.pitch]?.pitch ?? binding.pitch),
            )
            ? "mapped-black"
            : "mapped-white"
          : "unmapped";
        if (Object.hasOwn(settings.keyboard.keys, code))
          button.classList.add("physical-custom");
        button.setAttribute("aria-pressed", String(physicalSelection === code));
        I18n.attribute(
          button,
          "aria-label",
          name.textContent +
            "，" +
            (binding
              ? rowName(binding.hand) + " " + note.textContent
              : "未使用") +
            (binding?.hz ? "，" + binding.hz + " Hz" : ""),
        );
        I18n.attribute(button, "title", button.getAttribute("aria-label"));
        button.disabled = performing;
        button.append(name, note);
        button.onclick = () => selectPhysical(code);
        button.onkeydown = (e) => {
          const rowKeys = Object.values(KeyboardMapping.rows),
            rowIndex = rowKeys.indexOf(data),
            col = data.codes.indexOf(code);
          let next;
          if (e.key === "ArrowLeft" || e.key === "ArrowRight")
            next =
              data.codes[
                Math.max(
                  0,
                  Math.min(
                    data.codes.length - 1,
                    col + (e.key === "ArrowRight" ? 1 : -1),
                  ),
                )
              ];
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            const target =
              rowKeys[
                Math.max(
                  0,
                  Math.min(
                    rowKeys.length - 1,
                    rowIndex + (e.key === "ArrowDown" ? 1 : -1),
                  ),
                )
              ];
            next = target.codes[Math.min(col, target.codes.length - 1)];
          } else if (e.key === "Home" || e.key === "End")
            next = data.codes[e.key === "Home" ? 0 : data.codes.length - 1];
          if (next) {
            e.preventDefault();
            e.stopPropagation();
            board
              .querySelectorAll("button")
              .forEach((k) => (k.tabIndex = k.dataset.code === next ? 0 : -1));
            board.querySelector(`[data-code="${next}"]`).focus();
          }
        };
        line.append(button);
      }
      board.append(line);
    }
    if (physicalSelection) renderPhysicalEditor();
    for (const id of ["swapRanges", "capturePhysical", "resetKeyboard"])
      $(id).disabled = performing;
  }
  function selectPhysical(code) {
    capturingPhysical = false;
    $("capturePhysical").setAttribute("aria-pressed", "false");
    physicalSelection = code;
    populateKeyboardSettings();
    $("physicalPitch").focus();
    $("physicalPitch").select();
  }
  function renderPhysicalEditor() {
    const code = physicalSelection,
      binding = bindings().find((k) => k.code === code);
    const auto = KeyboardMapping.automatic(
      settings.keyboard,
      settings.leftBase,
      settings.rightBase,
    ).find((k) => k.code === code);
    const box = $("physicalEditor");
    I18n.html(
      box,
      '<div class="physical-editor-title"><strong id="physicalKeyName"></strong><span id="physicalPitchName"></span></div><div class="physical-note-fields"><label>MIDI 音高<input id="physicalPitch" type="number" min="0" max="127" step="1"></label><label>獨立 Hz<input id="physicalHz" type="number" min="20" max="20000" step=".1" placeholder="依音高"></label></div><div id="physicalGroup" class="segments" aria-label="按鍵所屬組別"><button data-hand="left">下排</button><button data-hand="right">上排</button></div><div class="keyboard-actions"><button id="applyPhysical">套用</button><button id="pickPhysical">點琴鍵</button><button id="disablePhysical">停用</button><button id="resetPhysical">還原</button></div>',
    );
    I18n.text($("physicalKeyName"), KeyboardMapping.text(code));
    $("physicalPitch").value = binding
      ? binding.direct
        ? binding.pitch
        : (settings.map[binding.pitch]?.pitch ?? binding.pitch)
      : (auto?.pitch ?? settings.leftBase);
    $("physicalHz").value = binding
      ? ((binding.direct ? binding.hz : settings.map[binding.pitch]?.hz) ?? "")
      : "";
    const preview = () => {
      const p = +$("physicalPitch").value;
      I18n.text(
        $("physicalPitchName"),
        $("physicalPitch").value !== "" &&
          Number.isInteger(p) &&
          p >= 0 &&
          p <= 127
          ? label(p)
          : "音高 0–127",
      );
    };
    $("physicalPitch").oninput = preview;
    preview();
    for (const button of $("physicalGroup").querySelectorAll("button")) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.hand === (binding?.hand || auto?.hand || "left")),
      );
      button.onclick = () => {
        for (const other of $("physicalGroup").querySelectorAll("button"))
          other.setAttribute("aria-pressed", String(other === button));
      };
    }
    $("applyPhysical").onclick = () => {
      const pitch = +$("physicalPitch").value,
        hz = $("physicalHz").value === "" ? null : +$("physicalHz").value;
      if (
        $("physicalPitch").value === "" ||
        !Number.isInteger(pitch) ||
        pitch < 0 ||
        pitch > 127 ||
        (hz !== null && (!Number.isFinite(hz) || hz < 20 || hz > 20000))
      ) {
        I18n.text(
          $("keyboardStatus"),
          "音高須為 0–127；頻率須為 20–20,000 Hz。",
        );
        return;
      }
      const config = KeyboardMapping.clean(settings.keyboard);
      config.keys[code] = {
        pitch,
        hz,
        hand: $("physicalGroup").querySelector('[aria-pressed="true"]').dataset
          .hand,
      };
      if (
        commitKeyboard(
          config,
          KeyboardMapping.text(code) +
            " → " +
            label(pitch) +
            (hz ? " · " + hz + " Hz" : ""),
        )
      )
        $("applyPhysical").focus();
    };
    $("disablePhysical").onclick = () => {
      const config = KeyboardMapping.clean(settings.keyboard);
      config.keys[code] = { disabled: true };
      if (commitKeyboard(config, KeyboardMapping.text(code) + " 已停用"))
        $("disablePhysical").focus();
    };
    $("resetPhysical").onclick = () => {
      const config = KeyboardMapping.clean(settings.keyboard);
      delete config.keys[code];
      if (commitKeyboard(config, KeyboardMapping.text(code) + " 已還原列配置"))
        $("resetPhysical").focus();
    };
    $("pickPhysical").onclick = () => {
      const hand = $("physicalGroup").querySelector('[aria-pressed="true"]')
        .dataset.hand;
      setPlacement(null);
      setInstrumentView("piano");
      physicalPicking = { code, hand };
      document.querySelector(".settings").open = false;
      $("keyboard").classList.add("placing");
      $("cancelPlacement").hidden = false;
      placementMessage("點琴鍵指定 " + KeyboardMapping.text(code) + " 的音高");
    };
    if (performing)
      for (const el of box.querySelectorAll("button,input")) el.disabled = true;
  }
  function pickPhysicalPitch(pitch) {
    const { code, hand } = physicalPicking,
      config = KeyboardMapping.clean(settings.keyboard);
    config.keys[code] = { pitch, hz: null, hand };
    setPlacement(null);
    document.querySelector(".settings").open = true;
    $("keyboardTab").click();
    if (
      commitKeyboard(config, KeyboardMapping.text(code) + " → " + label(pitch))
    )
      $("physicalPitch").focus();
  }
  function projectData() {
    return {
      version: 4,
      bpm: +$("tempo").value,
      meter,
      keySignature,
      repeats,
      notes,
    };
  }
  function stateData() {
    return JSON.stringify({ ...projectData(), cursor: recordCursor, selected });
  }
  function snapshot() {
    clearAssessment();
    future = [];
    history.push(stateData());
    while (
      history.length > 60 ||
      history.reduce((sum, item) => sum + item.length, 0) > 8e6
    )
      history.shift();
  }
  function queueDraft() {
    if (restoring || draftBlocked) return;
    const data = JSON.stringify({ ...projectData(), cursor: recordCursor });
    if (data === lastDraft) return;
    clearTimeout(draftTimer);
    I18n.text($("draftState"), "儲存中…");
    draftTimer = setTimeout(() => {
      try {
        localStorage.setItem(
          storageKey + ".draft",
          JSON.stringify({
            savedAt: Date.now(),
            project: JSON.parse(data),
            cursor: recordCursor,
          }),
        );
        lastDraft = data;
        I18n.text($("draftState"), "已自動儲存");
      } catch {
        I18n.text($("draftState"), "自動儲存失敗，請匯出專案");
      }
    }, 350);
  }
  function restoreState(data) {
    stop();
    const state = JSON.parse(data);
    notes = state.notes;
    recordCursor = state.cursor;
    selected = state.selected;
    meter = state.meter;
    keySignature = ScoreNotation.key(state.keySignature);
    repeats = ScoreNotation.repeats(state.repeats, (meter[0] * 4) / meter[1]);
    $("tempo").value = state.bpm;
    cursorExplicit = true;
    I18n.text($("meter"), meter.join("/"));
    recordUI();
    $("editor").replaceChildren();
    render();
  }
  // Reserve engraving space at bar boundaries for accidentals and repeat dots.
  function scoreX(at) {
    const bar = (meter[0] * 4) / meter[1];
    return scoreLeft + at * 64 + Math.floor((at + 1e-7) / bar) * 40;
  }
  function scoreBeat(x) {
    const bar = (meter[0] * 4) / meter[1],
      relative = Math.max(0, x - scoreLeft),
      index = Math.floor(relative / (bar * 64 + 40));
    return (
      index * bar + Math.min(bar, (relative - index * (bar * 64 + 40)) / 64)
    );
  }
  function render() {
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    queueDraft();
    $("emptyScore").hidden = recording || notes.length > 0;
    $("undo").disabled = performing || !history.length;
    $("redo").disabled = performing || !future.length;
    I18n.text($("noteCount"), notes.filter((n) => !n.rest).length + " 音");
    scoreLeft = 144 + Math.abs(keySignature.fifths) * 11;
    I18n.text($("keySignatureLabel"), ScoreNotation.keyName(keySignature));
    const svg = $("staff"),
      bar = (meter[0] * 4) / meter[1],
      end = Math.max(
        bar,
        ...notes.map((n) => n.start + n.duration),
        ...repeats.flatMap((r) => [
          r.end,
          ...(r.endings || []).map((e) => e.end),
        ]),
      ),
      width = Math.max(900, scoreX(Math.ceil(end / bar) * bar) + 50);
    const written = (n) =>
      ScoreNotation.spelling(n.pitch, keySignature, n.written);
    const pitchY = (p, n) => {
      const w = written(n || notes.find((v) => v.pitch === p) || { pitch: p }),
        step = ScoreNotation.steps.indexOf(w.step) + 7 * (w.octave + 1);
      return trebleFor(n || { pitch: p })
        ? 90 - (step - 35) * 5
        : 155 - (step - 28) * 5;
    };
    const ys = notes.filter((n) => !n.rest).map((n) => pitchY(n.pitch, n)),
      minY = Math.min(0, ...ys.map((y) => y - 42)),
      maxY = Math.max(200, ...ys.map((y) => y + 32)),
      height = maxY - minY;
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.style.height = height * settings.scoreZoom + "px";
    svg.style.width = width * settings.scoreZoom + "px";
    svg.setAttribute("viewBox", "0 " + minY + " " + width + " " + height);
    svg.replaceChildren();
    const add = (tag, attrs, text) => {
      const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      if (text) I18n.text(e, text);
      svg.append(e);
      return e;
    };
    for (const top of [40, 130])
      for (let i = 0; i < 5; i++)
        add("line", {
          x1: 20,
          x2: width - 20,
          y1: top + i * 10,
          y2: top + i * 10,
          stroke: "#a3a3a3",
          "stroke-width": 0.7,
        });
    add(
      "text",
      { x: 25, y: 70, "font-size": 40, fill: "#171717", class: "music" },
      "\uE050",
    );
    add(
      "text",
      { x: 25, y: 140, "font-size": 40, fill: "#171717", class: "music" },
      "\uE062",
    );
    const keyPositions =
      keySignature.fifths > 0
        ? [40, 55, 35, 50, 65, 45, 60]
        : [60, 45, 65, 50, 70, 55, 75];
    for (let i = 0; i < Math.abs(keySignature.fifths); i++)
      for (const offset of [0, 100])
        add(
          "text",
          {
            x: 60 + i * 11,
            y: keyPositions[i] + offset,
            "font-size": 40,
            class: "music key-signature",
          },
          keySignature.fifths > 0 ? "\uE262" : "\uE260",
        );
    for (const y of [55, 145]) {
      add(
        "text",
        { x: scoreLeft - 64, y, "font-size": 18, "text-anchor": "middle" },
        String(meter[0]),
      );
      add(
        "text",
        {
          x: scoreLeft - 64,
          y: y + 19,
          "font-size": 18,
          "text-anchor": "middle",
        },
        String(meter[1]),
      );
    }
    for (let t = 0; t <= Math.ceil(end / bar) * bar; t += bar) {
      const x = scoreX(t) - 40;
      add("line", {
        x1: x,
        x2: x,
        y1: 40,
        y2: 170,
        stroke: "#b0b0b0",
        class: "barline",
      });
      add(
        "text",
        { x: x + 5, y: 25, "font-size": 10, fill: "#737373" },
        String(Math.round(t / bar) + 1),
      );
    }
    for (const r of repeats) {
      for (const [at, forward] of [
        [r.start, true],
        [r.end, false],
      ]) {
        const x = scoreX(at) - 40,
          d = forward ? 1 : -1;
        add("line", {
          x1: x,
          x2: x,
          y1: 40,
          y2: 170,
          stroke: "#171717",
          "stroke-width": 3,
          class: "repeat-bar",
        });
        add("line", {
          x1: x + d * 5,
          x2: x + d * 5,
          y1: 40,
          y2: 170,
          stroke: "#171717",
        });
        for (const y of [55, 65, 145, 155])
          add("circle", {
            cx: x + d * 11,
            cy: y,
            r: 2,
            fill: "#171717",
            class: "repeat-dot",
          });
      }
      for (const e of r.endings || []) {
        const x = scoreX(e.start) - 40,
          end = scoreX(e.end) - 40;
        add("path", {
          d: `M ${x} 23 V 9 H ${end} V 23`,
          fill: "none",
          stroke: "#171717",
          class: "ending-bracket",
        });
        add(
          "text",
          { x: x + 5, y: 20, "font-size": 10 },
          e.passes.join(",") + ".",
        );
      }
    }
    const scoreY = pitchY;
    const chordGroups = new Map();
    for (const n of notes.filter((n) => !n.rest)) {
      const key = [n.start, n.duration, trebleFor(n)].join(":");
      if (!chordGroups.has(key)) chordGroups.set(key, []);
      chordGroups.get(key).push(n);
    }
    const accidentalState = new Map();
    for (const n of notes) {
      const peers = n.rest
          ? []
          : chordGroups.get([n.start, n.duration, trebleFor(n)].join(":")),
        ordered = (peers || [])
          .slice()
          .sort((a, b) => scoreY(b.pitch, b) - scoreY(a.pitch, a)),
        offsets = new Map();
      const stemDown =
        !n.rest &&
        ordered.reduce((total, v) => total + scoreY(v.pitch, v), 0) /
          ordered.length <
          (trebleFor(n) ? 60 : 150);
      let previousY = null,
        shifted = false;
      for (const peer of ordered) {
        const py = scoreY(peer.pitch, peer);
        shifted =
          previousY !== null && Math.abs(py - previousY) <= 5
            ? !shifted
            : false;
        offsets.set(peer.id, shifted ? (stemDown ? -11 : 11) : 0);
        previousY = py;
      }
      let at = n.start,
        previous = null,
        segments = 0;
      const musicParts = MusicTheory.segments(
        n.start,
        n.duration,
        bar,
        n.tuplet,
      );
      while (segments < musicParts.length) {
        const part = musicParts[segments++],
          duration = part.duration,
          fullBarRest =
            n.rest &&
            Math.abs(part.start / bar - Math.round(part.start / bar)) < 1e-7 &&
            Math.abs(duration - bar) < 1e-7,
          dotted = fullBarRest ? false : part.dotted,
          base = fullBarRest ? 4 : part.base;
        at = part.start;
        const w = written(n),
          step = ScoreNotation.steps.indexOf(w.step) + 7 * (w.octave + 1),
          treble = trebleFor(n),
          y = n.rest
            ? 60
            : treble
              ? 90 - (step - 35) * 5
              : 155 - (step - 28) * 5,
          x =
            scoreX(at) +
            (fullBarRest ? bar * 32 - 12 : 0) +
            (offsets.get(n.id) || 0),
          stemX = scoreX(at) + (stemDown ? -5 : 5),
          leader = n.rest ? false : ordered[0]?.id === n.id,
          stemTop = n.rest
            ? 0
            : Math.min(...ordered.map((v) => scoreY(v.pitch, v))) -
              (stemDown ? 0 : 28),
          stemBottom = n.rest
            ? 0
            : Math.max(...ordered.map((v) => scoreY(v.pitch, v))) +
              (stemDown ? 28 : 0);
        let element;
        if (n.rest) {
          const glyph =
            base >= 4
              ? 0xe4e3
              : base >= 2
                ? 0xe4e4
                : base >= 1
                  ? 0xe4e5
                  : base >= 0.5
                    ? 0xe4e6
                    : base >= 0.25
                      ? 0xe4e7
                      : base >= 0.125
                        ? 0xe4e8
                        : 0xe4e9;
          const restY = base >= 4 ? 50 : 60;
          element = add(
            "text",
            {
              x,
              y: restY,
              "font-size": 40,
              "text-anchor": "middle",
              fill: n.id === selected ? "#737373" : "#171717",
              class: "music note rest",
              "data-rest-glyph": glyph.toString(16),
            },
            String.fromCodePoint(glyph),
          );
        } else {
          const top = treble ? 40 : 130,
            bottom = top + 40;
          for (let ly = bottom + 10; ly <= y; ly += 10)
            add("line", {
              x1: x - 10,
              x2: x + 10,
              y1: ly,
              y2: ly,
              stroke: "#737373",
            });
          for (let ly = top - 10; ly >= y; ly -= 10)
            add("line", {
              x1: x - 10,
              x2: x + 10,
              y1: ly,
              y2: ly,
              stroke: "#737373",
            });
          element = add("ellipse", {
            cx: x,
            cy: y,
            rx: base >= 4 ? 7 : 6,
            ry: 4,
            fill:
              base >= 2 ? "#ffffff" : n.id === selected ? "#737373" : "#171717",
            stroke: "#171717",
            "stroke-width": n.id === selected ? 2 : 1,
            class: "note notehead",
            "data-hollow": String(base >= 2),
            "data-start": n.start,
            "data-pitch": n.pitch,
          });
          if (base < 4 && leader)
            add("line", {
              x1: stemX,
              x2: stemX,
              y1: stemBottom,
              y2: stemTop,
              stroke: "#171717",
              class: ordered.length > 1 ? "chord-stem" : "note-stem",
              "data-practice-ids": ordered.map((v) => v.id).join(","),
              "data-start": at,
              "data-duration": duration,
              "data-staff": treble ? 1 : 2,
              "data-down": stemDown,
              "data-flags":
                base < 1 ? Math.max(1, Math.round(Math.log2(1 / base))) : 0,
              "data-stem-id": n.id + ":" + at,
            });
          const flags =
            base < 1 ? Math.max(1, Math.round(Math.log2(1 / base))) : 0;
          for (let f = 0; leader && f < flags; f++)
            add("path", {
              d:
                "M " +
                stemX +
                " " +
                (stemDown ? stemBottom - f * 5 : stemTop + f * 5) +
                (stemDown ? " q 12 -6 3 -12" : " q 12 6 3 12"),
              fill: "none",
              stroke: "#171717",
              "stroke-width": 1.5,
              class: "individual-flag",
              "data-stem-id": n.id + ":" + at,
            });
          const accidentalKey = [
              Math.floor((at + 1e-7) / bar),
              treble,
              step,
            ].join(":"),
            alter = w.alter,
            oldAlter =
              accidentalState.get(accidentalKey) ??
              ScoreNotation.keyAlter(keySignature)[w.step];
          if (previous === null && (alter !== oldAlter || n.accidental)) {
            add(
              "text",
              { x: x - 18, y: y + 4, "font-size": 14, class: "accidental" },
              { "-2": "𝄫", "-1": "♭", 0: "♮", 1: "♯", 2: "𝄪" }[alter],
            );
            accidentalState.set(accidentalKey, alter);
          }
          if (previous !== null)
            add("path", {
              d:
                "M " +
                (previous + 5) +
                " " +
                (y + 8) +
                " Q " +
                (previous + x) / 2 +
                " " +
                (y + 20) +
                " " +
                (x - 5) +
                " " +
                (y + 8),
              fill: "none",
              stroke: "#171717",
              class: "tie",
            });
          previous = x;
        }
        if (n.tuplet && (n.rest || leader))
          add(
            "text",
            {
              x: x,
              y: n.rest ? 35 : stemTop - 6,
              "font-size": 10,
              class: "tuplet-number",
              "data-start": at,
              "data-duration": duration,
              "data-staff": n.rest ? 1 : treble ? 1 : 2,
            },
            "3",
          );
        element.setAttribute(
          "tabindex",
          n.id === notes[0]?.id && segments === 1 ? "0" : "-1",
        );
        element.setAttribute("role", "button");
        element.setAttribute("data-id", n.id);
        I18n.attribute(
          element,
          "aria-label",
          (n.rest ? "休止符" : label(n.pitch)) +
            " 第 " +
            formatBeat(n.start) +
            " 拍，" +
            formatBeat(n.duration) +
            " 拍",
        );
        element.dataset.baseLabel = I18n.source(element, "aria-label");
        element.onclick = () => edit(n.id);
        element.onkeydown = (e) => {
          if (["Enter", " "].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            edit(n.id);
            $(n.rest ? "ns" : "np")?.focus();
          } else if (
            ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
          ) {
            e.preventDefault();
            e.stopPropagation();
            const targets = [...svg.querySelectorAll(".note")].filter(
                (el, i, all) =>
                  all.findIndex((v) => v.dataset.id === el.dataset.id) === i,
              ),
              current = targets.findIndex((el) => +el.dataset.id === n.id),
              index =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? targets.length - 1
                    : Math.max(
                        0,
                        Math.min(
                          targets.length - 1,
                          current + (e.key === "ArrowRight" ? 1 : -1),
                        ),
                      );
            targets.forEach((el, i) => (el.tabIndex = i === index ? 0 : -1));
            targets[index]?.focus();
          }
        };
        if (dotted)
          add("circle", {
            cx: x + 12,
            cy: y - (y % 10 === 0 ? 5 : 0),
            r: 1.8,
            fill: "#171717",
            class: "augmentation-dot",
          });
        at += duration;
      }
    }
    ScoreEngraving.beams(svg, add, meter);
    ScoreEngraving.tuplets(svg, add);
    const cursorX = scoreX(recordCursor);
    add("line", {
      x1: cursorX,
      x2: cursorX,
      y1: 30,
      y2: 182,
      stroke: "#171717",
      "stroke-width": 1.5,
      "stroke-dasharray": "4 3",
      class: "cursor-line",
      "pointer-events": "none",
    });
    add("line", {
      x1: scoreLeft,
      x2: scoreLeft,
      y1: 30,
      y2: 182,
      stroke: "#171717",
      "stroke-width": 2,
      class: "playhead",
      "pointer-events": "none",
      visibility: playing || performing ? "visible" : "hidden",
    });
    add("g", { id: "practiceMarks", "pointer-events": "none" });
    drawRoll();
    paintKeys();
    paintPractice(true);
  }

  function edit(id) {
    if (performing) return;
    recordChord = null;
    selected = id;
    const n = notes.find((n) => n.id === id);
    if (!n) return;
    recordCursor = n.start;
    cursorExplicit = true;
    recordUI();
    render();
    I18n.html(
      $("editor"),
      '<div class="note-edit"><label>音高 <input id="np" type="number" min="0" max="127"></label><label>起始拍 <input id="ns" type="number" min="0" step=".25"></label><label>長度 <input id="nd" type="number" min=".015625" max="10000" step="any"></label><label>力度 <input id="nv" type="number" min="1" max="127"></label><label>獨立 Hz<input id="nh" type="number" min="20" max="20000" step="any" placeholder="依音高"></label><button id="update">更新</button><button id="delete">刪除</button></div>',
    );
    ["np", "ns", "nd", "nv"].forEach(
      (k, i) => ($(k).value = [n.pitch, n.start, n.duration, n.velocity][i]),
    );
    $("nh").value = n.hz ?? "";
    if (n.rest) $("nh").parentElement.hidden = true;
    UIIcons.set($("update"), "save", "更新音符");
    UIIcons.set($("delete"), "trash", "刪除音符");
    if (n.rest) {
      $("np").parentElement.hidden = true;
      $("nv").parentElement.hidden = true;
    }
    if (!n.rest) {
      const box = document.createElement("div");
      box.className = "accidental-tools";
      box.setAttribute("role", "group");
      I18n.attribute(box, "aria-label", "音符升降記號");
      const name = document.createElement("span");
      I18n.text(
        name,
        ScoreNotation.writtenName(
          ScoreNotation.spelling(n.pitch, keySignature, n.written),
        ),
      );
      box.append(name);
      for (const [text, alter] of [
        ["自動", null],
        ["♯", 1],
        ["♭", -1],
        ["♮", 0],
      ]) {
        const b = document.createElement("button");
        I18n.text(b, text);
        I18n.attribute(
          b,
          "title",
          alter === null
            ? "依調號自動記譜"
            : { 1: "升半音記號", "-1": "降半音記號", 0: "還原記號" }[alter],
        );
        b.onclick = () => {
          const w = ScoreNotation.spelling(n.pitch, keySignature, n.written),
            p =
              alter === null ? n.pitch : ScoreNotation.pitchOf({ ...w, alter });
          if (p < 0 || p > 127) return;
          stop();
          snapshot();
          if (alter === null) {
            delete n.written;
            delete n.accidental;
          } else {
            n.pitch = p;
            n.written = { ...w, alter };
            n.accidental = true;
          }
          edit(n.id);
        };
        box.append(b);
      }
      const enh = document.createElement("button");
      I18n.text(enh, "等音");
      I18n.attribute(enh, "title", "切換等音寫法，保持音高");
      enh.onclick = () => {
        const w = ScoreNotation.spelling(n.pitch, keySignature, n.written);
        const next = ScoreNotation.spelling(n.pitch, w.alter > 0 ? -7 : 7);
        stop();
        snapshot();
        n.written = next;
        n.accidental = true;
        edit(n.id);
      };
      box.append(enh);
      $("editor").prepend(box);
    }
    $("update").onclick = () => {
      const [p, s, d, v] = ["np", "ns", "nd", "nv"].map((k) => +$(k).value),
        hz = $("nh").value === "" ? null : +$("nh").value;
      if (hz !== null && (!Number.isFinite(hz) || hz < 20 || hz > 20000))
        return status("頻率須在 20–20,000 Hz");
      if (
        !Number.isInteger(p) ||
        p < 0 ||
        p > 127 ||
        !Number.isFinite(s) ||
        s < 0 ||
        s > 10000 ||
        !Number.isFinite(d) ||
        d < 1 / 64 ||
        s + d > 10000 ||
        !Number.isInteger(v) ||
        v < 1 ||
        v > 127
      )
        return status("音符數值超出範圍");
      stop();
      snapshot();
      if (p !== n.pitch) {
        delete n.written;
        delete n.accidental;
      }
      Object.assign(n, { pitch: p, start: s, duration: d, velocity: v });
      if (hz === null) delete n.hz;
      else n.hz = hz;
      render();
    };
    $("delete").onclick = () => {
      stop();
      snapshot();
      notes = notes.filter((x) => x.id !== id);
      $("editor").replaceChildren();
      render();
    };
  }
  function drawRoll() {
    const f = $("falling");
    if (!settings.showRoll) return;
    f.replaceChildren();
    const keys = [...$("keyboard").querySelectorAll(".key")];
    const direct = new Set(
      bindings()
        .filter((k) => k.direct)
        .map((k) => k.pitch),
    );
    for (const n of notes) {
      if (n.rest || n.start + n.duration < beat || n.start > beat + 4) continue;
      for (const key of keys.filter(
        (k) =>
          (settings.map[k.dataset.pitch]?.pitch ?? +k.dataset.pitch) ===
            n.pitch ||
          (direct.has(+k.dataset.pitch) && +k.dataset.pitch === n.pitch),
      )) {
        const e = document.createElement("div");
        e.className = "fall";
        e.style.left = key.style.left;
        e.style.width = key.style.width;
        e.style.bottom = (n.start - beat) * 36 + "px";
        e.style.height = Math.max(5, n.duration * 36) + "px";
        f.append(e);
      }
    }
  }
  function stop() {
    if (recordRenderFrame !== null) {
      cancelAnimationFrame(recordRenderFrame);
      recordRenderFrame = null;
      render();
    }
    auditionTimers.forEach(clearTimeout);
    auditionTimers = [];
    const wasPerforming = performing;
    performing = false;
    lockPerformance(false);
    if (wasPerforming) {
      I18n.text($("practiceState"), "已停止");
      $("practiceState").dataset.phase = "stopped";
    }
    resetMetronome();
    recordChord = null;
    recording = false;
    recordUI();
    playing = false;
    cancelAnimationFrame(raf);
    clearTimeout(transportTimer);
    transportTimer = null;
    allOff();
    beat = recordCursor;
    scheduled.clear();
    I18n.text($("position"), formatBeat(recordCursor) + " 拍");
    document.querySelector(".playhead")?.setAttribute("visibility", "hidden");
    document
      .querySelector(".cursor-line")
      ?.setAttribute("visibility", "visible");
    drawRoll();
    paintKeys();
  }
  function nextTransportFrame(fn) {
    if (document.hidden)
      transportTimer = setTimeout(() => {
        transportTimer = null;
        fn();
      }, 25);
    else raf = requestAnimationFrame(fn);
  }
  function frame() {
    if (!playing) return;
    const rate = scoreRate();
    const elapsed = Math.max(
      playbackPlan.start,
      (ctx.currentTime - origin) * rate,
    );
    beat = playbackPlan
      ? ScoreNotation.scorePosition(playbackPlan, elapsed)
      : elapsed;
    for (const n of playbackPlan?.notes || notes) {
      if (
        n.rest ||
        (loopOn &&
          (n.start >= settings.loopEnd ||
            n.start + n.duration <= settings.loopStart)) ||
        scheduled.has(n.id)
      )
        continue;
      if (n.start <= elapsed + rate * 0.12) {
        scheduled.add(n.id);
        if (n.start + n.duration > elapsed) {
          const start = Math.max(ctx.currentTime, origin + n.start / rate),
            end =
              origin +
              (loopOn
                ? Math.min(settings.loopEnd, n.start + n.duration)
                : n.start + n.duration) /
                rate;
          const key = "song" + n.id;
          press(key, n.pitch, n.velocity, inputDuration, start, n.hz);
          soundEngine.scheduleRelease(
            voices.get(key),
            Math.max(start + 0.005, end),
          );
        }
      }
    }
    I18n.text($("position"), Math.max(0, beat).toFixed(1) + " 拍");
    updatePlayhead(beat);
    drawRoll();
    paintKeys();
    if (loopOn && beat >= settings.loopEnd) {
      allOff();
      scheduled.clear();
      playbackPlan = ScoreTransport.plan(projectData(), settings.loopStart, {
        start: settings.loopStart,
        end: settings.loopEnd,
      });
      origin = ctx.currentTime - settings.loopStart / rate;
      if (metroOn) resetMetronome(origin);
      nextTransportFrame(frame);
      return;
    }
    if (
      elapsed >
      (playbackPlan?.duration ??
        Math.max(0, ...notes.map((n) => n.start + n.duration))) +
        0.5
    ) {
      stop();
      return;
    }
    nextTransportFrame(frame);
  }
  document.addEventListener("visibilitychange", () => {
    cancelAnimationFrame(raf);
    clearTimeout(transportTimer);
    transportTimer = null;
    if (playing) frame();
    else if (performing) performanceFrame();
  });
  $("play").onclick = () => {
    stop();
    clearAssessment();
    if (!notes.length) return status("先載入 MIDI、示範或新增音符");
    audio();
    try {
      playbackPlan = ScoreTransport.plan(
        projectData(),
        recordCursor,
        loopOn ? { start: settings.loopStart, end: settings.loopEnd } : null,
      );
    } catch (e) {
      return status(e.message);
    }
    if (!playbackPlan.notes.length) return status("此起點之後沒有可播放的音符");
    if (playbackPlan.reset) status("位置已在曲尾，從曲首播放");
    playing = true;
    origin = ctx.currentTime + 0.08 - playbackPlan.start / scoreRate();
    if (metroOn) resetMetronome(origin);
    frame();
  };
  $("stop").onclick = stop;
  [
    "tuning",
    "volume",
    "brightness",
    "reverb",
    "attack",
    "release",
    "touch",
    "tolerance",
    "latency",
    "clickVolume",
    "scoreZoom",
    "loopStart",
    "loopEnd",
    "countInBeats",
  ].forEach((k) => {
    $(k).value = settings[k];
    $(k).onchange = () => {
      const val = +$(k).value;
      if (["loopStart", "loopEnd"].includes(k)) {
        const min = k === "loopStart" ? 0 : 0.25,
          max = k === "loopStart" ? 9999 : 10000;
        if (!Number.isFinite(val) || val < min || val > max) {
          $(k).value = settings[k];
          return status("循環範圍須在 0–10,000 拍內");
        }
        stop();
        const span = Math.max(0.25, settings.loopEnd - settings.loopStart);
        if (k === "loopStart" && val >= settings.loopEnd) {
          settings.loopEnd = Math.min(10000, val + span);
          $("loopEnd").value = settings.loopEnd;
        }
        if (k === "loopEnd" && val <= settings.loopStart) {
          settings.loopStart = Math.max(0, val - span);
          $("loopStart").value = settings.loopStart;
        }
        settings[k] = val;
        saveSettings();
        return status(
          "循環 " + settings.loopStart + "–" + settings.loopEnd + " 拍",
        );
      }
      if (k === "tuning" && (!Number.isFinite(val) || val < 400 || val > 480)) {
        $(k).value = settings[k];
        return;
      }
      const candidate = cleanSettings({ ...settings, [k]: val });
      if (candidate[k] !== val) {
        $(k).value = settings[k];
        return;
      }
      if (
        ["loopStart", "loopEnd"].includes(k) &&
        (k === "loopStart" ? val : settings.loopStart) >=
          (k === "loopEnd" ? val : settings.loopEnd)
      )
        return status("循環終點須大於起點");
      settings[k] = val;
      soundEngine?.update();
      saveSettings();
      if (k === "scoreZoom") render();
    };
  });
  ["tempo", "speed"].forEach(
    (k) =>
      ($(k).onchange = () => {
        stop();
        if (k === "tempo")
          $("tempo").value = Math.min(
            240,
            Math.max(30, +$("tempo").value || 100),
          );
        queueDraft();
      }),
  );
  for (const key of [
    "volume",
    "brightness",
    "reverb",
    "attack",
    "release",
    "touch",
    "clickVolume",
  ])
    $(key).oninput = $(key).onchange;
  $("sustain").onclick = toggleSustain;
  $("reset").onclick = () => {
    settings.map = {};
    saveSettings();
    keyboard();
    I18n.text($("keyEditor"), "琴鍵已重設。");
  };
  function placementMessage(message) {
    I18n.text($("placementHint"), message);
  }
  function setPlacement(hand) {
    if (hand) setInstrumentView("piano");
    physicalPicking = false;
    keyEditing = false;
    $("editKeys").setAttribute("aria-pressed", "false");
    placementHand = hand;
    for (const h of ["left", "right"])
      $("place" + (h === "left" ? "Left" : "Right")).setAttribute(
        "aria-pressed",
        String(h === hand),
      );
    $("cancelPlacement").hidden = !hand;
    $("keyboard").classList.toggle("placing", !!hand);
    placementMessage(hand ? "點選一個琴鍵作為" + rowName(hand) + "起點。" : "");
  }
  function placeHand(pitch) {
    if (isBlack(pitch)) {
      placementMessage("請選白鍵");
      return;
    }
    const left = placementHand === "left" ? pitch : settings.leftBase,
      right = placementHand === "right" ? pitch : settings.rightBase;
    if (!validHands(left, right)) {
      placementMessage(
        handEnd("right", right) > pianoEnd || handEnd("left", left) > pianoEnd
          ? "音域超出範圍"
          : "起點無效",
      );
      return;
    }
    allOff();
    settings.leftBase = left;
    settings.rightBase = right;
    saveSettings();
    setPlacement(null);
    keyboard();
    populateRangeShortcuts();
    placementMessage("");
  }
  $("editKeys").onclick = () => {
    const next = !keyEditing;
    setPlacement(null);
    keyEditing = next;
    if (next) setInstrumentView("piano");
    $("editKeys").setAttribute("aria-pressed", String(next));
    $("cancelPlacement").hidden = !next;
    $("keyboard").classList.toggle("placing", next);
    placementMessage(next ? "點選琴鍵調整音高" : "");
  };
  $("placeLeft").onclick = () =>
    setPlacement(placementHand === "left" ? null : "left");
  $("placeRight").onclick = () =>
    setPlacement(placementHand === "right" ? null : "right");
  $("cancelPlacement").onclick = () => setPlacement(null);
  $("openKeyboardSettings").onclick = () => {
    setPlacement(null);
    document.querySelector(".settings").open = true;
    $("keyboardTab").click();
  };
  $("swapRanges").onclick = () =>
    commitKeyboard(
      KeyboardMapping.clean(settings.keyboard),
      "已交換上下排起點；逐鍵指定維持原值。",
      settings.rightBase,
      settings.leftBase,
    );
  for (const [hand, id] of [
    ["left", "lowerDirection"],
    ["right", "upperDirection"],
  ])
    $(id).onclick = () => {
      const config = KeyboardMapping.clean(settings.keyboard);
      config.reverse[hand] = !config.reverse[hand];
      if (
        commitKeyboard(
          config,
          rowName(hand) + "已" + (config.reverse[hand] ? "反向" : "恢復正向"),
        )
      )
        $(id).focus();
    };
  $("resetKeyboard").onclick = () => {
    capturingPhysical = false;
    $("capturePhysical").setAttribute("aria-pressed", "false");
    commitKeyboard(
      KeyboardMapping.defaults(),
      "已恢復預設列、方向、音域與逐鍵配置。",
      48,
      60,
    );
  };
  $("capturePhysical").onclick = () => {
    capturingPhysical = !capturingPhysical;
    $("capturePhysical").setAttribute(
      "aria-pressed",
      String(capturingPhysical),
    );
    I18n.text(
      $("keyboardStatus"),
      capturingPhysical ? "按要設定的實體按鍵；Esc 取消。" : "已取消擷取",
    );
  };
  function rangeConflict(code) {
    return bindings().some((k) => k.code === code);
  }
  function applyRangePosition(position) {
    if (!position || !validHands(position.left, position.right)) {
      status("音域超出範圍");
      return false;
    }
    // Keep held physical voices and their assessment IDs until their real keyup.
    // New keydowns resolve the new mapping. Never stop transport to change range.
    const focused = document.activeElement,
      focusedPitch = focused?.matches(".key") ? focused.dataset.pitch : null,
      focusedCode = focused?.closest("#computerKeyboard")
        ? focused.dataset.code
        : null;
    recordChord = null;
    setPlacement(null);
    settings.leftBase = position.left;
    settings.rightBase = position.right;
    saveSettings();
    keyboard();
    drawRoll();
    if (
      document.querySelector(".settings").open &&
      !$("keyboardSettings").hidden
    )
      populateKeyboardSettings();
    else populateRangeShortcuts();
    if (focusedPitch) {
      $("keyboard")
        .querySelectorAll(".key")
        .forEach((key) => {
          key.tabIndex = key.dataset.pitch === focusedPitch ? 0 : -1;
        });
      $("keyboard").querySelector(`[data-pitch="${focusedPitch}"]`)?.focus();
    } else if (focusedCode)
      $("computerKeyboard")
        .querySelector(`[data-code="${focusedCode}"]`)
        ?.focus();
    status("下排 " + label(position.left) + " · 上排 " + label(position.right));
    return true;
  }
  function shiftRange(direction) {
    return applyRangePosition(
      RangeShortcuts.shift(
        settings.leftBase,
        settings.rightBase,
        settings.keyboard,
        settings.rangeShortcuts,
        direction,
      ),
    );
  }
  function saveRangePreset(code) {
    if (rangeConflict(code)) return status("此快捷鍵已用於音鍵");
    settings.rangeShortcuts.presets[code] = {
      left: settings.leftBase,
      right: settings.rightBase,
    };
    saveSettings();
    populateRangeShortcuts();
    status("已儲存音域 " + code);
  }
  function recallRangePreset(code) {
    if (rangeConflict(code)) return status("此快捷鍵已用於音鍵");
    const position = settings.rangeShortcuts.presets[code];
    if (position) applyRangePosition(position);
  }
  function populateRangeShortcuts() {
    I18n.text(
      $("keyboardRanges"),
      "下排 " +
        label(settings.leftBase) +
        " · 上排 " +
        label(settings.rightBase),
    );
    const focused = document.activeElement,
      focusAction = ["savePreset", "clearPreset", "preset"].find(
        (key) => focused?.dataset[key],
      ),
      focusCode = focusAction ? focused.dataset[focusAction] : null,
      focusQuick = !!focused?.closest("#rangePresetQuick");
    const cfg = settings.rangeShortcuts;
    $("rangeShortcutsEnabled").setAttribute(
      "aria-pressed",
      String(cfg.enabled),
    );
    I18n.text($("rangeShortcutsEnabled"), cfg.enabled ? "開啟" : "關閉");
    for (const button of $("rangeTargets").querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.target === cfg.target),
      );
    for (const button of $("rangeSteps").querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        String(+button.dataset.step === cfg.step),
      );
    const name = { left: "下排", right: "上排", both: "上下排" }[cfg.target];
    I18n.text($("rangeTarget"), name);
    I18n.attribute($("rangeTarget"), "title", name);
    for (const id of ["rangeBack", "rangeForward"])
      I18n.attribute(
        $(id),
        "aria-label",
        name +
          " · " +
          (cfg.step === 12 ? "八度" : "白鍵") +
          " · " +
          (id === "rangeBack" ? "往低音" : "往高音"),
      );
    const root = $("rangePresets"),
      quick = $("rangePresetQuick");
    root.replaceChildren();
    quick.replaceChildren();
    for (const code of RangeShortcuts.keys) {
      const preset = cfg.presets[code],
        conflict = rangeConflict(code),
        valid = preset && validHands(preset.left, preset.right);
      const row = document.createElement("div");
      row.className = "range-preset-row";
      const recall = document.createElement("button");
      recall.dataset.preset = code;
      I18n.text(
        recall,
        code +
          (preset
            ? " · " + label(preset.left) + " / " + label(preset.right)
            : " · —"),
      );
      I18n.attribute(recall, "aria-label", "召回音域 " + code);
      I18n.attribute(
        recall,
        "title",
        conflict
          ? "此快捷鍵已用於音鍵"
          : preset && !valid
            ? "音域超出範圍"
            : "召回上下排起點",
      );
      recall.disabled = !valid || conflict || performing;
      recall.onclick = () => recallRangePreset(code);
      const save = document.createElement("button");
      save.dataset.savePreset = code;
      UIIcons.set(save, "save", "儲存音域 " + code);
      save.disabled = conflict || performing;
      save.onclick = () => saveRangePreset(code);
      const remove = document.createElement("button");
      remove.dataset.clearPreset = code;
      UIIcons.set(remove, "trash", "清除音域 " + code);
      remove.disabled = !preset || performing;
      remove.onclick = () => {
        delete cfg.presets[code];
        saveSettings();
        populateRangeShortcuts();
      };
      row.append(recall, save, remove);
      root.append(row);
      if (preset) {
        const button = document.createElement("button");
        button.textContent = code;
        button.dataset.preset = code;
        I18n.attribute(button, "aria-label", "召回音域 " + code);
        I18n.attribute(
          button,
          "title",
          I18n.source(recall, "title") +
            " · " +
            label(preset.left) +
            " / " +
            label(preset.right),
        );
        button.disabled = !valid || conflict;
        button.onclick = () => recallRangePreset(code);
        quick.append(button);
      }
    }
    if (focusAction)
      (focusQuick ? quick : root)
        .querySelector(
          `[data-${focusAction.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${focusCode}"]`,
        )
        ?.focus();
  }
  $("rangeBack").onclick = () => shiftRange(-1);
  $("rangeForward").onclick = () => shiftRange(1);
  $("rangeTarget").onclick = () => {
    const targets = ["left", "right", "both"];
    settings.rangeShortcuts.target =
      targets[
        (targets.indexOf(settings.rangeShortcuts.target) + 1) % targets.length
      ];
    saveSettings();
    populateRangeShortcuts();
  };
  $("rangeShortcutsEnabled").onclick = () => {
    settings.rangeShortcuts.enabled = !settings.rangeShortcuts.enabled;
    saveSettings();
    populateRangeShortcuts();
  };
  for (const button of $("rangeTargets").querySelectorAll("button"))
    button.onclick = () => {
      settings.rangeShortcuts.target = button.dataset.target;
      saveSettings();
      populateRangeShortcuts();
    };
  for (const button of $("rangeSteps").querySelectorAll("button"))
    button.onclick = () => {
      settings.rangeShortcuts.step = +button.dataset.step;
      saveSettings();
      populateRangeShortcuts();
    };
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !capturingPhysical ||
        !document.querySelector(".settings").open ||
        $("keyboardSettings").hidden
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        capturingPhysical = false;
        $("capturePhysical").setAttribute("aria-pressed", "false");
        I18n.text($("keyboardStatus"), "已取消擷取");
      } else if (KeyboardMapping.allCodes.includes(e.code)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        selectPhysical(e.code);
        I18n.text(
          $("keyboardStatus"),
          "已選取 " + KeyboardMapping.text(e.code),
        );
      }
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setPlacement(null);
  });
  // Capture before the piano's roving-focus handler; plain arrows remain navigation.
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !settings.rangeShortcuts.enabled ||
        e.defaultPrevented ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        capturingPhysical ||
        e.target.closest?.(
          "input,select,textarea,[contenteditable],.settings,.shortcut-panel,dialog",
        )
      )
        return;
      const arrow =
        e.altKey && !e.shiftKey && ["ArrowLeft", "ArrowRight"].includes(e.code);
      const preset =
        !e.altKey &&
        RangeShortcuts.keys.includes(e.code) &&
        !rangeConflict(e.code) &&
        (e.shiftKey || settings.rangeShortcuts.presets[e.code]);
      if (!arrow && !preset) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (arrow) shiftRange(e.code === "ArrowLeft" ? -1 : 1);
      else if (e.shiftKey) saveRangePreset(e.code);
      else recallRangePreset(e.code);
    },
    true,
  );
  function noteDuration(e) {
    const mask =
      (e.ctrlKey ? 1 : 0) | (e.shiftKey ? 2 : 0) | (e.altKey ? 4 : 0);
    return (
      (mask ? settings.durationShortcuts[mask] : inputDuration) *
      (triplet ? 2 / 3 : 1)
    );
  }
  function recordUI(duration = inputDuration * (triplet ? 2 / 3 : 1)) {
    // Hide the empty-score prompt before the first touch, so a chord cannot
    // move the instrument between simultaneous pointerdown events.
    $("emptyScore").hidden = recording || notes.length > 0;
    document
      .querySelectorAll("[data-duration]")
      .forEach((el) =>
        el.setAttribute(
          "aria-pressed",
          String(
            +el.dataset.duration === (triplet ? duration * 1.5 : duration),
          ),
        ),
      );
    $("cursor").value = formatBeat(recordCursor);
    if (!playing && !performing)
      I18n.text($("position"), formatBeat(recordCursor) + " 拍");
    $("record").setAttribute("aria-pressed", String(recording));
    UIIcons.set(
      $("record"),
      recording ? "record-stop" : "record",
      recording ? "結束錄音" : "開始錄音",
    );
    $("recordState").hidden = !recording;
    I18n.text(
      $("recordState"),
      formatBeat(recordCursor) +
        " 拍 · " +
        formatBeat(duration) +
        " 拍/音" +
        (triplet ? " · 3:2" : ""),
    );
  }
  function overwrite(start, duration, keep = []) {
    const end = start + duration,
      out = [];
    for (const old of notes) {
      const oldEnd = old.start + old.duration;
      if (
        keep.includes(old.id) ||
        oldEnd <= start + 1e-8 ||
        old.start >= end - 1e-8
      ) {
        out.push(old);
        continue;
      }
      const before = MusicTheory.round(start - old.start);
      const after = MusicTheory.round(oldEnd - end);
      if (before >= 1 / 64) out.push({ ...old, duration: before });
      if (after >= 1 / 64)
        out.push({ ...old, id: nextId++, start: end, duration: after });
    }
    return out;
  }
  function recordNote(
    pitch,
    velocity,
    duration,
    rest = false,
    hand,
    direct = false,
    hz,
    deferRender = false,
  ) {
    const now = performance.now(),
      join =
        !rest &&
        recordChord &&
        now - recordChord.time <= 120 &&
        [...voices.keys()].some((k) => !k.startsWith("song"));
    const start = join ? recordChord.start : recordCursor,
      mapped = rest || direct ? pitch : (settings.map[pitch]?.pitch ?? pitch);
    if (start + duration > 10000) return status("已達樂曲上限");
    if (
      join &&
      recordChord.ids.some((id) =>
        notes.some((n) => n.id === id && n.pitch === mapped),
      )
    )
      return;
    const replacement = overwrite(start, duration, join ? recordChord.ids : []);
    if (replacement.length >= 20000) return status("已達樂曲上限");
    if (!join) {
      snapshot();
      recordChord = rest ? null : { time: now, start, ids: [] };
    }
    notes = replacement;
    const n = {
      id: nextId++,
      pitch: mapped,
      rest,
      start: MusicTheory.round(start),
      duration: MusicTheory.round(duration),
      velocity,
      ...(!rest && (direct ? hz : settings.map[pitch]?.hz)
        ? { hz: direct ? hz : settings.map[pitch].hz }
        : {}),
      ...(hand ? { hand } : {}),
      ...(triplet ? { tuplet: true } : {}),
    };
    notes.push(n);
    if (recordChord) recordChord.ids.push(n.id);
    selected = n.id;
    recordCursor = MusicTheory.round(
      join ? Math.max(recordCursor, start + duration) : start + duration,
    );
    cursorExplicit = true;
    beat = recordCursor;
    const paint = () => {
      recordRenderFrame = null;
      recordUI(duration);
      I18n.text($("position"), formatBeat(recordCursor) + " 拍");
      $("editor").replaceChildren();
      render();
      const area = $("staff").parentElement;
      area.scrollLeft = Math.max(
        0,
        scoreX(recordCursor) * settings.scoreZoom - area.clientWidth * 0.7,
      );
    };
    if (recordRenderFrame !== null) cancelAnimationFrame(recordRenderFrame);
    // Let a simultaneous touch chord finish hit-testing before the staff grows.
    if (deferRender) recordRenderFrame = requestAnimationFrame(paint);
    else paint();
  }

  function deletePrevious() {
    recordChord = null;
    const previous = notes
      .filter((n) => n.start < recordCursor - 1e-8)
      .sort((a, b) => b.start - a.start || b.id - a.id)[0];
    if (!previous) return;
    snapshot();
    notes = notes.filter((n) => Math.abs(n.start - previous.start) > 1e-8);
    recordCursor = previous.start;
    cursorExplicit = true;
    beat = recordCursor;
    selected = null;
    $("editor").replaceChildren();
    recordUI();
    I18n.text($("position"), formatBeat(recordCursor) + " 拍");
    render();
  }
  function setCursor(value) {
    if (performing) return;
    recordChord = null;
    if (!Number.isFinite(value) || value < 0 || value > 10000) return;
    recordCursor = value;
    cursorExplicit = true;
    selected = null;
    beat = recording ? value : beat;
    recordUI();
    $("editor").replaceChildren();
    render();
  }
  $("cursor").onchange = () => {
    setCursor(+$("cursor").value);
    $("cursor").blur();
  };
  $("cursor").onkeydown = (e) => {
    if (e.key === "Enter") {
      setCursor(+$("cursor").value);
      e.target.blur();
    }
  };
  $("fromStart").onclick = () => setCursor(0);
  $("toEnd").onclick = () =>
    setCursor(Math.max(0, ...notes.map((n) => n.start + n.duration)));
  $("staff").addEventListener("click", (e) => {
    if (performing) return;
    if (e.target.closest(".note")) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        $("staff").getScreenCTM().inverse(),
      ),
      x = point.x;
    setCursor(Math.max(0, Math.round(scoreBeat(x) * 4) / 4));
  });
  $("clear").onclick = () => {
    if (!notes.length) return;
    const wasRecording = recording;
    stop();
    snapshot();
    notes = [];
    repeats = [];
    selected = null;
    recordCursor = 0;
    cursorExplicit = false;
    recording = wasRecording;
    $("editor").replaceChildren();
    recordUI();
    render();
    status("已清空");
  };

  $("record").onclick = () => {
    const next = !recording;
    stop();
    clearAssessment();
    recording = next;
    if (!cursorExplicit)
      recordCursor = Math.max(0, ...notes.map((n) => n.start + n.duration));
    recordUI();
    if (recording) {
      audio();
      setPlacement(null);
    }
  };
  document.addEventListener("keydown", (e) => {
    if (
      e.code === "Space" &&
      e.target.closest?.("button,summary,[role=tab],[role=button]") &&
      !recording &&
      !performing
    )
      return;
    if (
      e.target.matches?.('input,select,textarea,[contenteditable="true"]') ||
      e.target.closest?.(".settings aside,.shortcut-panel,dialog") ||
      e.metaKey
    )
      return;
    if (e.repeat && !(recording && e.code === "Backspace")) return;
    if (recording && e.code === "Tab") {
      e.preventDefault();
      recordNote(60, 90, noteDuration(e), true);
      return;
    }
    if (recording && e.code === "Backspace") {
      e.preventDefault();
      deletePrevious();
      return;
    }
    if (recording && ["Control", "Shift", "Alt"].includes(e.key))
      recordUI(noteDuration(e));
    if (!recording && !performing && (e.ctrlKey || e.altKey)) return;
    const binding = bindings().find((k) => k.code === e.code);
    if (e.code === "Space") {
      e.preventDefault();
      toggleSustain();
    } else if (binding) {
      e.preventDefault();
      press(
        "kbd" + e.code,
        binding.pitch,
        settings.touch,
        noteDuration(e),
        undefined,
        binding.hz,
        binding.direct,
      );
    }
  });
  document.addEventListener("keyup", (e) => {
    lift("kbd" + e.code);
    if (recording) recordUI(noteDuration(e));
  });
  window.addEventListener("blur", () => {
    recordChord = null;
    for (const key of [...voices.keys()])
      if (!key.startsWith("song")) lift(key);
    pedaled.forEach(release);
    pedaled = [];
    paintKeys();
  });
  function load(data) {
    data = MusicTheory.validate(data);
    stop();
    snapshot();
    notes = data.notes.map((n) => ({ ...n, id: nextId++ }));
    recordCursor = 0;
    cursorExplicit = false;
    selected = null;
    recordUI();
    meter = data.meter;
    keySignature = data.keySignature;
    repeats = data.repeats;
    I18n.text($("meter"), meter.join("/"));
    $("tempo").value = data.bpm;
    $("editor").replaceChildren();
    render();
    status("已載入 " + notes.length + " 個音符");
  }
  $("demo").onclick = () => {
    const example = [];
    const add = (pitch, start, duration, hand, velocity) => {
      const custom = settings.map[pitch];
      example.push({
        pitch: custom?.pitch ?? pitch,
        ...(custom?.hz ? { hz: custom.hz } : {}),
        start,
        duration,
        hand,
        velocity,
      });
    };
    let start = 0;
    const melody = [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0];
    melody.forEach((offset, i) => {
      const duration = i === 6 || i === 13 ? 2 : 1;
      add(settings.rightBase + offset, start, duration, "right", 85);
      start += duration;
    });
    [0, 5, 7, 0].forEach((root, bar) => {
      for (const fifth of [0, 7]) {
        let pitch = settings.rightBase + root + fifth;
        while (pitch < settings.leftBase) pitch += 12;
        while (pitch > settings.leftBase + 12) pitch -= 12;
        add(pitch, bar * 4, 4, "left", 65);
      }
    });
    load({ bpm: 100, meter: [4, 4], notes: example });
  };
  async function fileLoad(input, midi) {
    try {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 5e6) throw Error("檔案上限 5 MB");
      load(
        midi
          ? Midi.parse(await file.arrayBuffer())
          : JSON.parse(await file.text()),
      );
    } catch (e) {
      status(e.message);
    } finally {
      input.value = "";
    }
  }
  $("import").onchange = () => fileLoad($("import"), true);
  $("project").onchange = () => fileLoad($("project"), false);
  AudioTranscription.mount({
    onApply: load,
    onOpen: stop,
    getBpm: () => +$("tempo").value,
    getMeter: () => [...meter],
    onStatus: status,
  });
  ScoreImport.mount({
    onApply: load,
    onOpen: stop,
    getBpm: () => +$("tempo").value,
    onStatus: status,
  });
  async function download(name, data, type) {
    try {
      const invoke =
        globalThis.__TAURI__?.core?.invoke ||
        globalThis.__TAURI_INTERNALS__?.invoke;
      if (invoke) {
        const bytes =
          typeof data === "string"
            ? new TextEncoder().encode(data)
            : new Uint8Array(data);
        const saved = await invoke("save_export", {
          name,
          data: Array.from(bytes),
          language: I18n.locale,
        });
        if (saved) status("已儲存 " + name);
        return;
      }
      const url = URL.createObjectURL(new Blob([data], { type })),
        a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      status("匯出失敗：" + (e.message || e));
    }
  }
  $("save").onclick = () =>
    download(
      "keyano.json",
      JSON.stringify(projectData(), null, 2),
      "application/json",
    );
  $("export").onclick = () =>
    download(
      "keyano.mid",
      Midi.encode(
        ScoreNotation.playback(projectData()).notes,
        +$("tempo").value,
        meter,
        keySignature,
      ),
      "audio/midi",
    );
  $("add").onclick = () => {
    if (
      notes.length >= 20000 ||
      Math.max(0, ...notes.map((n) => n.start + n.duration)) + 1 > 10000
    )
      return status("已達樂曲上限");
    stop();
    snapshot();
    const n = {
      id: nextId++,
      pitch: 60,
      start: notes.length
        ? Math.max(...notes.map((n) => n.start + n.duration))
        : 0,
      duration: 1,
      velocity: 90,
    };
    notes.push(n);
    edit(n.id);
  };
  $("undo").onclick = () => {
    if (history.length) {
      future.push(stateData());
      restoreState(history.pop());
    }
  };
  $("redo").onclick = () => {
    if (future.length) {
      history.push(stateData());
      restoreState(future.pop());
    }
  };
  function simplify(single) {
    stop();
    snapshot();
    const rests = notes.filter((n) => n.rest);
    const groups = new Map();
    for (const n of notes.filter((n) => !n.rest)) {
      const k = MusicTheory.round(n.start);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ ...n, start: k });
    }
    notes = [];
    for (const group of groups.values()) {
      group.sort((a, b) => b.pitch - a.pitch);
      if (single) notes.push(group[0]);
      else {
        const target = settings.practiceHand === "left" ? "left" : "right",
          min = settings[target + "Base"],
          max = min + 12,
          used = new Set();
        for (const n of group) {
          const oldPitch = n.pitch;
          while (n.pitch < min) n.pitch += 12;
          while (n.pitch > max) n.pitch -= 12;
          n.hand = target;
          if (n.hz)
            n.hz = Math.min(
              20000,
              Math.max(20, n.hz * 2 ** ((n.pitch - oldPitch) / 12)),
            );
          if (!used.has(n.pitch) && used.size < 3) {
            notes.push(n);
            used.add(n.pitch);
          }
        }
      }
    }
    notes.sort((a, b) => a.start - b.start);
    if (single)
      for (let i = 0; i < notes.length - 1; i++)
        notes[i].duration = Math.min(
          notes[i].duration,
          notes[i + 1].start - notes[i].start,
        );
    notes = notes.filter((n) => n.duration >= 1 / 64);
    notes.push(...rests);
    $("editor").replaceChildren();
    render();
    status(
      single
        ? "已保留單音旋律，可復原"
        : "已折入" +
            (settings.practiceHand === "left" ? "左" : "右") +
            "手起點上方一個八度，每次最多 3 音；可復原",
    );
  }
  const durationChoices = [
    [0.25, "¼"],
    [0.5, "½"],
    [0.75, "¾"],
    [1, "1"],
    [1.5, "1½"],
    [2, "2"],
    [3, "3"],
    [4, "4"],
  ];
  for (const [value, text] of durationChoices) {
    const b = document.createElement("button"),
      index = durationChoices.findIndex((v) => v[0] === value),
      glyphs = [0xe1d9, 0xe1d7, 0xe1d7, 0xe1d5, 0xe1d5, 0xe1d3, 0xe1d3, 0xe1d2],
      glyph = String.fromCodePoint(glyphs[index]),
      shortcut = shortcutForDuration(value);
    I18n.html(
      b,
      "<span class=duration-symbol><span class=music>" +
        glyph +
        "</span>" +
        ([0.75, 1.5, 3].includes(value)
          ? "<span class=music>&#xE1E7;</span>"
          : "") +
        "</span><span>" +
        text +
        " 拍</span><kbd>" +
        shortcut +
        "</kbd>",
    );
    b.dataset.duration = value;
    I18n.attribute(
      b,
      "aria-label",
      text + " 拍，" + shortcut + (shortcut === "直接按音鍵" ? "" : " + 音鍵"),
    );
    I18n.attribute(
      b,
      "title",
      shortcut === "直接按音鍵"
        ? "選取後直接按音鍵或 Tab"
        : "錄音中按住 " + shortcut + "，再按音鍵或 Tab",
    );
    b.setAttribute("aria-pressed", String(value === inputDuration));
    b.onclick = () => {
      recordChord = null;
      inputDuration = value;
      document
        .querySelectorAll("[data-duration]")
        .forEach((el) =>
          el.setAttribute(
            "aria-pressed",
            String(+el.dataset.duration === value),
          ),
        );
      if (!recording && selected !== null) {
        const n = notes.find((n) => n.id === selected);
        if (n) {
          const duration = MusicTheory.round(value * (triplet ? 2 / 3 : 1));
          if (n.start + duration > 10000) return status("已達樂曲上限");
          stop();
          snapshot();
          n.duration = duration;
          if (triplet) n.tuplet = true;
          else delete n.tuplet;
          render();
          if ($("nd")) $("nd").value = n.duration;
        }
      }
      recordUI();
    };
    $("durations").append(b);
  }
  $("rest").onclick = () => {
    if (
      !recording &&
      (notes.length >= 20000 ||
        Math.max(0, ...notes.map((n) => n.start + n.duration)) +
          noteDuration({}) >
          10000)
    )
      return status("已達樂曲上限");
    if (recording) recordNote(60, settings.touch, noteDuration({}), true);
    else {
      stop();
      snapshot();
      const n = {
        id: nextId++,
        pitch: 60,
        rest: true,
        start: Math.max(0, ...notes.map((n) => n.start + n.duration)),
        duration: noteDuration({}),
        velocity: 90,
        ...(triplet ? { tuplet: true } : {}),
      };
      notes.push(n);
      selected = n.id;
      render();
    }
  };
  $("meter").onclick = () => {
    if (repeats.length)
      return status("請先在調號與反覆設定移除反覆，再變更拍號");
    stop();
    snapshot();
    const meters = [
        [4, 4],
        [3, 4],
        [2, 4],
        [6, 8],
      ],
      i = meters.findIndex((m) => m[0] === meter[0] && m[1] === meter[1]);
    meter = meters[(i + 1) % meters.length];
    I18n.text($("meter"), meter.join("/"));
    if (metroOn) resetMetronome();
    render();
  };
  function scoreRate() {
    return (+$("tempo").value / 60) * +$("speed").value;
  }
  function practiceNow() {
    return (ctx.currentTime - practiceOrigin) * practiceRate;
  }
  function assessmentBeat() {
    return ctx.currentTime < practiceOrigin + practiceStart / practiceRate
      ? -1
      : practiceNow() - (settings.latency / 1000) * practiceRate;
  }
  function lockPerformance(active) {
    $("perform").setAttribute("aria-pressed", String(active));
    UIIcons.set(
      $("perform"),
      active ? "record-stop" : "perform",
      active ? "結束演奏" : "演奏模式",
    );
    document.body.classList.toggle("performing", active);
    for (const el of document.querySelectorAll(
      "#notationSettings,#record,#play,#tempo,#speed,#cursor,#fromStart,#toEnd,#single,#hand,#undo,#clear,#add,#meter,#rest,#durations button,#import,#project,#placeLeft,#placeRight,#reset,#tuning,#presets button,#triplet,#redo,#practiceSettings input,#practiceSettings button,#keyboardSettings input,#keyboardSettings button,#editKeys,#applyKey,#loop",
    ))
      el.disabled = active;
    $("undo").disabled = active || !history.length;
    $("redo").disabled = active || !future.length;
  }
  function cancelMetronome() {
    if (metroTimer !== null) clearInterval(metroTimer);
    metroTimer = null;
    for (const node of metroNodes) {
      try {
        node.stop();
      } catch {}
    }
    metroNodes.clear();
    for (const timer of metroPulseTimers) clearTimeout(timer);
    metroPulseTimers.clear();
    $("metroPulse").classList.remove("beat-on");
  }
  function tickSound(when, accent) {
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = accent ? 1100 : 800;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(
      settings.volume * settings.clickVolume * 0.3,
      when + 0.002,
    );
    gain.gain.setTargetAtTime(0, when + 0.005, 0.008);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(when);
    oscillator.stop(when + 0.06);
    metroNodes.add(oscillator);
    oscillator.onended = () => {
      metroNodes.delete(oscillator);
      gain.disconnect();
    };
    const timer = setTimeout(
      () => {
        metroPulseTimers.delete(timer);
        $("metroPulse").dataset.pulses = String(
          (+$("metroPulse").dataset.pulses || 0) + 1,
        );
        $("metroPulse").classList.add("beat-on");
        const off = setTimeout(() => {
          metroPulseTimers.delete(off);
          $("metroPulse").classList.remove("beat-on");
        }, 65);
        metroPulseTimers.add(off);
      },
      Math.max(0, (when - ctx.currentTime) * 1000),
    );
    metroPulseTimers.add(timer);
  }
  function nextMetroIndex(time) {
    let at = (time - metroAnchor) * metroClickRate;
    if (performing && at >= practiceCountIn) at -= metroMusicOffset;
    return Math.max(0, Math.ceil(at));
  }
  function metroTime(index) {
    return (
      metroAnchor +
      (index +
        (performing && index >= practiceCountIn ? metroMusicOffset : 0)) /
        metroClickRate
    );
  }
  function pumpMetronome() {
    if (!ctx) return;
    const now = ctx.currentTime;
    metroIndex = Math.max(metroIndex, nextMetroIndex(now - 0.04));
    while (metroTime(metroIndex) < now + 0.12) {
      const index = metroIndex++,
        when = metroTime(index);
      if (when < now - 0.005) continue;
      if (metroOn || (performing && index < practiceCountIn)) {
        const musicalIndex =
          performing && index >= practiceCountIn
            ? index -
              practiceCountIn +
              Math.ceil((practiceStart * meter[1]) / 4 - 1e-7)
            : index;
        tickSound(Math.max(when, now + 0.001), musicalIndex % meter[0] === 0);
      }
    }
    if (performing && practiceRun && assessmentBeat() >= 0)
      practiceRun.advance(assessmentBeat());
  }
  function resetMetronome(anchor) {
    cancelMetronome();
    if (!ctx || (!metroOn && !performing)) return;
    metroAnchor = anchor ?? ctx.currentTime + 0.06;
    metroIndex = 0;
    metroClickRate = (scoreRate() * meter[1]) / 4;
    metroTimer = setInterval(pumpMetronome, 25);
    pumpMetronome();
  }
  $("metronome").onclick = () => {
    audio();
    metroOn = !metroOn;
    $("metronome").setAttribute("aria-pressed", String(metroOn));
    UIIcons.set(
      $("metronome"),
      "metronome",
      metroOn ? "關閉節拍器" : "開啟節拍器",
    );
    if (performing) {
      for (const node of metroNodes) {
        try {
          node.stop();
        } catch {}
      }
      metroNodes.clear();
      metroIndex = Math.max(0, nextMetroIndex(ctx.currentTime));
      pumpMetronome();
    } else resetMetronome(playing ? origin : undefined);
  };
  function updatePlayhead(position) {
    const line = document.querySelector(".playhead");
    if (!line) return;
    const x = scoreX(Math.max(0, position));
    line.setAttribute("x1", x);
    line.setAttribute("x2", x);
    line.setAttribute("visibility", "visible");
    document
      .querySelector(".cursor-line")
      ?.setAttribute("visibility", "hidden");
    const scroll = $("staff").parentElement;
    const screenX = x * settings.scoreZoom;
    if (
      screenX > scroll.scrollLeft + scroll.clientWidth - 70 ||
      screenX < scroll.scrollLeft + 20
    )
      scroll.scrollLeft = Math.max(0, screenX - scroll.clientWidth * 0.3);
  }
  function clearAssessment() {
    if (!practiceRun) return;
    practiceRun.dispose();
    practiceRun = null;
    practiceVersion = -1;
    $("performanceStatus").hidden = true;
    paintPractice(true);
  }
  function paintPractice(force = false) {
    if (!force && (!practiceRun || practiceVersion === practiceRun.version))
      return;
    practiceVersion = practiceRun?.version ?? -1;
    const resultsBySource = new Map(),
      rank = { wrong: 4, holding: 3, pending: 2, correct: 1 };
    for (const n of practiceRun?.notes || []) {
      const id = n.sourceId ?? n.id,
        r = practiceRun.results.get(n.id),
        old = resultsBySource.get(id);
      if (r && (!old || rank[r.status] > rank[old.status]))
        resultsBySource.set(id, r);
    }
    const sourceResult = (id) => resultsBySource.get(id);
    for (const el of document.querySelectorAll("#staff .note")) {
      const r = sourceResult(+el.dataset.id);
      el.classList.toggle("practice-wrong", r?.status === "wrong");
      el.classList.toggle("practice-holding", r?.status === "holding");
      if (!r && el.dataset.baseLabel)
        I18n.attribute(el, "aria-label", el.dataset.baseLabel);
      if (r) {
        el.dataset.assessment = r.status;
        I18n.attribute(
          el,
          "aria-label",
          (el.dataset.baseLabel || el.getAttribute("aria-label")) +
            "，" +
            {
              pending: "待演奏",
              holding: "按住中",
              correct: "正確",
              wrong: "錯誤：" + r.issues.join("、"),
            }[r.status],
        );
      } else delete el.dataset.assessment;
      const title = el.querySelector("title");
      title?.remove();
      if (r?.issues.length) {
        const t = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "title",
        );
        I18n.text(t, r.issues.join("、"));
        el.append(t);
      }
    }
    for (const el of document.querySelectorAll("[data-practice-ids]"))
      el.classList.toggle(
        "practice-wrong",
        el.dataset.practiceIds
          .split(",")
          .some((id) => sourceResult(+id)?.status === "wrong"),
      );
    const marks = $("practiceMarks");
    if (marks) {
      marks.replaceChildren();
      for (const n of practiceRun?.notes ?? []) {
        const result = practiceRun.results.get(n.id);
        if (result?.status !== "wrong") continue;
        const text = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "text",
        );
        text.setAttribute("x", scoreX(n.sourceStart ?? n.start));
        text.setAttribute("y", !trebleFor(n) && !n.rest ? 195 : 15);
        text.setAttribute("class", "assessment-mark");
        I18n.text(text, "×");
        marks.append(text);
      }
      for (const m of practiceRun?.mistakes ?? []) {
        const x = scoreX(
            Math.max(
              0,
              practicePlan
                ? ScoreNotation.scorePosition(practicePlan, m.beat)
                : m.beat,
            ),
          ),
          path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M " + (x - 4) + " 104 l 8 8 m -8 0 l 8 -8");
        path.setAttribute("stroke", "#b91c1c");
        path.setAttribute("stroke-width", "2");
        path.setAttribute("class", "extra-note-mark");
        marks.append(path);
      }
    }
    if (practiceRun) {
      const summary = practiceRun.summary();
      I18n.text(
        $("practiceSummary"),
        "正確 " +
          summary.correct +
          " / " +
          summary.total +
          " · 錯誤 " +
          summary.wrong +
          (summary.extra ? " · 多按 " + summary.extra : ""),
      );
    }
  }
  function performanceFrame() {
    if (!performing) return;
    const raw = practiceNow();
    beat =
      raw < practiceStart
        ? practicePlan.scoreStart
        : ScoreNotation.scorePosition(practicePlan, raw);
    const state = $("practiceState");
    state.dataset.beat = raw.toFixed(4);
    if (practiceCountIn > 0 && raw < practiceStart - 1e-7) {
      const count = Math.min(
        practiceCountIn,
        Math.max(
          1,
          practiceCountIn -
            Math.max(
              0,
              Math.floor((ctx.currentTime - metroAnchor) * metroClickRate),
            ),
        ),
      );
      I18n.text(state, "預備 " + count);
      state.dataset.phase = "countin";
      state.dataset.count = count;
      I18n.text($("position"), "預備 " + count);
    } else {
      I18n.text(state, "演奏中");
      state.dataset.phase = "playing";
      delete state.dataset.count;
      practiceRun.advance(raw - (settings.latency / 1000) * practiceRate);
      I18n.text($("position"), raw.toFixed(1) + " 拍");
    }
    updatePlayhead(raw < practiceStart ? practicePlan.scoreStart : beat);
    drawRoll();
    paintKeys();
    paintPractice();
    if (
      raw >
      practiceEnd +
        Math.max(practiceRun.onsetWindow, practiceRun.releaseWindow) +
        (Math.abs(settings.latency) / 1000) * practiceRate +
        0.03
    ) {
      performing = false;
      lockPerformance(false);
      I18n.text(state, "演奏完成");
      state.dataset.phase = "finished";
      allOff();
      resetMetronome();
      paintPractice();
      if (loopOn)
        auditionTimers.push(
          setTimeout(() => startPerformance(settings.loopStart), 450),
        );
      return;
    }
    nextTransportFrame(performanceFrame);
  }
  $("perform").onclick = () => (performing ? stop() : startPerformance());
  function startPerformance(startOverride) {
    stop();
    if (!notes.length) return status("先載入或輸入樂譜");
    audio();
    setPlacement(null);
    practiceRate = scoreRate();
    try {
      practicePlan = ScoreTransport.plan(
        projectData(),
        startOverride ?? recordCursor,
        loopOn ? { start: settings.loopStart, end: settings.loopEnd } : null,
      );
    } catch (e) {
      return status(e.message);
    }
    practiceStart = practicePlan.start;
    practiceCountIn = settings.countInBeats;
    const practiceNotes = practicePlan.notes
      .filter(
        (n) =>
          (settings.practiceHand === "all" ||
            n.rest ||
            (n.hand || (n.pitch < 60 ? "left" : "right")) ===
              settings.practiceHand) &&
          (!loopOn ||
            (n.start + n.duration > settings.loopStart &&
              n.start < settings.loopEnd)),
      )
      .map((n) =>
        loopOn
          ? {
              ...n,
              start: Math.max(n.start, settings.loopStart),
              duration:
                Math.min(n.start + n.duration, settings.loopEnd) -
                Math.max(n.start, settings.loopStart),
            }
          : n,
      );
    if (!practiceNotes.length) return status("此區間／聲部沒有音符");
    practiceRun?.dispose();
    practiceRun = new PerformanceEvaluator(practiceNotes, practiceRate, {
      tolerance: settings.tolerance / 1000,
      gradeRelease: settings.gradeRelease,
    });
    practiceVersion = -1;
    practiceEnd = loopOn
      ? settings.loopEnd
      : Math.max(...practiceNotes.map((n) => n.start + n.duration));
    performing = true;
    selected = null;
    $("editor").replaceChildren();
    lockPerformance(true);
    $("performanceStatus").hidden = false;
    const anchor = ctx.currentTime + (practiceCountIn ? 0.12 : 0);
    practiceOrigin =
      anchor +
      practiceCountIn / ((practiceRate * meter[1]) / 4) -
      practiceStart / practiceRate;
    const unitStart = (practiceStart * meter[1]) / 4;
    metroMusicOffset = Math.ceil(unitStart - 1e-7) - unitStart;
    resetMetronome(anchor);
    render();
    performanceFrame();
  }
  function refreshShortcutLabels() {
    for (const el of document.querySelectorAll("#durations [data-duration]")) {
      const value = +el.dataset.duration,
        text = durationChoices.find((v) => v[0] === value)[1],
        shortcut = shortcutForDuration(value);
      I18n.text(el.querySelector("kbd"), shortcut);
      I18n.attribute(el, "aria-label", text + " 拍，" + shortcut);
      I18n.attribute(
        el,
        "title",
        shortcut === "直接按音鍵"
          ? "選取後直接按音鍵或 Tab"
          : "錄音中按住 " + shortcut + "，再按音鍵或 Tab",
      );
    }
    const help = $("durationHelp");
    help.replaceChildren();
    for (const [value, text] of durationChoices) {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      I18n.text(dt, shortcutForDuration(value));
      I18n.text(dd, text + " 拍");
      help.append(dt, dd);
    }
  }
  function populateShortcutSettings(map = settings.durationShortcuts) {
    const root = $("shortcutRows");
    root.replaceChildren();
    for (const [value, text] of durationChoices) {
      const row = document.createElement("div");
      row.className = "shortcut-row";
      row.dataset.value = value;
      const name = document.createElement("strong");
      I18n.text(name, text + " 拍");
      row.append(name);
      const mask = +Object.keys(map).find((k) => map[k] === value);
      for (const [i, name] of ["Ctrl", "Shift", "Alt"].entries()) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.bit = 1 << i;
        I18n.text(button, name);
        I18n.attribute(button, "aria-label", text + " 拍 " + name);
        button.setAttribute("aria-pressed", String(!!(mask & (1 << i))));
        button.onclick = () =>
          button.setAttribute(
            "aria-pressed",
            String(button.getAttribute("aria-pressed") !== "true"),
          );
        row.append(button);
      }
      root.append(row);
    }
  }
  $("applyShortcuts").onclick = () => {
    const map = {};
    for (const row of document.querySelectorAll(".shortcut-row")) {
      const mask = [
        ...row.querySelectorAll('button[aria-pressed="true"]'),
      ].reduce((sum, el) => sum | +el.dataset.bit, 0);
      if (Object.hasOwn(map, mask)) {
        I18n.text($("shortcutStatus"), "組合重複，請為每個拍數指定不同組合。");
        return;
      }
      map[mask] = +row.dataset.value;
    }
    if (!shortcutValid(map)) return;
    settings.durationShortcuts = map;
    inputDuration = map[0];
    saveSettings();
    refreshShortcutLabels();
    recordUI();
    I18n.text($("shortcutStatus"), "已儲存");
  };
  $("resetShortcuts").onclick = () => {
    settings.durationShortcuts = { ...defaultDurationShortcuts };
    inputDuration = 1;
    saveSettings();
    populateShortcutSettings();
    refreshShortcutLabels();
    recordUI();
    I18n.text($("shortcutStatus"), "已恢復預設");
  };
  const settingsPanels = ["sound", "keyboard", "practice", "view", "shortcut"];
  for (const name of settingsPanels)
    $(name + "Tab").tabIndex = name === "sound" ? 0 : -1;
  for (const name of settingsPanels)
    $(name + "Tab").onclick = () => {
      for (const panel of settingsPanels) {
        $(panel + "Settings").hidden = panel !== name;
        $(panel + "Tab").setAttribute("aria-selected", String(panel === name));
        $(panel + "Tab").tabIndex = panel === name ? 0 : -1;
      }
      if (name === "shortcut") populateShortcutSettings();
      if (name === "keyboard") populateKeyboardSettings();
      else {
        capturingPhysical = false;
        $("capturePhysical").setAttribute("aria-pressed", "false");
      }
    };
  document.querySelector(".settings-tabs").addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const tabs = [...document.querySelectorAll(".settings-tabs [role=tab]")],
      index = tabs.indexOf(document.activeElement),
      next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? tabs.length - 1
            : (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) %
              tabs.length;
    tabs[next].click();
    tabs[next].focus();
  });
  function rangeOutputs() {
    for (const el of document.querySelectorAll(".settings input[type=range]")) {
      let output = el.parentElement.querySelector("output");
      if (!output) {
        output = document.createElement("output");
        output.htmlFor = el.id;
        output.className = "range-value";
        el.before(output);
      }
      const value = +el.value;
      output.value = ["attack", "release", "scoreZoom"].includes(el.id)
        ? value + "×"
        : el.id === "touch"
          ? String(value)
          : Math.round(value * 100) + "%";
    }
  }
  for (const el of document.querySelectorAll(".settings input[type=range]"))
    el.addEventListener("input", rangeOutputs);
  function refreshView() {
    rangeOutputs();
    document.body.classList.toggle("show-labels", settings.showLabels);
    $("roll").hidden = !settings.showRoll;
    $("pianoKeyboardView").hidden = settings.keyboardView !== "piano";
    $("computerKeyboardView").hidden = settings.keyboardView !== "computer";
    $("pianoView").setAttribute(
      "aria-pressed",
      String(settings.keyboardView === "piano"),
    );
    $("computerView").setAttribute(
      "aria-pressed",
      String(settings.keyboardView === "computer"),
    );
    $("pitchPreview").hidden = !settings.showPitchPreview;
    $("pitchPreviewToggle").setAttribute(
      "aria-pressed",
      String(settings.showPitchPreview),
    );
    if (settings.showPitchPreview) paintKeys();
    for (const [id, key, on, off] of [
      ["showLabels", "showLabels", "顯示", "隱藏"],
      ["showRoll", "showRoll", "顯示", "隱藏"],
      ["showTargets", "showTargets", "顯示", "隱藏"],
      ["gradeRelease", "gradeRelease", "開啟", "關閉"],
    ]) {
      $(id).setAttribute("aria-pressed", String(settings[key]));
      I18n.text($(id), settings[key] ? on : off);
    }
  }
  for (const key of ["showLabels", "showRoll", "showTargets", "gradeRelease"])
    $(key).onclick = () => {
      settings[key] = !settings[key];
      saveSettings();
      refreshView();
      render();
    };
  function presets() {
    $("quickSound").dataset.caption = PianoAudio.presets[settings.wave].name;
    UIIcons.set(
      $("quickSound"),
      "sound",
      "選擇音色：" + PianoAudio.presets[settings.wave].name,
    );
    const root = $("presets");
    root.replaceChildren();
    for (const [id, p] of Object.entries(PianoAudio.presets)) {
      const button = document.createElement("button");
      I18n.userText(button, p.name);
      button.setAttribute("aria-pressed", String(settings.wave === id));
      button.onclick = () => {
        settings.wave = id;
        saveSettings();
        presets();
      };
      root.append(button);
    }
  }
  $("quickSound").onclick = () => {
    document.querySelector(".settings").open = true;
    $("soundTab").click();
  };
  $("pitchPreviewToggle").onclick = () => {
    settings.showPitchPreview = !settings.showPitchPreview;
    saveSettings();
    refreshView();
  };
  function setInstrumentView(view) {
    for (const key of [...voices.keys()])
      if (
        key.startsWith("board-") ||
        key.startsWith("pointer") ||
        key.startsWith("focus")
      )
        lift(key);
    settings.keyboardView = view;
    saveSettings();
    refreshView();
    paintKeys();
  }
  $("pianoView").onclick = () => setInstrumentView("piano");
  $("computerView").onclick = () => {
    setPlacement(null);
    setInstrumentView("computer");
  };
  presets();
  PianoAudio.ready.then((count) =>
    I18n.text(
      $("audioState"),
      count ? "鋼琴採樣已就緒" : "採樣無法解碼，使用合成音色",
    ),
  );
  $("audition").onclick = () => {
    if (recording || performing || playing)
      return status("先停止錄音或演奏再試聽");
    audio();
    auditionTimers.forEach(clearTimeout);
    auditionTimers = [];
    [60, 64, 67, 72].forEach((p, i) => {
      auditionTimers.push(
        setTimeout(() => press("preview" + i, p, settings.touch), i * 250),
      );
      auditionTimers.push(setTimeout(() => lift("preview" + i), i * 250 + 600));
    });
  };
  for (const el of document.querySelectorAll("#practiceHands button")) {
    el.setAttribute(
      "aria-pressed",
      String(el.dataset.hand === settings.practiceHand),
    );
    el.onclick = () => {
      settings.practiceHand = el.dataset.hand;
      saveSettings();
      for (const b of document.querySelectorAll("#practiceHands button"))
        b.setAttribute("aria-pressed", String(b === el));
    };
  }
  $("loop").onclick = () => {
    stop();
    loopOn = !loopOn;
    $("loop").setAttribute("aria-pressed", String(loopOn));
    status(
      loopOn
        ? "循環 " + settings.loopStart + "–" + settings.loopEnd + " 拍"
        : "",
    );
  };
  $("loopSelection").onclick = () => {
    const end = Math.max(0, ...notes.map((n) => n.start + n.duration));
    if (end <= recordCursor) return status("請先將編輯位置移到曲尾之前");
    settings.loopStart = recordCursor;
    settings.loopEnd = end;
    $("loopStart").value = recordCursor;
    $("loopEnd").value = end;
    saveSettings();
  };
  $("triplet").onclick = () => {
    triplet = !triplet;
    recordChord = null;
    $("triplet").setAttribute("aria-pressed", String(triplet));
    recordUI();
  };
  $("emptyRecord").onclick = () => $("record").click();
  $("emptyDemo").onclick = () => $("demo").click();
  $("exportScore").onclick = () => {
    try {
      download(
        "keyano.musicxml",
        MusicTheory.musicXML(projectData()),
        "application/vnd.recordare.musicxml+xml",
      );
    } catch (e) {
      status(e.message);
    }
  };
  $("saveConfig").onclick = () =>
    download(
      "keyano-settings.json",
      JSON.stringify({ version: 1, settings }, null, 2),
      "application/json",
    );
  $("configFile").onchange = async () => {
    try {
      const file = $("configFile").files[0];
      if (!file) return;
      if (file.size > 100000) throw Error("設定檔上限 100 KB");
      const data = JSON.parse(await file.text());
      if (!data.settings || !shortcutValid(data.settings.durationShortcuts))
        throw Error("設定檔格式不符");
      const clean = cleanSettings(data.settings);
      if (!validHands(clean.leftBase, clean.rightBase, clean.keyboard))
        throw Error("上下排音域無效");
      stop();
      settings = clean;
      I18n.setLocale(settings.language);
      inputDuration = settings.durationShortcuts[0];
      for (const el of document.querySelectorAll("#practiceHands button"))
        el.setAttribute(
          "aria-pressed",
          String(el.dataset.hand === settings.practiceHand),
        );
      soundEngine && (soundEngine.settings = settings);
      saveSettings();
      for (const k of [
        "tuning",
        "volume",
        "brightness",
        "reverb",
        "attack",
        "release",
        "touch",
        "tolerance",
        "latency",
        "clickVolume",
        "scoreZoom",
        "loopStart",
        "loopEnd",
        "countInBeats",
      ])
        $(k).value = settings[k];
      soundEngine?.update();
      refreshView();
      presets();
      refreshShortcutLabels();
      populateShortcutSettings();
      populateKeyboardSettings();
      keyboard();
      render();
      status("已匯入個人設定");
    } catch (e) {
      status(e.message);
    } finally {
      $("configFile").value = "";
    }
  };
  // Escape is always an exit, including when a setting field owns focus.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const opened = document.querySelector("header details[open]");
      stop();
      for (const detail of document.querySelectorAll("header details"))
        detail.open = false;
      setPlacement(null);
      opened?.querySelector("summary").focus();
    }
    if (
      (e.metaKey || e.ctrlKey) &&
      !recording &&
      !performing &&
      e.code === "KeyZ" &&
      !e.target.matches?.("input,textarea")
    ) {
      e.preventDefault();
      $(e.shiftKey ? "redo" : "undo").click();
    }
  });
  for (const detail of document.querySelectorAll("header > details"))
    detail.addEventListener("toggle", () => {
      if (detail.open)
        for (const other of document.querySelectorAll("header > details"))
          if (other !== detail) other.open = false;
    });
  document.addEventListener("pointerdown", (e) => {
    for (const detail of document.querySelectorAll("header > details[open]"))
      if (!detail.contains(e.target)) detail.open = false;
  });
  NotationUI.mount({
    getProject: projectData,
    onStatus: status,
    onApply: (p) => {
      stop();
      snapshot();
      keySignature = p.keySignature;
      repeats = p.repeats;
      render();
      status("已更新調號與反覆");
    },
  });
  refreshView();
  populateShortcutSettings();
  refreshShortcutLabels();
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey + ".draft") || "null",
    );
    if (saved?.project) {
      const data = MusicTheory.validate(saved.project);
      restoring = true;
      notes = data.notes.map((n) => ({ ...n, id: nextId++ }));
      meter = data.meter;
      keySignature = data.keySignature;
      repeats = data.repeats;
      I18n.text($("meter"), meter.join("/"));
      $("tempo").value = data.bpm;
      recordCursor = Math.min(10000, Math.max(0, +saved.cursor || 0));
      recordUI();
      lastDraft = JSON.stringify({ ...projectData(), cursor: recordCursor });
      restoring = false;
      I18n.text($("draftState"), "已還原自動儲存");
    }
  } catch {
    try {
      localStorage.setItem(
        storageKey + ".draft-invalid",
        localStorage.getItem(storageKey + ".draft") || "",
      );
    } catch {
      draftBlocked = true;
    }
    I18n.text($("draftState"), "草稿無法還原，原始資料已保留；請開啟備份專案");
    restoring = false;
  }
  window.addEventListener("pagehide", () => {
    if (draftBlocked) return;
    try {
      localStorage.setItem(
        storageKey + ".draft",
        JSON.stringify({
          savedAt: Date.now(),
          project: projectData(),
          cursor: recordCursor,
        }),
      );
    } catch {}
  });
  $("single").onclick = () => simplify(true);
  $("hand").onclick = () => simplify(false);
  keyboard();
  render();
})();
