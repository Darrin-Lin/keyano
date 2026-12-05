/* Actual WASM adapter vs original JS; reports workload and median, no speed gate. */
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const root = path.resolve(__dirname, "..");
const context = globalThis;
for (const file of ["src/core/runtime.js", "src/practice.js"])
  vm.runInThisContext(fs.readFileSync(path.join(root, file), "utf8"));
if (!context.KeyanoCore) throw Error(context.KeyanoCoreError);
const median = (a) => a.sort((a, b) => a - b)[a.length >> 1];
const result = [];
for (const size of [100, 20000]) {
  const notes = Array.from({ length: size }, (_, id) => ({
    id,
    pitch: 48 + (id % 24),
    start: Math.floor(id / 4) * 0.25,
    duration: 0.25,
    rest: id % 17 === 0,
  }));
  const operations = [];
  // 50 seconds at 120 BPM: 40 timer ticks/sec plus four-note chord input.
  for (let tick = 0; tick < 2000; tick++) {
    const beat = tick / 20;
    operations.push(["advance", beat]);
    if (tick % 5 === 0) {
      for (let k = 0; k < 4; k++) {
        operations.push(["up", "k" + k, beat]);
        operations.push([
          "down",
          "k" + k,
          48 + (((tick / 5) * 4 + k) % 24),
          beat,
        ]);
      }
    }
  }
  const timings = {};
  for (const [name, Evaluator] of [
    ["javascript", context.JavaScriptPerformanceEvaluator],
    ["rustWasm", context.PerformanceEvaluator],
  ]) {
    const setup = [],
      scoring = [];
    for (let repeat = 0; repeat < 8; repeat++) {
      const start = performance.now(),
        r = new Evaluator(notes, 2),
        ready = performance.now();
      for (const [method, ...args] of operations) r[method](...args);
      const done = performance.now();
      r.summary();
      r.dispose();
      if (repeat) {
        setup.push(ready - start);
        scoring.push(done - ready);
      }
    }
    timings[name] = {
      setupMs: +median(setup).toFixed(3),
      scoringMs: +median(scoring).toFixed(3),
    };
  }
  result.push({
    notes: size,
    operations: operations.length,
    ...timings,
    scoringSpeedup: +(
      timings.javascript.scoringMs / timings.rustWasm.scoringMs
    ).toFixed(2),
  });
}
console.log(
  JSON.stringify(
    {
      environment: `${process.version} ${process.platform}/${process.arch}`,
      wasmBytes: context.KeyanoCore.bytes,
      result,
    },
    null,
    2,
  ),
);
