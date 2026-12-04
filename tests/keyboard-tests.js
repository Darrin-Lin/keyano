/* Regression checks for row assignment, physical overrides, and actual UI input. */
async function runKeyboardTests() {
  if (!location.search.includes("test=1")) throw Error("使用獨立測試頁");
  const $ = (id) => document.getElementById(id),
    K = KeyboardMapping,
    tests = [];
  const assert = (value, message) => {
    if (!value) throw Error(message);
  };
  const test = async (name, fn) => {
    await fn();
    tests.push(name);
  };
  const click = (id) => $(id).click();
  const key = (code, type = "keydown", extra = {}) => {
    const e = new KeyboardEvent(type, {
      bubbles: true,
      cancelable: true,
      code,
      key: code,
      ...extra,
    });
    document.body.dispatchEvent(e);
    return e;
  };
  const file = async (id, value) => {
    const dt = new DataTransfer();
    dt.items.add(
      new File([JSON.stringify(value)], "keyboard-test.json", {
        type: "application/json",
      }),
    );
    $(id).files = dt.files;
    await $(id).onchange();
  };
  const saved = () => JSON.parse(localStorage.getItem("keylight.test"));
  const close = () => {
    for (const d of document.querySelectorAll("header details")) d.open = false;
  };
  const load = (notes) =>
    file("project", { version: 3, bpm: 240, meter: [4, 4], notes });
  const heads = () => [...document.querySelectorAll(".notehead")];
  const before = localStorage.getItem("keylight.test"),
    draft = localStorage.getItem("keylight.test.draft");
  const base = {
    leftBase: 48,
    rightBase: 60,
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
  };
  const configure = async (keyboard = K.defaults(), extra = {}) =>
    file("configFile", { settings: { ...base, keyboard, ...extra } });
  click("stop");
  try {
    await test("88 contiguous piano keys include 52 white keys and 36 black keys from A0 to C8", () => {
      const keys = [...document.querySelectorAll(".key")];
      assert(
        keys.length === 88 && keys.every((k, i) => +k.dataset.pitch === 21 + i),
        "incomplete piano range",
      );
      assert(
        document.querySelectorAll(".key.white").length === 52 &&
          document.querySelectorAll(".key.black").length === 36,
        "incorrect key colors",
      );
      assert(
        keys[0].getAttribute("aria-label").startsWith("A0") &&
          keys.at(-1).getAttribute("aria-label").startsWith("C8"),
        "range labels",
      );
      const layout = K.defaults();
      assert(
        K.validRanges(48, 89, layout) &&
          K.automatic(layout, 48, 89).some((k) => k.pitch === 108),
        "new upper range rejected",
      );
      assert(!K.validRanges(48, 91, layout), "C8 overflow accepted");
    });
    await test("C8 is reachable, playable, recordable and retains custom tuning on settings import", async () => {
      await configure();
      await load([]);
      document.querySelector('.key[tabindex="0"]').focus();
      document.activeElement.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "End",
          code: "End",
          bubbles: true,
          cancelable: true,
        }),
      );
      const top = document.activeElement;
      assert(+top.dataset.pitch === 108, "End does not reach C8");
      top.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          code: "ArrowRight",
          bubbles: true,
          cancelable: true,
        }),
      );
      assert(document.activeElement === top, "navigation exceeds C8");
      click("record");
      top.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          code: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
      assert(top.classList.contains("active"), "C8 silent");
      top.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: "Enter",
          code: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
      click("stop");
      assert(
        heads().some((n) => +n.dataset.pitch === 108),
        "C8 not recorded",
      );
      top.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          shiftKey: true,
          pointerId: 88,
        }),
      );
      $("keyPitch").value = "107";
      click("applyKey");
      const tuning = saved().map;
      assert(tuning[108]?.pitch === 107, "C8 tuning not saved");
      await configure(K.defaults(), { map: tuning });
      assert(
        saved().map[108]?.pitch === 107 &&
          document
            .querySelector('.key[data-pitch="108"]')
            .classList.contains("custom-key"),
        "C8 tuning discarded on import",
      );
      close();
    });
    await test("legacy settings migrate to the original 37 physical keys", async () => {
      await file("configFile", { settings: base });
      const list = K.bindings(saved().keyboard, 48, 60);
      assert(
        list.length === 37 && new Set(list.map((k) => k.code)).size === 37,
        "default key count",
      );
      assert(
        list.find((k) => k.code === "Slash").pitch === 64 &&
          list.find((k) => k.code === "Equal").pitch === 78,
        "end keys changed",
      );
      assert(
        $("placeLeft").getAttribute("aria-label").includes("下排") &&
          $("placeRight").getAttribute("aria-label").includes("上排"),
        "row terminology",
      );
      assert(
        !$("keyboardHelp").textContent.includes("左手"),
        "old keyboard description",
      );
    });
    await test("every row permutation keeps unique physical keys and correct piano colors", () => {
      const ids = Object.keys(K.rows),
        lanes = Object.keys(K.lanes);
      let checked = 0;
      for (const a of ids)
        for (const b of ids)
          for (const c of ids)
            for (const d of ids) {
              if (new Set([a, b, c, d]).size !== 4) continue;
              const config = K.defaults();
              lanes.forEach((lane, i) => (config.rows[lane] = [a, b, c, d][i]));
              const list = K.bindings(config, 48, 60);
              assert(
                new Set(list.map((k) => k.code)).size === list.length,
                "duplicate physical key",
              );
              assert(
                list.every((k) => K.isBlack(k.pitch) === K.lanes[k.lane].black),
                "wrong piano color",
              );
              assert(K.validRanges(48, 60, config), "valid placement rejected");
              checked++;
            }
      assert(checked === 120, "permutations missing");
    });
    await test("occupied rows swap without deleting independent note overrides", async () => {
      const config = K.defaults();
      config.keys.KeyZ = { pitch: 67, hz: 300, hand: "left" };
      await configure(config);
      click("openKeyboardSettings");
      document
        .querySelector('[data-lane="lowerWhite"][data-row="top"]')
        .click();
      const next = saved().keyboard;
      assert(
        next.rows.lowerWhite === "top" && next.rows.upperWhite === "bottom",
        "row not swapped",
      );
      assert(
        next.keys.KeyZ.pitch === 67 && next.keys.KeyZ.hz === 300,
        "custom key lost",
      );
    });
    await test("directions reverse each color independently and upper/lower starts can swap", async () => {
      await configure();
      click("lowerDirection");
      let cfg = saved(),
        list = K.bindings(cfg.keyboard, cfg.leftBase, cfg.rightBase);
      assert(
        list.find((k) => k.code === "KeyZ").pitch === 64 &&
          list.find((k) => k.code === "Slash").pitch === 48,
        "white direction",
      );
      assert(
        list.find((k) => k.code === "KeyS").pitch === 63 &&
          list.find((k) => k.code === "Semicolon").pitch === 49,
        "black direction",
      );
      assert(
        list.find((k) => k.code === "KeyQ").pitch === 60,
        "other group reversed",
      );
      click("swapRanges");
      cfg = saved();
      assert(cfg.leftBase === 60 && cfg.rightBase === 48, "range swap");
    });
    await test("F1 through F12 are playable and prevent browser defaults", async () => {
      await configure();
      click("openKeyboardSettings");
      document
        .querySelector('[data-lane="upperWhite"][data-row="function"]')
        .click();
      await load([]);
      close();
      click("record");
      for (let i = 1; i <= 12; i++) {
        assert(
          key("F" + i).defaultPrevented,
          "F" + i + " browser default not prevented",
        );
        key("F" + i, "keyup");
      }
      click("stop");
      assert(
        heads().length === 12 && +$("cursor").value === 12,
        "F keys not recorded",
      );
      assert(
        heads().every((n) => !K.isBlack(+n.dataset.pitch)),
        "F row white assignment",
      );
    });
    await test("F-row chords retain simultaneous notes and modifier durations", async () => {
      await load([]);
      close();
      click("record");
      key("F1", "keydown", { ctrlKey: true });
      key("F3", "keydown", { ctrlKey: true });
      key("F1", "keyup");
      key("F3", "keyup");
      click("stop");
      assert(
        heads().length === 2 &&
          heads().every(
            (n) =>
              +n.dataset.start === 0 && n.dataset.baseLabel.includes("0.5 拍"),
          ),
        "F chord or Ctrl duration",
      );
    });
    await test("physical overrides store exact pitch and Hz once, independently of piano tuning", async () => {
      await configure(K.defaults(), { map: { 60: { pitch: 72, hz: 500 } } });
      click("openKeyboardSettings");
      document.querySelector('#physicalKeyboard [data-code="KeyZ"]').click();
      $("physicalPitch").value = "60";
      $("physicalHz").value = "300";
      click("applyPhysical");
      assert(saved().keyboard.keys.KeyZ.hz === 300, "physical Hz not saved");
      const originalPress = PianoAudio.prototype.press,
        frequencies = [];
      PianoAudio.prototype.press = function (frequency, ...args) {
        frequencies.push(frequency);
        return originalPress.call(this, frequency, ...args);
      };
      try {
        await load([]);
        close();
        click("record");
        key("KeyZ");
        assert(
          document
            .querySelector('.key[data-pitch="60"]')
            .classList.contains("active"),
          "custom target not highlighted",
        );
        key("KeyZ", "keyup");
        click("stop");
        await new Promise((r) => setTimeout(r, 450));
        const note = JSON.parse(localStorage.getItem("keylight.test.draft"))
          .project.notes[0];
        assert(
          note.pitch === 60 && note.hz === 300 && note.hand === "left",
          "mapping applied twice or Hz lost",
        );
        assert(
          document
            .querySelector('.key[data-pitch="60"] .key-binding')
            .textContent.includes("Z"),
          "piano label not moved",
        );
        click("play");
        await new Promise((resolve, reject) => {
          const deadline = performance.now() + 2500;
          const poll = () => {
            if (frequencies.length >= 2) return resolve();
            if (performance.now() > deadline)
              return reject(Error("custom playback timeout"));
            setTimeout(poll, 10);
          };
          poll();
        });
        click("stop");
        assert(
          frequencies.every((f) => Math.abs(f - 300) < 0.001),
          "physical live/playback Hz changed: " + frequencies.join(),
        );
      } finally {
        PianoAudio.prototype.press = originalPress;
      }
    });
    await test("performance grades the custom pitch and locks mapping edits until stopped", async () => {
      const config = K.defaults();
      config.keys.KeyZ = { pitch: 67, hz: null, hand: "right" };
      await configure(config, { practiceHand: "right", tolerance: 200 });
      await load([
        { pitch: 67, start: 0, duration: 1, velocity: 85, hand: "right" },
      ]);
      close();
      click("perform");
      assert($("swapRanges").disabled, "performance allows mapping changes");
      let down = false,
        up = false;
      await new Promise((resolve, reject) => {
        const deadline = performance.now() + 6000;
        const poll = () => {
          const state = $("practiceState"),
            beat = +state.dataset.beat;
          if (state.dataset.phase === "playing" && beat >= 0.02 && !down) {
            key("KeyZ");
            down = true;
          }
          if (state.dataset.phase === "playing" && beat >= 0.97 && !up) {
            key("KeyZ", "keyup");
            up = true;
          }
          if (state.dataset.phase === "finished") return resolve();
          if (performance.now() > deadline)
            return reject(Error("custom performance timeout"));
          setTimeout(poll, 10);
        };
        poll();
      });
      assert(
        $("practiceSummary").textContent.includes("正確 1 / 1") &&
          $("practiceSummary").textContent.includes("錯誤 0"),
        "custom performance failed: " + $("practiceSummary").textContent,
      );
      click("stop");
      assert(!$("swapRanges").disabled, "configuration remains locked");
    });
    await test("any unused supported physical key can be assigned, disabled, and restored", async () => {
      await configure();
      click("openKeyboardSettings");
      document
        .querySelector('#physicalKeyboard [data-code="Backslash"]')
        .click();
      $("physicalPitch").value = "61";
      click("applyPhysical");
      assert(
        saved().keyboard.keys.Backslash.pitch === 61,
        "unassigned key failed",
      );
      click("disablePhysical");
      assert(
        saved().keyboard.keys.Backslash.disabled === true,
        "disable failed",
      );
      click("resetPhysical");
      assert(!saved().keyboard.keys.Backslash, "restore failed");
      document.querySelector('#physicalKeyboard [data-code="KeyZ"]').click();
      click("disablePhysical");
      await load([]);
      close();
      click("record");
      key("KeyZ");
      key("KeyZ", "keyup");
      click("stop");
      assert(heads().length === 0, "disabled key still records");
    });
    await test("physical pitch can be selected directly on the 88-key piano", async () => {
      await configure();
      click("openKeyboardSettings");
      document.querySelector('#physicalKeyboard [data-code="F12"]').click();
      click("pickPhysical");
      document.querySelector('.key[data-pitch="108"]').dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 40,
        }),
      );
      assert(saved().keyboard.keys.F12.pitch === 108, "piano note not picked");
      assert(
        document.querySelector(".settings").open &&
          !$("keyboardSettings").hidden,
        "editor not returned",
      );
      assert(
        !document.querySelector(".key.active"),
        "pitch picker accidentally played",
      );
    });
    await test("key capture intercepts F keys and Escape cancels without closing settings", async () => {
      click("capturePhysical");
      const e = key("F5");
      assert(
        e.defaultPrevented && $("physicalKeyName").textContent === "F5",
        "F-key capture",
      );
      click("capturePhysical");
      key("Escape");
      assert(
        $("capturePhysical").getAttribute("aria-pressed") === "false" &&
          document.querySelector(".settings").open,
        "capture cancel",
      );
    });
    await test("invalid physical settings and row duplicates are sanitized, valid edits survive reimport", async () => {
      const config = K.defaults();
      config.keys = {
        KeyZ: { pitch: 60, hz: 300, hand: "right" },
        F1: { pitch: 128, hand: "left" },
        F2: { pitch: 60, hz: NaN, hand: "left" },
        Space: { pitch: 60, hand: "left" },
      };
      config.rows.lowerWhite = "number";
      const clean = K.clean(config);
      assert(
        clean.rows.lowerWhite === "bottom" &&
          Object.keys(clean.keys).join() === "KeyZ",
        "unsafe data accepted",
      );
      await configure(clean);
      const exported = saved();
      await configure();
      await file("configFile", { settings: exported });
      assert(
        saved().keyboard.keys.KeyZ.hz === 300 &&
          saved().keyboard.keys.KeyZ.hand === "right",
        "round trip lost custom settings",
      );
      click("openKeyboardSettings");
      document.querySelector('#physicalKeyboard [data-code="KeyZ"]').click();
      $("physicalPitch").value = "";
      click("applyPhysical");
      assert(
        saved().keyboard.keys.KeyZ.pitch === 60 &&
          $("keyboardStatus").textContent.includes("0–127"),
        "empty pitch accepted",
      );
    });
    await test("row configuration refuses overflow and full reset preserves score and piano tuning", async () => {
      await configure(K.defaults(), {
        leftBase: 91,
        rightBase: 60,
        map: { 60: { pitch: 61, hz: null } },
      });
      await load([{ pitch: 60, start: 0, duration: 1, velocity: 85 }]);
      click("openKeyboardSettings");
      const before = saved().keyboard.rows.lowerWhite;
      document
        .querySelector('[data-lane="lowerWhite"][data-row="function"]')
        .click();
      assert(
        saved().keyboard.rows.lowerWhite === before &&
          $("keyboardStatus").textContent.includes("超出"),
        "overflow accepted",
      );
      click("resetKeyboard");
      assert(
        saved().leftBase === 48 &&
          saved().rightBase === 60 &&
          saved().map[60].pitch === 61 &&
          heads().length === 1,
        "reset damaged score or tuning",
      );
    });
    return { passed: tests.length, tests };
  } finally {
    click("stop");
    if (before) await file("configFile", { settings: JSON.parse(before) });
    else {
      await configure();
      localStorage.removeItem("keylight.test");
    }
    if (draft) {
      await file("project", JSON.parse(draft).project);
      localStorage.setItem("keylight.test.draft", draft);
    } else localStorage.removeItem("keylight.test.draft");
    close();
  }
}
