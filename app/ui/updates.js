'use strict';
// Imzoni tekshirish va o‘rnatish faqat Rust tomonida bajariladi.
const RadioUpdates = (() => {
  let available = null;
  let busy = false;
  let status = '';
  let announced = '';

  function render() {
    const checkButton = $('#checkVersion');
    if (!checkButton) return;
    $('#versionStatus').textContent = status;
    checkButton.textContent = available ? 'Yangilash · ' + available.version : 'Yangilanishni tekshirish';
    checkButton.disabled = busy;
    checkButton.onclick = available ? confirmInstall : () => check(false);
  }

  async function check(background) {
    if (busy || !tauri?.core) return;
    busy = true;
    status = 'Tekshirilmoqda…';
    render();
    try {
      available = await invoke('update_check');
      status = available ? 'Yangi versiya mavjud' : 'Oxirgi versiya oʻrnatilgan';
      if (background && available && available.version !== announced) {
        toast('Yangi versiya: ' + available.version + ' · Sozlamalar → Tizim');
        announced = available.version;
      }
    } catch {
      status = 'Tekshirib boʻlmadi. Keyinroq qayta urinib koʻring.';
    } finally {
      busy = false;
      render();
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
        toast(status);
      } finally {
        busy = false;
        render();
      }
    };
  }

  function start() {
    if (!tauri?.core) return;
    tauri.event?.listen('update-progress', ({payload}) => {
      if (!busy || !payload.total) return;
      const pct = Math.min(100, Math.floor(100 * payload.got / payload.total));
      status = pct === 100 ? 'Imzo tekshirilmoqda…' : 'Yuklanmoqda · ' + pct + '%';
      render();
    }).catch(() => {});
    setTimeout(() => check(true), 12000);
    setInterval(() => check(true), 6 * 3600000);
  }
  return {start, render};
})();
