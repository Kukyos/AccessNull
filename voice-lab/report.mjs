// node report.mjs           today's hearing scored on the recordings, on this computer only
// node report.mjs --scribe  the same, and the sound that gets through also goes to Scribe (costs credits, cached)
import { openStore } from './store.mjs';
import { createBaseline, pieces } from './baseline.mjs';
import { scoreClip, total } from './score.mjs';
import { transcribe } from './stt.mjs';

const pct = (a, b) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : 'none');
export async function baselineReport(store, { scribe = false, log = console.log, modes = ['off', 'relaxed', 'normal', 'strict'], gates = [true, false] } = {}) {
  // Nova's own mic settings only: 'mic' clips with a switch off belong to the mic comparison
  const all = store.clips(), clips = all.filter(c => c.variant === 'nova' && c.kind !== 'enrol'), ready = clips.filter(c => c.checked), rows = [];
  if (clips.length > ready.length) log(`Left out: ${clips.length - ready.length} scenes whose timings nobody has checked yet.`);
  const people = store.speakers().map(s => s.code);
  if (people.length < 4) log(`Only ${people.length} speaker(s). Fewer than 4 can't say much about anyone else.`);
  for (const voiceId of modes) for (const wake of gates) {
    const scored = [], lost = [], seen = [];
    for (const user of people) {
      const enrolClips = all.filter(c => c.kind === 'enrol' && c.speaker === user && c.variant === 'nova').sort((a, b) => a.at.localeCompare(b.at) || a.prompt.localeCompare(b.prompt)), session = enrolClips.at(-1)?.session;
      const enrol = enrolClips.filter(c => c.session === session);
      let base; try { base = createBaseline({ voiceId, wake, enrol: enrol.map(c => store.pcm(c.id)) }); } catch (e) { if (!/enrolment/.test(e.message)) throw e; lost.push(user); continue; }
      for (const c of ready) {
        if (c.kind === 'bystander' ? c.speaker === user : c.kind === 'scene' ? c.lines[0] && !c.speakers.includes(user) : c.kind !== 'room' && c.speaker !== user) continue;
        if (c.session === session && c.kind !== 'room' && c.speakers.includes(user) && !seen.includes(user)) seen.push(user);
        const pcm = store.pcm(c.id), r = base.run(pcm), ps = pieces(pcm, r);
        if (scribe) for (const p of ps) p.text = (await transcribe(store, p.pcm, { clips: [c.id] })).text;
        const s = scoreClip(c, r, user, scribe ? ps : []);
        // nothing got through: every word was missed, and leaving it out would flatter the error rate
        if (scribe && !ps.length && c.lines.some(l => l.who === user)) s.words = scoreClip(c, r, user, [{ text: '' }]).words;
        scored.push({ clip: c.id, user, ...s });
      }
    }
    const t = total(scored);
    rows.push({ voiceId, wake, lost, total: t, scored });
    log(`\nVoice ID ${voiceId}, wake word ${wake ? 'on' : 'off'}  (${t.clips} clips${lost.length ? `; could not enrol: ${lost.join(', ')}` : ''})`);
    if (seen.length) log(`  warning: ${seen.join(', ')} enrolled and tested in one session, which flatters the numbers`);
    log(`  bystander speech sent   ${t.leak.toFixed(1)} of ${t.them.toFixed(1)} s;  became commands ${pct(t.leakCommands, t.theirPhrases)}`);
    log(`  room sound sent         ${t.noise.toFixed(1)} of ${t.noiseRoom.toFixed(1)} s;  overlapping speech ${t.overlapSent.toFixed(1)} of ${t.overlap.toFixed(1)} s`);
    for (const [k, m] of Object.entries({ all: t.all, ...t.byKind })) log(`  ${k.padEnd(10)} dropped ${pct(m.dropped, m.n)}, clipped ${pct(m.clipped, m.n)}, split ${pct(m.split, m.n)}, no end ${pct(m.noEnd, m.n)}`);
    log(`  delay to commit         ${t.delay == null ? 'none' : t.delay.toFixed(2) + ' s'};  CPU ${(t.cpu * 100).toFixed(1)}% of one core`);
    if (t.wer) log(`  word errors             ${pct(t.wer.errors, t.wer.words)};  exact ${pct(t.wer.exact, t.wer.clips)};  names ${pct(t.wer.namesRight, t.wer.names)}`);
  }
  return rows;
}
if (process.argv[1] && import.meta.url.endsWith('/voice-lab/report.mjs') && process.argv[1].endsWith('report.mjs')) {
  const store = openStore();
  if (!store.clips().length) { console.log('No recordings yet. Run: node server.mjs'); process.exit(); }
  store.report('baseline', await baselineReport(store, { scribe: process.argv.includes('--scribe') }));
}
