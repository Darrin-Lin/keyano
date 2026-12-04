/* Exercise the real UI handlers in an isolated ?test=1 page. */
async function runWorkflowTests() {
  if (!location.search.includes("test=1"))
    throw Error("流程測試必須使用 ?test=1");
  const $ = (id) => document.getElementById(id),
    tests = [],
    assert = (ok, message) => {
      if (!ok) throw Error(message);
    };
  const click = (id) => $(id).click(),
    key = (code, type = "keydown", extra = {}) =>
      document.body.dispatchEvent(
        new KeyboardEvent(type, {
          bubbles: true,
          code,
          key:
            code === "Tab"
              ? "Tab"
              : code === "Backspace"
                ? "Backspace"
                : code.replace("Key", "").toLowerCase(),
          ...extra,
        }),
      );
  const set = (id, value) => {
    $(id).value = value;
    $(id).onchange?.();
  };
  const event = (pitch, start = 0, duration = 1, extra = {}) => ({
    pitch,
    start,
    duration,
    velocity: 85,
    ...extra,
  });
  const importFile = async (id, data) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([JSON.stringify(data)], "test.json", {
        type: "application/json",
      }),
    );
    $(id).files = transfer.files;
    await $(id).onchange();
  };
  const load = (notes) =>
    importFile("project", { version: 3, bpm: 240, meter: [4, 4], notes });
  const test = async (name, body) => {
    await body();
    tests.push(name);
  };
  const modifiers = {
    0: 1,
    1: 0.5,
    2: 2,
    3: 3,
    4: 4,
    5: 0.25,
    6: 1.5,
    7: 0.75,
  };
  const config = {
    tuning: 440,
    leftBase: 48,
    rightBase: 72,
    wave: "felt",
    volume: 0.3,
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
    clickVolume: 0,
    showLabels: false,
    showRoll: true,
    showTargets: true,
    scoreZoom: 1,
    map: {},
    durationShortcuts: modifiers,
  };
  const before = localStorage.getItem("keylight.test");
  click("stop");
  await importFile("configFile", { settings: config });
  try {
    await test("88 keys and complete four-row keyboard bindings", () => {
      assert(
        document.querySelectorAll(".key").length === 88,
        "piano key count",
      );
      const labels = [...document.querySelectorAll(".key-binding")]
        .map((e) => e.textContent)
        .join(" ");
      assert(
        labels.includes("/") && labels.includes("=") && !labels.includes("+"),
        "physical end keys",
      );
      assert(
        document.querySelectorAll("input[type=checkbox]").length === 0,
        "checkbox introduced",
      );
    });
    await test("demo has correct phrase lengths and fits the current physical ranges", async () => {
      click("demo");
      const heads = [...document.querySelectorAll(".notehead")],
        playable = new Set(
          [...document.querySelectorAll(".key")]
            .filter((k) => k.querySelector(".key-binding").textContent.trim())
            .map((k) => +k.dataset.pitch),
        );
      assert(heads.length === 22, "demo needs melody and accompaniment");
      assert(
        heads.every((n) => playable.has(+n.dataset.pitch)),
        "demo contains unreachable notes",
      );
      assert(
        heads.some(
          (n) =>
            +n.dataset.start === 14 && n.dataset.baseLabel.includes("，2 拍"),
        ),
        "phrase ending should be a half note",
      );
    });
    await test("modifier durations and rests use the same mapping", async () => {
      await load([]);
      click("record");
      for (let mask = 0; mask < 8; mask++) {
        const extra = {
          ctrlKey: !!(mask & 1),
          shiftKey: !!(mask & 2),
          altKey: !!(mask & 4),
        };
        key("KeyZ", "keydown", extra);
        key("KeyZ", "keyup", extra);
        key("Tab", "keydown", extra);
        key("Tab", "keyup", extra);
      }
      const notes = [...document.querySelectorAll(".note")].map(
        (e) => e.dataset.baseLabel,
      );
      for (const duration of Object.values(modifiers))
        assert(
          notes.filter((s) => s.includes("，" + duration + " 拍")).length >= 2,
          "duration mapping " + duration,
        );
      assert(
        +$("cursor").value ===
          2 * Object.values(modifiers).reduce((a, b) => a + b, 0),
        "record cursor",
      );
      click("stop");
    });
    await test("shortcut setting rejects duplicates and updates notes and Tab together", async () => {
      await load([]);
      click("shortcutTab");
      const half = document.querySelector('.shortcut-row[data-value="0.5"]'),
        two = document.querySelector('.shortcut-row[data-value="2"]');
      half.querySelector('[data-bit="1"]').click();
      half.querySelector('[data-bit="2"]').click();
      click("applyShortcuts");
      assert(
        $("shortcutStatus").textContent.includes("重複"),
        "duplicate shortcut accepted",
      );
      two.querySelector('[data-bit="2"]').click();
      two.querySelector('[data-bit="1"]').click();
      click("applyShortcuts");
      for (const d of document.querySelectorAll("header details"))
        d.open = false;
      click("record");
      key("KeyZ", "keydown", { ctrlKey: true });
      key("KeyZ", "keyup", { ctrlKey: true });
      key("Tab", "keydown", { ctrlKey: true });
      key("Tab", "keyup", { ctrlKey: true });
      assert(+$("cursor").value === 4, "custom note/rest durations diverged");
      click("stop");
      click("resetShortcuts");
    });
    await test("same-onset chord, held deletion, undo and redo", async () => {
      await load([]);
      click("record");
      key("KeyZ");
      key("KeyC");
      key("KeyZ", "keyup");
      key("KeyC", "keyup");
      assert(
        document.querySelectorAll(".chord-stem").length === 1 &&
          +$("cursor").value === 1,
        "chord input",
      );
      key("Tab");
      key("Tab", "keyup");
      key("Backspace");
      key("Backspace", "keydown", { repeat: true });
      assert(
        !document.querySelector(".note") && +$("cursor").value === 0,
        "held deletion",
      );
      click("stop");
      click("undo");
      assert(
        document.querySelectorAll(".notehead").length === 2,
        "undo deletion",
      );
      click("redo");
      assert(!document.querySelector(".notehead"), "redo deletion");
    });
    await test("overwrite retains the portions before and after the edit interval", async () => {
      await load([event(48, 0, 4)]);
      set("cursor", 1);
      click("record");
      key("KeyX");
      key("KeyX", "keyup");
      click("stop");
      const notes = [...document.querySelectorAll(".notehead")];
      assert(notes.length === 3, "overwrite split");
      assert(
        notes.some((e) => +e.dataset.start === 0) &&
          notes.some((e) => +e.dataset.start === 1) &&
          notes.some((e) => +e.dataset.start === 2),
        "split positions",
      );
      await load([event(48, 0, 1)]);
      set("cursor", 0.01);
      click("record");
      key("KeyX");
      key("KeyX", "keyup");
      click("stop");
      assert(
        document.querySelectorAll(".notehead").length === 1,
        "unsupported tiny fragment retained",
      );
    });
    await test("triplets preserve one beat and can be undone", async () => {
      await load([]);
      click("triplet");
      document.querySelector('[data-duration=".5"]')?.click();
      document.querySelector('[data-duration="0.5"]')?.click();
      click("record");
      for (const code of ["KeyZ", "KeyX", "KeyC"]) {
        key(code);
        key(code, "keyup");
      }
      assert(Math.abs(+$("cursor").value - 1) < 1e-6, "triplet beat length");
      assert(
        document.querySelectorAll(".tuplet-number").length === 1,
        "triplet marking",
      );
      assert(
        document.querySelectorAll(".score-beam").length > 0,
        "triplet beam grouping",
      );
      click("stop");
      click("triplet");
      document.querySelector('[data-duration="1"]').click();
    });
    await test("naturals cancel previous sharps and high-note stems point down", async () => {
      await load([event(61), event(60, 1), event(84, 2)]);
      const accidentals = [...document.querySelectorAll(".accidental")].map(
        (e) => e.textContent,
      );
      assert(accidentals.join("") === "♯♮", "accidental state");
      const high = document.querySelector('[data-flags][data-start="2"]');
      assert(high.dataset.down === "true", "high stem direction");
    });
    await test("whole-measure rest uses the standard glyph in 3/4", async () => {
      await importFile("project", {
        meter: [3, 4],
        bpm: 240,
        notes: [event(60, 0, 3, { rest: true })],
      });
      assert(
        document.querySelector(".rest").dataset.restGlyph === "e4e3",
        "whole-measure rest glyph",
      );
      assert(
        !document.querySelector(".augmentation-dot"),
        "whole-measure rest dotted",
      );
    });
    await test("piano has one tab stop with arrow navigation and focused-key playing", async () => {
      await load([]);
      const first = document.querySelector('.key[tabindex="0"]');
      assert(
        document.querySelectorAll('.key[tabindex="0"]').length === 1,
        "88 tab stops",
      );
      first.focus();
      first.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          key: "ArrowRight",
          code: "ArrowRight",
        }),
      );
      const next = document.activeElement;
      assert(
        +next.dataset.pitch === +first.dataset.pitch + 1,
        "arrow navigation",
      );
      next.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          key: "Enter",
          code: "Enter",
        }),
      );
      assert(next.classList.contains("active"), "focused key silent");
      next.dispatchEvent(
        new KeyboardEvent("keyup", {
          bubbles: true,
          key: "Enter",
          code: "Enter",
        }),
      );
      assert(!next.classList.contains("active"), "focused key stuck");
      next.blur();
    });
    await test("custom pitch is applied once to recording and once to live input", async () => {
      await importFile("configFile", {
        settings: {
          ...config,
          map: { 48: { pitch: 60, hz: null }, 60: { pitch: 72, hz: null } },
        },
      });
      await load([]);
      const original = PianoAudio.prototype.press,
        captured = [];
      PianoAudio.prototype.press = function (f, ...args) {
        captured.push(f);
        return original.call(this, f, ...args);
      };
      try {
        click("record");
        key("KeyZ");
        key("KeyZ", "keyup");
        click("stop");
        assert(
          document.querySelector(".notehead").dataset.pitch === "60",
          "recorded pitch",
        );
        click("play");
        await new Promise((resolve, reject) => {
          const end = performance.now() + 2500;
          const poll = () => {
            if (captured.length >= 2) return resolve();
            if (performance.now() > end)
              return reject(
                Error(
                  "playback did not advance; iframe must be visible and audio unlocked",
                ),
              );
            setTimeout(poll, 10);
          };
          poll();
        });
        click("stop");
        assert(
          captured.length >= 2 &&
            captured.every((f) => Math.abs(f - 261.625565) < 0.01),
          "double-mapped playback: " + JSON.stringify(captured),
        );
        await importFile("configFile", {
          settings: {
            ...config,
            map: { 48: { pitch: 60, hz: 300 }, 60: { pitch: 72, hz: null } },
          },
        });
        await load([]);
        click("record");
        key("KeyZ");
        key("KeyZ", "keyup");
        click("stop");
        click("play");
        await new Promise((resolve, reject) => {
          const end = performance.now() + 2500;
          const poll = () => {
            if (captured.length >= 4) return resolve();
            if (performance.now() > end)
              return reject(Error("custom Hz playback did not advance"));
            setTimeout(poll, 10);
          };
          poll();
        });
        click("stop");
        assert(
          captured.slice(-2).every((f) => Math.abs(f - 300) < 0.001),
          "custom Hz was lost in recording",
        );
      } finally {
        PianoAudio.prototype.press = original;
        await importFile("configFile", { settings: config });
      }
    });
    await test("settings import sanitizes maps and refreshes displayed hand choice", async () => {
      await importFile("configFile", {
        settings: {
          ...config,
          practiceHand: "left",
          touch: 85.5,
          map: { 48: { pitch: 999, hz: null }, 49: { pitch: 61, hz: 300 } },
        },
      });
      const stored = JSON.parse(localStorage.getItem("keylight.test"));
      assert(stored.touch === 86, "fractional velocity not sanitized");
      assert(
        !stored.map["48"] && stored.map["49"].pitch === 61,
        "invalid map survived",
      );
      assert(
        document
          .querySelector("#practiceHands [data-hand=left]")
          .getAttribute("aria-pressed") === "true",
        "hand UI stale",
      );
      await importFile("configFile", { settings: config });
    });
    await test("MusicXML and native exports send exact data to the Rust bridge", async () => {
      await load([event(60), event(64)]);
      const old = globalThis.__TAURI__,
        exports = [];
      globalThis.__TAURI__ = {
        core: {
          invoke: async (command, args) => {
            exports.push({ command, ...args });
            return true;
          },
        },
      };
      try {
        click("exportScore");
        click("save");
        await Promise.resolve();
        assert(
          exports.length === 2 &&
            exports.every((e) => e.command === "save_export"),
          "native command not used",
        );
        const xml = new TextDecoder().decode(new Uint8Array(exports[0].data));
        assert(xml.includes("<chord/>"), "MusicXML chord absent");
        const project = JSON.parse(
          new TextDecoder().decode(new Uint8Array(exports[1].data)),
        );
        assert(project.notes.length === 2, "native project bytes");
      } finally {
        if (old === undefined) delete globalThis.__TAURI__;
        else globalThis.__TAURI__ = old;
      }
    });
    await test("eight-beat count-in, chord, rest and release assessed continuously", async () => {
      await load([
        event(48),
        event(52),
        event(60, 1, 1, { rest: true }),
        event(50, 2),
      ]);
      click("perform");
      const counts = new Set(),
        events = [
          { at: 0.03, code: "KeyZ" },
          { at: 0.05, code: "KeyC" },
          { at: 0.98, code: "KeyZ", up: true },
          { at: 0.99, code: "KeyC", up: true },
          { at: 2.03, code: "KeyX" },
          { at: 2.98, code: "KeyX", up: true },
        ];
      await new Promise((resolve, reject) => {
        const deadline = performance.now() + 7000;
        const poll = () => {
          const state = $("practiceState");
          if (state.dataset.phase === "countin")
            counts.add(+state.dataset.count);
          const beat = +state.dataset.beat;
          if (state.dataset.phase === "playing")
            for (const e of events)
              if (!e.done && beat >= e.at) {
                key(e.code, e.up ? "keyup" : "keydown");
                e.done = true;
              }
          if (state.dataset.phase === "finished") return resolve();
          if (performance.now() > deadline)
            return reject(Error("performance timeout"));
          setTimeout(poll, 10);
        };
        poll();
      });
      assert(
        counts.size === 8 && counts.has(8) && counts.has(1),
        "count-in not eight beats",
      );
      assert(
        $("practiceSummary").textContent.includes("正確 4 / 4") &&
          $("practiceSummary").textContent.includes("錯誤 0"),
        "correct performance failed: " + $("practiceSummary").textContent,
      );
      click("stop");
    });
    await test("single-hand practice ignores the other hand without false extras", async () => {
      await importFile("configFile", {
        settings: { ...config, practiceHand: "left" },
      });
      await load([
        event(48, 0, 1, { hand: "left" }),
        event(72, 0, 1, { hand: "right" }),
      ]);
      click("perform");
      let down = false,
        up = false;
      await new Promise((resolve, reject) => {
        const end = performance.now() + 7000;
        const poll = () => {
          const state = $("practiceState"),
            beat = +state.dataset.beat;
          if (state.dataset.phase === "playing" && beat >= 0.03 && !down) {
            key("KeyZ");
            key("KeyQ");
            down = true;
          }
          if (state.dataset.phase === "playing" && beat >= 0.98 && !up) {
            key("KeyZ", "keyup");
            key("KeyQ", "keyup");
            up = true;
          }
          if (state.dataset.phase === "finished") return resolve();
          if (performance.now() > end)
            return reject(Error("hand practice timeout"));
          setTimeout(poll, 10);
        };
        poll();
      });
      assert(
        $("practiceSummary").textContent.includes("正確 1 / 1") &&
          !$("practiceSummary").textContent.includes("多按"),
        "other hand counted as extra",
      );
      click("stop");
      await importFile("configFile", { settings: config });
    });
    await test("loop count-in at a nonzero start is not graded; mistakes do not stop looping", async () => {
      await load([event(50, 4, 1)]);
      set("loopStart", 4);
      set("loopEnd", 5);
      assert(
        +$("loopStart").value === 4 && +$("loopEnd").value === 5,
        "nonzero loop range not applied",
      );
      click("loop");
      click("perform");
      let first = true,
        sawPlaying = false;
      await new Promise((resolve, reject) => {
        const deadline = performance.now() + 8000;
        const poll = () => {
          const state = $("practiceState");
          if (first && state.dataset.phase === "countin") {
            key("KeyZ");
            key("KeyZ", "keyup");
            first = false;
          }
          if (state.dataset.phase === "playing") sawPlaying = true;
          if (sawPlaying && state.dataset.phase === "countin") return resolve();
          if (performance.now() > deadline)
            return reject(Error("loop did not restart"));
          setTimeout(poll, 10);
        };
        poll();
      });
      assert(
        !$("practiceSummary").textContent.includes("多按"),
        "count-in generated a false extra",
      );
      click("stop");
      click("loop");
      assert(
        document.querySelectorAll(".assessment-mark").length === 0,
        "new loop did not clear old marks",
      );
    });
    await test("autosave contains validated project and cursor, independent of user storage", async () => {
      await load([event(60)]);
      set("cursor", 0.5);
      await new Promise((r) => setTimeout(r, 450));
      const draft = JSON.parse(localStorage.getItem("keylight.test.draft"));
      assert(
        MusicTheory.validate(draft.project).notes.length === 1 &&
          draft.cursor === 0.5,
        "autosave failed",
      );
    });
    return { passed: tests.length, tests };
  } finally {
    click("stop");
    if (before)
      await importFile("configFile", { settings: JSON.parse(before) });
    else {
      await importFile("configFile", { settings: config });
      localStorage.removeItem("keylight.test");
    }
    for (const d of document.querySelectorAll("header details")) d.open = false;
  }
}
