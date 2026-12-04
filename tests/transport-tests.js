/* Start positions, count-in and isolated live staff preview through real UI handlers. */
async function runTransportTests() {
  if (!location.search.includes("test=1")) throw Error("Use isolated test app");
  const $ = (id) => document.getElementById(id),
    tests = [],
    assert = (ok, message) => {
      if (!ok) throw Error(message);
    };
  const test = async (name, body) => {
    await body();
    tests.push(name);
  };
  const wait = async (fn, ms = 5000) => {
    const end = performance.now() + ms;
    while (!fn()) {
      if (performance.now() > end) throw Error("Transport test timeout");
      await new Promise((r) => setTimeout(r, 15));
    }
  };
  const file = async (id, value) => {
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(value)], "transport.json"));
    $(id).files = dt.files;
    await $(id).onchange();
  };
  const note = (pitch, start = 0, duration = 1, extra = {}) => ({
    pitch,
    start,
    duration,
    velocity: 85,
    ...extra,
  });
  const project = (notes, extra = {}) => ({
    bpm: 240,
    meter: [4, 4],
    notes,
    ...extra,
  });
  const load = async (p) => {
    await file("project", p);
    document
      .querySelectorAll("header details")
      .forEach((d) => (d.open = false));
  };
  const cursor = (n) => {
    $("cursor").value = n;
    $("cursor").onchange();
  };
  const set = (id, value) => {
    $(id).value = value;
    $(id).onchange();
  };
  const key = (code, type = "keydown") =>
    document.body.dispatchEvent(
      new KeyboardEvent(type, {
        bubbles: true,
        cancelable: true,
        code,
        key: code,
      }),
    );
  const settings = () => JSON.parse(localStorage.getItem("keylight.test"));
  const before = localStorage.getItem("keylight.test"),
    draft = localStorage.getItem("keylight.test.draft");
  const configure = (extra) =>
    file("configFile", {
      settings: {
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
        clickVolume: 0,
        volume: 0.1,
        gradeRelease: false,
        ...extra,
      },
    });
  $("stop").click();
  if ($("loop").getAttribute("aria-pressed") === "true") $("loop").click();
  if ($("metronome").getAttribute("aria-pressed") === "true")
    $("metronome").click();
  try {
    await configure({ countInBeats: 2 });
    await test("selected start clips sustained notes without changing the saved score", () => {
      const p = project([note(60, 0, 4, { id: 1 }), note(64, 4, 1, { id: 2 })]),
        before = JSON.stringify(p),
        plan = ScoreTransport.plan(p, 2.5);
      assert(
        plan.start === 2.5 &&
          plan.notes[0].start === 2.5 &&
          plan.notes[0].duration === 1.5,
        "sustained note not clipped",
      );
      assert(
        plan.notes[0].sourceId === 1 && plan.notes[0].sourceStart === 2.5,
        "source mapping lost",
      );
      assert(JSON.stringify(p) === before, "saved notes mutated");
      assert(
        ScoreTransport.plan(p, 5).start === 0,
        "end position did not return to beginning",
      );
    });
    await test("starting within repeats and second endings follows the remaining route", () => {
      const p = project([note(60), note(62, 4), note(64, 8)], {
        repeats: [
          {
            start: 0,
            end: 8,
            times: 2,
            endings: [
              { start: 4, end: 8, passes: [1] },
              { start: 8, end: 12, passes: [2] },
            ],
          },
        ],
      });
      assert(
        ScoreTransport.plan(p, 4)
          .notes.map((n) => n.pitch)
          .join() === "62,60,64",
        "mid-repeat route",
      );
      const second = ScoreTransport.plan(p, 8);
      assert(
        second.start === 12 &&
          second.notes.length === 1 &&
          second.notes[0].pitch === 64,
        "second ending start",
      );
      const loop = ScoreTransport.plan(p, 4.5, { start: 4, end: 8 });
      assert(
        loop.start === 4.5 &&
          loop.notes.length === 1 &&
          loop.notes[0].duration === 0.5,
        "loop entry clipping",
      );
    });
    await test("play starts at the selected beat, resumes sustained notes and offers a beginning control", async () => {
      await load(project([note(60, 0, 4), note(64, 4, 2)]));
      cursor(2.5);
      const original = PianoAudio.prototype.press,
        captured = [];
      PianoAudio.prototype.press = function (f, ...args) {
        captured.push(f);
        return original.call(this, f, ...args);
      };
      try {
        $("play").click();
        assert(
          parseFloat($("position").textContent) > 2.4,
          "transport started at zero",
        );
        await wait(() => captured.length > 0);
        assert(
          Math.abs(captured[0] - 261.625565) < 0.01,
          "sustained start not sounded",
        );
        $("stop").click();
        cursor(4);
        captured.length = 0;
        $("play").click();
        await wait(() => captured.length > 0);
        assert(
          Math.abs(captured[0] - 329.627557) < 0.01,
          "earlier notes replayed",
        );
        $("stop").click();
        $("fromStart").click();
        assert(+$("cursor").value === 0, "beginning control");
      } finally {
        PianoAudio.prototype.press = original;
        $("stop").click();
      }
    });
    await test("nonzero practice starts after the chosen count and does not grade earlier notes or count-in input", async () => {
      await load(project([note(60, 0), note(64, 4)]));
      cursor(4);
      set("countInBeats", 2);
      $("perform").click();
      assert(
        $("practiceState").dataset.phase === "countin" &&
          $("practiceState").dataset.count === "2",
        "custom count missing",
      );
      assert($("countInBeats").disabled, "count changed while running");
      key("KeyZ");
      key("KeyZ", "keyup");
      await new Promise((r) => setTimeout(r, 180));
      assert(!document.querySelector(".practice-wrong"), "count-in graded");
      await wait(() => $("practiceState").dataset.phase === "playing");
      key("KeyE");
      key("KeyE", "keyup");
      await wait(() => $("practiceState").dataset.phase === "finished");
      assert(
        $("practiceSummary").textContent.includes("正確 1 / 1") &&
          !$("practiceSummary").textContent.includes("多按"),
        "wrong practice interval: " + $("practiceSummary").textContent,
      );
      assert(
        !document.querySelector('.notehead[data-start="0"]').dataset.assessment,
        "earlier note graded",
      );
      $("stop").click();
    });
    await test("zero count starts immediately; count settings validate and survive import", async () => {
      await configure({ countInBeats: 0 });
      await load(project([note(60)]));
      $("perform").click();
      assert(
        $("practiceState").dataset.phase === "playing" &&
          !$("practiceState").dataset.count,
        "zero count not immediate",
      );
      $("stop").click();
      set("countInBeats", 12);
      assert(settings().countInBeats === 12, "count not saved");
      set("countInBeats", 33);
      assert(+$("countInBeats").value === 12, "invalid count accepted");
      await configure({ countInBeats: 3 });
      assert(+$("countInBeats").value === 3, "count import stale");
    });
    await test("a loop starts at the selected point once and returns to the loop beginning next round", async () => {
      await configure({ countInBeats: 0 });
      await load(project([note(60, 0, 0.25), note(64, 1, 0.25)]));
      set("loopStart", 0);
      set("loopEnd", 2);
      cursor(1);
      $("loop").click();
      $("perform").click();
      assert(
        $("practiceSummary").textContent.includes("/ 1"),
        "first loop included earlier notes",
      );
      await wait(() => $("practiceState").dataset.phase === "finished");
      await wait(() => $("practiceState").dataset.phase === "playing");
      assert(
        $("practiceSummary").textContent.includes("/ 2"),
        "next loop did not return to beginning",
      );
      $("stop").click();
      $("loop").click();
    });
    await test("6/8 count-in uses the meter beat unit and emits exactly the chosen number of pulses", async () => {
      await configure({ countInBeats: 2 });
      await load(project([note(60, 0, 2)], { meter: [6, 8] }));
      const before = +($("metroPulse").dataset.pulses || 0),
        time = performance.now();
      $("perform").click();
      await wait(() => $("practiceState").dataset.phase === "playing");
      assert(
        performance.now() - time < 650,
        "6/8 counted quarter notes instead of eighths",
      );
      await wait(() => +($("metroPulse").dataset.pulses || 0) - before >= 2);
      assert(
        +($("metroPulse").dataset.pulses || 0) - before === 2,
        "wrong count pulse total",
      );
      $("stop").click();
    });
    await test("playback clears stopped practice errors, stems, crosses and accessible result labels", async () => {
      await configure({ countInBeats: 0 });
      await load(project([note(60, 0, 0.5)]));
      $("perform").click();
      await wait(() => !!document.querySelector(".practice-wrong"));
      $("stop").click();
      assert(
        document.querySelector(".practice-wrong"),
        "stopped assessment unexpectedly lost",
      );
      $("play").click();
      assert(
        !document.querySelector(
          ".practice-wrong,.practice-holding,[data-assessment]",
        ),
        "assessment colors retained",
      );
      assert(
        !$("practiceMarks").children.length && $("performanceStatus").hidden,
        "assessment marks retained",
      );
      assert(
        !document
          .querySelector(".notehead")
          .getAttribute("aria-label")
          .includes("錯誤"),
        "accessible result retained",
      );
      $("stop").click();
    });
    await test("live staff is opt-in and shows simultaneous manual pitches without editing the score", async () => {
      await configure({ showPitchPreview: false });
      await load(project([note(72)]));
      assert($("pitchPreview").hidden, "preview enabled by default");
      const count = document.querySelectorAll("#staff .notehead").length;
      $("pitchPreviewToggle").click();
      assert(!$("pitchPreview").hidden, "preview toggle failed");
      key("KeyZ");
      key("KeyX");
      assert(
        $("pitchPreview").querySelectorAll(".live-note").length === 2,
        "live chord missing",
      );
      assert(
        $("pitchPreview").querySelector("output").textContent.includes("C3"),
        "wrong note name",
      );
      assert(
        document.querySelectorAll("#staff .notehead").length === count,
        "preview altered score",
      );
      key("KeyZ", "keyup");
      assert(
        $("pitchPreview").querySelectorAll(".live-note").length === 1,
        "released note remained",
      );
      key("KeyX", "keyup");
      assert(
        !$("pitchPreview").querySelector(".live-note"),
        "preview not cleared",
      );
    });
    await test("live staff follows custom pitch, key signature and pedal key release, and ignores song playback", async () => {
      await configure({
        showPitchPreview: true,
        map: { 48: { pitch: 61, hz: 300 } },
      });
      await load(
        project([note(60)], { keySignature: { fifths: -3, mode: "major" } }),
      );
      key("KeyZ");
      assert(
        $("pitchPreview").querySelector(".live-note").dataset.pitch === "61" &&
          $("pitchPreview")
            .querySelector("output")
            .textContent.includes("D♭4") &&
          $("pitchPreview")
            .querySelector("output")
            .textContent.includes("300 Hz"),
        "custom preview pitch lost",
      );
      $("sustain").click();
      key("KeyZ", "keyup");
      assert(
        !$("pitchPreview").querySelector(".live-note"),
        "pedaled release still previewed",
      );
      $("sustain").click();
      $("play").click();
      await new Promise((r) => setTimeout(r, 160));
      assert(
        !$("pitchPreview").querySelector(".live-note"),
        "song playback included in manual preview",
      );
      $("stop").click();
      $("pitchPreviewToggle").click();
      assert(
        $("pitchPreview").hidden && !settings().showPitchPreview,
        "preview mode not saved",
      );
    });
    return { passed: tests.length, tests };
  } finally {
    $("stop").click();
    if ($("loop").getAttribute("aria-pressed") === "true") $("loop").click();
    await file("configFile", {
      settings: before
        ? JSON.parse(before)
        : {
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
          },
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
