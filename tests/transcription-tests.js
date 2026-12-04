/* Real MP3 -> local model -> editable score, plus transaction boundaries. */
async function runTranscriptionTests() {
  if (!location.search.includes("test=1"))
    throw Error("請使用獨立的 ?test=1 測試頁");
  const A = AudioTranscription,
    $ = (id) => document.getElementById(id),
    tests = [];
  const assert = (ok, text) => {
    if (!ok) throw Error(text);
  };
  const test = async (name, f) => {
    await f();
    tests.push(name);
  };
  const near = (a, b, t = 0.08) => Math.abs(a - b) < t;
  const wait = async (f) => {
    const end = Date.now() + 30000;
    while (!f()) {
      if (Date.now() > end) throw Error("轉譜逾時");
      await new Promise((r) => setTimeout(r, 25));
    }
  };
  const fixture = new File(
    [
      await (
        await fetch(new URL("tests/fixtures/piano.mp3", location.href))
      ).arrayBuffer(),
    ],
    "piano.mp3",
    { type: "audio/mpeg" },
  );
  let buffer,
    result,
    engine = new A.Engine();
  const file = async (id, value) => {
    const d = new DataTransfer();
    d.items.add(value);
    $(id).files = d.files;
    await $(id).onchange();
  };
  try {
    await test("stereo MP3 decodes and resamples to 22050 Hz locally", async () => {
      buffer = await A.decode(fixture);
      assert(
        buffer.sampleRate === 22050 &&
          buffer.numberOfChannels === 2 &&
          near(buffer.duration, 6.5, 0.04),
        "MP3 解碼與重採樣",
      );
    });
    await test("empty, invalid, oversized, silent and invalid ranges fail safely", async () => {
      for (const f of [
        new File([], "empty.mp3"),
        new File(["not audio"], "bad.mp3"),
        { size: 50e6 + 1 },
      ]) {
        let failed = false;
        try {
          await A.decode(f);
        } catch {
          failed = true;
        }
        assert(failed, "應拒絕錯誤音檔");
      }
      for (const [b, start, len] of [
        [buffer, -1, 1],
        [buffer, 0, 301],
        [buffer, 6, 1],
        [new AudioBuffer({ length: 22050, sampleRate: 22050 }), 0, 1],
      ]) {
        let failed = false;
        try {
          A.samples(b, start, len);
        } catch {
          failed = true;
        }
        assert(failed, "應拒絕範圍或靜音");
      }
    });
    await test("real polyphonic inference recovers melody, repeated pitch and both triads", async () => {
      const progress = [];
      result = await engine.run(
        A.samples(buffer, 0, 6.5),
        { threshold: 0.6, minMs: 90 },
        (p) => progress.push(p),
      );
      const expected = [
        [0.5, 60],
        [1, 62],
        [1.5, 64],
        [2, 60],
        [2, 64],
        [2, 67],
        [3.5, 72],
        [4, 74],
        [4.5, 76],
        [5, 53],
        [5, 57],
        [5, 60],
      ];
      for (const [start, pitch] of expected)
        assert(
          result.notes.some(
            (n) => n.pitch === pitch && near(n.start, start, 0.12),
          ),
          `漏音 ${pitch} @ ${start}`,
        );
      assert(result.notes.length <= 15, "雜音過多");
      assert(progress.length >= 3 && progress.at(-1) > 0.9, "進度應持續更新");
    });
    await test("re-filtering preserves cached activations and can recover the same result", async () => {
      const loose = await engine.run(null, { threshold: 0.3, minMs: 60 });
      const strict = await engine.run(null, { threshold: 0.6, minMs: 90 });
      assert(
        loose.notes.length >= strict.notes.length &&
          JSON.stringify(strict.notes) === JSON.stringify(result.notes),
        "篩選不應破壞原始活化資料",
      );
    });
    await test("tempo suggestion, quantized chords, rests and editable export", () => {
      const bpm = A.estimateBpm(result.notes, 120);
      assert(bpm && near(bpm, 120, 3), "已知拍點應接近 120 BPM");
      const p = A.toProject(result.notes, {
        bpm: 120,
        grid: 0.25,
        trim: true,
        seconds: 6.5,
      });
      assert(
        p.notes.some((n) => n.rest && n.duration >= 1),
        "應保留空拍休止",
      );
      assert(
        [60, 64, 67].every((pitch) =>
          p.notes.some((n) => n.pitch === pitch && n.start === 3 && !n.rest),
        ),
        "和弦應對齊相同起點",
      );
      assert(MusicTheory.musicXML(p).includes("<chord"), "樂譜匯出應有和弦");
      assert(
        Midi.parse(Midi.encode(p.notes, p.bpm, p.meter).buffer).notes.length >
          10,
        "MIDI 可輸出編輯結果",
      );
    });
    await test("trim, triplet grid, duplicate quantization and same-pitch overlap", () => {
      const raw = [
        { pitch: 60, start: 0.5, duration: 1, velocity: 90 },
        { pitch: 60, start: 1, duration: 0.4, velocity: 80 },
        { pitch: 64, start: 0.52, duration: 0.4, velocity: 80 },
      ];
      const p = A.toProject(raw, {
        bpm: 120,
        grid: 1 / 3,
        trim: false,
        seconds: 2,
      });
      assert(
        p.notes[0].rest && p.notes[0].duration === 1,
        "不歸零應保留前段休止",
      );
      const ns = p.notes.filter((n) => !n.rest);
      assert(
        ns.every((n) => n.tuplet) && ns[0].duration === 1,
        "三連音與重複音裁切",
      );
      const q = A.toProject(result.notes, {
        bpm: 120,
        grid: 0,
        trim: true,
        seconds: 6.5,
      });
      assert(
        q.notes.every((n) => n.duration >= 1 / 64),
        "原時值保留最短事件限制",
      );
    });
    await test("cancellation terminates a worker and rejects its pending result", async () => {
      const e = new A.Engine(),
        data = new Float32Array(22050 * 30);
      data[0] = 0.5;
      const job = e.run(data, {});
      e.cancel();
      let aborted = false;
      try {
        await job;
      } catch (err) {
        aborted = err.name === "AbortError";
      }
      assert(aborted && !e.worker, "取消應立即釋放工作者");
    });
    await test("MP3 dialog previews without replacing the project, applies and undoes", async () => {
      await file(
        "project",
        new File(
          [
            JSON.stringify({
              bpm: 120,
              meter: [4, 4],
              notes: [{ pitch: 69, start: 0, duration: 1, velocity: 90 }],
            }),
          ],
          "prior.json",
        ),
      );
      const prior = $("staff").querySelectorAll(".note").length;
      $("audioImport").click();
      await file("audioFile", fixture);
      $("audioAnalyze").click();
      await wait(() => !$("audioAdjust").hidden && !$("audioApply").disabled);
      assert(
        $("staff").querySelectorAll(".note").length === prior,
        "預覽不應取代作品",
      );
      assert(
        $("audioPreview").querySelectorAll("rect").length >= 12 &&
          !$("audioOriginal").hidden,
        "應有預覽與原音",
      );
      $("audioBpm").value = 120;
      $("audioBpm").oninput();
      $("audioThreshold").value = 0.55;
      $("audioThreshold").oninput();
      $("audioBpm").oninput();
      assert($("audioApply").disabled, "調整辨識門檻後不可誤套用舊結果");
      $("audioThreshold").value = 0.6;
      $("audioThreshold").oninput();
      $("audioRefilter").click();
      await wait(() => !$("audioAdjust").hidden && !$("audioApply").disabled);
      $("audioApply").click();
      assert(
        !$("transcribeDialog").open &&
          $("staff").querySelectorAll(".note").length > 10,
        "套用後應可編輯樂譜",
      );
      $("undo").click();
      assert(
        $("staff").querySelectorAll(".note").length === prior,
        "套用可復原",
      );
    });
    await test("invalid file and cancelled analysis preserve score and allow retry", async () => {
      const prior = $("staff").querySelectorAll(".note").length;
      $("audioImport").click();
      await file("audioFile", new File(["bad"], "bad.mp3"));
      assert(
        $("audioMessage").textContent.includes("無法解碼") &&
          $("audioRange").disabled,
        "錯誤解碼有訊息",
      );
      await file("audioFile", fixture);
      $("audioAnalyze").click();
      $("audioCancel").click();
      await new Promise((r) => setTimeout(r, 120));
      assert(
        $("audioAdjust").hidden &&
          !$("audioAnalyze").disabled &&
          $("staff").querySelectorAll(".note").length === prior,
        "取消後應可重試且原譜不變",
      );
      $("audioAnalyze").click();
      await wait(() => !$("audioAdjust").hidden && !$("audioApply").disabled);
      $("audioStart").value = 1;
      $("audioStart").oninput();
      assert(
        $("audioAdjust").hidden && $("audioApply").disabled,
        "改範圍後不可套用舊結果",
      );
      $("audioClose").click();
    });
    return {
      passed: tests.length,
      tests,
      backend: result.backend,
      recognized: result.notes.length,
    };
  } finally {
    engine.cancel();
    if ($("transcribeDialog").open) $("audioClose").click();
  }
}
