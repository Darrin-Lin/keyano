/* Language changes must preserve musical state, user text and live input. */
async function runI18nTests() {
  if (!location.search.includes("test=1")) throw Error("Use isolated test app");
  const $ = (id) => document.getElementById(id),
    tests = [];
  const assert = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  const test = async (name, fn) => {
    await fn();
    tests.push(name);
  };
  const file = async (id, value) => {
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(value)], "i18n.json"));
    $(id).files = dt.files;
    await $(id).onchange();
  };
  const key = (code, type = "keydown") =>
    document.body.dispatchEvent(
      new KeyboardEvent(type, {
        code,
        key: code,
        bubbles: true,
        cancelable: true,
      }),
    );
  const saved = new Map(
    ["keylight.test", "keylight.test.draft", "keylight.test.language"].map(
      (k) => [k, localStorage.getItem(k)],
    ),
  );
  const originalLocale = I18n.locale;
  $("stop").click();
  try {
    await test("the language controls switch document language, accessible labels and current button states immediately", () => {
      document.querySelector(".settings").open = true;
      $("viewTab").click();
      $("languageChoices").querySelector('[data-locale="en"]').click();
      assert(
        I18n.locale === "en" && document.documentElement.lang === "en",
        "document locale",
      );
      assert(document.title === "Keyano Piano Studio", "document title");
      assert(
        $("record").getAttribute("aria-label") === "Start step recording",
        "record label",
      );
      assert(
        $("languageChoices").getAttribute("aria-label") ===
          "Choose interface language",
        "language label",
      );
      assert(
        $("languageChoices")
          .querySelector('[data-locale="en"]')
          .getAttribute("aria-pressed") === "true",
        "language state",
      );
      assert(
        JSON.parse(localStorage.getItem("keylight.test")).language === "en",
        "settings language",
      );
      assert(
        localStorage.getItem("keylight.test.language") === "en",
        "standalone language persistence",
      );
    });
    await test("durations, key signatures, key mappings and nested messages use complete English templates", () => {
      assert(I18n.t("1 拍") === "1 beat", "singular beat");
      assert(I18n.t("1 個升號") === "1 sharp", "singular accidental");
      assert(I18n.t("3 拍") === "3 beats", "plural beats");
      assert(I18n.t("F♯ 小調") === "F♯ minor", "minor key");
      assert(
        I18n.t("匯出失敗：不支援的匯出格式") ===
          "Export failed: Unsupported export format",
        "nested native error",
      );
      assert(
        !/\p{Script=Han}/u.test(
          $("keyboard")
            .querySelector('[data-pitch="60"]')
            .getAttribute("aria-label"),
        ),
        "overlapping mapping label",
      );
      assert(
        !/\p{Script=Han}/u.test(
          $("computerKeyboard")
            .querySelector('[data-code="KeyQ"]')
            .getAttribute("aria-label"),
        ),
        "computer mapping label",
      );
      assert(
        I18n.message("已載入 {0} 個音符", 12) === "Loaded 12 notes",
        "message arguments",
      );
    });
    await test("switching languages keeps an unsaved pitch edit, its focus, custom mapping and editable score", async () => {
      document.querySelector(".settings").open = false;
      $("demo").click();
      await pause(450);
      const project = JSON.stringify(
        JSON.parse(localStorage.getItem("keylight.test.draft")).project,
      );
      $("openKeyboardSettings").click();
      $("physicalKeyboard").querySelector('[data-code="KeyZ"]').click();
      $("physicalPitch").value = "73";
      $("physicalHz").value = "300";
      $("physicalHz").focus();
      I18n.setLocale("zh-Hant");
      assert(
        $("physicalPitch").value === "73" && $("physicalHz").value === "300",
        "unsaved input lost",
      );
      assert(document.activeElement === $("physicalHz"), "input focus lost");
      assert(
        $("soundTab").getAttribute("aria-label") === "音色與調音",
        "Chinese label not restored",
      );
      I18n.setLocale("en");
      $("applyPhysical").click();
      assert($("physicalPitch").value === "73", "mapped pitch lost");
      assert(
        JSON.parse(localStorage.getItem("keylight.test")).keyboard.keys.KeyZ
          .pitch === 73,
        "custom mapping not saved",
      );
      await pause(450);
      assert(
        JSON.stringify(
          JSON.parse(localStorage.getItem("keylight.test.draft")).project,
        ) === project,
        "language changed score data",
      );
    });
    await test("step recording survives a language change and keeps chords, duration shortcuts, rests and undo", async () => {
      document.querySelector(".settings").open = false;
      await file("project", { bpm: 120, meter: [4, 4], notes: [] });
      $("record").click();
      key("KeyQ");
      key("KeyQ", "keyup");
      I18n.setLocale("zh-Hant");
      assert(
        $("record").getAttribute("aria-pressed") === "true",
        "recording interrupted",
      );
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          code: "Tab",
          key: "Tab",
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
        }),
      );
      I18n.setLocale("en");
      $("stop").click();
      await pause(450);
      const p = JSON.parse(localStorage.getItem("keylight.test.draft")).project;
      assert(
        p.notes.length === 2 &&
          !p.notes[0].rest &&
          p.notes[1].rest &&
          p.notes[1].duration === 0.5,
        "recorded content changed",
      );
      $("undo").click();
      await pause(450);
      assert(
        JSON.parse(localStorage.getItem("keylight.test.draft")).project.notes
          .length === 1,
        "undo stopped working",
      );
    });
    await test("new note and notation editors localize without recreating their controls", async () => {
      $("staff")
        .querySelector("[data-id]")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      if (!$("np")) $("add").click();
      assert($("np"), "note editor not open");
      const control = $("np");
      control.value = "62";
      I18n.setLocale("zh-Hant");
      I18n.setLocale("en");
      assert(
        $("np") === control && control.value === "62",
        "note editor rebuilt",
      );
      $("notationSettings").click();
      $("repeatAdd").click();
      assert(
        !/\p{Script=Han}/u.test($("notationDialog").textContent),
        "notation editor has untranslated text",
      );
      assert(
        !/\p{Script=Han}/u.test($("keyChoices").querySelector("button").title),
        "key signature tooltip",
      );
      $("notationClose").click();
    });
    await test("imported filenames and part names remain untouched while import controls and warnings translate", async () => {
      $("scoreImport").click();
      const xml =
        '<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>休止符</part-name></score-part><score-part id="P2"><part-name>另一聲部</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note></measure></part><part id="P2"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><type>quarter</type></note></measure></part></score-partwise>';
      const dt = new DataTransfer();
      dt.items.add(
        new File([xml], "大調.musicxml", { type: "application/xml" }),
      );
      $("scoreFile").files = dt.files;
      await $("scoreFile").onchange();
      assert(
        $("scoreName").textContent === "大調.musicxml",
        "filename translated",
      );
      const names = [...$("scoreParts").querySelectorAll("button")].map(
        (b) => b.textContent,
      );
      assert(
        names.includes("All parts") && names.includes("休止符"),
        "user part translated or generated label untranslated",
      );
      I18n.setLocale("zh-Hant");
      I18n.setLocale("en");
      assert(
        $("scoreName").textContent === "大調.musicxml" &&
          $("scoreParts").textContent.includes("休止符"),
        "user content changed on language switch",
      );
      assert(
        !/\p{Script=Han}/u.test($("scoreMessage").textContent),
        "import message untranslated",
      );
      $("scoreClose").click();
    });
    await test("settings export includes the language and settings import updates the whole interface", async () => {
      const settings = JSON.parse(localStorage.getItem("keylight.test"));
      assert(settings.language === "en", "missing language in export data");
      await file("configFile", {
        settings: { ...settings, language: "zh-Hant" },
      });
      assert(
        I18n.locale === "zh-Hant" &&
          document.documentElement.lang === "zh-Hant",
        "imported locale not applied",
      );
      await file("configFile", { settings: { ...settings, language: "en" } });
      assert(
        $("draftState").textContent && I18n.locale === "en",
        "English settings import failed",
      );
      await file("configFile", {
        settings: { ...settings, language: "invalid" },
      });
      assert(I18n.locale === "en", "invalid language accepted");
    });
    await test("language switching during practice preserves transport and score timing", async () => {
      await file("configFile", {
        settings: {
          ...JSON.parse(localStorage.getItem("keylight.test")),
          language: "en",
          countInBeats: 0,
        },
      });
      await file("project", {
        bpm: 120,
        meter: [4, 4],
        notes: [{ pitch: 60, start: 0, duration: 4, velocity: 85 }],
      });
      $("perform").click();
      assert(
        document.body.classList.contains("performing"),
        "practice did not start",
      );
      I18n.setLocale("zh-Hant");
      I18n.setLocale("en");
      assert(
        document.body.classList.contains("performing"),
        "language switch stopped practice",
      );
      assert(
        !/\p{Script=Han}/u.test($("practiceState").textContent),
        "practice state untranslated",
      );
      await pause(200);
      assert(
        [...$("staff").querySelectorAll(".note[aria-label]")].every(
          (note) => !/\p{Script=Han}/u.test(note.getAttribute("aria-label")),
        ),
        "English assessment labels contain Chinese",
      );
      I18n.setLocale("zh-Hant");
      assert(
        [...$("staff").querySelectorAll(".note[aria-label]")].every(
          (note) =>
            !/beat|Pending|Incorrect|Correct|Holding/u.test(
              note.getAttribute("aria-label"),
            ),
        ),
        "Chinese assessment labels contain English",
      );
      I18n.setLocale("en");
      $("stop").click();
    });
    await test("hover help translates its name and multi-line description, and closes when language changes", async () => {
      document.querySelectorAll("header details").forEach((detail) => {
        detail.open = false;
      });
      $("record").scrollIntoView({ block: "center" });
      await pause(50);
      $("record").dispatchEvent(
        new PointerEvent("pointerover", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
      await pause(450);
      assert(!$("controlTooltip").hidden, "tooltip did not open");
      assert(
        !/\p{Script=Han}/u.test($("controlTooltip").textContent),
        "tooltip detail untranslated",
      );
      I18n.setLocale("zh-Hant");
      assert($("controlTooltip").hidden, "tooltip kept stale language");
      I18n.setLocale("en");
    });
    return { passed: tests.length, tests };
  } finally {
    $("stop").click();
    for (const d of document.querySelectorAll("dialog[open]")) d.close();
    if (saved.get("keylight.test"))
      await file("configFile", {
        settings: JSON.parse(saved.get("keylight.test")),
      });
    if (saved.get("keylight.test.draft"))
      await file(
        "project",
        JSON.parse(saved.get("keylight.test.draft")).project,
      );
    I18n.setLocale(originalLocale, { persist: false });
    for (const [k, v] of saved) {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    }
    document
      .querySelectorAll("header details")
      .forEach((d) => (d.open = false));
  }
}
