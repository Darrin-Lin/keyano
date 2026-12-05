/* MusicXML/MXL import tests, run only in the isolated test app. */
async function runScoreImportTests() {
  if (!location.search.includes("test=1")) throw Error("請使用 ?test=1 測試頁");
  const $ = (id) => document.getElementById(id),
    tests = [],
    assert = (ok, message) => {
      if (!ok) throw Error(message);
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
  const xml = (
    body,
    attrs = "<divisions>12</divisions><time><beats>4</beats><beat-type>4</beat-type></time>",
  ) =>
    `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes>${attrs}</attributes>${body}</measure></part></score-partwise>`;
  const pitch = (step = "C", duration = 12, extra = "", octave = 4) =>
    `<note>${extra}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration></note>`;
  const file = async (name) =>
    new File(
      [
        await (
          await fetch(new URL("tests/fixtures/" + name, location.href))
        ).arrayBuffer(),
      ],
      name,
    );
  const input = async (id, value) => {
    const d = new DataTransfer();
    d.items.add(value);
    $(id).files = d.files;
    await $(id).onchange();
  };
  let project, xmlText;
  try {
    await test("MusicXML round trip preserves chords, ties, triplets and polyphonic time", () => {
      project = {
        bpm: 90,
        meter: [4, 4],
        notes: [
          note(60, 0, 5),
          note(64, 0, 1),
          note(48, 0, 2),
          note(67, 5, 1 / 3, { tuplet: true }),
        ],
      };
      xmlText = MusicTheory.musicXML(project);
      const p = MusicXML.parse(xmlText).project;
      assert(
        p.notes.some(
          (n) => n.pitch === 60 && n.start === 0 && n.duration === 5,
        ),
        "延音線合併",
      );
      assert(
        p.notes.some((n) => n.pitch === 64 && n.start === 0),
        "和弦起點",
      );
      assert(
        p.notes.some(
          (n) =>
            n.pitch === 67 && n.tuplet && Math.abs(n.duration - 1 / 3) < 1e-7,
        ),
        "三連音",
      );
      assert(
        p.notes.filter((n) => !n.rest).length === 4 && p.bpm === 90,
        "多聲部與 BPM",
      );
    });
    await test("voice rests never demand silence during another selected voice", () => {
      const p = MusicXML.parse(
        xml(
          pitch() +
            `<backup><duration>12</duration></backup><note><rest/><duration>48</duration></note>`,
        ),
      ).project;
      assert(
        !p.notes.some((n) => n.rest && n.start < 1) &&
          p.notes.some((n) => n.rest && n.start === 1 && n.duration === 3),
        "只保留整體靜音休止",
      );
    });
    await test("pickup and forward preserve the real timeline", () => {
      const text = xml(
        pitch("G", 12) +
          "<forward><duration>12</duration></forward>" +
          pitch("A", 12),
      ).replace(
        "</measure>",
        '</measure><measure number="2">' + pitch("C", 12) + "</measure>",
      );
      const p = MusicXML.parse(text).project;
      assert(
        p.notes.some((n) => n.pitch === 69 && n.start === 2) &&
          p.notes.some((n) => n.pitch === 60 && n.start === 3),
        "弱起小節不補成四拍",
      );
    });
    await test("parts, transposition, written accidentals and microtones are retained", () => {
      const s = xml(
        "<note><pitch><step>F</step><alter>0.5</alter><octave>4</octave></pitch><duration>12</duration></note>",
        "<divisions>12</divisions><transpose><chromatic>-2</chromatic></transpose>",
      );
      const r = MusicXML.parse(s, "P1");
      assert(
        r.parts[0].name === "Piano" &&
          r.project.notes[0].hz > 300 &&
          r.warnings.length,
        "移調與微分音",
      );
      let failed = false;
      try {
        MusicXML.parse(s, "missing");
      } catch {
        failed = true;
      }
      assert(failed, "不存在的聲部");
    });
    await test("repeat, changing tempo and unsupported meter are explicit warnings", () => {
      const s = xml(
        '<direction><sound tempo="100"/></direction>' +
          pitch() +
          '<direction><sound tempo="120"/></direction><barline><repeat direction="backward"/></barline>',
        "<divisions>12</divisions><time><beats>5</beats><beat-type>4</beat-type></time>",
      );
      const r = MusicXML.parse(s);
      assert(
        r.project.bpm === 100 && r.warnings.length >= 2,
        "音樂限制應明確提示",
      );
    });
    await test("invalid XML, entities, bad durations and unsupported roots are rejected", () => {
      for (const s of [
        "bad xml",
        "<score-timewise/>",
        '<!DOCTYPE x [<!ENTITY x "x">]><score-partwise/>',
        xml(pitch("C", 0)),
        xml(pitch("X", 12)),
      ]) {
        let rejected = false;
        try {
          MusicXML.parse(s);
        } catch {
          rejected = true;
        }
        assert(rejected, "拒絕錯誤 MusicXML");
      }
    });
    await test("local MXL container and plain XML both decode", async () => {
      const mxl = await ScoreIO.open(await file("score.mxl"));
      assert(MusicXML.parse(mxl.xml).project.notes.length > 4, "MXL 解壓縮");
      const plain = await ScoreIO.open(new File([xmlText], "piece.musicxml"));
      assert(MusicXML.parse(plain.xml).project.notes.length > 4, "XML 讀取");
      let failed = false;
      try {
        await ScoreIO.xml(new Uint8Array([80, 75, 0, 0]));
      } catch {
        failed = true;
      }
      assert(failed, "損壞 MXL");
    });
    await test("PDF and image previews work without pairing; invalid inputs are rejected", async () => {
      assert(
        ScoreImport.client && $("scoreConnection") && $("scoreRecognize"),
        "辨識控制",
      );
      assert(
        $("scoreFile").accept.includes(".pdf") &&
          $("scoreFile").accept.includes(".png"),
        "檔案格式",
      );
      const image = await ScoreIO.open(await file("score.png"));
      assert(
        image.kind === "image" &&
          image.pages === 1 &&
          (await image.canvas(1)).width > 100,
        "圖片預覽",
      );
      image.destroy();
      const pdf = await ScoreIO.open(await file("score.pdf"));
      assert(
        pdf.kind === "pdf" &&
          pdf.pages === 2 &&
          (await pdf.canvas(2)).height > 100,
        "PDF 頁面預覽",
      );
      pdf.destroy();
      for (const f of [
        new File(["bad"], "score.png"),
        { name: "big.png", size: 32e6 + 1 },
      ]) {
        let failed = false;
        try {
          await ScoreIO.open(f);
        } catch {
          failed = true;
        }
        assert(failed, "拒絕損壞及過大圖片");
      }
    });
    await test("MusicXML dialog preview is transactional; apply and undo work", async () => {
      await input(
        "project",
        new File(
          [JSON.stringify({ bpm: 100, meter: [4, 4], notes: [note(69)] })],
          "prior.json",
        ),
      );
      const before = $("staff").querySelectorAll(".note").length;
      $("scoreImport").click();
      await input("scoreFile", new File([xmlText], "piece.musicxml"));
      assert(
        !$("scoreResult").hidden &&
          $("staff").querySelectorAll(".note").length === before,
        "預覽不修改作品",
      );
      $("scoreApply").click();
      assert(
        !$("scoreDialog").open &&
          $("staff").querySelectorAll(".note").length > before,
        "套用至編輯器",
      );
      $("undo").click();
      assert($("staff").querySelectorAll(".note").length === before, "可復原");
    });
    await test("C8 and the seven added upper keys are in range in score import", async () => {
      const high = Array.from({ length: 8 }, (_, i) => note(102 + i, i));
      $("scoreImport").click();
      await input(
        "scoreFile",
        new File([MusicTheory.musicXML({ notes: high })], "high.musicxml"),
      );
      assert(
        $("scoreSummary").textContent.includes("1 音超出琴鍵"),
        "added upper keys incorrectly flagged out of range",
      );
      $("scoreClose").click();
    });
    await test("invalid notation cannot apply and does not replace the current score", async () => {
      const before = $("staff").querySelectorAll(".note").length;
      $("scoreImport").click();
      await input("scoreFile", new File(["<bad/>"], "invalid.xml"));
      assert(
        $("scoreApply").disabled &&
          $("scoreMessage").textContent.includes("score-partwise") &&
          $("staff").querySelectorAll(".note").length === before,
        "錯誤匯入保留作品與訊息",
      );
      $("scoreClose").click();
    });
    await test("closing an unfinished import cannot overwrite a later selection", async () => {
      const originalOpen = ScoreIO.open;
      let finish;
      ScoreIO.open = (file) =>
        file.name === "slow.musicxml"
          ? new Promise((resolve) => {
              finish = resolve;
            })
          : originalOpen(file);
      try {
        $("scoreImport").click();
        const pending = input(
          "scoreFile",
          new File([xmlText], "slow.musicxml"),
        );
        $("scoreClose").click();
        assert(!$("scoreFile").value, "關閉後可重新選取同一檔案");
        $("scoreImport").click();
        await input(
          "scoreFile",
          new File([xml(pitch("C", 12, "", 5))], "new.musicxml"),
        );
        const summary = $("scoreSummary").textContent;
        finish({ xml: xmlText, destroy() {} });
        await pending;
        assert(
          $("scoreName").textContent === "new.musicxml" &&
            $("scoreSummary").textContent === summary &&
            !$("scoreApply").disabled,
          "過期讀取不得取代新預覽",
        );
      } finally {
        ScoreIO.open = originalOpen;
        $("scoreClose").click();
      }
    });
    await test("invalid BPM blocks apply and can be corrected without losing the import", async () => {
      $("scoreImport").click();
      await input("scoreFile", new File([xmlText], "tempo.musicxml"));
      $("scoreBpm").value = 0;
      $("scoreBpm").dispatchEvent(new Event("input"));
      assert(
        $("scoreApply").disabled && !$("scoreResult").hidden,
        "BPM 錯誤仍可修正",
      );
      $("scoreBpm").value = 120;
      $("scoreBpm").dispatchEvent(new Event("input"));
      assert(!$("scoreApply").disabled, "修正 BPM 後可套用");
      $("scoreClose").click();
    });
    return { passed: tests.length, tests };
  } finally {
    if ($("scoreDialog").open) $("scoreClose").click();
  }
}
