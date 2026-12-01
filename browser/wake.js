// On-device wake word: sherpa-onnx keyword spotting on the 16 kHz mic frames, all on this computer.
// Main keeps the Speko socket closed until this hears her name, so no audio leaves before she is called.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MODEL = path.join(HERE, 'models', 'sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01');

// ---------- her name → the model's sub-word tokens ("NOVA" → "▁NO VA"), read straight from bpe.model ----------
// bpe.model is a SentencePiece protobuf: field 1 = repeated { 1: piece, 2: score }. The package can't encode plain
// words for this model (it wants a bpe.vocab it doesn't ship), and her name can change, so we encode it here.
function readPieces(file) {
  const b = fs.readFileSync(file), pieces = new Map();
  let p = 0;
  const varint = () => { let v = 0, s = 0, x; do { x = b[p++]; v += (x & 127) * 2 ** s; s += 7; } while (x & 128); return v; };
  const skip = wt => { if (wt === 0) varint(); else if (wt === 1) p += 8; else if (wt === 2) p += varint(); else if (wt === 5) p += 4; };
  while (p < b.length) {
    const tag = varint(), field = Math.floor(tag / 8), wt = tag & 7;
    if (field !== 1 || wt !== 2) { skip(wt); continue; }
    const end = p + varint(); let piece = null, score = 0;
    while (p < end) {
      const t = varint(), f = Math.floor(t / 8), w = t & 7;
      if (f === 1 && w === 2) { const n = varint(); piece = b.toString('utf8', p, p + n); p += n; }
      else if (f === 2 && w === 5) { score = b.readFloatLE(p); p += 4; }
      else skip(w);
    }
    if (piece != null) pieces.set(piece, score);
  }
  return pieces;
}
let vocab;
export function encode(text) {
  vocab ||= readPieces(path.join(MODEL, 'bpe.model'));
  // icefall's "bpe.model" is a SentencePiece *unigram* model: pick the split whose pieces have the best total log-prob (Viterbi)
  return text.toUpperCase().replace(/[^A-Z' ]/g, ' ').trim().split(/\s+/).filter(Boolean).flatMap(word => {
    const s = '▁' + word, best = [{ score: 0, from: 0 }];
    for (let end = 1; end <= s.length; end++) {
      best[end] = { score: -Infinity, from: -1 };
      for (let start = 0; start < end; start++) {
        const p = vocab.get(s.slice(start, end));
        if (p !== undefined && best[start].score + p > best[end].score) best[end] = { score: best[start].score + p, from: start };
      }
    }
    const out = [];
    for (let end = s.length; end > 0; end = best[end].from) out.unshift(s.slice(best[end].from, end));
    return out;
  }).join(' ');
}

// ---------- the spotter ----------
// Threshold 0.15 + boost 2 (sherpa's defaults are 0.25 / 1): on 45 spoken "Nova …" clips she caught 98% instead of 89%, with no false
// alarms on sentences without her name. Raise #threshold if she wakes on look-alike words, lower it if she misses her name.
export function createWake({ name = 'Nova', userData, onHit, log = () => {} }) {
  const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
  const kwFile = path.join(userData, 'wake-keywords.txt');
  let kws, stream;
  const build = n => {
    const word = n.toUpperCase().replace(/[^A-Z' ]/g, '').trim() || 'NOVA';
    fs.writeFileSync(kwFile, `${encode(word)} :2.0 #0.15 @${word}\n`);
    kws = new sherpa.KeywordSpotter({
      featConfig: { sampleRate: 16000, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: path.join(MODEL, 'encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx'), // the regular model; the -mobile export fails a Reshape in onnxruntime
          decoder: path.join(MODEL, 'decoder-epoch-12-avg-2-chunk-16-left-64.onnx'),
          joiner: path.join(MODEL, 'joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx'),
        },
        tokens: path.join(MODEL, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0,
      },
      keywordsFile: kwFile,
    });
    stream = kws.createStream();
    log('wake word', word, '=', encode(word));
  };
  build(name);
  return {
    setName: n => build(n || 'Nova'),
    // one 100 ms frame of 16-bit PCM
    feed(int16) {
      const f = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) f[i] = int16[i] / 32768;
      stream.acceptWaveform({ samples: f, sampleRate: 16000 });
      while (kws.isReady(stream)) kws.decode(stream);
      const r = kws.getResult(stream);
      if (r.keyword) { kws.reset(stream); onHit(r.keyword); }
    },
  };
}
