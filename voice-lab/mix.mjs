// Two voices recorded apart, laid over each other at a chosen loudness. Level is measured only where each is talking.
import { RATE, findSpeech } from './store.mjs';
export function level(pcm, segs = findSpeech(pcm)) {
  let s = 0, n = 0;
  for (const g of segs) for (let i = Math.floor(g.start * RATE); i < Math.min(pcm.length, g.end * RATE); i++) { s += (pcm[i] / 32768) ** 2; n++; }
  return n ? Math.sqrt(s / n) : 0;
}
// snr in dB = user over bystander; at = s into the mix where the bystander starts. The user's own level is never changed.
export function mix(user, other, snr, at = 0, segs = {}) {
  const u = level(user, segs.user), o = level(other, segs.other);
  if (!u || !o) throw new Error('mix: one of the two clips is silent');
  let gain = u / (o * 10 ** (snr / 20));
  const off = Math.round(at * RATE), out = new Float32Array(Math.max(user.length, off + other.length));
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] = (user[i] || 0) + (i >= off && other[i - off] || 0) * gain; peak = Math.max(peak, Math.abs(out[i])); }
  const scale = peak > 32767 ? 32767 / peak : 1; // both together, so the ratio stays
  return { pcm: Int16Array.from(out, v => Math.round(v * scale)), scale, gain };
}
