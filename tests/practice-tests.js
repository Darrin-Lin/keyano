/* Run with runPracticeTests() in tests/practice.html. No browser timing required. */
function runPracticeTests() {
  const results = [];
  const note = (id, pitch, start = 0, duration = 1, rest = false) => ({
    id,
    pitch,
    start,
    duration,
    rest,
  });
  const assert = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const test = (name, body) => {
    body();
    results.push(name);
  };
  test("accurate pitch, onset and release", () => {
    const r = new PerformanceEvaluator([note(1, 60)], 2);
    r.down("a", 60, 0.04);
    r.up("a", 1.04);
    assert(r.summary().correct === 1, "correct note should pass");
  });
  test("chord requires every pitch on the same beat", () => {
    const r = new PerformanceEvaluator([note(1, 60), note(2, 64)], 2);
    r.down("a", 60, 0.02);
    r.down("b", 64, 0.08);
    r.up("a", 1);
    r.up("b", 1.06);
    assert(r.summary().correct === 2, "both chord notes should pass");
  });
  test("missing chord pitch is wrong without stopping the run", () => {
    const r = new PerformanceEvaluator(
      [note(1, 60), note(2, 64), note(3, 67, 2)],
      2,
    );
    r.down("a", 60, 0);
    r.advance(0.4);
    r.up("a", 1);
    r.down("b", 67, 2);
    r.up("b", 3);
    assert(r.results.get(2).status === "wrong", "missing chord pitch");
    assert(
      r.results.get(3).status === "correct",
      "following note should still pass",
    );
  });
  test("wrong pitch marks the score and records an extra note", () => {
    const r = new PerformanceEvaluator([note(1, 60)], 2);
    r.down("a", 61, 0.02);
    assert(r.results.get(1).status === "wrong", "wrong pitch");
    assert(r.summary().extra === 1, "extra note count");
  });
  test("early and late onsets fail", () => {
    for (const t of [0.5, 1.5]) {
      const r = new PerformanceEvaluator([note(1, 60, 1)], 2);
      r.down("a", 60, t);
      r.advance(2);
      assert(r.results.get(1).status === "wrong", "onset outside window");
    }
  });
  test("short and overheld durations fail", () => {
    const short = new PerformanceEvaluator([note(1, 60, 0, 2)], 2);
    short.down("a", 60, 0);
    short.up("a", 0.4);
    assert(short.results.get(1).issues.includes("過早放開"), "early release");
    const long = new PerformanceEvaluator([note(1, 60)], 2);
    long.down("a", 60, 0);
    long.advance(1.5);
    assert(long.results.get(1).issues.includes("按住過久"), "overheld note");
  });
  test("rests require silence, including keys held across the boundary", () => {
    const silent = new PerformanceEvaluator([note(1, 60, 0, 1, true)], 2);
    silent.advance(1.1);
    assert(silent.summary().correct === 1, "silent rest");
    const held = new PerformanceEvaluator([note(1, 60, 1, 1, true)], 2);
    held.down("a", 60, 0.8);
    held.advance(1.3);
    assert(held.results.get(1).status === "wrong", "held note crosses rest");
  });
  test("rest boundaries accept normal release tolerance", () => {
    const r = new PerformanceEvaluator(
      [note(1, 60), note(2, 60, 1, 1, true)],
      4,
    );
    r.down("a", 60, 0.02);
    r.advance(1.03);
    r.up("a", 1.04);
    r.advance(2);
    assert(
      r.summary().correct === 2,
      "small release jitter should not fail the following rest",
    );
  });
  test("count-in input is not graded as a correct onset", () => {
    const r = new PerformanceEvaluator([note(1, 60)], 2);
    r.down("a", 60, -1);
    assert(
      r.summary().wrong === 0 && r.summary().extra === 0,
      "no count-in penalties",
    );
    r.advance(0.5);
    assert(
      r.results.get(1).status === "wrong",
      "held count-in key is not a new onset",
    );
  });
  test("tied score segments are evaluated as one sustained event", () => {
    const r = new PerformanceEvaluator([note(1, 60, 3, 3)], 2);
    r.down("a", 60, 3);
    r.advance(4.5);
    r.up("a", 6);
    assert(r.summary().correct === 1, "sustained event across bar");
  });
  return { passed: results.length, tests: results };
}
