// O‘rnatish oynasi, rozilik va takroriy so‘rovlar. Internetga chiqmaydi.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const elements = new Map();
const $ = selector => {
  if (!elements.has(selector)) elements.set(selector, { focus() {} });
  return elements.get(selector);
};
const check = $('#checkVersion');
const status = $('#versionStatus');
const messages = [];
const installed = [];
let initial, periodic, progress, popup = false;
let release = { version: '0.9.1', notes: '<b>Sinov</b>' };
const updates = runInNewContext(readFileSync(new URL('ui/updates.js', import.meta.url), 'utf8') + '\nRadioUpdates', {
  $, tauri: { core: {}, event: { listen: async (_, fn) => { progress = fn; } } },
  setTimeout(fn) { initial = fn; },
  setInterval(fn) { periodic = fn; },
  toast(text) { messages.push(text); },
  esc: String,
  openModal() { popup = true; },
  closeModal() { popup = false; },
  async invoke(cmd, args) {
    if (cmd === 'update_check') return release;
    if (cmd !== 'update_install') throw Error(cmd);
    installed.push(args.version);
    progress({ payload: { got: 3, total: 4 } });
    installed.push(status.textContent);
    throw Error('Sinov');
  },
});
updates.start();
await initial();
await periodic();
assert.equal(messages.length, 1);
assert.equal(popup, false);
check.onclick();
assert.equal(popup, true);
assert.equal($('.releaseNotes').textContent, release.notes);
$('#laterVersion').onclick();
assert.equal(popup, false);
assert.deepEqual(installed, []);
check.onclick();
await $('#installVersion').onclick();
assert.deepEqual(installed, ['0.9.1', 'Yuklanmoqda · 75%']);
assert.equal(check.disabled, false);
release = null;
await check.onclick();
assert.match(status.textContent, /Oxirgi versiya/);
console.log('OK: tekshiruv, eslatma, rozilik, yuklanish, qayta urinish');
