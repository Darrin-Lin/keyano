/* Written pitch and repeat regressions, followed by real editor transactions. */
async function runNotationTests() {
  if (!location.search.includes("test=1"))
    throw Error("Use isolated test page");
  const tests = [],
    assert = (ok, message) => {
      if (!ok) throw Error(message);
    },
    test = async (name, body) => {
      await body();
      tests.push(name);
    };
  const note = (pitch, start = 0, extra = {}) => ({
    pitch,
    start,
    duration: 1,
    velocity: 85,
    ...extra,
  });
  const project = (notes, extra = {}) =>
    MusicTheory.validate({ notes, meter: [4, 4], bpm: 240, ...extra });
  const load = async (p) => {
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(p)], "notation.json"));
    document.querySelector("#project").files = dt.files;
    await document.querySelector("#project").onchange();
  };
  const $ = (id) => document.getElementById(id);
  await test("all 15 signatures preserve every MIDI pitch, including boundary enharmonics", () => {
    for (let fifths = -7; fifths <= 7; fifths++)
      for (let pitch = 0; pitch <= 127; pitch++)
        assert(
          ScoreNotation.pitchOf(ScoreNotation.spelling(pitch, fifths)) ===
            pitch,
          "pitch changed",
        );
    assert(
      ScoreNotation.writtenName(ScoreNotation.spelling(61, -5)) === "D♭4",
      "flat spelling",
    );
    assert(
      ScoreNotation.writtenName(ScoreNotation.spelling(60, 7)) === "B♯3",
      "B sharp",
    );
    assert(
      ScoreNotation.writtenName(ScoreNotation.spelling(59, -7)) === "C♭4",
      "C flat",
    );
  });
  await test("key, written flat and explicit natural survive MusicXML round trip", () => {
    const p = project(
      [
        note(61, 0, {
          written: { step: "D", alter: -1, octave: 4 },
          accidental: true,
        }),
        note(65, 1, {
          written: { step: "F", alter: 0, octave: 4 },
          accidental: true,
        }),
      ],
      { keySignature: { fifths: 2, mode: "minor" } },
    );
    const xml = MusicTheory.musicXML(p),
      out = MusicXML.parse(xml).project;
    assert(
      out.keySignature.fifths === 2 && out.keySignature.mode === "minor",
      "key dropped",
    );
    assert(
      out.notes.some(
        (n) =>
          n.written?.step === "D" && n.written.alter === -1 && n.accidental,
      ),
      "flat dropped",
    );
    assert(xml.includes("<accidental>natural</accidental>"), "natural dropped");
  });
  await test("repeat route and independent grading cover both performances", () => {
    const p = project([note(60, 0, { id: 1 }), note(64, 4, { id: 2 })], {
      repeats: [{ start: 0, end: 8, times: 2 }],
    });
    p.notes.forEach((n, i) => (n.id = i + 1));
    const plan = ScoreNotation.playback(p);
    assert(plan.duration === 16 && plan.notes.length === 4, "repeat lost");
    assert(
      ScoreNotation.scorePosition(plan, 8.5) === 0.5,
      "playhead did not jump",
    );
    const run = new PerformanceEvaluator(plan.notes, 4, {
      gradeRelease: false,
    });
    for (const n of plan.notes) {
      run.down("n" + n.id, n.pitch, n.start);
      run.up("n" + n.id, n.start + 0.1);
    }
    run.advance(17);
    assert(run.summary().correct === 4, "repeat grading merged occurrences");
  });
  await test("first and second endings play 1,2,1,3 and round trip", () => {
    const p = project([note(60, 0), note(62, 4), note(64, 8)], {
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
    const plan = ScoreNotation.playback(p);
    assert(
      plan.notes.map((n) => n.pitch).join() === "60,62,60,64",
      "ending route",
    );
    const out = MusicXML.parse(MusicTheory.musicXML(p)).project;
    assert(
      out.repeats.length === 1 && out.repeats[0].endings.length === 2,
      "ending import",
    );
    assert(
      ScoreNotation.playback(out)
        .notes.filter((n) => !n.rest)
        .map((n) => n.pitch)
        .join() === "60,62,60,64",
      "ending round trip",
    );
  });
  await test("overlapping, malformed, unaligned and excessive repeat metadata is rejected", () => {
    for (const repeats of [
      [{ start: 0, end: 3, times: 2 }],
      [{ start: 0, end: 4, times: 9 }],
      [
        { start: 0, end: 8, times: 2 },
        { start: 4, end: 12, times: 2 },
      ],
      [{ start: 0, end: 4, times: 2, endings: {} }],
    ]) {
      let failed = false;
      try {
        project([note(60)], { repeats });
      } catch {
        failed = true;
      }
      assert(failed, "invalid repeat accepted");
    }
  });
  await test("score dialog applies key and repeat together, preserving pitches; undo restores both", async () => {
    await load(project([note(60), note(64, 4)]));
    $("notationSettings").click();
    document.querySelector('#keyChoices [data-fifths="-3"]').click();
    $("repeatAdd").click();
    $("notationApply").click();
    assert($("keySignatureLabel").textContent === "E♭ 大調", "dialog key");
    assert(
      document.querySelectorAll(".key-signature").length === 6,
      "signature drawing",
    );
    assert(
      document.querySelectorAll(".repeat-dot").length === 8,
      "repeat drawing",
    );
    assert(
      document.querySelector(".notehead").dataset.pitch === "60",
      "retuned pitch",
    );
    const head = [...document.querySelectorAll(".notehead")].find(
        (n) => +n.dataset.start === 4,
      ),
      point = new DOMPoint(+head.getAttribute("cx"), 100).matrixTransform(
        $("staff").getScreenCTM(),
      );
    $("staff").dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        clientX: point.x,
        clientY: point.y,
      }),
    );
    assert(+$("cursor").value === 4, "cursor ignores engraving spacing");
    assert(
      +document.querySelector(".notehead").getAttribute("cx") -
        +document.querySelector(".repeat-dot").getAttribute("cx") >=
        24,
      "repeat dots overlap notehead",
    );

    $("undo").click();
    assert(
      $("keySignatureLabel").textContent === "C 大調" &&
        !document.querySelector(".repeat-dot"),
      "metadata undo",
    );
    $("redo").click();
    assert(document.querySelector(".repeat-dot"), "metadata redo");
  });
  await test("note editor applies sharp and natural and supports undo", async () => {
    await load(project([note(60)]));
    document
      .querySelector(".notehead")
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    [...document.querySelectorAll(".accidental-tools button")]
      .find((b) => b.textContent === "♯")
      .click();
    assert(
      document.querySelector(".notehead").dataset.pitch === "61",
      "sharp pitch",
    );
    assert(
      document.querySelector(".accidental").textContent === "♯",
      "sharp mark",
    );
    [...document.querySelectorAll(".accidental-tools button")]
      .find((b) => b.textContent === "♮")
      .click();
    assert(
      document.querySelector(".notehead").dataset.pitch === "60",
      "natural pitch",
    );
    assert(
      document.querySelector(".accidental").textContent === "♮",
      "natural mark",
    );
    $("undo").click();
    assert(
      document.querySelector(".notehead").dataset.pitch === "61",
      "accidental undo",
    );
  });
  await test("preview zoom has a distinct ID from score zoom", () =>
    assert(
      $("scorePreviewZoom") &&
        document.querySelectorAll("#scoreZoom").length === 1,
      "duplicate zoom ID",
    ));
  await test("MIDI preserves global key metadata and expands repeat timing", () => {
    const p = project([note(60), note(64, 4)], {
      keySignature: { fifths: -3, mode: "minor" },
      repeats: [{ start: 0, end: 8, times: 2 }],
    });
    const out = Midi.parse(
      Midi.encode(
        ScoreNotation.playback(p).notes,
        p.bpm,
        p.meter,
        p.keySignature,
      ).buffer,
    );
    assert(
      out.keySignature.fifths === -3 && out.keySignature.mode === "minor",
      "MIDI key lost",
    );
    assert(
      out.notes
        .filter((n) => !n.rest)
        .map((n) => n.start)
        .join() === "0,4,8,12",
      "MIDI repeat timing lost",
    );
  });
  await test("unsupported meter with repeats and nested repeats preserve notes with a warning", () => {
    const xml =
      '<score-partwise><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>5</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>5</duration></note><barline location="right"><repeat direction="backward"/></barline></measure></part></score-partwise>';
    const out = MusicXML.parse(xml);
    assert(
      out.project.notes[0].duration === 5 &&
        out.project.repeats.length === 0 &&
        out.warnings.some((w) => w.includes("反覆")),
      "unsupported repeat discarded whole score",
    );
    const p = project(
      [
        note(60, 0, { duration: 4 }),
        note(62, 4, { duration: 4 }),
        note(64, 8, { duration: 4 }),
        note(65, 12, { duration: 4 }),
      ],
      { repeats: [{ start: 0, end: 16, times: 2 }] },
    );
    const nested = MusicTheory.musicXML(p)
      .replace(
        '<measure number="2">',
        '<measure number="2"><barline location="left"><repeat direction="forward"/></barline>',
      )
      .replace(
        '</measure><measure number="4">',
        '<barline location="right"><repeat direction="backward"/></barline></measure><measure number="4">',
      );
    const r = MusicXML.parse(nested);
    assert(
      !r.project.repeats.length &&
        r.project.notes.filter((n) => !n.rest).length === 4 &&
        r.warnings.some((w) => w.includes("巢狀")),
      "nested repeat silently flattened",
    );
  });
  await test("explicit staff assignments remain distinct even at the same pitch", async () => {
    await load(
      project([note(60, 0, { hand: "left" }), note(60, 0, { hand: "right" })]),
    );
    const ys = [...document.querySelectorAll(".notehead")].map(
      (n) => +n.getAttribute("cy"),
    );
    assert(new Set(ys).size === 2, "staff assignment ignored");
    assert(
      document.querySelectorAll(".note-stem").length === 2,
      "notes on separate staves merged into a chord",
    );
  });
  const until = async (fn, ms = 9000) => {
    const end = performance.now() + ms;
    while (!fn()) {
      if (performance.now() > end) throw Error("Transport timeout");
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  await test("playback jumps back on the score and performance grades every repeat occurrence", async () => {
    if ($("loop").getAttribute("aria-pressed") === "true") $("loop").click();
    await load(
      project([note(60), note(64, 4)], {
        repeats: [{ start: 0, end: 8, times: 2 }],
      }),
    );
    $("play").click();
    await until(() => parseFloat($("position").textContent) > 7.1);
    await until(() => parseFloat($("position").textContent) < 1);
    $("stop").click();
    $("perform").click();
    await until(() => $("practiceState").dataset.phase === "finished", 12000);
    assert(
      $("practiceSummary").textContent.includes("/ 4"),
      "repeat performance not expanded",
    );
    assert(
      document.querySelectorAll(".notehead.practice-wrong").length === 2,
      "source score was not marked",
    );
    $("stop").click();
  });
  await test("small staff images are enlarged with a bounded opaque local PNG", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 170;
    const c = canvas.getContext("2d");
    c.fillStyle = "white";
    c.fillRect(0, 0, 320, 170);
    c.fillStyle = "black";
    for (const top of [25, 75, 125])
      for (let i = 0; i < 5; i++) c.fillRect(10, top + i * 3, 300, 1);
    const result = await ScoreIO.prepareImage(
      canvas,
      new File(["test"], "test.png"),
    );
    assert(
      result.scale === 4 && result.spacing === 3,
      "staff spacing not detected",
    );
    const bitmap = await createImageBitmap(result.file);
    assert(
      bitmap.width === 1280 &&
        bitmap.height === 680 &&
        result.file.type === "image/png",
      "bad image preparation",
    );
    bitmap.close();
  });
  return { passed: tests.length, tests };
}
