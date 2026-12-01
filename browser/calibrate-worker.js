// The heavy part of calibration, in a process of its own: 20 s or more of work would freeze the whole browser.
import { fit } from './calibrate.js';
process.parentPort.once('message', ({ data }) => {
  let r; try { r = { ok: true, result: fit(data) }; } catch (e) { r = { ok: false, error: e.message }; }
  process.parentPort.postMessage(r);
});
