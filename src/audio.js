/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (c) 2026 Darrin Lin and contributors. See LICENSE. */
/* Offline instruments. Samples are decoded before the first user gesture; no network calls. */
(() => {
  "use strict";
  const presets = {
    felt: {
      name: "毛氈鋼琴",
      sample: true,
      attack: 0.018,
      release: 0.32,
      cutoff: 2300,
      gain: 3.2,
    },
    grand: {
      name: "溫暖平台琴",
      sample: true,
      attack: 0.006,
      release: 0.22,
      cutoff: 6500,
      gain: 3,
    },
    night: {
      name: "夜間鋼琴",
      sample: true,
      attack: 0.03,
      release: 0.55,
      cutoff: 1600,
      gain: 3.2,
    },
    electric: {
      name: "柔和電鋼琴",
      partials: [1, 0.22, 0.07, 0.025],
      ratios: [1, 2, 3, 7],
      attack: 0.012,
      decay: 2.4,
      release: 0.3,
      cutoff: 4300,
      gain: 0.18,
    },
    bell: {
      name: "玻璃琴",
      partials: [1, 0.25, 0.12, 0.04],
      ratios: [1, 2, 2.756, 4],
      attack: 0.008,
      decay: 1.9,
      release: 0.48,
      cutoff: 6000,
      gain: 0.15,
    },
    marimba: {
      name: "木琴",
      partials: [1, 0.12, 0.05],
      ratios: [1, 4, 10],
      attack: 0.009,
      decay: 0.65,
      release: 0.15,
      cutoff: 3800,
      gain: 0.24,
    },
    pad: {
      name: "柔和弦墊",
      partials: [1, 0.18, 0.07],
      ratios: [1, 2, 3],
      attack: 0.22,
      decay: 12,
      release: 0.8,
      cutoff: 1800,
      gain: 0.15,
    },
    sine: {
      name: "純音",
      partials: [1],
      ratios: [1],
      attack: 0.035,
      decay: 7,
      release: 0.25,
      cutoff: 4500,
      gain: 0.15,
    },
  };
  const buffers = new Map();
  const prepare = async () => {
    const decoder = new OfflineAudioContext(1, 1, 44100);
    await Promise.all(
      Object.entries(globalThis.PianoSampleBank || {}).map(
        async ([pitch, data]) => {
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          buffers.set(+pitch, await decoder.decodeAudioData(bytes.buffer));
        },
      ),
    );
    return buffers.size;
  };
  const ready = prepare().catch(() => 0);
  class PianoAudio {
    constructor(context, settings) {
      this.context = context;
      this.settings = settings;
      this.voices = new Set();
      const c = context;
      this.input = c.createGain();
      this.input.gain.value = 0.65;
      this.compressor = c.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.15;
      this.input.connect(this.compressor);
      this.wet = c.createGain();
      this.wet.gain.value = settings.reverb ?? 0.18;
      this.convolver = c.createConvolver();
      this.input.connect(this.convolver);
      this.convolver.connect(this.wet);
      this.wet.connect(this.compressor);
      // A deterministic, gently decaying stereo room; no copyrighted impulse response.
      const impulse = c.createBuffer(
        2,
        Math.floor(c.sampleRate * 1.35),
        c.sampleRate,
      );
      let seed = 1234567;
      for (let channel = 0; channel < 2; channel++) {
        const data = impulse.getChannelData(channel);
        for (let i = 0; i < data.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
          data[i] =
            (seed / 2147483648) * Math.pow(1 - i / data.length, 3) * 0.22;
        }
      }
      this.convolver.buffer = impulse;
      this.output = c.createGain();
      this.output.gain.value = settings.volume;
      this.compressor.connect(this.output);
      this.limiter = c.createWaveShaper();
      this.limiter.curve = Float32Array.from(
        { length: 2049 },
        (_, i) => Math.tanh((i / 1024 - 1) * 1.1) / Math.tanh(1.1),
      );
      this.output.connect(this.limiter);
      this.limiter.connect(c.destination);
      this.update();
    }
    update() {
      const now = this.context.currentTime;
      if (this.settings.volume === 0) {
        this.output.gain.cancelScheduledValues(now);
        this.output.gain.setValueAtTime(0, now);
      } else this.output.gain.setTargetAtTime(this.settings.volume, now, 0.02);
      this.wet.gain.setTargetAtTime(this.settings.reverb ?? 0.18, now, 0.04);
    }
    press(
      freq,
      velocity = 90,
      onEnd = () => {},
      when = this.context.currentTime,
    ) {
      const c = this.context,
        s = this.settings,
        p = presets[s.wave] || presets.felt,
        now = Math.max(c.currentTime, when);
      while (this.voices.size >= 64)
        this.release(this.voices.values().next().value, true);
      const envelope = c.createGain(),
        filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 0.45;
      const v = Math.max(0, Math.min(127, velocity)) / 127,
        brightness = s.brightness ?? 0.4;
      filter.frequency.value = Math.min(
        c.sampleRate * 0.45,
        p.cutoff * (0.45 + brightness * 1.4) * (0.6 + v * 0.5),
      );
      envelope.connect(filter);
      filter.connect(this.input);
      const sources = [],
        nodes = [],
        amp = Math.pow(v, 1.35) * p.gain * 0.5,
        attack = p.attack * (s.attack ?? 1),
        release = p.release * (s.release ?? 1);
      const voice = {
        startAt: now,
        g: envelope,
        os: sources,
        nodes: [filter, ...nodes],
        releaseTime: release,
        released: false,
        ended: false,
      };
      let pitch = 69 + 12 * Math.log2(freq / 440),
        samplePitch = [...buffers.keys()].sort(
          (a, b) => Math.abs(a - pitch) - Math.abs(b - pitch),
        )[0];
      if (p.sample && samplePitch !== undefined) {
        const source = c.createBufferSource();
        source.buffer = buffers.get(samplePitch);
        source.playbackRate.value =
          freq / (440 * 2 ** ((samplePitch - 69) / 12));
        source.connect(envelope);
        sources.push(source);
      } else {
        const partials = p.partials || [1, 0.12, 0.03],
          ratios = p.ratios || [1, 2, 3];
        partials.forEach((value, i) => {
          if (freq * ratios[i] > c.sampleRate * 0.49) return;
          const o = c.createOscillator(),
            gain = c.createGain();
          o.type = "sine";
          o.frequency.value = freq * ratios[i];
          gain.gain.value = value;
          o.connect(gain);
          gain.connect(envelope);
          sources.push(o);
          voice.nodes.push(gain);
        });
      }
      if (!sources.length) {
        const source = c.createOscillator();
        source.frequency.value = Math.min(freq, c.sampleRate * 0.49);
        source.connect(envelope);
        sources.push(source);
      }
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(amp, now + attack);
      // Samples contain their own decay. Synths use a smooth exponential envelope.
      if (!p.sample || samplePitch === undefined) {
        envelope.gain.exponentialRampToValueAtTime(
          Math.max(0.000001, amp * 0.3),
          now + attack + (p.decay || 3),
        );
        envelope.gain.exponentialRampToValueAtTime(0.000001, now + 20);
      }
      let ended = 0;
      const cleanup = () => {
        if (++ended < sources.length) return;
        voice.ended = true;
        this.voices.delete(voice);
        envelope.disconnect();
        voice.nodes.forEach((n) => n.disconnect());
        onEnd(voice);
      };
      sources.forEach((source) => {
        source.onended = cleanup;
        source.start(now);
        if (source instanceof OscillatorNode) source.stop(now + 21);
      });
      this.voices.add(voice);
      return voice;
    }
    scheduleRelease(voice, when) {
      if (!voice || voice.ended) return;
      const at = Math.max(this.context.currentTime, when),
        tau = voice.releaseTime / 4;
      voice.releaseAt = at;
      if (voice.g.gain.cancelAndHoldAtTime)
        voice.g.gain.cancelAndHoldAtTime(at);
      else {
        voice.g.gain.cancelScheduledValues(at);
        voice.g.gain.setValueAtTime(Math.max(0.000001, voice.g.gain.value), at);
      }
      voice.g.gain.setTargetAtTime(0, at, tau);
      voice.os.forEach((o) => {
        try {
          o.stop(at + tau * 8 + 0.015);
        } catch {}
      });
    }
    release(voice, fast = false) {
      if (!voice || voice.released || voice.ended) return;
      voice.released = true;
      this.voices.delete(voice);
      const now = this.context.currentTime,
        tau = fast ? 0.012 : voice.releaseTime / 4;
      if (voice.g.gain.cancelAndHoldAtTime)
        voice.g.gain.cancelAndHoldAtTime(now);
      else {
        voice.g.gain.cancelScheduledValues(now);
        voice.g.gain.setValueAtTime(Math.max(0, voice.g.gain.value), now);
      }
      voice.g.gain.setTargetAtTime(0, now, tau);
      voice.os.forEach((o) => {
        try {
          o.stop(now + tau * 8 + 0.015);
        } catch {}
      });
    }
    dispose() {
      for (const voice of [...this.voices]) this.release(voice, true);
    }
  }
  globalThis.PianoAudio = PianoAudio;
  PianoAudio.presets = presets;
  PianoAudio.ready = ready;
  PianoAudio.buffers = buffers;
})();
