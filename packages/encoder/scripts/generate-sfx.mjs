// Generates the bundled click/keystroke SFX procedurally — no samples,
// no third-party audio, so the license is unambiguous (see
// assets/sfx/README.md). Deterministic: a seeded PRNG, same bytes every
// run. Run with: node packages/encoder/scripts/generate-sfx.mjs
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SAMPLE_RATE = 44100;

function prng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    data.writeInt16LE(Math.round(clamped * 32767), index * 2);
  });
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Short noise transient + low thock, exponential decay. */
function synth({ durationMs, seed, thockHz, noiseGain, thockGain, decay }) {
  const rand = prng(seed);
  const count = Math.round((durationMs / 1000) * SAMPLE_RATE);
  const samples = new Float32Array(count);
  let lowpass = 0;
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const envelope = Math.exp(-t * decay);
    const noise = rand() * 2 - 1;
    lowpass += 0.35 * (noise - lowpass);
    const thock = Math.sin(2 * Math.PI * thockHz * t) * Math.exp(-t * decay * 0.7);
    samples[i] = (lowpass * noiseGain + thock * thockGain) * envelope;
  }
  // 2ms fade-in so the transient does not click harshly, normalize peak.
  const fade = Math.round(0.002 * SAMPLE_RATE);
  let peak = 0;
  for (let i = 0; i < count; i++) {
    if (i < fade) samples[i] *= i / fade;
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const gain = peak > 0 ? 0.85 / peak : 1;
  return Array.from(samples, (sample) => sample * gain);
}

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/sfx");
await mkdir(outDir, { recursive: true });
await writeFile(
  path.join(outDir, "click.wav"),
  wav(synth({ durationMs: 90, seed: 0x51ab, thockHz: 190, noiseGain: 0.9, thockGain: 0.55, decay: 95 })),
);
await writeFile(
  path.join(outDir, "key.wav"),
  wav(synth({ durationMs: 65, seed: 0x9e37, thockHz: 260, noiseGain: 0.75, thockGain: 0.4, decay: 130 })),
);
console.log(`sfx: click.wav and key.wav written to ${outDir}`);
