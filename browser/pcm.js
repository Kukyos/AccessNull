// Sound as Nova keeps it: 16 kHz, mono, 16-bit, in frames of 100 ms.
import fs from 'node:fs';
export const RATE = 16000, FRAME = 1600;

export function wavBytes(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(pcm[i], 44 + i * 2);
  return b;
}
// 16 kHz mono 16-bit only: anything else would be silently wrong, so it's refused
export function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF') throw new Error(`${file} is not a wav`);
  let fmt = null;
  for (let p = 12; p + 8 <= b.length;) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4), at = p + 8;
    if (id === 'fmt ') fmt = [b.readUInt16LE(at), b.readUInt16LE(at + 2), b.readUInt32LE(at + 4), b.readUInt16LE(at + 14)];
    if (id === 'data') {
      if (String(fmt) !== '1,1,16000,16') throw new Error(`${file}: need 16 kHz mono 16-bit, got ${fmt}`);
      const bytes = Math.min(n, b.length - at), out = new Int16Array(bytes >> 1);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(at + i * 2);
      return out;
    }
    p = at + n + (n & 1);
  }
  throw new Error(`${file}: no sound in it`);
}

// A first guess at when someone was talking, from loudness against this clip's own quiet. The page lets a person correct it.
export function findSpeech(pcm) {
  const hop = 320, e = [];
  for (let i = 0; i + hop <= pcm.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j++) s += (pcm[j] / 32768) ** 2; e.push(Math.sqrt(s / hop)); }
  if (!e.length) return [];
  const sorted = [...e].sort((a, b) => a - b), quiet = sorted[Math.floor(sorted.length * 0.1)], loud = sorted[Math.floor(sorted.length * 0.95)];
  const thr = Math.max(0.002, quiet + (loud - quiet) * 0.12), runs = [];
  e.forEach((v, i) => {
    if (v < thr) return;
    const last = runs.at(-1);
    if (last && i - last[1] <= 15) last[1] = i + 1; else runs.push([i, i + 1]); // gaps up to 0.3 s are part of the word
  });
  return runs.filter(r => r[1] - r[0] >= 5).map(r => ({ start: +(r[0] * 0.02).toFixed(2), end: +(r[1] * 0.02).toFixed(2) }));
}
