/* Real WASM versus the independent JS evaluator; no npm dependencies required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
function load(wasm = true) {
  const context = vm.createContext({
    atob,
    console,
    WebAssembly: wasm ? WebAssembly : undefined,
  });
  for (const file of [
    "src/core/runtime.js",
    "src/practice.js",
    "tests/practice-tests.js",
  ])
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, {
      filename: file,
    });
  return context;
}
const context = load();
const Rust = context.PerformanceEvaluator,
  JS = context.JavaScriptPerformanceEvaluator;
assert.equal(new Rust([], 2).backend, "rust-wasm", context.KeyanoCoreError);
assert.equal(context.runPracticeTests().passed, 10);
const fallback = load(false);
assert.equal(new fallback.PerformanceEvaluator([], 2).backend, "javascript");
assert.equal(fallback.runPracticeTests().passed, 10);
function snapshot(r) {
  return JSON.stringify({
    results: [...r.results],
    active: [...r.active],
    mistakes: r.mistakes,
    version: r.version,
    summary: r.summary(),
  });
}
let comparisons = 0;
function compare(notes, options, operations) {
  const a = new Rust(notes, 2, options),
    b = new JS(notes, 2, options);
  assert.equal(a.backend, "rust-wasm");
  try {
    for (const [method, ...args] of operations) {
      a[method](...args);
      b[method](...args);
      assert.equal(
        snapshot(a),
        snapshot(b),
        JSON.stringify({ method, args, notes, options }),
      );
      comparisons++;
    }
  } finally {
    a.dispose();
  }
}
// Exact tolerance edges, nearest-chord ties, unsorted input, overlapping rests,
// short notes, duplicate physical keys, count-in and latency-driven time rewinds.
for (const gradeRelease of [true, false]) {
  const notes = [
    { id: "later", pitch: 60, start: 1, duration: 0.1 },
    { id: "earlier", pitch: 60, start: 0.5, duration: 1 },
    { id: "chord", pitch: 64, start: 1, duration: 1 },
    { id: "rest", rest: true, start: 0.5, duration: 3 },
    { id: "rest2", rest: true, start: 1, duration: 1 },
  ];
  for (const time of [
    -1, 0, 0.2, 0.3, 0.5, 0.7, 0.75, 0.8, 1, 1.3, 1.36, 2, 3.5, 5,
  ])
    compare(notes, { gradeRelease }, [
      ["advance", time],
      ["down", "a", 60, time],
      ["down", "a", 60, time],
      ["down", "b", 64, time],
      ["down", "c", 65, time],
      ["checkRests", time + 0.2],
      ["advance", time + 0.5],
      ["up", "a", time + 1],
      ["up", "b", time + 1],
      ["up", "c", time + 1],
      ["down", "d", 140, time],
      ["advance", 10],
      ["up", "d", 10],
    ]);
}
let seed = 0x4b657961;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
for (let run = 0; run < 150; run++) {
  const notes = Array.from(
    { length: 10 + Math.floor(random() * 70) },
    (_, id) => ({
      id,
      pitch: 48 + Math.floor(random() * 25),
      start: Math.floor(random() * 40) / 4,
      duration: [0, 0.0625, 0.25, 0.5, 1, 3][Math.floor(random() * 6)],
      rest: random() < 0.2,
    }),
  );
  const options = {
    gradeRelease: random() > 0.3,
    tolerance: [0.04, 0.1, 0.15, 0.4][run % 4],
  };
  const window = options.tolerance * 2;
  const operations = [];
  let beat = -2;
  for (let step = 0; step < 300; step++) {
    beat += random() * 0.1;
    const n = notes[Math.floor(random() * notes.length)];
    const t =
      step % 7 === 0
        ? n.start + [0, window, -window, 1e-14 - window][step % 4]
        : beat;
    const key = "k" + Math.floor(random() * 12),
      choice = random();
    if (choice < 0.4) operations.push(["advance", t]);
    else if (choice < 0.7)
      operations.push(["down", key, random() < 0.8 ? n.pitch : 150, t]);
    else operations.push(["up", key, t]);
  }
  operations.push(["advance", 100]);
  compare(notes, options, operations);
}
// Different engines share one WASM memory. Growth must not leave detached views.
const small = new Rust([{ id: 1, pitch: 60, start: 0, duration: 1 }], 2);
const largeNotes = Array.from({ length: 100000 }, (_, id) => ({
  id,
  pitch: 60,
  start: id,
  duration: 1,
}));
const large = new Rust(largeNotes, 2);
small.down("a", 60, 0);
small.up("a", 1);
assert.equal(small.summary().correct, 1);
large.down("a", 60, 99999);
large.up("a", 100000);
assert.equal(large.summary().correct, 1);
small.dispose();
small.dispose();
large.dispose();
const memoryBefore = context.KeyanoCore.exports.memory.buffer.byteLength;
for (let i = 0; i < 30; i++) new Rust(largeNotes, 2).dispose();
assert.ok(
  context.KeyanoCore.exports.memory.buffer.byteLength <= memoryBefore * 1.25,
  "WASM allocation was not reused after dispose",
);
console.log(
  JSON.stringify({
    passed: true,
    differentialOperations: comparisons,
    baselineTests: 20,
    maxScoreNotes: 100000,
    memoryBytes: context.KeyanoCore.exports.memory.buffer.byteLength,
  }),
);
