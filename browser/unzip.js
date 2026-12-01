// A zip reader for extension packages, the same on every system (Windows has tar.exe, Linux's tar can't read zips).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX_OUT = 400e6; // unpacked: a small file must not be able to fill the disk
export function unzip(buf, dest) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('that file is not a zip');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16), total = 0;
  if (count === 0xffff || at === 0xffffffff) throw new Error('that zip is too large');
  const root = path.resolve(dest), files = [];
  // every entry is checked and unpacked before the first is written: a bad zip leaves nothing behind
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('that zip is damaged');
    const flags = buf.readUInt16LE(at + 8), method = buf.readUInt16LE(at + 10), crc = buf.readUInt32LE(at + 16), packed = buf.readUInt32LE(at + 20), size = buf.readUInt32LE(at + 24);
    const n = buf.readUInt16LE(at + 28), head = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + n).replace(/\\/g, '/');
    at += 46 + n + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (flags & 1) throw new Error('that zip has a password');
    const to = path.resolve(root, name);
    if (/^\/|^[a-z]:|\0/i.test(name) || (to !== root && !to.startsWith(root + path.sep))) throw new Error('that zip tries to write outside its folder');
    if (name.endsWith('/')) { files.push([to, null]); continue; }
    if ((total += size) > MAX_OUT) throw new Error('that zip is too large');
    if (buf.readUInt32LE(head) !== 0x04034b50) throw new Error('that zip is damaged');
    const from = head + 30 + buf.readUInt16LE(head + 26) + buf.readUInt16LE(head + 28), raw = buf.subarray(from, from + packed);
    if (method !== 0 && method !== 8) throw new Error('that zip is packed in a way I cannot read');
    const data = method === 0 ? raw : zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, size) });
    if (data.length !== size || zlib.crc32(data) !== crc) throw new Error('that zip is damaged');
    files.push([to, data]);
  }
  for (const [to, data] of files) {
    fs.mkdirSync(data ? path.dirname(to) : to, { recursive: true });
    if (data) fs.writeFileSync(to, data);
  }
}
