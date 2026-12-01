// node whatsapp.test.mjs: who Nova's WhatsApp listens to
import assert from 'node:assert/strict';
import { fromOwner } from './whatsapp-worker.js';
const own = { me: '919000000001:12@s.whatsapp.net', meLid: '55555@lid', owner: '919000000001' }; // linked to the user's own WhatsApp
assert.equal(fromOwner({ remoteJid: '919000000001@s.whatsapp.net', fromMe: true }, own), true, 'self chat, typed on the phone');
assert.equal(fromOwner({ remoteJid: '55555@lid', fromMe: true }, own), true, 'self chat addressed by LID');
assert.equal(fromOwner({ remoteJid: '918888888888@s.whatsapp.net', fromMe: true }, own), false, 'the user writing to a friend');
assert.equal(fromOwner({ remoteJid: '918888888888@s.whatsapp.net', fromMe: false }, own), false, 'a friend writing to the user');
assert.equal(fromOwner({ remoteJid: '120363000@g.us', fromMe: true, participant: '919000000001@s.whatsapp.net' }, own), false, 'a group');
const spare = { me: '917777777777:3@s.whatsapp.net', meLid: '', owner: '919000000001' }; // a spare number for Nova
assert.equal(fromOwner({ remoteJid: '919000000001@s.whatsapp.net', fromMe: false }, spare), true, 'the owner writing to Nova');
assert.equal(fromOwner({ remoteJid: '66666@lid', remoteJidAlt: '919000000001@s.whatsapp.net', fromMe: false }, spare), true, 'the owner by LID with the number alongside');
assert.equal(fromOwner({ remoteJid: '918888888888@s.whatsapp.net', fromMe: false }, spare), false, 'a stranger');
assert.equal(fromOwner({ remoteJid: '919000000001@s.whatsapp.net', fromMe: true }, spare), false, "Nova's own message");
console.log('whatsapp ok');
process.exit(0);
