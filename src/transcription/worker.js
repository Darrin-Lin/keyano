/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Keylight inference adapter. Model and note decoder: Copyright 2022 Spotify AB,
 * Apache-2.0. Window geometry follows Basic Pitch's official inference.ts.
 * Each window is disposed immediately; cancelling terminates this worker. */
import * as tf from "@tensorflow/tfjs";
import { loadGraphModel } from "@tensorflow/tfjs-converter";
import "@tensorflow/tfjs-backend-cpu";
import { setWasmPaths, setThreadsCount } from "@tensorflow/tfjs-backend-wasm";
import {
  noteFramesToTime,
  outputToNotesPoly,
} from "@spotify/basic-pitch/esm/toMidi";

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const progress = (value, stage) =>
  postMessage({ type: "progress", value, stage });
let model, frames, onsets, seconds;
async function initialize() {
  const urls = [];
  try {
    const url = (data) => {
      const u = URL.createObjectURL(
        new Blob([bytes(data)], { type: "application/wasm" }),
      );
      urls.push(u);
      return u;
    };
    setThreadsCount(1);
    tf.env().set("WASM_HAS_MULTITHREAD_SUPPORT", false);
    setWasmPaths({
      "tfjs-backend-wasm.wasm": url(KEYLIGHT_WASM),
      "tfjs-backend-wasm-simd.wasm": url(KEYLIGHT_SIMD),
      "tfjs-backend-wasm-threaded-simd.wasm": "",
    });
    if (!(await tf.setBackend("wasm"))) throw Error("WASM unavailable");
  } catch {
    await tf.setBackend("cpu");
  } finally {
    urls.forEach((u) => URL.revokeObjectURL(u));
  }
  await tf.ready();
  model = await loadGraphModel({
    load: async () => ({
      modelTopology: KEYLIGHT_MODEL.modelTopology,
      weightSpecs: KEYLIGHT_MODEL.weightsManifest.flatMap((g) => g.weights),
      weightData: bytes(KEYLIGHT_WEIGHTS).buffer,
      signature: KEYLIGHT_MODEL.signature,
    }),
  });
}
async function infer(samples) {
  progress(0, "model");
  if (!model) await initialize();
  frames = [];
  onsets = [];
  seconds = samples.length / 22050;
  const windowSize = 43844,
    hop = 36164,
    pad = 3840;
  const windows = Math.ceil((samples.length + pad) / hop);
  const totalFrames = Math.floor((samples.length * 86) / 22050);
  for (let i = 0; i < windows && frames.length < totalFrames; i++) {
    const audio = new Float32Array(windowSize);
    const start = i * hop - pad;
    audio.set(
      samples.subarray(
        Math.max(0, start),
        Math.min(samples.length, start + windowSize),
      ),
      Math.max(0, -start),
    );
    const tensors = tf.tidy(() => {
      const input = tf.tensor(audio, [1, windowSize, 1]);
      const output = model.execute(input, ["Identity_1", "Identity_2"]);
      const length = Math.min(142, totalFrames - frames.length);
      return output.map((t) =>
        t.slice([0, 15, 0], [1, length, 88]).reshape([length, 88]),
      );
    });
    try {
      const [f, o] = await Promise.all(tensors.map((t) => t.array()));
      // Avoid spread argument limits on long recordings.
      for (const row of f) frames.push(row);
      for (const row of o) onsets.push(row);
    } finally {
      tensors.forEach((t) => t.dispose());
    }
    progress((i + 1) / windows, "infer");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  progress(1, "infer");
}
function decode(options) {
  const sensitivity = Math.max(
    0.15,
    Math.min(0.8, Number(options.threshold) || 0.6),
  );
  const minFrames = Math.max(
    3,
    Math.round(((options.minMs || 90) * 22050) / 256000),
  );
  if (!frames?.length) throw Error("尚未分析音訊");
  // Official decoder mutates its inputs. Keep activations for instant re-filtering.
  const raw = noteFramesToTime(
    outputToNotesPoly(
      frames.map((r) => r.slice()),
      onsets.map((r) => r.slice()),
      sensitivity,
      Math.max(0.15, sensitivity - 0.15),
      minFrames,
      true,
      null,
      null,
      true,
    ),
  );
  return raw
    .filter(
      (n) =>
        n.startTimeSeconds < seconds &&
        n.startTimeSeconds + n.durationSeconds > 0,
    )
    .map((n) => ({
      pitch: n.pitchMidi,
      start: Math.max(0, n.startTimeSeconds),
      duration:
        Math.min(seconds, n.startTimeSeconds + n.durationSeconds) -
        Math.max(0, n.startTimeSeconds),
      velocity: Math.max(1, Math.min(127, Math.round(n.amplitude * 127))),
    }))
    .filter((n) => n.duration > 0.02);
}
onmessage = async ({ data }) => {
  try {
    if (data.type === "analyze") await infer(data.samples);
    const notes = decode(data.options || {});
    if (notes.length > 20000)
      throw Error("辨識音符超過 20,000 個，請縮短範圍或降低靈敏度");
    postMessage({ type: "result", notes, backend: tf.getBackend() });
  } catch (e) {
    postMessage({ type: "error", message: e.message || String(e) });
  }
};
