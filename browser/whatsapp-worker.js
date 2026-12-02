// Linked by scanning a QR code from the phone (WhatsApp > Linked devices), like WhatsApp Web.
// Nova's WhatsApp, in a process of its own so a fault in the WhatsApp client (Baileys, unofficial) can't take the browser down.
// It talks to one person only: the owner (the user's own number). Linked to the user's own WhatsApp, it uses their
// "Message yourself" chat; linked to a spare number, it uses the chat with the owner. The one exception is the guardian:
// Nova writes to them for a second yes, and their replies go to main as answers (never as commands). Everything else is ignored.
// The login state never touches the disk here: main seals it with safeStorage (whatsapp.bin).
import makeWASocket, { BufferJSON, initAuthCreds, jidNormalizedUser, DisconnectReason, Browsers, proto, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import pino from 'pino';

const post = m => process.parentPort.postMessage(m);
const digits = j => String(j || '').split('@')[0].split(':')[0];
let store, sock, me = '', meLid = '', owner = '', guardian = '', saveTimer, stopped = false, openedAt = 0; // first connect of this run: a reconnect keeps it
const sent = new Map(); // id -> what Nova sent: her own messages in the self chat must never come back as commands, and
// a phone that couldn't decrypt one ("Waiting for this message") asks for it again: getMessage hands it back for the re-send.
// ponytail: memory only, the last 200; a retry after a restart still fails, persist it if that ever matters
const remember = (id, msg) => { sent.set(id, msg); if (sent.size > 200) sent.delete(sent.keys().next().value); };

const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => post({ type: 'save', state: JSON.stringify(store, BufferJSON.replacer) }), 500); };
const keys = {
  get: (type, ids) => Object.fromEntries(ids.map(id => {
    let v = store.keys[type]?.[id];
    if (v && type === 'app-state-sync-key') v = proto.Message.AppStateSyncKeyData.fromObject(v);
    return [id, v];
  })),
  set: data => { for (const t in data) for (const id in data[t]) { store.keys[t] ??= {}; if (data[t][id]) store.keys[t][id] = data[t][id]; else delete store.keys[t][id]; } save(); },
};
// whose chat Nova talks in
const selfMode = () => digits(me) === owner;
const chat = () => (selfMode() ? me : `${owner}@s.whatsapp.net`);
// a message counts only if it is the owner's own words in that one chat
export function fromOwner(key, { me, meLid, owner }) {
  const self = digits(me) === owner, at = [key.remoteJid, key.remoteJidAlt, key.senderPn].filter(Boolean).map(j => jidNormalizedUser(j));
  if (self) return !!key.fromMe && at.some(j => j === jidNormalizedUser(me) || (meLid && j === jidNormalizedUser(meLid)));
  return fromNumber(key, owner);
}
// a message someone else wrote to Nova in their one-to-one chat (the owner on a spare number, the guardian)
export function fromNumber(key, num) {
  const at = [key.remoteJid, key.remoteJidAlt, key.senderPn].filter(Boolean).map(j => jidNormalizedUser(j));
  return !!num && !key.fromMe && at.some(j => digits(j) === num && j.endsWith('@s.whatsapp.net'));
}

// WhatsApp turns away clients on an old protocol version, so ask for the current one first (the pinned default as a fallback)
let version;
async function connect() {
  version ||= await fetchLatestBaileysVersion().then(r => r.version, () => undefined);
  sock = makeWASocket({ ...(version && { version }), auth: { creds: store.creds, keys }, browser: Browsers.windows('Novella'), logger: pino({ level: 'silent' }), markOnlineOnConnect: false, syncFullHistory: false, printQRInTerminal: false,
    getMessage: async key => sent.get(key.id) });
  sock.ev.on('creds.update', save);
  sock.ev.on('connection.update', u => {
    if (u.qr) post({ type: 'qr', qr: u.qr }); // not linked yet: a new code every ~20 s until the phone scans one
    if (u.connection === 'open') { openedAt ||= Date.now(); me =jidNormalizedUser(sock.user.id); meLid = sock.user.lid || ''; post({ type: 'ready', self: selfMode() }); }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode, out = code === DisconnectReason.loggedOut;
      post({ type: 'closed', loggedOut: out, why: out ? 'unlinked from the phone' : `connection closed (${code || 'no code'})` });
      if (!out && !stopped) setTimeout(connect, 5000); // a dropped line or WhatsApp's restart request: reconnect
    }
  });
  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (sent.has(m.key.id)) continue;
      const kind = fromOwner(m.key, { me, meLid, owner }) ? 'message' : guardian !== owner && fromNumber(m.key, guardian) ? 'guardian' : '';
      if (!kind) continue;
      // only while the browser is open: what was sent while it was closed is flushed on connect, and must not start tasks hours late
      const at = +(m.messageTimestamp?.toNumber?.() ?? m.messageTimestamp ?? 0) * 1000;
      if (at < openedAt - 60000) continue;
      const text = m.message?.conversation || m.message?.extendedTextMessage?.text || '';
      if (text.trim()) post({ type: kind, text: text.slice(0, 500) });
    }
  });
}

if (process.parentPort) process.parentPort.on('message', async ({ data: m }) => {
  if (m.type === 'start') {
    owner = String(m.owner || '').replace(/\D/g, '');
    guardian = String(m.guardian || '').replace(/\D/g, '');
    store = m.state ? JSON.parse(m.state, BufferJSON.reviver) : { creds: initAuthCreds(), keys: {} };
    connect();
  } else if (m.type === 'guardian') guardian = String(m.guardian || '').replace(/\D/g, '');
  else if (m.type === 'send') {
    try {
      if (!sock?.user || !owner) throw new Error('not linked');
      if (m.to === 'guardian' && !guardian) throw new Error('no guardian set');
      const r = await sock.sendMessage(m.to === 'guardian' ? `${guardian}@s.whatsapp.net` : chat(), m.image ? { image: Buffer.from(m.image, 'base64'), caption: m.text } : { text: m.text });
      remember(r.key.id, r.message);
      post({ type: 'sent', id: m.id, ok: true });
    } catch (e) { post({ type: 'sent', id: m.id, ok: false, why: e.message }); }
  } else if (m.type === 'unlink') { stopped = true; await sock?.logout().catch(() => {}); post({ type: 'closed', loggedOut: true, why: 'unlinked' }); }
});
