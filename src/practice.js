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
  globalThis.PerformanceEvaluator = PerformanceEvaluator;
})();
