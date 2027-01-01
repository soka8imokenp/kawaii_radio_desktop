// Avto-yangilanish, fonda yuklash, qo‘lda tasdiqlash va takroriy so‘rovlar testi. Internetga chiqmaydi.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function makeHarness({ auto = true, playing = true, silent = true } = {}) {
  const elements = new Map();
  const $ = selector => {
    if (!elements.has(selector)) elements.set(selector, { focus() {}, checked: auto });
    return elements.get(selector);
  };
  const storage = new Map([['kr2.autoUpdate', auto ? '1' : '0']]);
  const messages = [];
  const calls = [];
  let initial, periodic, autoApplyTimer, progress, popup = false;
  let release = { version: '0.9.1', notes: '<b>Sinov</b>', silent };

  const updates = runInNewContext(readFileSync(new URL('ui/updates.js', import.meta.url), 'utf8') + '\nRadioUpdates', {
    $,
    S: { playing },
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    tauri: { core: {}, event: { listen: async (_, fn) => { progress = fn; } } },
    setTimeout(fn, ms) {
      if (ms === 8000) initial = fn;
      else autoApplyTimer = fn;
      return 1;
    },
    clearTimeout() {},
    setInterval(fn) { periodic = fn; return 2; },
    toast(text) { messages.push(text); },
    esc: String,
    openModal() { popup = true; },
    closeModal() { popup = false; },
    async invoke(cmd, args) {
      if (cmd === 'update_check') return release;
      if (cmd === 'update_download') {
        calls.push(['download', args.version]);
        progress({ payload: { got: 3, total: 4 } });
        calls.push(['status', $('#versionStatus').textContent]);
        return;
      }
      if (cmd === 'update_apply') {
        calls.push(['apply', args.restart]);
        return;
      }
      if (cmd === 'update_install') {
        calls.push(['install', args.version]);
        progress({ payload: { got: 3, total: 4 } });
        calls.push(['status', $('#versionStatus').textContent]);
        throw Error('Sinov');
      }
      throw Error(cmd);
    },
  });
  return {
    updates, $, messages, calls,
    get initial() { return initial; },
    get periodic() { return periodic; },
    get autoApplyTimer() { return autoApplyTimer; },
    get popup() { return popup; },
    setRelease(r) { release = r; },
  };
}

// 1. Avto-yangilanish yoqilgan + musiqa chalinmoqda: fonda yuklaydi, ijroni uzmaydi
{
  const h = makeHarness({ auto: true, playing: true, silent: true });
  h.updates.start();
  await h.initial();
  await h.periodic();
  assert.deepEqual(h.calls, [['download', '0.9.1'], ['status', 'Yuklanmoqda · 75%']]);
  assert.equal(h.messages.length, 1);
  assert.equal(h.popup, false);
  await h.$('#checkVersion').onclick();
  assert.deepEqual(h.calls.at(-1), ['apply', true]);
}

// 2. Avto-yangilanish yoqilgan + ijro yo‘q: fonda yuklab, avtomatik o‘rnatishni boshlaydi
{
  const h = makeHarness({ auto: true, playing: false, silent: true });
  h.updates.start();
  await h.initial();
  assert.ok(h.autoApplyTimer, 'avto-o‘rnatish taymeri yoqilishi kerak');
  await h.autoApplyTimer();
  assert.deepEqual(h.calls.at(-1), ['apply', true]);
}

// 3. Avto-yangilanish o‘chirilgan: faqat eslatma va qo‘lda tasdiqlash
{
  const h = makeHarness({ auto: false, playing: true, silent: true });
  h.updates.start();
  await h.initial();
  assert.equal(h.messages.length, 1);
  assert.equal(h.calls.length, 0);
  h.$('#checkVersion').onclick();
  assert.equal(h.popup, true);
  assert.equal(h.$('.releaseNotes').textContent, '<b>Sinov</b>');
  h.$('#laterVersion').onclick();
  assert.equal(h.popup, false);
  h.$('#checkVersion').onclick();
  await h.$('#installVersion').onclick();
  assert.deepEqual(h.calls, [['install', '0.9.1'], ['status', 'Yuklanmoqda · 75%']]);
  h.setRelease(null);
  await h.$('#checkVersion').onclick();
  assert.match(h.$('#versionStatus').textContent, /Oxirgi versiya/);
}

console.log('OK: avto-yangilanish, fonda yuklash, qo‘lda tasdiqlash va qayta urinish');
