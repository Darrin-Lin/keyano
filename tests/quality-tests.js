/* Meaningful regression tests for project boundaries, musical round trips and audio. */
async function runQualityTests() {
  const tests = [],
    metrics = [];
  const assert = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const test = async (name, body) => {
    await body();
    tests.push(name);
  };
  const note = (pitch = 60, start = 0, duration = 1, extra = {}) => ({
    pitch,
    start,
    duration,
    velocity: 85,
    ...extra,
  });
  await test("reject invalid, unbounded and non-finite projects", () => {
    for (const n of [
      note(-1),
      note(60, -1),
      note(60, 0, 0),
      note(60, 9999, 2),
      note(60, NaN),
      note(60, 0, Infinity),
      note(60, 0, 1, { hz: NaN }),
    ]) {
      let rejected = false;
      try {
        MusicTheory.validate({ notes: [n] });
      } catch {
        rejected = true;
      }
      assert(rejected, "invalid event accepted");
    }
    assert(
      MusicTheory.validate({ notes: [note()], bpm: "100" }).bpm === 100,
      "valid legacy project rejected",
    );
  });
  await test("duration decomposition preserves totals and measure boundaries", () => {
    for (const meter of [2, 3, 4])
      for (const start of [0, 0.25, 1.5, 2.75, 3.5])
        for (const duration of [0.25, 0.75, 1, 1.5, 3, 4, 7.25]) {
          const parts = MusicTheory.segments(start, duration, meter);
          assert(
            Math.abs(parts.reduce((sum, n) => sum + n.duration, 0) - duration) <
              1e-6,
            "duration changed",
          );
          assert(
            parts.every(
              (n) =>
                Math.floor((n.start + 1e-6) / meter) ===
                Math.floor((n.start + n.duration - 1e-6) / meter),
            ),
            "bar crossed",
          );
        }
  });
  await test("triplets occupy exactly their intended beats", () => {
    const parts = MusicTheory.segments(0, 2 / 3, 4, true);
    assert(
      parts.length === 1 && parts[0].base === 1 && parts[0].tuplet,
      "quarter triplet incorrectly split",
    );
    assert(Math.abs(parts[0].duration * 3 - 2) < 1e-6, "triplet total");
  });
  await test("MusicXML preserves chords, tied notes, rests, voices and 6/8", () => {
    const xml = MusicTheory.musicXML({
      meter: [6, 8],
      bpm: 90,
      notes: [
        note(60, 0, 4),
        note(64, 0, 4),
        note(48, 0, 1),
        note(60, 4, 2, { rest: true }),
      ],
    });
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    assert(!doc.querySelector("parsererror"), "invalid XML");
    assert(doc.querySelectorAll("measure").length === 2, "measure count");
    assert(doc.querySelectorAll("chord").length === 2, "chord split/tie");
    assert(
      doc.querySelectorAll("tie[type=start]").length === 2 &&
        doc.querySelectorAll("tie[type=stop]").length === 2,
      "ties missing",
    );
    assert(doc.querySelector("beat-type").textContent === "8", "meter lost");
    assert(
      doc.querySelectorAll("backup").length === 2,
      "polyphonic voices lost",
    );
    assert(doc.querySelectorAll("rest").length > 0, "rests lost");
  });
  await test("MusicXML triplet time modification and integer divisions", () => {
    const doc = new DOMParser().parseFromString(
      MusicTheory.musicXML({ notes: [note(60, 0, 2 / 3, { tuplet: true })] }),
      "application/xml",
    );
    assert(
      doc.querySelector("time-modification actual-notes").textContent === "3",
      "ratio missing",
    );
    assert(
      [...doc.querySelectorAll("duration")].every((e) =>
        /^\d+$/.test(e.textContent),
      ),
      "noninteger durations",
    );
  });
  await test("MIDI round trip preserves chords, meter and trailing silence", () => {
    const out = Midi.parse(
      Midi.encode(
        [note(60, 0, 1), note(64, 0, 1), note(60, 1, 2, { rest: true })],
        90,
        [3, 4],
      ).buffer,
    );
    assert(out.meter.join("/") === "3/4", "meter lost");
    assert(out.notes.filter((n) => !n.rest).length === 2, "chord lost");
    assert(
      out.notes.some((n) => n.rest && n.start === 1 && n.duration === 2),
      "trailing silence lost",
    );
    assert(Math.abs(out.bpm - 90) < 0.001, "tempo changed");
  });
  await test("truncated MIDI fails rather than reading arbitrary memory", () => {
    const bytes = Midi.encode([note()], 100);
    let rejected = false;
    try {
      Midi.parse(bytes.buffer.slice(0, bytes.length - 2));
    } catch {
      rejected = true;
    }
    assert(rejected, "truncated file accepted");
  });
  await test("custom onset tolerance is measured in seconds", () => {
    const r = new PerformanceEvaluator([{ ...note(60), id: 1 }], 2, {
      tolerance: 0.05,
    });
    r.down("a", 60, 0.15);
    r.advance(1.5);
    assert(r.summary().wrong === 1, "50ms tolerance ignored");
  });
  await test("release grading may be disabled without losing pitch checks", () => {
    const r = new PerformanceEvaluator([{ ...note(60, 0, 2), id: 1 }], 2, {
      gradeRelease: false,
    });
    r.down("a", 60, 0);
    r.up("a", 0.1);
    assert(r.summary().correct === 1, "release still graded");
    const wrong = new PerformanceEvaluator([{ ...note(60), id: 1 }], 2, {
      gradeRelease: false,
    });
    wrong.down("a", 61, 0);
    assert(wrong.summary().wrong === 1, "pitch grading disabled");
  });
  await test("all 15 bundled piano samples decode without network", async () =>
    assert((await PianoAudio.ready) === 15, "incomplete sample bank"));
  for (const [wave, preset] of Object.entries(PianoAudio.presets))
    await test("audible, finite, bounded audio: " + wave, async () => {
      const c = new OfflineAudioContext(2, 44100 * 2, 44100),
        engine = new PianoAudio(c, {
          wave,
          volume: 0.65,
          brightness: 0.4,
          reverb: 0.18,
          attack: 1,
          release: 1,
        });
      for (const pitch of [48, 60, 64, 67, 72])
        engine.press(440 * 2 ** ((pitch - 69) / 12), 85);
      const buffer = await c.startRendering(),
        data = buffer.getChannelData(0);
      let peak = 0,
        sum = 0;
      for (const value of data) {
        assert(Number.isFinite(value), "nonfinite audio");
        peak = Math.max(peak, Math.abs(value));
        sum += value * value;
      }
      const rms = Math.sqrt(sum / data.length);
      assert(rms > 0.00001 && peak <= 1, "silent or clipped audio");
      metrics.push({
        wave,
        name: preset.name,
        peak: +peak.toFixed(5),
        rms: +rms.toFixed(5),
      });
    });
  await test("mute produces exact silence including sample and reverb paths", async () => {
    const c = new OfflineAudioContext(2, 22050, 44100),
      engine = new PianoAudio(c, {
        wave: "felt",
        volume: 0,
        brightness: 0.4,
        reverb: 0.6,
        attack: 1,
        release: 1,
      });
    engine.press(440, 127);
    const b = await c.startRendering();
    assert(
      b.getChannelData(0).every((v) => v === 0) &&
        b.getChannelData(1).every((v) => v === 0),
      "mute leaks sound",
    );
  });
  await test("scheduled audio is silent before onset and cleans up after release", async () => {
    let ended = 0;
    const c = new OfflineAudioContext(2, 44100, 44100),
      engine = new PianoAudio(c, {
        wave: "felt",
        volume: 0.65,
        brightness: 0.4,
        reverb: 0,
        attack: 1,
        release: 1,
      });
    const voice = engine.press(440, 85, () => ended++, 0.1);
    engine.scheduleRelease(voice, 0.3);
    const b = await c.startRendering(),
      data = b.getChannelData(0);
    assert(
      data.slice(0, 3500).every((v) => v === 0),
      "sound before onset",
    );
    assert(
      data.slice(5000, 10000).some((v) => Math.abs(v) > 0.001),
      "scheduled note silent",
    );
    assert(ended === 1 && engine.voices.size === 0, "voice not cleaned up");
  });
  await test("polyphony is bounded and overloaded chords stay finite", async () => {
    const c = new OfflineAudioContext(2, 22050, 44100),
      engine = new PianoAudio(c, {
        wave: "electric",
        volume: 1,
        brightness: 1,
        reverb: 0.6,
        attack: 1,
        release: 1,
      });
    for (let i = 0; i < 80; i++) engine.press(100 + i * 9, 127);
    assert(engine.voices.size === 64, "polyphony cap");
    const b = await c.startRendering();
    assert(
      b.getChannelData(0).every((v) => Number.isFinite(v) && Math.abs(v) <= 1),
      "overload output",
    );
  });
  return { passed: tests.length, tests, audio: metrics };
}
