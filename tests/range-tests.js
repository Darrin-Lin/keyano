async function runRangeTests() {
  if (!location.search.includes("test=1"))
    throw Error("Independent test page required");
  const $ = (id) => document.getElementById(id),
    tests = [];
  const assert = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const test = async (name, fn) => {
    await fn();
    tests.push(name);
  };
  const before = localStorage.getItem("keylight.test"),
    draft = localStorage.getItem("keylight.test.draft"),
    language = I18n.locale;
  const saved = () => JSON.parse(localStorage.getItem("keylight.test"));
  const file = async (id, value) => {
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(value)], "test.json"));
    $(id).files = dt.files;
    await $(id).onchange();
  };
  const close = () => {
    document
      .querySelectorAll("header details")
      .forEach((d) => (d.open = false));
  };
  const configure = async (range = {}, extra = {}) => {
    $("stop").click();
    await file("configFile", {
      settings: {
        ...JSON.parse(before || "{}"),
        leftBase: 48,
        rightBase: 60,
        keyboard: KeyboardMapping.defaults(),
        map: {},
        durationShortcuts: {
          0: 1,
          1: 0.5,
          2: 2,
          3: 3,
          4: 4,
          5: 0.25,
          6: 1.5,
          7: 0.75,
        },
        rangeShortcuts: { ...RangeShortcuts.defaults(), ...range },
        ...extra,
      },
    });
    close();
  };
  const key = (code, extra = {}, target = document.body, type = "keydown") => {
    const event = new KeyboardEvent(type, {
      bubbles: true,
      cancelable: true,
      code,
      key: code,
      ...extra,
    });
    target.dispatchEvent(event);
    return event;
  };
  try {
    await test("range shortcuts sanitize imports and exclude browser function keys", async () => {
      $("openKeyboardSettings").click();
      document.querySelector(".range-shortcut-settings").open = true;
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert(
        document.querySelector(".settings").open &&
          document.querySelector(".range-shortcut-settings").open,
        "nested range settings collapsed",
      );
      const clean = RangeShortcuts.clean({
        target: "bad",
        step: 7,
        presets: {
          F11: { left: 48, right: 60 },
          F2: { left: 49, right: 60 },
          F8: { left: 48, right: 60 },
        },
      });
      assert(
        clean.target === "both" &&
          clean.step === 12 &&
          !clean.presets.F11 &&
          !clean.presets.F2 &&
          clean.presets.F8.left === 48,
        "unsafe config",
      );
    });
    await test("Alt arrows move either row or both by white key or octave and keep plain piano navigation", async () => {
      await configure({ target: "left", step: 1 });
      const p = document.querySelector('.key[data-pitch="60"]');
      p.focus();
      key("ArrowRight", {}, p);
      assert(
        document.activeElement.dataset.pitch === "61" &&
          saved().leftBase === 48,
        "plain navigation changed",
      );
      assert(
        key("ArrowRight", { altKey: true }, document.activeElement)
          .defaultPrevented,
        "Alt not intercepted",
      );
      assert(
        saved().leftBase === 50 &&
          saved().rightBase === 60 &&
          document.activeElement.dataset.pitch === "61" &&
          document.activeElement.tabIndex === 0,
        "lower movement/focus",
      );
      await configure({ target: "right", step: 12 });
      key("ArrowLeft", { altKey: true });
      assert(
        saved().leftBase === 48 && saved().rightBase === 48,
        "upper movement",
      );
      await configure();
      key("ArrowRight", { altKey: true });
      assert(
        saved().leftBase === 60 && saved().rightBase === 72,
        "both movement",
      );
    });
    await test("range boundaries are atomic and held auto-repeat cannot skip positions", async () => {
      await configure({}, { leftBase: 21, rightBase: 60 });
      key("ArrowLeft", { altKey: true });
      assert(
        saved().leftBase === 21 && saved().rightBase === 60,
        "partial out-of-range shift",
      );
      await configure();
      key("ArrowRight", { altKey: true, repeat: true });
      assert(saved().leftBase === 48, "repeat moved range");
    });
    await test("three independent function-key positions save, recall, clear and survive settings import", async () => {
      await configure();
      for (const code of RangeShortcuts.keys) {
        key(code, { shiftKey: true });
        key("ArrowRight", { altKey: true });
      }
      key("F2");
      assert(saved().leftBase === 48 && saved().rightBase === 60, "F2 recall");
      key("F8");
      assert(saved().leftBase === 60 && saved().rightBase === 72, "F8 recall");
      const config = saved();
      await file("configFile", { settings: config });
      close();
      key("F9");
      assert(
        saved().leftBase === 72 && saved().rightBase === 84,
        "import lost F9",
      );
      document.querySelector('[data-clear-preset="F2"]').click();
      assert(
        !saved().rangeShortcuts.presets.F2 &&
          !document.querySelector('#rangePresetQuick [data-preset="F2"]'),
        "clear failed",
      );
      assert(!key("F11").defaultPrevented, "F11 was reserved");
    });
    await test("physical note bindings take priority and conflicts recover without losing saved positions", async () => {
      const keyboard = KeyboardMapping.defaults();
      keyboard.keys.F2 = { pitch: 70, hz: null, hand: "right" };
      await configure(
        { presets: { F2: { left: 36, right: 48 } } },
        { keyboard },
      );
      assert(
        document.querySelector('#rangePresetQuick [data-preset="F2"]').disabled,
        "conflicting preset active",
      );
      key("F2");
      key("F2", {}, document.body, "keyup");
      assert(saved().leftBase === 48, "note key recalled preset");
      const config = saved();
      config.keyboard.keys = {};
      await file("configFile", { settings: config });
      close();
      key("F2");
      assert(saved().leftBase === 36, "saved position lost after conflict");
    });
    await test("typing, dialogs, composition, modifiers and disabled shortcuts are left untouched", async () => {
      await configure();
      for (const [extra, target] of [
        [{ altKey: true }, $("cursor")],
        [{ altKey: true, isComposing: true }, document.body],
        [{ altKey: true, ctrlKey: true }, document.body],
      ])
        assert(
          !key("ArrowRight", extra, target).defaultPrevented,
          "typing/system key intercepted",
        );
      await configure({ enabled: false });
      assert(
        !key("ArrowRight", { altKey: true }).defaultPrevented &&
          saved().leftBase === 48,
        "disabled key active",
      );
    });
    await test("switching while recording preserves held notes and records new keys at the new pitch", async () => {
      await configure();
      await file("project", { version: 3, bpm: 120, meter: [4, 4], notes: [] });
      close();
      $("record").click();
      key("KeyZ");
      key("ArrowRight", { altKey: true });
      assert(
        $("record").getAttribute("aria-pressed") === "true" &&
          document
            .querySelector('.key[data-pitch="48"]')
            .classList.contains("active"),
        "held note or recording stopped",
      );
      key("KeyX");
      key("KeyZ", {}, document.body, "keyup");
      key("KeyX", {}, document.body, "keyup");
      $("stop").click();
      const notes = [...document.querySelectorAll(".notehead")].map(
        (n) =>
          n.getAttribute("aria-label") ||
          n.parentElement.getAttribute("aria-label") ||
          "",
      );
      assert(notes.length === 2, "recorded notes lost");
      await new Promise((resolve) => setTimeout(resolve, 450));
      const project = JSON.parse(
        localStorage.getItem("keylight.test.draft"),
      ).project;
      assert(
        project.notes.some((n) => n.pitch === 48) &&
          project.notes.some((n) => n.pitch === 62),
        "new key did not use new pitch",
      );
    });
    await test("live practice range changes keep transport and release grading attached to the original note", async () => {
      await configure(
        {},
        { countInBeats: 0, tolerance: 400, gradeRelease: false },
      );
      await file("project", {
        version: 3,
        bpm: 30,
        meter: [4, 4],
        notes: [{ pitch: 48, start: 0, duration: 4, velocity: 85 }],
      });
      close();
      $("perform").click();
      key("KeyZ");
      key("ArrowRight", { altKey: true });
      assert(
        $("perform").getAttribute("aria-pressed") === "true" &&
          saved().leftBase === 60,
        "practice stopped or mapping locked",
      );
      key("KeyZ", {}, document.body, "keyup");
      assert(
        document.querySelectorAll(".practice-wrong").length === 0,
        "range change broke held-note grading",
      );
      $("stop").click();
    });
    await test("dynamic presets and row labels round-trip between English and Chinese", async () => {
      await configure();
      I18n.setLocale("en", { persist: false });
      key("F2", { shiftKey: true });
      assert(
        $("rangeTarget").textContent === "Both rows" &&
          document
            .querySelector('[data-save-preset="F2"]')
            .getAttribute("aria-label") === "Save range F2",
        "English dynamic label",
      );
      I18n.setLocale("zh-Hant", { persist: false });
      assert(
        document
          .querySelector('[data-save-preset="F2"]')
          .getAttribute("aria-label") === "儲存音域 F2",
        "Chinese dynamic label",
      );
    });
    return { passed: tests.length, tests };
  } finally {
    $("stop").click();
    if (before) await file("configFile", { settings: JSON.parse(before) });
    else localStorage.removeItem("keylight.test");
    if (draft) {
      await file("project", JSON.parse(draft).project);
      localStorage.setItem("keylight.test.draft", draft);
    } else localStorage.removeItem("keylight.test.draft");
    I18n.setLocale(language, { persist: false });
    close();
  }
}
