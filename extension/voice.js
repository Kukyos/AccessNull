// AccessNull — voice out: ElevenLabs, with the browser voice as fallback. Runs in the offscreen document.

let audio = null, hushed = 0; // hushed: how many times she was told to stop; a line queued before the last time is dropped
let queue = Promise.resolve();
export let speaking = false;

// Queued so narration never talks over itself. Returns a promise that resolves when this line finishes.
export function speak(text, settings) {
  if (!text) return Promise.resolve();
  const turn = hushed;
  queue = queue.then(() => turn === hushed && say(text, settings, turn)).catch(() => {});
  return queue;
}

export function hush() {
  hushed++;
  audio?.pause();
  speechSynthesis.cancel();
  queue = Promise.resolve();
  speaking = false;
}

async function say(text, settings, turn) {
  speaking = true;
  try {
    if (settings.elevenKey) {
      try {
        return await eleven(text, settings, turn);
      } catch (e) {
        console.warn('ElevenLabs failed, using browser voice', e);
      }
    }
    if (turn === hushed) await browserVoice(text, settings.lang, settings.rate);
  } finally {
    speaking = false;
  }
}

async function eleven(text, settings, turn) {
  const voice = settings.voiceId || 'EXAVITQu4vr4xnSDxMaL';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'xi-api-key': settings.elevenKey },
    body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5' }), // flash: lowest latency, multilingual
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}`);
  const blob = await res.blob();
  if (turn !== hushed) return; // told to stop while it was being fetched
  const url = URL.createObjectURL(blob);
  audio = new Audio(url);
  audio.playbackRate = settings.rate || 1;
  await new Promise(resolve => {
    audio.onended = audio.onerror = audio.onpause = resolve;
    audio.play().catch(resolve);
  });
  URL.revokeObjectURL(url);
}

function browserVoice(text, lang, rate) {
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang || 'en-IN';
    u.rate = +rate || 1;
    u.onend = u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}
