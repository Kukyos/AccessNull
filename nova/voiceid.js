// Voice ID: Nova only hears the person who enrolled. A speaker model (sherpa-onnx, 3D-Speaker CAM++, English VoxCeleb) turns
// speech into a voiceprint (a list of numbers, not a recording); each utterance is compared with the enrolled one before
// anything reaches the wake word or speech-to-text. All on this computer. Not proof of identity: a recording could fool it.
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const MODEL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'models', 'speaker', 'campplus_en.onnx');
// cosine similarity needed to count as the enrolled voice, by strictness (calibrated on voice-wavs/, see voiceid-test)
export const THRESHOLDS = { relaxed: 0.55, normal: 0.65, strict: 0.75 }; // main eases them by 0.15 for utterances under 1.5 s


let extractor;
export function available() { return fs.existsSync(MODEL); }
function ex() {
  if (!extractor) {
    const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
    extractor = new sherpa.SpeakerEmbeddingExtractor({ model: MODEL, numThreads: 1, provider: 'cpu', debug: 0 });
  }
  return extractor;
}
const toFloat = pcm => { if (pcm instanceof Float32Array) return pcm; const f = new Float32Array(pcm.length); for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768; return f; };
const unit = v => { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return Float32Array.from(v, x => x / n); };

// 16 kHz mono PCM (Int16Array or Float32Array) → a unit-length voiceprint
export function embed(pcm) {
  const e = ex(), s = e.createStream();
  s.acceptWaveform({ samples: toFloat(pcm), sampleRate: 16000 });
  s.inputFinished();
  return unit(e.compute(s, false));
}
export function similarity(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; }
// several enrolment takes → one voiceprint (the mean of the unit vectors, normalised again)
export function average(prints) {
  const out = new Float32Array(prints[0].length);
  for (const p of prints) for (let i = 0; i < out.length; i++) out[i] += p[i];
  return unit(out);
}
// int16 frames (Buffers from the voice line) joined into one Int16Array
export function join(frames) {
  const n = frames.reduce((s, b) => s + b.length / 2, 0), out = new Int16Array(n);
  let o = 0;
  for (const b of frames) { out.set(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), o); o += b.length / 2; }
  return out;
}
