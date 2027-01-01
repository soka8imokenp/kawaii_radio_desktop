'use strict';
// Imzoni tekshirish va o‘rnatish faqat Rust tomonida bajariladi.
// Windows, macOS va Linux (AppImage/DEB/RPM) da avtomatik fonda yuklab oladi va o'rnatadi.
const RadioUpdates = (() => {
  const AUTO_KEY = 'kr2.autoUpdate';
  let available = null;
  let downloadedVersion = '';
  let busy = false;
  let status = '';
  let announced = '';
  let dismissed = '';
  let autoTimer = null;

  function isAutoEnabled() {
    try {
      const v = localStorage.getItem(AUTO_KEY);
      return v === null ? true : v !== '0';
    } catch {
      return true;
    }
  }

  function setAutoEnabled(on) {
    try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch {}
    render();
    if (on && available && downloadedVersion !== available.version && !busy) {
      downloadInBackground(available);
    }
  }

  function isPlayingNow() {
    return !!(typeof S !== 'undefined' && S && S.playing);
  }

  function renderBanner() {
    if (typeof document === 'undefined' || !document.body) return;
    let bar = document.getElementById('updateBanner');
    const ready = !!(available && downloadedVersion === available.version && dismissed !== available.version);
    if (!ready) {
      if (bar) bar.hidden = true;
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'updateBanner';
      bar.className = 'updateBanner';
      bar.innerHTML =
        '<span class="ub-dot"></span>' +
        '<span class="ub-txt"></span>' +
        '<button type="button" class="ub-btn" id="ubApply">Yangilash</button>' +
        '<button type="button" class="ub-x" id="ubClose" aria-label="Yopish">&times;</button>';
      document.body.appendChild(bar);
      bar.querySelector('#ubApply').onclick = () => applyReady(true);
      bar.querySelector('#ubClose').onclick = () => {
        clearTimeout(autoTimer);
        dismissed = available ? available.version : '';
        bar.hidden = true;
      };
    }
    bar.hidden = false;
    const hint = available.silent !== false ? ' · yopilganda oʻzi oʻrnatiladi' : '';
    bar.querySelector('.ub-txt').textContent = 'Kawaii Radio ' + available.version + ' tayyor' + hint;
  }

  function render() {
    renderBanner();
    const autoBox = $('#autoUpdateToggle');
    if (autoBox && typeof autoBox.checked === 'boolean') {
      autoBox.checked = isAutoEnabled();
      autoBox.onchange = () => setAutoEnabled(autoBox.checked);
    }
    const checkButton = $('#checkVersion');
    if (!checkButton) return;
    $('#versionStatus').textContent = status;
    if (available && downloadedVersion === available.version) {
      checkButton.textContent = 'Qayta ishga tushirish · ' + available.version;
    } else {
      checkButton.textContent = available ? 'Yangilash · ' + available.version : 'Yangilanishni tekshirish';
    }
    checkButton.disabled = busy;
    checkButton.onclick = available
      ? (downloadedVersion === available.version ? () => applyReady(true) : confirmInstall)
      : () => check(false);
  }

  async function applyReady(restart) {
    if (busy || !available) return;
    clearTimeout(autoTimer);
    busy = true;
    status = 'Oʻrnatilmoqda…';
    render();
    try {
      await invoke('update_apply', { restart: restart !== false });
      status = 'Qayta ishga tushirilmoqda…';
    } catch {
      status = 'Oʻrnatilmadi. Yangilanishni qayta tekshiring.';
      downloadedVersion = '';
      available = null;
      toast(status);
    } finally {
      busy = false;
      render();
    }
  }

  async function downloadInBackground(rel) {
    if (busy || !rel || !tauri?.core) return;
    busy = true;
    status = 'Yangilanish yuklanmoqda…';
    render();
    try {
      await invoke('update_download', { version: rel.version });
      downloadedVersion = rel.version;
      status = 'Yangilanish tayyor · ' + rel.version;
      if (rel.silent !== false && !isPlayingNow()) {
        toast('Kawaii Radio ' + rel.version + ' yuklandi — yangilanmoqda…');
        clearTimeout(autoTimer);
        autoTimer = setTimeout(() => {
          if (downloadedVersion === rel.version && !isPlayingNow() && dismissed !== rel.version) {
            applyReady(true);
          }
        }, 3500);
      } else if (rel.version !== announced) {
        toast('Yangi versiya ' + rel.version + ' tayyor · ilova yopilganda avtomatik yangilanadi');
        announced = rel.version;
      }
    } catch {
      status = 'Yangi versiya mavjud · ' + rel.version;
      if (rel.version !== announced) {
        toast('Yangi versiya: ' + rel.version + ' · Sozlamalar → Tizim');
        announced = rel.version;
      }
    } finally {
      busy = false;
      render();
    }
  }

  async function check(background) {
    if (busy || !tauri?.core) return;
    busy = true;
    status = 'Tekshirilmoqda…';
    render();
    let found = null;
    try {
      available = await invoke('update_check');
      found = available;
      status = available
        ? (downloadedVersion === available.version ? 'Yangilanish tayyor · ' + available.version : 'Yangi versiya mavjud')
        : 'Oxirgi versiya oʻrnatilgan';
    } catch {
      status = 'Tekshirib boʻlmadi. Keyinroq qayta urinib koʻring.';
    } finally {
      busy = false;
      render();
    }
    if (background && found) {
      if (isAutoEnabled() && downloadedVersion !== found.version) {
        await downloadInBackground(found);
      } else if (!isAutoEnabled() && found.version !== announced) {
        toast('Yangi versiya: ' + found.version + ' · Sozlamalar → Tizim');
        announced = found.version;
      }
    }
  }

  function confirmInstall() {
    if (!available || busy) return;
    const { version, notes } = available;
    openModal('<h2 class="modal-title">Kawaii Radio ' + esc(version) + '</h2>' +
      '<p class="releaseNotes"></p><p>Yangilangach, ilova qayta ishga tushadi.</p>' +
      '<div class="releaseActions"><button id="laterVersion" class="btn-ghost">Keyinroq</button>' +
      '<button id="installVersion" class="btn-primary">Yangilash</button></div>');
    $('.releaseNotes').textContent = notes || '';
    $('#laterVersion').onclick = closeModal;
    $('#laterVersion').focus();
    $('#installVersion').onclick = async () => {
      closeModal();
      busy = true;
      status = 'Yuklanmoqda…';
      render();
      try {
        await invoke('update_install', { version });
        status = 'Qayta ishga tushirilmoqda…';
      } catch {
        status = 'Oʻrnatilmadi. Yangilanishni qayta tekshiring.';
        available = null;
        downloadedVersion = '';
        toast(status);
      } finally {
        busy = false;
        render();
      }
    };
  }

  function start() {
    if (!tauri?.core) return;
    tauri.event?.listen('update-progress', ({ payload }) => {
      if (!busy || !payload.total) return;
      const pct = Math.min(100, Math.floor(100 * payload.got / payload.total));
      status = pct === 100 ? 'Imzo tekshirilmoqda…' : 'Yuklanmoqda · ' + pct + '%';
      render();
    }).catch(() => {});
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', () => {
        if (!downloadedVersion) check(true);
      });
    }
    setTimeout(() => check(true), 8000);
    setInterval(() => check(true), 2 * 3600000);
  }

  return { start, render, check, isAutoEnabled, setAutoEnabled };
})();
