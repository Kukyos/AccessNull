// The lab's side of calibration: recordings kept in data/calibration, and Nova as she ships scored beside the result. The rest is browser/calibrate.js.
import fs from 'node:fs';
import path from 'node:path';
import { RATE, readWav, wavBytes } from './store.mjs';
import { createBaseline } from './baseline.mjs';
import { scoreClip } from './score.mjs';
import { checkTake, fit, stepOf, summary, STEPS } from '../browser/calibrate.js';
export * from '../browser/calibrate.js';

export function openCalib(root) {
  const dir = path.join(root, 'calibration'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = id => path.join(dir, stepOf(id).id + '.wav'), result = path.join(dir, 'result.json');
  return {
    have: () => STEPS.filter(s => fs.existsSync(path.join(dir, s.id + '.wav'))).map(s => s.id),
    save(id, pcm) { checkTake(id, pcm); fs.writeFileSync(file(id), wavBytes(pcm), { mode: 0o600 }); fs.writeFileSync(file(id) + '.ok', ''); fs.rmSync(result, { force: true }); },
    // takes made before the recorder waited for the microphone to settle: 0.6 s of switch-on noise, and the key press at the end
    pcm: id => { const p = readWav(file(id)); return fs.existsSync(file(id) + '.ok') ? p : p.slice(Math.round(0.6 * RATE), p.length - Math.round(0.15 * RATE)); },
    result: () => (fs.existsSync(result) ? JSON.parse(fs.readFileSync(result)) : null),
    saveResult: r => fs.writeFileSync(result, JSON.stringify(r), { mode: 0o600 }),
    clear: () => fs.rmSync(dir, { recursive: true, force: true }) || fs.mkdirSync(dir, { recursive: true, mode: 0o700 }),
  };
}
export function calibrate(calib) {
  const out = fit(Object.fromEntries(calib.have().map(id => [id, calib.pcm(id)])), (test, enrol) => {
    const rows = {};
    for (const voiceId of ['off', 'normal']) {
      try { const b = createBaseline({ voiceId, wake: false, enrol: enrol.map(l => l.pcm) }); rows[voiceId] = summary(test.map(s => ({ name: s.name, score: scoreClip(s.clip, b.run(s.pcm), 'me') }))); }
      catch (e) { if (!/enrolment/.test(e.message)) throw e; rows[voiceId] = null; }
    }
    return { off: rows.off, today: rows.normal };
  });
  calib.saveResult(out);
  return out;
}
