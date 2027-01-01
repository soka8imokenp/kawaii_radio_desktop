/* Kawaii Connect — kompyuter ilovasi mijozi (qurilmalararo ijro va masofadan boshqarish) */
(function () {
  const DEV_KEY = 'kr2.connectDeviceId';
  const ICONS = {
    desktop: '<svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    mobile: '<svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>',
    web: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  };

  function getDeviceId() {
    try {
      let id = localStorage.getItem(DEV_KEY);
      if (!id || id.length < 8) {
        const b = crypto.getRandomValues(new Uint8Array(10));
        id = 'kr_desk_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(DEV_KEY, id);
      }
      return id;
    } catch {
      return 'kr_desk_' + Math.random().toString(36).slice(2, 12);
    }
  }

  function detectDeviceName() {
    const ua = navigator.userAgent || '';
    if (/Windows/i.test(ua)) return 'Kawaii Radio (Windows)';
    if (/Mac OS|Macintosh/i.test(ua)) return 'Kawaii Radio (macOS)';
    if (/Linux/i.test(ua)) return 'Kawaii Radio (Linux)';
    return 'Kawaii Radio (Kompyuter)';
  }

  const state = {
    deviceId: getDeviceId(),
    deviceName: detectDeviceName(),
    ws: null,
    connected: false,
    authed: false,
    skewMs: 0,
    devices: [],
    playback: null,
    retryTimer: null,
    pingTimer: null,
    retryAttempt: 0,
    suppressReportUntil: 0,
    hooks: null,
  };

  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function send(obj) {
    if (state.ws && state.ws.readyState === 1) {
      try { state.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
    }
    return false;
  }

  function activeDevice() {
    const aid = state.playback?.active_device_id;
    if (!aid) return null;
    return state.devices.find((d) => d.id === aid) || null;
  }

  /** Boshqa onlayn qurilma faol bo'lganda true (pult rejimi). */
  function isRemote() {
    const pb = state.playback;
    if (!state.connected || !pb || !pb.active_device_id) return false;
    if (pb.active_device_id === state.deviceId) return false;
    return state.devices.some((d) => d.id === pb.active_device_id);
  }

  function remotePositionSec() {
    const pb = state.playback;
    if (!pb) return 0;
    let posMs = pb.position_ms || 0;
    if (pb.playing && pb.mode === 'pick') {
      const serverNow = Date.now() + state.skewMs;
      posMs += Math.max(0, serverNow - (pb.server_ts || serverNow));
      if (pb.duration_ms > 0) posMs = Math.min(posMs, pb.duration_ms);
    }
    return Math.max(0, posMs / 1000);
  }

  function deviceRowHtml(d, isAct) {
    const isMe = d.id === state.deviceId;
    const playing = !!state.playback?.playing;
    const sub = isAct
      ? (isMe ? (playing ? 'Shu qurilma · chalinmoqda' : 'Shu qurilma · pauzada') : (playing ? 'Chalinmoqda' : 'Pauzada'))
      : (isMe ? 'Shu yerda tinglash' : 'Oʻtkazish');
    const eq = isAct
      ? `<span class="cn-eq${playing ? ' is-play' : ''}" aria-hidden="true"><i></i><i></i><i></i></span>`
      : '';
    return `<button type="button" class="cn-item${isAct ? ' is-active' : ''}" data-cn-dev="${esc(d.id)}">
      <span class="cn-ico">${ICONS[d.kind] || ICONS.web}</span>
      <span class="cn-meta">
        <span class="cn-name">${esc(d.name)}</span>
        <span class="cn-sub">${esc(sub)}</span>
      </span>
      ${eq}
    </button>`;
  }

  function render() {
    const btn = document.getElementById('btnConnect');
    const dot = document.getElementById('cnDot');
    const pop = document.getElementById('connectPop');
    const listEl = document.getElementById('cnList');
    const stEl = document.getElementById('cnStatus');

    const remote = isRemote();
    const act = activeDevice();
    const multi = state.connected && state.devices.length > 1;
    const isOpen = !!(pop && !pop.hidden);

    if (btn) {
      btn.classList.toggle('is-open', isOpen);
      btn.classList.toggle('is-remote', remote);
      btn.classList.toggle('is-multi', !remote && multi);
      btn.setAttribute('aria-expanded', String(isOpen));
      btn.title = remote && act
        ? `${act.name} — qurilmalar`
        : (state.connected ? `Qurilmalar (${state.devices.length})` : 'Qurilmalar');
    }
    if (dot) dot.hidden = !remote;

    if (stEl) {
      stEl.textContent = !state.authed
        ? 'Kawaii ID'
        : (state.connected ? `${state.devices.length} onlayn` : 'ulanmoqda…');
    }

    if (listEl) {
      if (!state.authed) {
        listEl.innerHTML =
          '<div class="cn-empty">Boshqa qurilmalarni koʻrish va boshqarish uchun Kawaii ID bilan kiring.</div>' +
          '<button type="button" class="cn-login-btn" id="cnLoginBtn">Kirish</button>';
        listEl.querySelector('#cnLoginBtn')?.addEventListener('click', () => {
          closePop();
          state.hooks?.onLogin?.();
        });
      } else if (!state.devices.length) {
        listEl.innerHTML = '<div class="cn-empty">Qurilmalar yuklanmoqda…</div>';
      } else {
        const aid = state.playback?.active_device_id || null;
        const activeDev = aid ? state.devices.find((d) => d.id === aid) : null;
        const others = state.devices.filter((d) => !activeDev || d.id !== activeDev.id);

        let html = '';
        if (activeDev) {
          const cap = state.playback?.playing ? 'Hozir chalinmoqda' : 'Faol qurilma';
          html += `<div class="cn-sec">${cap}</div>`;
          html += deviceRowHtml(activeDev, true);
        }
        if (others.length) {
          html += `<div class="cn-sec${activeDev ? ' has-sep' : ''}">${activeDev ? 'Mavjud qurilmalar' : 'Qurilmalar'}</div>`;
          html += others.map((d) => deviceRowHtml(d, false)).join('');
        }
        listEl.innerHTML = html;

        listEl.querySelectorAll('[data-cn-dev]').forEach((el) => {
          el.addEventListener('click', () => {
            const targetId = el.dataset.cnDev;
            if (!targetId) return;
            if (targetId === state.playback?.active_device_id) {
              closePop();
              return;
            }
            transferTo(targetId, state.playback ? !!state.playback.playing : true);
            closePop();
          });
        });
      }
    }

    if (pop && !pop.hidden && btn) positionPop(btn, pop);
  }

  function positionPop(btn, pop) {
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth || 276;
    const h = pop.offsetHeight || 180;
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, r.right - w));
    let top = r.top - h - 10;
    if (top < 12) top = Math.min(window.innerHeight - h - 12, r.bottom + 10);
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(12, top)}px`;
  }

  function closePop() {
    const pop = document.getElementById('connectPop');
    const btn = document.getElementById('btnConnect');
    if (pop) pop.hidden = true;
    if (btn) {
      btn.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
    }
  }

  function togglePop() {
    const pop = document.getElementById('connectPop');
    const btn = document.getElementById('btnConnect');
    if (!pop || !btn) return;
    const open = pop.hidden;
    pop.hidden = !open;
    if (open) {
      render();
      requestAnimationFrame(() => positionPop(btn, pop));
    } else {
      closePop();
    }
  }

  function disconnect() {
    clearTimeout(state.retryTimer);
    clearInterval(state.pingTimer);
    state.retryTimer = null;
    state.pingTimer = null;
    state.connected = false;
    state.devices = [];
    state.playback = null;
    if (state.ws) {
      try { state.ws.close(1000, 'logout'); } catch {}
      state.ws = null;
    }
    render();
  }

  function scheduleReconnect() {
    clearTimeout(state.retryTimer);
    if (!state.authed) return;
    const delay = Math.min(20000, 1500 * Math.pow(1.6, state.retryAttempt++));
    state.retryTimer = setTimeout(connect, delay);
  }

  function connect() {
    if (!state.authed || !state.hooks) return;
    if (state.ws && (state.ws.readyState === 0 || state.ws.readyState === 1)) return;
    const wsUrl = (state.hooks.apiUrl || 'https://radio.kawaii.uz').replace(/^http/, 'ws') + '/connect';
    let ws;
    try { ws = new WebSocket(wsUrl); } catch { scheduleReconnect(); return; }
    state.ws = ws;

    ws.onopen = () => {
      state.retryAttempt = 0;
      const cid = state.hooks.getChatId();
      const vol = state.hooks.getVolume();
      send({ type: 'connect.ping', t: Date.now() });
      send({
        type: 'connect.hello',
        uid: cid.uid,
        key: cid.key,
        device_id: state.deviceId,
        name: state.deviceName,
        kind: 'desktop',
        volume: vol,
      });
      clearInterval(state.pingTimer);
      state.pingTimer = setInterval(() => {
        if (ws.readyState === 1) {
          try { ws.send('ping'); } catch {}
        }
      }, 25000);
    };

    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'connect.pong') {
        const rtt = Math.max(0, Date.now() - (m.t || Date.now()));
        state.skewMs = (m.server_ts || Date.now()) - (Date.now() - rtt / 2);
        return;
      }
      if (m.type === 'connect.welcome' || m.type === 'connect.state') {
        state.connected = true;
        state.devices = Array.isArray(m.devices) ? m.devices : [];
        state.playback = m.playback || null;
        if (typeof m.server_ts === 'number' && state.skewMs === 0) {
          state.skewMs = m.server_ts - Date.now();
        }
        render();
        state.hooks.onRemoteState?.(state.playback, isRemote());
        if (m.type === 'connect.welcome' && state.hooks.isLocalPlaying() && !state.playback?.playing) {
          report(true);
        }
        return;
      }
      if (m.type === 'connect.pause') {
        state.suppressReportUntil = Date.now() + 900;
        state.hooks.onPause?.(m.reason || 'taken_over', m.by_name || '');
        return;
      }
      if (m.type === 'connect.load' && m.state) {
        state.suppressReportUntil = Date.now() + 900;
        state.playback = m.state;
        render();
        state.hooks.onLoad?.(m.state);
        return;
      }
      if (m.type === 'connect.cmd') {
        state.hooks.onCommand?.(m);
        return;
      }
      if (m.type === 'connect.error') {
        if (m.code === 'AUTH_REQUIRED') {
          state.connected = false;
          render();
          setTimeout(() => { if (state.authed && !state.connected) { disconnect(); connect(); } }, 3500);
        } else if (m.text) {
          state.hooks.toast?.(String(m.text).toUpperCase());
        }
      }
    };

    ws.onclose = () => {
      if (state.ws === ws) state.ws = null;
      state.connected = false;
      clearInterval(state.pingTimer);
      render();
      scheduleReconnect();
    };
  }

  function report(claim = false) {
    if (!state.connected || !state.hooks) return;
    if (!claim && Date.now() < state.suppressReportUntil) return;
    const snap = state.hooks.getLocalSnapshot();
    if (!snap) return;
    send({ type: 'connect.report', claim, ...snap });
  }

  function sendCmd(cmd) {
    if (!isRemote()) return false;
    return send({ type: 'connect.cmd', target: state.playback.active_device_id, ...cmd });
  }

  function transferTo(deviceId, play = true) {
    if (!state.connected || !deviceId) return false;
    return send({ type: 'connect.transfer', to: deviceId, play });
  }

  function init(hooks) {
    state.hooks = hooks;
    document.getElementById('btnConnect')?.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePop();
    });
    document.addEventListener('click', (e) => {
      const pop = document.getElementById('connectPop');
      if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest('#btnConnect')) closePop();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePop();
    });
    window.addEventListener('resize', () => {
      const pop = document.getElementById('connectPop');
      const btn = document.getElementById('btnConnect');
      if (pop && !pop.hidden && btn) positionPop(btn, pop);
    });
    render();
  }

  function syncAuth(authed) {
    const was = state.authed;
    state.authed = !!authed;
    if (state.authed) {
      if (!was || !state.connected) connect();
    } else {
      disconnect();
    }
  }

  window.KawaiiConnect = {
    init,
    syncAuth,
    report,
    sendCmd,
    transferTo,
    isRemote,
    activeDevice,
    remotePositionSec,
    getState: () => state,
    render,
  };
})();
