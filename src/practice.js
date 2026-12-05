/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Deterministic keyboard assessment. All public times use quarter-note beats. */
(() => {
  "use strict";
  class PerformanceEvaluator {
    constructor(notes, beatsPerSecond, options = {}) {
      this.notes = notes.map((n) => ({ ...n }));
      this.onsetWindow =
        options.tolerance === undefined
          ? Math.min(0.35, Math.max(0.08, beatsPerSecond * 0.15))
          : beatsPerSecond * Math.min(0.4, Math.max(0.04, options.tolerance));
      this.gradeRelease = options.gradeRelease !== false;
      this.releaseWindow = Math.min(0.4, Math.max(0.1, beatsPerSecond * 0.18));
      this.results = new Map(
        this.notes.map((n) => [
          n.id,
          { status: "pending", issues: [], pressedAt: null, releasedAt: null },
        ]),
      );
      this.active = new Map();
      this.mistakes = [];
      this.version = 0;
    }
    wrong(id, reason) {
      const r = this.results.get(id);
      if (!r || r.issues.includes(reason)) return;
      r.issues.push(reason);
      r.status = "wrong";
      this.version++;
    }
    down(key, pitch, beat) {
      if (this.active.has(key)) return;
      if (beat < 0) {
        this.active.set(key, { id: null, pitch });
        return;
      }
      this.advance(beat);
      const candidates = this.notes
        .filter(
          (n) =>
            !n.rest &&
            n.pitch === pitch &&
            this.results.get(n.id).pressedAt === null &&
            Math.abs(n.start - beat) <= this.onsetWindow,
        )
        .sort((a, b) => Math.abs(a.start - beat) - Math.abs(b.start - beat));
      const n = candidates[0];
      if (n) {
        const r = this.results.get(n.id);
        r.pressedAt = beat;
        r.status = r.issues.length ? "wrong" : "holding";
        this.version++;
        this.active.set(key, { id: n.id, pitch });
      } else {
        this.active.set(key, { id: null, pitch });
        this.mistakes.push({ beat, pitch, kind: "extra" });
        this.version++;
        const nearby = this.notes.filter(
          (n) => !n.rest && Math.abs(n.start - beat) <= this.onsetWindow,
        );
        if (nearby.length) {
          const nearest = nearby.reduce((a, b) =>
            Math.abs(a.start - beat) < Math.abs(b.start - beat) ? a : b,
          );
          nearby
            .filter((n) => Math.abs(n.start - nearest.start) < 1e-6)
            .forEach((n) => this.wrong(n.id, "錯音"));
        }
      }
      this.checkRests(beat);
    }
    up(key, beat) {
      const held = this.active.get(key);
      this.active.delete(key);
      if (!held || held.id === null) return;
      const n = this.notes.find((n) => n.id === held.id),
        r = this.results.get(held.id);
      r.releasedAt = beat;
      if (
        this.gradeRelease &&
        Math.abs(beat - (n.start + n.duration)) > this.releaseWindow
      )
        this.wrong(n.id, beat < n.start + n.duration ? "過早放開" : "過晚放開");
      if (!r.issues.length) {
        r.status = "correct";
        this.version++;
      }
    }
    checkRests(beat) {
      if (beat < 0 || !this.active.size) return;
      this.notes
        .filter(
          (n) =>
            n.rest &&
            beat >= n.start + Math.min(this.onsetWindow, n.duration * 0.2) &&
            beat <
              n.start +
                n.duration -
                Math.min(this.onsetWindow, n.duration * 0.2),
        )
        .forEach((n) => this.wrong(n.id, "休止時按鍵"));
    }
    advance(beat) {
      if (beat < 0) return;
      this.checkRests(beat);
      for (const n of this.notes) {
        const r = this.results.get(n.id);
        if (n.rest) {
          if (
            beat >= n.start + n.duration &&
            !r.issues.length &&
            r.status !== "correct"
          ) {
            r.status = "correct";
            this.version++;
          }
          continue;
        }
        if (r.pressedAt === null && beat > n.start + this.onsetWindow)
          this.wrong(n.id, "漏音或拍點不符");
        if (
          !this.gradeRelease &&
          r.pressedAt !== null &&
          !r.issues.length &&
          beat >= n.start + n.duration &&
          r.status !== "correct"
        ) {
          r.status = "correct";
          this.version++;
        }
        if (
          this.gradeRelease &&
          r.pressedAt !== null &&
          r.releasedAt === null &&
          beat > n.start + n.duration + this.releaseWindow
        )
          this.wrong(n.id, "按住過久");
      }
    }
    summary() {
      const values = [...this.results.values()];
      return {
        total: values.length,
        correct: values.filter((r) => r.status === "correct").length,
        wrong: values.filter((r) => r.status === "wrong").length,
        extra: this.mistakes.length,
      };
    }
  }
  PerformanceEvaluator.prototype.backend = "javascript";
  PerformanceEvaluator.prototype.dispose = function () {};
  // Kept as a compatibility fallback and independent differential-test oracle.
  globalThis.JavaScriptPerformanceEvaluator = PerformanceEvaluator;
  const core = globalThis.KeyanoCore?.exports;
  const reasons = [
    "",
    "錯音",
    "過早放開",
    "過晚放開",
    "休止時按鍵",
    "漏音或拍點不符",
    "按住過久",
  ];
  const statuses = ["pending", "holding", "correct", "wrong"];
  const finalizer =
    typeof FinalizationRegistry === "function"
      ? new FinalizationRegistry((handle) => core.core_free(handle))
      : null;
  class RustPerformanceEvaluator {
    constructor(notes, beatsPerSecond, options = {}) {
      // Validate before crossing the ABI. Existing import validation remains in place.
      if (
        notes.length > 100000 ||
        notes.some((n) => n.id === null) ||
        new Set(notes.map((n) => n.id)).size !== notes.length ||
        !Number.isFinite(beatsPerSecond) ||
        beatsPerSecond <= 0 ||
        (options.tolerance !== undefined &&
          !Number.isFinite(options.tolerance)) ||
        notes.some(
          (n) =>
            !Number.isFinite(n.start) ||
            !Number.isFinite(n.duration) ||
            n.duration < 0 ||
            !Number.isFinite(n.start + n.duration) ||
            (!n.rest &&
              (!Number.isInteger(n.pitch) || n.pitch < 0 || n.pitch > 127)),
        )
      ) {
        return new PerformanceEvaluator(notes, beatsPerSecond, options);
      }
      this.notes = notes.map((n) => ({ ...n }));
      this.onsetWindow =
        options.tolerance === undefined
          ? Math.min(0.35, Math.max(0.08, beatsPerSecond * 0.15))
          : beatsPerSecond * Math.min(0.4, Math.max(0.04, options.tolerance));
      this.releaseWindow = Math.min(0.4, Math.max(0.1, beatsPerSecond * 0.18));
      this.gradeRelease = options.gradeRelease !== false;
      this.backend = "rust-wasm";
      this.results = new Map(
        this.notes.map((n) => [
          n.id,
          { status: "pending", issues: [], pressedAt: null, releasedAt: null },
        ]),
      );
      this.active = new Map();
      this.mistakes = [];
      this.version = 0;
      this.indices = new Map(this.notes.map((n, i) => [n.id, i]));
      this.handle = core.core_new(
        notes.length,
        this.onsetWindow,
        this.releaseWindow,
        +this.gradeRelease,
      );
      if (!this.handle)
        return new PerformanceEvaluator(notes, beatsPerSecond, options);
      try {
        const input = new Float64Array(
          core.memory.buffer,
          core.core_input(this.handle),
          notes.length * 4,
        );
        this.notes.forEach((n, i) =>
          input.set(
            [n.rest ? 0 : n.pitch, n.start, n.duration, +!!n.rest],
            i * 4,
          ),
        );
        core.core_seal(this.handle);
        finalizer?.register(this, this.handle, this);
      } catch (error) {
        core.core_free(this.handle);
        this.handle = 0;
        return new PerformanceEvaluator(notes, beatsPerSecond, options);
      }
    }
    sync() {
      this.version = core.core_version(this.handle);
      const count = core.core_changed(this.handle);
      if (!count) return;
      // Always acquire fresh views: another evaluator may have grown WASM memory.
      const changed = new Uint32Array(
        core.memory.buffer,
        core.core_changes(this.handle),
        count,
      );
      const records = new Float64Array(
        core.memory.buffer,
        core.core_results(this.handle),
        this.notes.length * 4,
      );
      for (const i of changed) {
        const r = this.results.get(this.notes[i].id),
          offset = i * 4;
        r.status = statuses[records[offset]];
        let bits = records[offset + 1];
        r.issues.length = 0;
        while (bits) {
          r.issues.push(reasons[bits & 15]);
          bits >>>= 4;
        }
        r.pressedAt = Number.isNaN(records[offset + 2])
          ? null
          : records[offset + 2];
        r.releasedAt = Number.isNaN(records[offset + 3])
          ? null
          : records[offset + 3];
      }
    }
    down(key, pitch, beat) {
      if (!this.handle || !Number.isFinite(beat) || this.active.has(key))
        return;
      if (beat < 0) {
        this.active.set(key, { id: null, pitch });
        return;
      }
      // Unmapped MIDI pitches are extra notes, just like the JS implementation.
      const index =
        core.core_down(
          this.handle,
          Number.isInteger(pitch) && pitch >= 0 && pitch < 128 ? pitch : 128,
          beat,
          this.active.size,
        ) >>> 0;
      this.active.set(key, {
        id: index === 0xffffffff ? null : this.notes[index].id,
        pitch,
      });
      if (index === 0xffffffff)
        this.mistakes.push({ beat, pitch, kind: "extra" });
      this.sync();
    }
    up(key, beat) {
      const held = this.active.get(key);
      this.active.delete(key);
      if (!this.handle || !held || held.id === null || !Number.isFinite(beat))
        return;
      core.core_up(this.handle, this.indices.get(held.id), beat);
      this.sync();
    }
    advance(beat) {
      if (!this.handle || !Number.isFinite(beat)) return;
      core.core_advance(this.handle, beat, this.active.size);
      this.sync();
    }
    checkRests(beat) {
      if (!this.handle || !Number.isFinite(beat)) return;
      core.core_rests(this.handle, beat, this.active.size);
      this.sync();
    }
    wrong(id, reason) {
      if (
        !this.handle ||
        !this.indices.has(id) ||
        !reasons.includes(reason) ||
        !reason
      )
        return;
      core.core_wrong(
        this.handle,
        this.indices.get(id),
        reasons.indexOf(reason),
      );
      this.sync();
    }
    summary() {
      return {
        total: this.results.size,
        correct: this.handle
          ? core.core_correct(this.handle)
          : [...this.results.values()].filter((r) => r.status === "correct")
              .length,
        wrong: this.handle
          ? core.core_wrong_count(this.handle)
          : [...this.results.values()].filter((r) => r.status === "wrong")
              .length,
        extra: this.mistakes.length,
      };
    }
    dispose() {
      if (!this.handle) return;
      finalizer?.unregister(this);
      core.core_free(this.handle);
      this.handle = 0;
    }
  }
  globalThis.PerformanceEvaluator = core
    ? RustPerformanceEvaluator
    : PerformanceEvaluator;
})();
