/* Playable computer-key view: actual pitch colors, input identity and persistence. */
async function runComputerTests() {
  if (!location.search.includes("test=1")) throw Error("Use isolated test app");
  const $ = (id) => document.getElementById(id),
    K = KeyboardMapping,
    tests = [];
  const assert = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const test = async (name, fn) => {
    await fn();
    tests.push(name);
  };
  const file = async (id, value) => {
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(value)], "computer.json"));
    $(id).files = dt.files;
    await $(id).onchange();
  };
  const shortcuts = {
    0: 1,
    1: 0.5,
    2: 2,
    3: 3,
    4: 4,
    5: 0.25,
    6: 1.5,
    7: 0.75,
  };
  const configure = (extra) =>
    file("configFile", {
      settings: {
        durationShortcuts: shortcuts,
        volume: 0.1,
        gradeRelease: false,
        ...extra,
      },
    });
  const load = (notes) => file("project", { bpm: 240, meter: [4, 4], notes });
  const key = (code, type = "keydown") =>
    document.body.dispatchEvent(
      new KeyboardEvent(type, {
        bubbles: true,
        cancelable: true,
        code,
        key: code,
      }),
    );
  const button = (code) =>
    $("computerKeyboard").querySelector(`[data-code="${code}"]`);
  const focused = (code, type = "keydown", extra = {}) =>
    button(code).dispatchEvent(
      new KeyboardEvent(type, {
        bubbles: true,
        cancelable: true,
        key: "Enter",
        code: "Enter",
        ...extra,
      }),
    );
  const wait = async (fn) => {
    const end = performance.now() + 4000;
    while (!fn()) {
      if (performance.now() > end) throw Error("Computer keyboard timeout");
      await new Promise((r) => setTimeout(r, 15));
    }
  };
  const before = localStorage.getItem("keylight.test"),
    draft = localStorage.getItem("keylight.test.draft");
  $("stop").click();
  if ($("loop").getAttribute("aria-pressed") === "true") $("loop").click();
  try {
    await configure({ keyboardView: "piano" });
    await test("view switches preserve all 88 piano keys and expose 59 physical keys including F1–F12", () => {
      $("computerView").click();
      assert(
        $("pianoKeyboardView").hidden && !$("computerKeyboardView").hidden,
        "view visibility",
      );
      assert(
        $("computerView").getAttribute("aria-pressed") === "true",
        "view state",
      );
      assert(
        $("keyboard").querySelectorAll(".key").length === 88,
        "piano range lost",
      );
      assert(
        $("computerKeyboard").querySelectorAll("button").length === 59,
        "physical count",
      );
      assert(
        $("computerKeyboard").querySelectorAll('[data-code^="F"]').length ===
          12,
        "function row",
      );
      for (const binding of K.bindings(K.defaults(), 48, 60)) {
        assert(
          button(binding.code).classList.contains(
            K.isBlack(binding.pitch) ? "black" : "white",
          ),
          "pitch color " + binding.code,
        );
      }
      assert(
        button("F1").getAttribute("aria-disabled") === "true",
        "unused function key enabled",
      );
      assert(
        JSON.parse(localStorage.getItem("keylight.test")).keyboardView ===
          "computer",
        "view not saved",
      );
    });
    await test("physical input highlights the pressed code rather than every overlapping mapping", () => {
      key("KeyQ");
      assert(
        button("KeyQ").classList.contains("active"),
        "pressed key not shown",
      );
      const same = [
        ...$("computerKeyboard").querySelectorAll('[data-pitch="60"]'),
      ].filter((b) => b.dataset.code !== "KeyQ");
      assert(
        same.length > 0 && same.every((b) => !b.classList.contains("active")),
        "overlapping unpressed keys lit",
      );
      key("KeyQ", "keyup");
      assert(!button("KeyQ").classList.contains("active"), "release not shown");
    });
    await test("arrow navigation and focused Enter play, release and retain the white key color", () => {
      const z = button("KeyZ");
      z.focus();
      z.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        }),
      );
      assert(document.activeElement === button("KeyX"), "roving focus");
      focused("KeyX");
      assert(
        button("KeyX").getAttribute("aria-pressed") === "true",
        "focused input",
      );
      assert(
        getComputedStyle(button("KeyX")).backgroundColor ===
          "rgb(255, 255, 255)",
        "white key lost its color when held",
      );
      focused("KeyX", "keyup");
      assert(!button("KeyX").classList.contains("active"), "focused release");
    });
    await test("custom direct keys preserve pitch, independent Hz, hand and modifier duration during recording", async () => {
      const layout = K.defaults();
      layout.keys.F1 = { pitch: 60, hz: 300, hand: "right" };
      await configure({
        keyboardView: "computer",
        keyboard: layout,
        map: { 60: { pitch: 61, hz: 500 } },
      });
      assert(
        button("F1").classList.contains("white") &&
          button("KeyQ").classList.contains("black"),
        "direct and automatic colors confused",
      );
      await load([]);
      $("record").click();
      const original = PianoAudio.prototype.press,
        captured = [];
      PianoAudio.prototype.press = function (f, ...args) {
        captured.push(f);
        return original.call(this, f, ...args);
      };
      try {
        focused("F1", "keydown", { ctrlKey: true });
        focused("F1", "keyup");
      } finally {
        PianoAudio.prototype.press = original;
        $("stop").click();
      }
      assert(captured[0] === 300, "direct frequency remapped");
      await new Promise((r) => setTimeout(r, 400));
      const note = JSON.parse(localStorage.getItem("keylight.test.draft"))
        .project.notes[0];
      assert(
        note.pitch === 60 &&
          note.hz === 300 &&
          note.hand === "right" &&
          note.duration === 0.5,
        "recorded binding semantics",
      );
    });
    await test("automatic remapping changes the view and sound once, including note names", async () => {
      await configure({
        keyboardView: "computer",
        map: { 48: { pitch: 61, hz: 320 } },
      });
      assert(
        button("KeyZ").dataset.pitch === "61" &&
          button("KeyZ").classList.contains("black"),
        "mapped pitch color",
      );
      assert(
        button("KeyZ").querySelector("small").textContent === "C♯4",
        "mapped name",
      );
      assert(
        button("KeyZ").getAttribute("aria-label").includes("320 Hz"),
        "frequency help",
      );
      await load([]);
      $("record").click();
      focused("KeyZ");
      focused("KeyZ", "keyup");
      $("stop").click();
      await new Promise((r) => setTimeout(r, 400));
      const note = JSON.parse(localStorage.getItem("keylight.test.draft"))
        .project.notes[0];
      assert(
        note.pitch === 61 && note.hz === 320,
        "automatic note remapped twice",
      );
    });
    await test("row reassignment, reversal and disabled keys update the displayed mapping", async () => {
      let layout = K.chooseRow(K.defaults(), "upperWhite", "function");
      layout.reverse.left = true;
      layout.keys.KeyZ = { disabled: true };
      await configure({ keyboardView: "computer", keyboard: layout });
      assert(button("F1").dataset.pitch === "60", "function mapping not shown");
      assert(
        button("KeyZ").getAttribute("aria-disabled") === "true",
        "disabled key still playable",
      );
      for (const b of K.bindings(layout, 48, 60))
        assert(
          +button(b.code).dataset.pitch === b.pitch,
          "reversed pitch " + b.code,
        );
    });
    await test("song playback lights mapped keys and target notes without manual input", async () => {
      await configure({ keyboardView: "computer", showTargets: true });
      await load([{ pitch: 60, start: 0, duration: 2, velocity: 85 }]);
      $("play").click();
      await wait(() => button("KeyQ").classList.contains("active"));
      assert(
        button("KeyQ").classList.contains("target"),
        "song target missing",
      );
      $("stop").click();
      assert(
        !button("KeyQ").classList.contains("active"),
        "stopped song retained",
      );
    });
    await test("screen keys preserve upper and lower group identity during single-hand performance", async () => {
      await configure({
        keyboardView: "computer",
        practiceHand: "right",
        countInBeats: 0,
      });
      await load([
        { pitch: 60, start: 0, duration: 0.5, velocity: 85, hand: "right" },
      ]);
      $("perform").click();
      focused("Comma");
      focused("Comma", "keyup");
      focused("KeyQ");
      focused("KeyQ", "keyup");
      await wait(() => $("practiceState").dataset.phase === "finished");
      assert(
        $("practiceSummary").textContent.includes("正確 1 / 1") &&
          !$("practiceSummary").textContent.includes("多按"),
        "screen input lost its group",
      );
      $("stop").click();
    });
    await test("switching views releases screen-held notes; pitch picking returns to the piano; invalid view is sanitized", async () => {
      await configure({ keyboardView: "computer" });
      focused("KeyZ");
      $("pianoView").click();
      assert(
        !button("KeyZ").classList.contains("active") &&
          $("computerKeyboardView").hidden,
        "view switch held note",
      );
      $("computerView").click();
      $("placeLeft").click();
      assert(!$("pianoKeyboardView").hidden, "placement hid piano");
      $("cancelPlacement").click();
      await configure({ keyboardView: "invalid" });
      assert(!$("pianoKeyboardView").hidden, "invalid view accepted");
    });
    return { passed: tests.length, tests };
  } finally {
    $("stop").click();
    await file("configFile", {
      settings: before ? JSON.parse(before) : { durationShortcuts: shortcuts },
    });
    if (!before) localStorage.removeItem("keylight.test");
    if (draft) {
      await file("project", JSON.parse(draft).project);
      localStorage.setItem("keylight.test.draft", draft);
    } else localStorage.removeItem("keylight.test.draft");
    document
      .querySelectorAll("header details")
      .forEach((d) => (d.open = false));
  }
}
