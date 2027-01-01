/* Kawaii Radio Desktop v2 — Main Application */
'use strict';

const API = 'https://radio.kawaii.uz';
const VERSION = '0.9.2';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const tauri = window.__TAURI__;
const invoke = (c, a) => (tauri && tauri.core ? tauri.core.invoke(c, a) : Promise.resolve());

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const hhmmTashkent = (ms) => {
  const m = Math.floor(ms / 60000 + 5 * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const absUrl = (p) => (!p ? '' : p.startsWith('http') ? p : API + p);

function safeMediaUrl(u, allowData = false) {
  if (!u || typeof u !== 'string') return '';
  const s = u.trim();
  if (!s || /[\r\n"'()\\<>]/.test(s)) return '';
  if (allowData) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    if (s.startsWith('blob:')) return s;
  }
  if (s.startsWith('assets/')) return s;
  if (s.startsWith('/')) return absUrl(s);
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:') return parsed.href;
  } catch {}
  return '';
}

function cssBg(u, allowData = false) {
  const safe = safeMediaUrl(u, allowData);
  return safe ? `background-image:url('${esc(safe)}')` : '';
}

const blobDB = (() => {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res) => {
      try {
        const req = indexedDB.open('kawaii_radio_blobs', 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv'); };
        req.onsuccess = () => res(req.result);
        req.onerror = () => res(null);
      } catch { res(null); }
    });
    return dbp;
  }
  return {
    async get(k) {
      const db = await open();
      if (!db) return null;
      return new Promise((res) => {
        try {
          const tx = db.transaction('kv', 'readonly');
          const r = tx.objectStore('kv').get(k);
          r.onsuccess = () => res(r.result ?? null);
          r.onerror = () => res(null);
        } catch { res(null); }
      });
    },
    async set(k, v) {
      const db = await open();
      if (!db) return;
      return new Promise((res) => {
        try {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(v, k);
          tx.oncomplete = () => res(true);
          tx.onabort = tx.onerror = () => res(false);
        } catch { res(); }
      });
    },
    async del(k) {
      const db = await open();
      if (!db) return;
      return new Promise((res) => {
        try {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').delete(k);
          tx.oncomplete = () => res(true);
          tx.onabort = tx.onerror = () => res(false);
        } catch { res(); }
      });
    },
  };
})();
const plCovers = new Map();

/* ───────────── Persistent Store */
const store = {
  get(k, d) { try { const v = localStorage.getItem('kr2.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kr2.' + k, JSON.stringify(v)); } catch {} },
};

// Migrate legacy kr.* keys on first run if kr2.* is empty
if (!localStorage.getItem('kr2.migrated')) {
  for (const k of ['theme', 'station', 'volume', 'liked', 'playlists', 'kidToken', 'kidAcc', 'chat', 'likesAt', 'unlikedAt', 'listeningStats', 'songs', 'listened']) {
    const v = localStorage.getItem('kr.' + k);
    if (v != null && localStorage.getItem('kr2.' + k) == null) localStorage.setItem('kr2.' + k, v);
  }
  localStorage.setItem('kr2.migrated', '1');
}

function normalizeSceneId(id) {
  if (!id) return 'kamakura';
  if (id === 'cyber') return 'miku';
  if (id === 'teto') return 'teto1';
  if (id === 'castle' || id === 'kyoto' || id === 'japan' || id === 'tokyo') return 'jp-village';
  return id;
}

const S = {
  accent: store.get('accent', 'radio'),
  sceneTheme: normalizeSceneId(store.get('sceneTheme', 'jp-night')),
  sceneFilter: 'all',
  settingsTab: 'look',
  scrimDim: store.get('scrimDim', 26),
  customSceneImg: '',
  customVideoUrl: '',
  sceneMode: store.get('sceneMode', 'live'),
  weatherPower: store.get('weatherPower',82),
  weatherOverride: store.get('weatherOverride', 'auto'),
  renderStyle: store.get('renderStyle', 'cinema'),
  strength: store.get('strength', 68),
  pitch: store.get('pitch', 5),
  zen: false,
  focus: false,
  karaoke: false,
  station: store.get('station', 'jpop'),
  volume: store.get('volume', 0.75),
  muted: false,
  shuffle: store.get('shuffle', false),
  repeat: store.get('repeat', 'all'), // 'off' | 'all' | 'one'
  lang: store.get('lang', 'romaji'),
  view: 'efir',
  rightPane: 'lyr',
  mode: 'live', // 'live' | 'pick'
  playing: false,
  loading: false,
  liked: new Set(store.get('liked', [])),
  playlists: store.get('playlists', []),
  deletedPlaylists: store.get('deletedPlaylists', {}),
  sleepUntil: 0,
  libPage: null, // null | 'liked' | 'all' | 'artists' | 'pl:<id>' | 'ar:<id>' | 'al:<arId>:<relId>'
  allArtistsQ: '',
  searchQ: '',
  searchStation: 'all',
  searchSort: 'default',
  lengthFilter:'any',
  libraryFilter:'any',
  searchLimit: 50,
};

const STATIONS = [
  { id: 'jpop', name: 'J-POP FM', sub: 'J-pop, J-rock va vokaloid' },
  { id: 'ost', name: 'OST FM', sub: 'Anime saundtreklari' },
  { id: 'riot', name: 'RIOT FM', sub: 'League of Legends, Arcane, Valorant' },
];

/* ───────────── Theme, Accent, Scene, Weather, Clouds & Window Chrome */
const ACCENT_THEMES = [
  { id: 'radio', name: 'Radio', sub: 'J-pop va OST', hex: '#FF9F40', hi: '#FFB570', rgb: [255, 159, 64] },
  { id: 'anime', name: 'Anime', sub: 'Kawaii Anime', hex: '#8A60C2', hi: '#A37AD8', rgb: [138, 96, 194] },
  { id: 'manga', name: 'Manga', sub: 'Oʻzbekcha manga', hex: '#FF5C8A', hi: '#FF82A6', rgb: [255, 92, 138] },
  { id: 'wiki',  name: 'Wiki',  sub: 'Ensiklopediya', hex: '#2FC6A8', hi: '#52DBC0', rgb: [47, 198, 168] },
  { id: 'id',    name: 'ID',    sub: 'Yagona akkaunt', hex: '#4D8DFF', hi: '#75A8FF', rgb: [77, 141, 255] },
  { id: 'mono',  name: 'Servis', sub: 'Monoxrom oq', hex: '#E8E8EE', hi: '#FFFFFF', rgb: [232, 232, 238] },
];

function currentAccent() {
  return ACCENT_THEMES.find((a) => a.id === S.accent) || ACCENT_THEMES[0];
}

const SCENE_THEMES = [
  // Animated (9)
  ['cat', 'Yulduzli tun', 'Jonli piksel-art · Mushuk', 'assets/scene-cat-anim.webp', true, 'anim'],
  ['sakura', 'Sakura Poyezd', 'Jonli piksel-art · Poyezd', 'assets/scene-sakura.webp', true, 'anim'],
  ['lane', 'Tokio koʻchasi', 'Jonli poyezd · Waneella', 'assets/scene-pink-lane.webp', true, 'anim'],
  ['walk', 'Qorli Kiber', 'Jonli piksel · Kirokaze', 'assets/scene-night-walk.webp', true, 'anim'],
  ['rush', 'Tungi trassa', 'Jonli anime mashina', 'assets/scene-night-drive.webp', true, 'anim'],
  ['city', 'Megapolis', 'Jonli poyezdlar · Quyosh', 'assets/scene-pixel-city.webp', true, 'anim'],
  ['drive', 'Kiber Yoʻl', 'Jonli neon shahar', 'assets/scene-cyber-drive.webp', true, 'anim'],
  ['river', 'Kioto Uyi', 'Jonli daryo va daraxtlar', 'assets/scene-kyoto-anim.webp', true, 'anim'],
  ['miku_live', 'Miku Live', 'Jonli vokaloid sahna', 'assets/scene-miku-live.webp', true, 'anim'],

  // Vocaloid & J-Pop (10)
  ['miku', 'Hatsune Miku #1', 'Neon vokaloid · MikuPic', 'assets/scene-miku.webp', false, 'vocaloid'],
  ['miku2', 'Hatsune Miku #2', 'Kiber vokaloid · Wallhaven', 'assets/scene-miku2.webp', false, 'vocaloid'],
  ['miku3', 'Hatsune Miku #3', 'Ultra HD · Wallhaven', 'assets/scene-miku3.webp', false, 'vocaloid'],
  ['miku4', 'Hatsune Miku #4', 'Anime sahna · Wallhaven', 'assets/scene-miku4.webp', false, 'vocaloid'],
  ['teto1', 'Kasane Teto #1', 'Vokaloid · Ruby', 'assets/scene-teto1.webp', false, 'vocaloid'],
  ['teto2', 'Kasane Teto #2', 'Vokaloid · Wallhaven', 'assets/scene-teto2.webp', false, 'vocaloid'],
  ['ado', 'Ado · Uta', 'One Piece Film Red', 'assets/scene-ado.webp', false, 'vocaloid'],
  ['yorushika', 'Yorushika', 'J-Pop · Musiqiy art', 'assets/scene-yorushika.webp', false, 'vocaloid'],
  ['yoasobi', 'YOASOBI', 'J-Pop · Neon art', 'assets/scene-yoasobi.webp', false, 'vocaloid'],

  // Yaponiya & Manzaralar (8)
  ['kamakura', 'Kamakura', 'Dengiz va poyezd · 3 vaqt', 'assets/scene-sunset.webp', false, 'japan'],
  ['jp-village', 'Yaponiya qishlogʻi', 'Tinch qishloq manzarasi', 'assets/scene-jp-village.webp', false, 'japan'],
  ['jp-shrine', 'Shom ibodatxonasi', 'Qadimiy ibodatxona', 'assets/scene-jp-shrine.webp', false, 'japan'],
  ['jp-torii', 'Sakura va Torii', 'Gullar va darvoza', 'assets/scene-jp-torii.webp', false, 'japan'],
  ['jp-train', 'Yapon poyezdi', 'Bekat va poyezd', 'assets/scene-jp-train.webp', false, 'japan'],
  ['jp-night', 'Tungi koʻcha', 'Yaponiya chiroqlari', 'assets/scene-jp-night.webp', false, 'japan'],
  ['yourname', 'Your Name', 'Kimi no Na wa · Osmon', 'assets/scene-yourname.webp', false, 'japan'],
  ['shinkai', 'Makoto Shinkai', 'Bulutlar va quyosh botishi', 'assets/scene-shinkai.webp', false, 'japan'],

  // Popular Anime (20)
  ['bocchi1', 'Bocchi the Rock! #1', 'Kessoku Band', 'assets/scene-bocchi1.webp', false, 'anime'],
  ['bocchi2', 'Bocchi the Rock! #2', 'Kessoku Band · Sahna', 'assets/scene-bocchi2.webp', false, 'anime'],
  ['hitori', 'Hitori Gotoh', 'Bocchi · Gitara', 'assets/scene-hitori.webp', false, 'anime'],
  ['jjk1', 'Jujutsu Kaisen #1', 'Gojo & Sukuna', 'assets/scene-jjk1.webp', false, 'anime'],
  ['jjk2', 'Jujutsu Kaisen #2', 'JJK · Jangovar art', 'assets/scene-jjk2.webp', false, 'anime'],
  ['aot1', 'Attack on Titan #1', 'Shingeki no Kyojin', 'assets/scene-aot1.webp', false, 'anime'],
  ['aot2', 'Attack on Titan · Levi', 'Levi Ackerman', 'assets/scene-aot2.webp', false, 'anime'],
  ['fma', 'Fullmetal Alchemist', 'Brotherhood', 'assets/scene-fma.webp', false, 'anime'],
  ['frieren', 'Frieren', 'Beyond Journey’s End', 'assets/scene-frieren.webp', false, 'anime'],
  ['csm', 'Chainsaw Man', 'Makima / Denji', 'assets/scene-csm.webp', false, 'anime'],
  ['edgerunners', 'Edgerunners', 'Cyberpunk · Lucy & David', 'assets/scene-edgerunners.webp', false, 'anime'],
  ['eva', 'Evangelion', 'Neon Genesis', 'assets/scene-eva.webp', false, 'anime'],
  ['kny', 'Demon Slayer', 'Kimetsu no Yaiba', 'assets/scene-kny.webp', false, 'anime'],
  ['sololeveling', 'Solo Leveling', 'Sung Jin-Woo', 'assets/scene-sololeveling.webp', false, 'anime'],
  ['onepiece', 'One Piece', 'Straw Hat Crew', 'assets/scene-onepiece.webp', false, 'anime'],
  ['naruto', 'Naruto Shippuden', 'Konoha · Shinobi', 'assets/scene-naruto.webp', false, 'anime'],
  ['vinland', 'Vinland Saga', 'Thorfinn', 'assets/scene-vinland.webp', false, 'anime'],
  ['berserk', 'Berserk', 'Guts · Eclipse', 'assets/scene-berserk.webp', false, 'anime'],
  ['codegeass', 'Code Geass', 'Lelouch vi Britannia', 'assets/scene-codegeass.webp', false, 'anime'],
  ['oshinoko', 'Oshi no Ko', 'Ai Hoshino', 'assets/scene-oshinoko.webp', false, 'anime'],
  ['dandadan', 'Dandadan', 'Momo & Okarun', 'assets/scene-dandadan.webp', false, 'anime'],
];

const SCENE_MODES = [
  ['live', 'Jonli'],
  ['auto', 'Avto sikl'],
  ['day', 'Kunduz'],
  ['sunset', 'Shom'],
  ['night', 'Tun'],
  ['clouds', 'Bulut'],
  ['off', 'Sokin'],
];

const WEATHER_MODES = [
  ['auto', 'Avto'],
  ['clear', 'Ochiq'],
  ['cloudy', 'Bulutli'],
  ['rain', 'Yomgʻir'],
  ['snow', 'Qor'],
  ['storm', 'Chaqmoq'],
  ['fog', 'Tuman'],
];

const WEATHER_LABELS = {
  clear: 'Ochiq osmon',
  cloudy: 'Bulutli',
  rain: 'Yomgʻir',
  snow: 'Qor',
  storm: 'Chaqmoq',
  fog: 'Tuman',
};

let liveWeather = null; // { city, temp, kind, isDay }

function activeWeatherKind() {
  if (S.weatherOverride && S.weatherOverride !== 'auto') return S.weatherOverride;
  return liveWeather?.kind || 'clear';
}

function applyTheme() {
  document.documentElement.classList.remove('light');
  document.documentElement.classList.add('dark');

  const ac = currentAccent();
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--p', ac.hex);
  rootStyle.setProperty('--p-hi', ac.hi);
  rootStyle.setProperty('--p-rgb', ac.rgb.join(', '));
  rootStyle.setProperty('--p-10', `rgba(${ac.rgb.join(',')}, 0.14)`);
  rootStyle.setProperty('--p-25', `rgba(${ac.rgb.join(',')}, 0.28)`);
  rootStyle.setProperty('--btn-fg', ac.id === 'mono' ? '#0b0c10' : '#ffffff');

  const dim = Math.max(0.15, Math.min(0.80, (Number(S.scrimDim) || 42) / 100));
  rootStyle.setProperty('--scrim-dim', dim.toFixed(2));
  rootStyle.setProperty('--scrim-dim-ov', Math.min(0.90, dim + 0.28).toFixed(2));

  const useClouds = S.sceneMode === 'clouds';
  window.KawaiiClouds?.setTheme(true);
  window.KawaiiClouds?.setEnabled(useClouds);
  window.KawaiiScene?.setTheme(true);
  if (S.customVideoUrl) window.KawaiiScene?.setCustomVideo(S.customVideoUrl);
  else if (S.customSceneImg) window.KawaiiScene?.setCustomImage(S.customSceneImg);
  window.KawaiiScene?.setScene(S.sceneTheme);
  window.KawaiiScene?.setMode(S.sceneMode);
  window.KawaiiScene?.setRenderStyle(S.renderStyle);
  Studio.theme();
}

async function refreshWeather() {
  if (S.weatherOverride !== 'auto' && (S.sceneMode === 'off' || S.sceneMode === 'clouds')) return;
  try {
    const res = await invoke('get_weather');
    if (res && res.kind) {
      liveWeather = res;
      applyTheme();
      const wb = $('#setWeatherBadge');
      if (wb) wb.textContent = `${liveWeather.city} · ${Math.round(liveWeather.temp)}°C · ${WEATHER_LABELS[liveWeather.kind] || liveWeather.kind}`;
    }
  } catch {}
}

function toggleZen() {
  if (S.view !== 'efir') switchView('efir');
  if (!S.zen && S.karaoke) toggleKaraoke(false);
  S.zen = !S.zen;
  document.body.classList.toggle('is-zen', S.zen);
  $('#btnZen')?.classList.toggle('is-on', S.zen);
  $('#btnZen').setAttribute('aria-pressed',String(S.zen));
}
$('#btnZen')?.addEventListener('click', toggleZen);

function syncPaneInfoClass() {
  document.body.classList.toggle('is-pane-info', S.view === 'efir' && (S.rightPane === 'info' || S.rightPane === 'chat') && !S.karaoke && !S.focus);
}


let focusMove,focusDetails;
function toggleFocus(want,animate=true) {
  const next = typeof want === 'boolean' ? want : !S.focus;
  if(next===S.focus)return;
  if(next&&S.karaoke)toggleKaraoke(false);
  const disc=$('.disc-wrap'),details=$('.deck-info');
  const before=disc.getBoundingClientRect();
  focusMove?.cancel();
  focusDetails?.cancel();
  S.focus=next;
  document.body.classList.toggle('is-focus',next);
  $('#discToggle').setAttribute('aria-pressed',String(next));
  syncPaneInfoClass();
  if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches||!before.width)return;
  const after=disc.getBoundingClientRect();
  if(!after.width)return;
  const dx=before.left-after.left+(before.width-after.width)/2;
  const dy=before.top-after.top+(before.height-after.height)/2;
  const easing='cubic-bezier(.33,.08,.21,1)';
  focusMove=disc.animate([
    {transform:`translate(${dx}px,${dy}px) scale(${before.width/after.width})`},
    {transform:'none'}
  ],{duration:520,easing});
  focusDetails=details.animate([
    {opacity:0,transform:`translate(${next?-28:28}px,12px)`},
    {opacity:1,transform:'none'}
  ],{duration:360,delay:100,easing,fill:'backwards'});
}

function toggleKaraoke(want) {
  const next = typeof want === 'boolean' ? want : !S.karaoke;
  if (next) {
    if (S.view !== 'efir') switchView('efir');
    if (S.focus) toggleFocus(false,false);
    if (S.zen) {
      S.zen = false;
      document.body.classList.remove('is-zen');
      $('#btnZen')?.classList.remove('is-on');
      $('#btnZen').setAttribute('aria-pressed','false');
    }
    if (S.rightPane !== 'lyr') {
      S.rightPane = 'lyr';
      $$('#rightTabs .r-tab').forEach((t) => t.classList.toggle('is-on', t.dataset.pane === 'lyr'));
      $$('.r-pane').forEach((p) => p.classList.toggle('is-on', p.id === 'pane-lyr'));
      const cw = $('#chatWidget');
      if (cw) cw.hidden = true;
    }
  }
  S.karaoke = next;
  document.body.classList.toggle('is-karaoke', S.karaoke);
  $('#btnKaraoke')?.classList.toggle('is-on', S.karaoke);
  syncPaneInfoClass();
  const lb = $('#langBtn');
  if (lb) {
    if (S.karaoke) {
      const vw = $('#volWrap');
      const bm = $('#btnMute');
      if (vw && bm) vw.insertBefore(lb, bm);
    } else {
      const tools = $('.lyr-tools');
      if (tools) tools.prepend(lb);
    }
  }
  lyrManualUntil = 0;
  const syncBtn = $('#btnLyrSync');
  if (syncBtn) syncBtn.hidden = true;
  requestAnimationFrame(() => scrollActiveLyric(false));
}

$('#btnKaraoke')?.addEventListener('click', () => toggleKaraoke());
$('#btnFocusExit')?.addEventListener('click', () => {
  if (S.focus) toggleFocus(false);
  if (S.karaoke) toggleKaraoke(false);
});

// Window controls & drag/resize
$('#winMin').addEventListener('click', () => invoke('window_action', { action: 'minimize' }));
$('#winMax').addEventListener('click', () => invoke('window_action', { action: 'maximize' }));
$('#winClose').addEventListener('click', () => invoke('window_action', { action: 'close' }));

$('#titlebar').addEventListener('mousedown', (e) => {
  if (e.button !== 0 || e.target.closest('button, #modePill, #homeNav')) return;
  e.preventDefault();
  if (e.detail === 2) invoke('window_action', { action: 'maximize' });
  else invoke('start_drag');
});

$$('#rz i').forEach((el) => {
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    invoke('start_resize', { dir: el.dataset.d });
  });
});

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2100);
}

/* ───────────── Audio & Canvas Visuals */
const audio = $('#audio');
audio.volume = S.volume;

const volMeter = $('#volMeter');
if (volMeter) {
  volMeter.innerHTML =
    '<span class="vol-ticks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
    '<span class="vol-rail"><span class="vol-fill"></span></span>' +
    '<span class="vol-needle"></span>';
}

function renderVolumeUI() {
  const effective = S.muted ? 0 : S.volume;
  const pct = Math.max(0, Math.min(100, effective * 100));
  if (volMeter) {
    volMeter.style.setProperty('--vol', `${pct.toFixed(2)}%`);
    volMeter.setAttribute('aria-valuenow', String(Math.round(pct)));
  }
  const pctEl = $('#volPct');
  if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
}

const vinyl = new window.VinylDisc($('#vinylCanvas'));
const pixelBar = new window.PixelBar($('#pixelBar'), (pct) => {
  if (window.KawaiiConnect?.isRemote()) {
    const pb = window.KawaiiConnect.getState().playback;
    const durMs = pb?.duration_ms || ((cur?.track?.duration || 0) * 1000);
    if (pb?.mode === 'pick' && durMs > 0) {
      window.KawaiiConnect.sendCmd({ action: 'seek', position_ms: Math.round(pct * durMs) });
    }
    return;
  }
  if (S.mode !== 'pick' || !cur || !audio.duration) return;
  audio.currentTime = pct * audio.duration;
  window.KawaiiConnect?.report(false);
});

let connectVolTimer = null;
function setVolume(v, fromRemote = false) {
  const clamped = Math.max(0, Math.min(1, v));
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    S.volume = clamped;
    S.muted = clamped === 0;
    document.body.classList.toggle('is-muted', S.muted);
    renderVolumeUI();
    clearTimeout(connectVolTimer);
    connectVolTimer = setTimeout(() => window.KawaiiConnect.sendCmd({ action: 'volume', volume: clamped }), 80);
    return;
  }
  S.volume = clamped;
  S.muted = S.volume === 0;
  audio.volume = S.muted ? 0 : S.volume;
  document.body.classList.toggle('is-muted', S.muted);
  store.set('volume', S.volume);
  renderVolumeUI();
  if (!fromRemote) {
    clearTimeout(connectVolTimer);
    connectVolTimer = setTimeout(() => window.KawaiiConnect?.report(false), 180);
  }
}
renderVolumeUI();

if (volMeter) {
  let draggingVol = false;
  const pickVol = (e) => {
    const r = volMeter.getBoundingClientRect();
    if (r.width <= 0) return;
    setVolume((e.clientX - r.left) / r.width);
  };
  volMeter.addEventListener('pointerdown', (e) => {
    draggingVol = true;
    $('#volWrap')?.classList.add('is-drag');
    volMeter.setPointerCapture?.(e.pointerId);
    pickVol(e);
  });
  volMeter.addEventListener('pointermove', (e) => { if (draggingVol) pickVol(e); });
  const endVol = () => { draggingVol = false; $('#volWrap')?.classList.remove('is-drag'); };
  volMeter.addEventListener('pointerup', endVol);
  volMeter.addEventListener('pointercancel', endVol);
}
$('#volWrap')?.addEventListener('wheel', (e) => {
  if (e.target.closest('#langBtn')) return;
  e.preventDefault();
  setVolume(S.volume + (e.deltaY < 0 ? 0.05 : -0.05));
}, { passive: false });
$('#btnMute').addEventListener('click', () => {
  S.muted = !S.muted;
  audio.volume = S.muted ? 0 : S.volume;
  document.body.classList.toggle('is-muted', S.muted);
  renderVolumeUI();
});

let audioErrRetries = 0;
let audioRetryTimer = null;
audio.addEventListener('waiting', () => { S.loading = true; document.body.classList.add('is-loading'); });
audio.addEventListener('playing', () => { S.loading = false; audioErrRetries = 0; document.body.classList.remove('is-loading'); });
audio.addEventListener('canplay', () => { S.loading = false; audioErrRetries = 0; document.body.classList.remove('is-loading'); });
audio.addEventListener('error', () => {
  S.loading = false;
  document.body.classList.remove('is-loading');
  if (!S.playing || !cur?.track) return;
  clearTimeout(audioRetryTimer);
  if (audioErrRetries < 2) {
    audioErrRetries++;
    toast('AUDIO XATOSI · QAYTA ULANMOQDA…');
    audioRetryTimer = setTimeout(() => {
      if (!S.playing || !cur?.track) return;
      audio.src = absUrl(cur.track.audioSrc);
      if (S.mode === 'live') seekLive();
      audio.play().catch(() => {});
    }, 1800);
  } else {
    audioErrRetries = 0;
    if (S.mode === 'pick') {
      toast('TREK YUKLANMADI · KEYINGISI');
      playNextTrack(false);
    } else {
      toast('EFIR UZILDI · QAYTA SOZLANMOQDA');
      audioRetryTimer = setTimeout(() => tune(true), 3000);
    }
  }
});
audio.addEventListener('ended', () => {
  setTimeout(() => {
    if (S.mode === 'pick') playNextTrack(true);
    else tune(true);
  }, 200);
});

/* ───────────── Data: Playlist, Schedule, Artists */
const tracks = new Map();
let artistsList = [];
const artistsById = new Map();
let artistTrackCounts = new Map();
let topArtistsCache = [];

// Match complete artist credits so "K" doesn't match every name containing k.
const artistNames=new Map(),catalogByArtist=new Map();
const normalizeCredit=name=>String(name||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
function creditedArtists(value){
  const text=normalizeCredit(value);
  const exact=artistNames.get(text);
  if(exact)return [exact];
  const split=text.split(/[,、，;×]|\s+(?:feat\.?|ft\.?|featuring|with|x|&|\/)\s+/u);
  const artists=new Set();
  for(const part of split){
    const name=part.trim();
    const match=artistNames.get(name)||artistNames.get(name.replace(/\s*\([^()]*\)$/,'').trim());
    if(match)artists.add(match);
  }
  return [...artists];
}
function rebuildArtistCounts(){
  catalogByArtist.clear();
  artistNames.clear();
  for(const a of artistsList){
    artistNames.set(normalizeCredit(a.name),a);
    catalogByArtist.set(a.id,[]);
  }
  for(const a of artistsList){
    for(const alias of a.aliases||[]){
      const key=normalizeCredit(alias);
      if(key&&!artistNames.has(key))artistNames.set(key,a);
    }
  }
  for(const t of tracks.values()){
    for(const a of creditedArtists(t.artist))catalogByArtist.get(a.id).push(t);
  }
  artistTrackCounts=new Map(artistsList.map(a=>[a.id,catalogByArtist.get(a.id).length]));
  topArtistsCache=[...artistsList].sort((a,b)=>artistTrackCounts.get(b.id)-artistTrackCounts.get(a.id)||a.name.localeCompare(b.name));
}

let schedule = { slots: [], skew: 0, station: null };
let cur = null; // { track, slot }
let pickQueue = [];
let pickQueueLabel = "O'z tanlovim";

function defaultPickQueue() {
  const likedTracks = [...S.liked].map((id) => tracks.get(id)).filter(Boolean);
  if (likedTracks.length) {
    pickQueueLabel = 'Sevimlilar';
    return likedTracks;
  }
  pickQueueLabel = 'Barcha qoʻshiqlar';
  return [...tracks.values()];
}

function stationOf(t) {
  const c = String(t?.category || '').toLowerCase();
  if (c.includes('riot') || c.includes('arcane') || c.includes('valorant') || c.includes('league')) return 'riot';
  if (c.includes('ost') || c.includes('instrumental') || c.includes('soundtrack')) return 'ost';
  return 'jpop';
}

async function loadTracks() {
  const cached = await blobDB.get('playlistCache');
  if (cached && Array.isArray(cached.tracks)) {
    for (const t of cached.tracks) tracks.set(t.id, t);
  }
  try {
    const r = await fetch(API + '/playlist.json', { cache: 'no-cache' });
    if (r.ok) {
      const j = await r.json();
      tracks.clear();
      for (const t of j.tracks || []) tracks.set(t.id, t);
      await blobDB.set('playlistCache', { tracks: j.tracks || [] });
    }
  } catch {}
  rebuildArtistCounts();
}

async function loadArtists() {
  try {
    const r = await fetch(API + '/files/data/artists.json');
    if (r.ok) {
      const j = await r.json();
      artistsList = Array.isArray(j) ? j : (j.artists || []);
      artistsById.clear();
      for (const a of artistsList) artistsById.set(a.id, a);
    }
  } catch {}
  rebuildArtistCounts();
}

async function loadSchedule(st) {
  try {
    const r = await fetch(`${API}/radio?station=${st}`, { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    schedule = { slots: j.slots || [], skew: (j.serverTime || Date.now()) - Date.now(), station: st };
  } catch {}
}

const liveNow = () => Date.now() + schedule.skew;
function slotNow() {
  const now = liveNow();
  return schedule.slots.find((s) => s.start <= now && now < s.start + s.duration && tracks.has(s.id));
}

/* ───────────── Playback & Mode Switching */
const kid = { authed: false, verified: false, acc: store.get('kidAcc', null), you: null, pub: null };
function hasKp() {
  const a = kid.acc;
  if (!a || !kid.authed) return false;
  if (a.kpUntil && a.kpUntil > Date.now()) return true;
  if (a.adm) return true;
  if (kid.you && (kid.you.admin || kid.you.owner)) return true;
  return false;
}

function updatePlaybackControlsUI() {
  const sh = $('#btnShuffle');
  const rp = $('#btnRepeat');
  if (sh) sh.classList.toggle('is-on', !!S.shuffle);
  if (rp) {
    rp.classList.toggle('is-on', S.repeat !== 'off');
    rp.classList.toggle('is-one', S.repeat === 'one');
    rp.title = S.repeat === 'one' ? 'Takrorlash: bitta (R)' : (S.repeat === 'all' ? 'Takrorlash: hammasi (R)' : "Takrorlash: o'chiq (R)");
  }
}

function updateModeUI() {
  Tuner.showMode(S.mode);
  $$('#stationTabs .st-tab').forEach((b) => b.classList.toggle('is-on', S.mode === 'live' && b.dataset.station === S.station));
  const isPick = S.mode === 'pick';
  $('#btnPrev').hidden = !isPick;
  $('#btnNext').hidden = !isPick;
  $('#btnShuffle').hidden = !isPick;
  $('#btnRepeat').hidden = !isPick;
  $('#liveDot').hidden = isPick;
  $('#listenersRow').hidden = isPick;
  $('#queueTitle').textContent = isPick ? 'NAVBAT' : 'EFIRDA';
  $('#queueSub').textContent = isPick ? `${pickQueueLabel} · ${pickQueue.length}` : 'Jonli jadval';
  updatePlaybackControlsUI();
}

function setMode(want) {
  if (want === S.mode) return;
  if (want === 'pick') {
    if (!hasKp()) {
      toast("O'Z TANLOVIM · KAWAII PASS KERAK");
      return;
    }
    S.mode = 'pick';
    if (!pickQueue.length) pickQueue = defaultPickQueue();
    updateModeUI();
    renderQueue();
    toast(`O'Z TANLOVIM · ${pickQueueLabel.toUpperCase()}`);
    if (S.view === 'efir' && (!cur || S.mode === 'pick') && pickQueue.length) {
      playPick(pickQueue[0], pickQueue, pickQueueLabel);
    }
  } else {
    S.mode = 'live';
    updateModeUI();
    tuneStation(S.station, true);
    toast(`JONLI EFIR · ${STATIONS.find((x) => x.id === S.station)?.name || ''}`);
  }
  syncListening();
}

Tuner.bindMode();

async function tuneStation(st, force = false, fromRemote = false) {
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    window.KawaiiConnect.sendCmd({ action: 'station', station: st });
    return;
  }
  S.mode = 'live';
  if (st !== S.station || !schedule.slots.length || force) {
    S.station = st;
    store.set('station', st);
    updateModeUI();
    await loadSchedule(st);
  }
  updateModeUI();
  tune(true);
  if (!fromRemote && S.playing) window.KawaiiConnect?.report(true);
}

$$('#stationTabs .st-tab').forEach((b) => {
  b.addEventListener('click', () => {
    if (S.view !== 'efir') switchView('efir');
    tuneStation(b.dataset.station);
  });
});

function seekLive() {
  if (!cur || !cur.slot || S.mode === 'pick') return;
  const at = Math.max(0, (liveNow() - cur.slot.start) / 1000);
  const go = () => { try { audio.currentTime = at; } catch {} };
  if (audio.readyState >= 1) go();
  else audio.addEventListener('loadedmetadata', go, { once: true });
}

function tune(force) {
  if (S.mode === 'pick') return;
  const slot = slotNow();
  if (!slot) {
    loadSchedule(S.station).then(() => slotNow() && tune(true));
    return;
  }
  const t = tracks.get(slot.id);
  if (!t) return;
  const changed = !cur || cur.track.id !== t.id || cur.slot?.start !== slot.start;
  if (changed || force) {
    cur = { track: t, slot };
    if (audio.dataset.id !== t.id) {
      audio.dataset.id = t.id;
      audio.src = absUrl(t.audioSrc);
    }
    seekLive();
    if (S.playing) audio.play().catch(() => {});
    onTrack(t);
  }
}

function playPick(t, list, label, fromRemote = false) {
  if (!t) return;
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    const q = (Array.isArray(list) && list.length ? list : [t]).map((x) => x.id).slice(0, 200);
    const qi = Math.max(0, q.indexOf(t.id));
    window.KawaiiConnect.sendCmd({ action: 'play_track', track_id: t.id, queue: q, queue_index: qi });
    return;
  }
  if (!fromRemote && !hasKp()) {
    toast("O'Z TANLOVIM · KAWAII PASS KERAK");
    return;
  }
  if (Array.isArray(list) && list.length) {
    pickQueue = list;
    if (label) pickQueueLabel = label;
  } else if (!pickQueue.length) {
    pickQueue = defaultPickQueue();
  }

  S.mode = 'pick';
  cur = { track: t, slot: null };
  if (audio.dataset.id !== t.id) {
    audio.dataset.id = t.id;
    audio.src = absUrl(t.audioSrc);
  }
  audio.currentTime = 0;
  S.playing = true;
  document.body.classList.add('is-playing');
  document.body.classList.remove('is-paused');
  audio.play().catch(() => {});
  updateModeUI();
  onTrack(t);
  syncListening();
  window.KawaiiConnect?.report(true);
}

function playNextTrack(fromEnded = false, fromRemote = false) {
  if (!fromRemote && !fromEnded && window.KawaiiConnect?.isRemote()) {
    window.KawaiiConnect.sendCmd({ action: 'next' });
    return;
  }
  if (S.mode !== 'pick' || !pickQueue.length) return;
  if (fromEnded && S.repeat === 'one') {
    audio.currentTime = 0;
    audio.play().catch(() => {});
    window.KawaiiConnect?.report(false);
    return;
  }
  const idx = cur ? pickQueue.findIndex((t) => t.id === cur.track.id) : -1;
  let nextIdx = idx + 1;
  if (S.shuffle && pickQueue.length > 1) {
    do { nextIdx = Math.floor(Math.random() * pickQueue.length); } while (nextIdx === idx);
  } else if (nextIdx >= pickQueue.length) {
    if (fromEnded && S.repeat === 'off') {
      S.playing = false;
      audio.pause();
      document.body.classList.remove('is-playing');
      document.body.classList.add('is-paused');
      syncListening();
      window.KawaiiConnect?.report(false);
      return;
    }
    nextIdx = 0;
  }
  playPick(pickQueue[nextIdx], pickQueue, undefined, fromRemote);
}

function playPrevTrack(fromRemote = false) {
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    window.KawaiiConnect.sendCmd({ action: 'prev' });
    return;
  }
  if (S.mode !== 'pick' || !pickQueue.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    window.KawaiiConnect?.report(false);
    return;
  }
  const idx = cur ? pickQueue.findIndex((t) => t.id === cur.track.id) : 0;
  playPick(pickQueue[(idx - 1 + pickQueue.length) % pickQueue.length], pickQueue, undefined, fromRemote);
}

function toggleShuffle(fromRemote = false) {
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    window.KawaiiConnect.sendCmd({ action: 'shuffle', value: !S.shuffle });
    return;
  }
  S.shuffle = !S.shuffle;
  store.set('shuffle', S.shuffle);
  updatePlaybackControlsUI();
  toast(S.shuffle ? 'ARALASH IJRO · YOQILDI' : "ARALASH IJRO · O'CHIRILDI");
  window.KawaiiConnect?.report(false);
}

function cycleRepeat(fromRemote = false) {
  const nextVal = S.repeat === 'off' ? 'all' : (S.repeat === 'all' ? 'one' : 'off');
  const nextNum = nextVal === 'one' ? 2 : (nextVal === 'all' ? 1 : 0);
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    window.KawaiiConnect.sendCmd({ action: 'repeat', value: nextNum });
    return;
  }
  S.repeat = nextVal;
  store.set('repeat', S.repeat);
  updatePlaybackControlsUI();
  toast(S.repeat === 'one' ? 'TAKRORLASH · BITTA' : (S.repeat === 'all' ? 'TAKRORLASH · HAMMASI' : "TAKRORLASH · O'CHIQ"));
  window.KawaiiConnect?.report(false);
}

function togglePlay(fromRemote = false) {
  if (!fromRemote && window.KawaiiConnect?.isRemote()) {
    window.KawaiiConnect.sendCmd({ action: 'toggle' });
    return;
  }
  S.playing = !S.playing;
  document.body.classList.toggle('is-playing', S.playing);
  document.body.classList.toggle('is-paused', !S.playing);
  if (S.playing) {
    if (S.mode === 'pick') {
      if (!cur) {
        if (!pickQueue.length) pickQueue = defaultPickQueue();
        if (pickQueue.length) playPick(pickQueue[0], pickQueue, undefined, fromRemote);
      } else audio.play().catch(() => {});
    } else {
      tune(true);
      audio.play().catch(() => {});
    }
  } else {
    audio.pause();
  }
  syncListening();
  window.KawaiiConnect?.report(S.playing);
}

$('#btnPlay').addEventListener('click', togglePlay);
$('#discToggle').addEventListener('click', () => S.view === 'efir' ? toggleFocus() : switchView('efir'));
$('#btnNext').addEventListener('click', () => playNextTrack(false));
$('#btnPrev').addEventListener('click', playPrevTrack);
$('#btnShuffle').addEventListener('click', toggleShuffle);
$('#btnRepeat').addEventListener('click', cycleRepeat);

// Live broadcast watchdog & listening stats counter
let lastStatTs = Date.now();
let countedTrackKey = null;
let trackListenAcc = 0;
setInterval(() => {
  const now = Date.now();
  if (S.playing && !audio.paused && cur?.track) {
    const dt = (now - lastStatTs) / 1000;
    if (dt > 0 && dt < 5) {
      store.set('listened', store.get('listened', 0) + dt);
      const stats = store.get('listeningStats', {});
      const st = stats[cur.track.id] || { plays: 0, seconds: 0, last: 0, radio: 0 };
      st.seconds += dt;
      st.last = now;
      if (S.mode === 'live') st.radio += dt;
      trackListenAcc += dt;
      const trackKey = `${cur.track.id}:${cur.slot?.start || 'pick'}`;
      if (trackListenAcc >= 15 && countedTrackKey !== trackKey) {
        countedTrackKey = trackKey;
        st.plays = (st.plays || 0) + 1;
        store.set('songs', store.get('songs', 0) + 1);
      }
      stats[cur.track.id] = st;
      store.set('listeningStats', stats);
    }
  }
  lastStatTs = now;

  if (S.sleepUntil) {
    const remMs = S.sleepUntil - now;
    if (remMs <= 0) {
      S.sleepUntil = 0;
      if (S.playing) togglePlay();
      toast('UYQU TAYMERI · TOʻXTATILDI');
      const sub = $('#sleepSub');
      if (sub) sub.textContent = 'Oʻchirilgan';
      $$('[data-sleep]').forEach((b) => b.classList.toggle('is-on', b.dataset.sleep === '0'));
    } else {
      const sub = $('#sleepSub');
      if (sub) {
        const mins = Math.floor(remMs / 60000);
        const secs = Math.floor((remMs % 60000) / 1000);
        sub.textContent = `${mins} daq ${String(secs).padStart(2, '0')} son qoldi`;
      }
    }
  }

  if (S.mode !== 'live' || !schedule.slots.length) return;
  const last = schedule.slots[schedule.slots.length - 1];
  if (last.start - liveNow() < 20 * 60 * 1000) loadSchedule(S.station);
  const s = slotNow();
  if (s && (!cur || s.id !== cur.track.id)) tune(true);
  else if (S.playing && cur && !audio.paused) {
    const want = (liveNow() - cur.slot.start) / 1000;
    if (Math.abs(audio.currentTime - want) > 3) seekLive();
  }
}, 1000);

/* ───────────── Track Update: Meta, Queue, Lyrics, Info, MediaSession */
let parsedLyrics = [];
let activeLyricIdx = -1;
let lyrManualUntil = 0;

function scrollActiveLyric(smooth = true) {
  if (activeLyricIdx < 0) return;
  const box = $('#lyrLines');
  const lines = $$('.lyr-line', box);
  const el = lines[activeLyricIdx];
  if (!box || !el) return;
  const target = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
  box.scrollTo({ top: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
}

(() => {
  const box = $('#lyrLines');
  const syncBtn = $('#btnLyrSync');
  const markManual = () => {
    lyrManualUntil = Date.now() + 4000;
    if (S.karaoke && activeLyricIdx >= 0 && syncBtn) syncBtn.hidden = false;
  };
  box?.addEventListener('wheel', markManual, { passive: true });
  box?.addEventListener('touchstart', markManual, { passive: true });
  syncBtn?.addEventListener('click', () => {
    lyrManualUntil = 0;
    syncBtn.hidden = true;
    scrollActiveLyric(true);
  });
})();

function parseLrc(src) {
  if (!src) return [];
  const re = /^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/;
  const timed = [], plain = [];
  for (const line of String(src).split(/\r?\n/)) {
    const m = re.exec(line);
    if (m) {
      const text = m[3].trim();
      if (text) timed.push({ t: parseInt(m[1], 10) * 60 + parseFloat(m[2]), text });
    } else if (line.trim() && !/^\s*\[[a-z]+:/i.test(line)) {
      plain.push({ t: -1, text: line.trim() });
    }
  }
  return timed.length ? timed.sort((a, b) => a.t - b.t) : plain;
}

function renderLyrics(t) {
  const langs = [];
  if (t?.lyrics?.romaji) langs.push(['romaji', 'Romaji']);
  if (t?.lyrics?.kanji) langs.push(['kanji', 'Kanji']);
  if (t?.lyrics?.romaji && t?.lyrics?.kanji) langs.push(['both', 'Juft']);
  if (t?.lyrics?.uzbek) langs.push(['uzbek', 'Oʻzbekcha']);

  const langBtn = $('#langBtn');
  if (langs.length > 1) {
    if (!langs.some(([k]) => k === S.lang)) S.lang = langs[0][0];
    const curInfo = langs.find(([k]) => k === S.lang) || langs[0];
    langBtn.hidden = false;
    langBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg><span class="lang-lbl">${esc(curInfo[1])}</span>`;
    langBtn.classList.toggle('is-alt', S.lang !== 'romaji');
    langBtn.title = `Matn: ${curInfo[1]} (almashtirish)`;
    langBtn.onclick = () => {
      const idx = langs.findIndex(([k]) => k === S.lang);
      S.lang = langs[(idx + 1) % langs.length][0];
      store.set('lang', S.lang);
      renderLyrics(cur?.track);
    };
  } else {
    langBtn.hidden = true;
    if (langs.length === 1) S.lang = langs[0][0];
  }

  let subLines = null;
  let src = '';
  if (S.lang === 'both' && t?.lyrics?.romaji && t?.lyrics?.kanji) {
    src = t.lyrics.romaji;
    subLines = parseLrc(t.lyrics.kanji);
  } else {
    src = t?.lyrics?.[S.lang] || t?.lyrics?.romaji || t?.lyrics?.kanji || t?.lyrics?.uzbek || '';
  }
  parsedLyrics = parseLrc(src);
  activeLyricIdx = -1;
  lyrManualUntil = 0;
  const syncBtn = $('#btnLyrSync');
  if (syncBtn) syncBtn.hidden = true;

  const box = $('#lyrLines');
  if (!parsedLyrics.length) {
    box.innerHTML = `<div class="empty-msg">Bu qoʻshiq uchun matn yoʻq</div>`;
    return;
  }
  const timed = parsedLyrics[0].t >= 0;
  const pick = S.mode === 'pick';
  box.innerHTML = parsedLyrics.map((l, i) => {
    let subHtml = '';
    if (subLines && subLines.length) {
      let match = null;
      if (timed && l.t >= 0) {
        let bestDiff = 0.65;
        for (const sl of subLines) {
          if (sl.t < 0) continue;
          const d = Math.abs(sl.t - l.t);
          if (d <= bestDiff) { bestDiff = d; match = sl; }
        }
      } else if (subLines.length === parsedLyrics.length) {
        match = subLines[i];
      }
      if (match && match.text && match.text !== l.text) {
        subHtml = `<span class="lyr-sub">${esc(match.text)}</span>`;
      }
    }
    return `<div class="lyr-line ${timed ? '' : 'is-plain'} ${pick && timed ? 'is-pick' : ''}" data-idx="${i}">${esc(l.text)}${subHtml}</div>`;
  }).join('');

  if (pick && timed) {
    $$('.lyr-line', box).forEach((el) => {
      el.addEventListener('click', () => {
        const line = parsedLyrics[Number(el.dataset.idx)];
        if (line && line.t >= 0) audio.currentTime = line.t;
      });
    });
  }
}

function updateLyricHighlight(posSec) {
  if (!parsedLyrics.length || parsedLyrics[0].t < 0) return;
  let idx = -1;
  for (let i = 0; i < parsedLyrics.length; i++) {
    if (parsedLyrics[i].t <= posSec + 0.18) idx = i;
    else break;
  }
  if (idx === activeLyricIdx) return;
  activeLyricIdx = idx;
  const box = $('#lyrLines');
  const lines = $$('.lyr-line', box);
  lines.forEach((el, i) => {
    el.classList.toggle('is-on', i === idx);
    el.classList.toggle('is-past', idx >= 0 && i < idx);
    el.classList.toggle('is-near', idx >= 0 && (i === idx - 1 || i === idx + 1));
  });
  if (idx >= 0 && lines[idx] && S.view === 'efir' && (S.rightPane === 'lyr' || S.karaoke) && Date.now() >= lyrManualUntil) {
    const syncBtn = $('#btnLyrSync');
    if (syncBtn) syncBtn.hidden = true;
    scrollActiveLyric(true);
  }
}

function renderInfo(t) {
  const pane = $('#infoPane');
  if (!t) { pane.innerHTML = '<div class="empty-msg">Tavsif yuklanmoqda…</div>'; return; }

  let html = '';
  const info = t.info || {};
  if (info.description) html += `<p class="info-desc">${esc(info.description)}</p>`;
  if (Array.isArray(info.details)) {
    for (const d of info.details) {
      html += `<div class="info-det"><h4>${esc(d.title || '')}</h4><p>${esc(d.text || '')}</p></div>`;
    }
  }
  if (!info.description && (!info.details || !info.details.length)) {
    html += `<div class="empty-msg">Bu qoʻshiq haqida maʼlumot hali yoʻq</div>`;
  }
  pane.innerHTML = html;
}

function renderQueue() {
  const listEl = $('#queueList');
  if (S.mode === 'pick') {
    const curIdx = cur?.track ? pickQueue.findIndex((t) => t.id === cur.track.id) : 0;
    const start = Math.max(0, (curIdx >= 0 ? curIdx : 0) - 4);
    const items = pickQueue.slice(start, start + 40);
    listEl.innerHTML = items.map((t) => {
      const on = cur?.track?.id === t.id;
      return `<li class="q-item is-pick ${on ? 'is-now' : ''}" data-tid="${esc(t.id)}">
        <div class="q-cov"><img src="${absUrl(t.coverArt)}" alt="">${on ? `<div class="q-eq ${S.playing ? 'is-play' : ''}"><i></i><i></i><i></i></div>` : ''}</div>
        <div class="q-meta"><div class="q-title">${esc(t.title)}</div><div class="q-artist">${esc(t.artist)}</div></div>
        <span class="q-time">${on ? 'Hozir' : fmtTime(t.duration)}</span>
      </li>`;
    }).join('');
    $$('.q-item', listEl).forEach((el) => {
      el.addEventListener('click', () => {
        const t = tracks.get(el.dataset.tid);
        if (t) playPick(t, pickQueue);
      });
    });
    const nowEl = $('.q-item.is-now', listEl);
    if (nowEl) nowEl.scrollIntoView({ block: 'nearest' });
    return;
  }

  const now = liveNow();
  const upcoming = schedule.slots.filter((s) => s.start + s.duration > now && tracks.has(s.id)).slice(0, 18);
  if (!upcoming.length) {
    listEl.innerHTML = '<li class="empty-msg">Jadval yuklanmoqda…</li>';
    return;
  }
  listEl.innerHTML = upcoming.map((s, i) => {
    const t = tracks.get(s.id);
    const on = i === 0;
    return `<li class="q-item ${on ? 'is-now' : ''}">
      <div class="q-cov"><img src="${absUrl(t.coverArt)}" alt="">${on ? `<div class="q-eq ${S.playing ? 'is-play' : ''}"><i></i><i></i><i></i></div>` : ''}</div>
      <div class="q-meta"><div class="q-title">${esc(t.title)}</div><div class="q-artist">${esc(t.artist)}</div></div>
      <span class="q-time">${on ? 'Hozir' : hhmmTashkent(s.start)}</span>
    </li>`;
  }).join('');
}

function updateLikeUI() {
  const liked = !!(cur?.track && S.liked.has(cur.track.id));
  $('#btnLike').classList.toggle('is-liked', liked);
}

function onTrack(t) {
  if (!t) return;
  countedTrackKey = null;
  trackListenAcc = 0;
  const cov = absUrl(t.coverArt);
  vinyl.setCover(cov);
  Studio.track(t);
  $('#trackCat').textContent = (S.mode === 'pick' ? 'TANLOV · ' : '') + (t.category || 'J-POP');
  $('#trackTitle').textContent = t.title;
  $('#trackArtistBtn').textContent = t.artist;

  updateLikeUI();
  renderLyrics(t);
  renderInfo(t);
  renderQueue();
  reportPlayTimer(t.id);

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title,
        artist: t.artist,
        album: 'Kawaii Radio',
        artwork: cov ? [{ src: cov, sizes: '512x512', type: 'image/webp' }] : [],
      });
      navigator.mediaSession.setActionHandler('play', () => { if (!S.playing) togglePlay(); });
      navigator.mediaSession.setActionHandler('pause', () => { if (S.playing) togglePlay(); });
      navigator.mediaSession.setActionHandler('nexttrack', () => playNextTrack());
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrevTrack());
    } catch {}
  }
}

$('#trackArtistBtn').addEventListener('click', () => {
  if (!cur?.track) return;
  const ar=creditedArtists(cur.track.artist)[0];
  if (ar) {
    S.libPage = 'ar:' + ar.id;
    switchView('library');
  } else {
    Fifth.clearFilters();
    S.searchQ = cur.track.artist;
    if ($('#srchInp')) $('#srchInp').value = S.searchQ;
    switchView('search');
  }
});

/* ───────────── Likes & Playlists */
function toggleLike(tid = cur?.track?.id) {
  if (!tid) return;
  const now = Date.now();
  const la = store.get('likesAt', {});
  const ua = store.get('unlikedAt', {});
  if (S.liked.has(tid)) {
    S.liked.delete(tid);
    delete la[tid];
    ua[tid] = now;
    toast('SEVIMLILARDAN OʻCHIRILDI');
  } else {
    S.liked.add(tid);
    la[tid] = now;
    delete ua[tid];
    toast('SEVIMLILARGA QOʻSHILDI');
  }
  store.set('liked', [...S.liked]);
  store.set('likesAt', la);
  store.set('unlikedAt', ua);
  updateLikeUI();
  if (S.view === 'library' && !S.libPage?.startsWith('ar:')) renderLibrary();
  if(S.view==='search'&&S.libraryFilter==='liked')updateSearchResults();
  if(S.view==='profile')renderProfile(true);
  $$('.row-like[data-like]').forEach(b=>b.classList.toggle('is-liked',S.liked.has(b.dataset.like)));
  scheduleSync();
}

$('#btnLike').addEventListener('click', () => toggleLike());
$('#btnAddPl').addEventListener('click', () => { if (cur?.track) openAddToPlaylistModal(cur.track.id); });

function renderSidebarPlaylists() {
  Studio.playlists();
  if(S.view==='search'&&S.libraryFilter==='playlist')updateSearchResults();
}

function createPlaylist(name,id) {
  const pl = { id, name: name.trim() || 'Yangi pleylist', tracks: [], updated: Date.now(), plays: 0 };
  S.playlists.unshift(pl);
  store.set('playlists', S.playlists);
  renderSidebarPlaylists();
  scheduleSync();
  return id;
}

function addTrackToPlaylist(plId, tid) {
  const pl = S.playlists.find((p) => p.id === plId);
  if (!pl) return false;
  pl.tracks = pl.tracks || pl.songs || [];
  if (!pl.tracks.includes(tid)) {
    pl.tracks.push(tid);
    pl.updated = Date.now();
    store.set('playlists', S.playlists);
    renderSidebarPlaylists();
    scheduleSync();
    toast(`«${pl.name}» GA QOʻSHILDI`);
    return true;
  }
  return false;
}

function removeTrackFromPlaylist(plId, tid) {
  const pl = S.playlists.find((p) => p.id === plId);
  if (!pl) return;
  const arr = pl.tracks || pl.songs || [];
  pl.tracks = arr.filter((id) => id !== tid);
  renderSidebarPlaylists();
  pl.updated = Date.now();
  store.set('playlists', S.playlists);
  scheduleSync();
  toast(`«${pl.name}» DAN OʻCHIRILDI`);
  if (S.view === 'library' && S.libPage === 'pl:' + plId) renderLibrary();
}

function renamePlaylist(plId, newName) {
  const pl = S.playlists.find((p) => p.id === plId);
  const clean = (newName || '').trim();
  if (!pl || !clean) return;
  pl.name = clean;
  pl.updated = Date.now();
  store.set('playlists', S.playlists);
  scheduleSync();
  renderSidebarPlaylists();
  toast('PLEYLIST YANGILANDI');
  if (S.view === 'library') renderLibrary();
}

function deletePlaylist(plId) {
  S.playlists = S.playlists.filter((x) => x.id !== plId);
  plCovers.delete(plId);
  blobDB.del('plCover:'+plId);
  S.deletedPlaylists[plId] = Date.now();
  store.set('playlists', S.playlists);
  store.set('deletedPlaylists', S.deletedPlaylists);
  renderSidebarPlaylists();
  scheduleSync();
  toast('PLEYLIST OʻCHIRILDI');
  if (S.view === 'library') {
    S.libPage = null;
    renderLibrary();
  }
}

/* ───────────── Modals */
function openModal(html) {
  Collection.hideMenu();
  $('#modalBox').classList.remove('tapeModal','filterModal');
  $('#modalBox').innerHTML = html;
  $('#modalBackdrop').hidden = false;
}
function closeModal() {
  if($('#modalBox').dataset.saving)return;
  const wasFilter=$('#modalBox').classList.contains('filterModal');
  $('#modalBackdrop').hidden = true;
  if(wasFilter)$('#searchFilters')?.focus({preventScroll:true});
  $('#modalBox').classList.remove('tapeModal','filterModal');
  $('#modalBox').innerHTML = '';
}
$('#modalBackdrop').addEventListener('click', (e) => {
  if (e.target === $('#modalBackdrop')) closeModal();
});

function openCreatePlaylistModal(withTrackId=null) {
  Collection.editMix(null,withTrackId);
}

function openDeletePlaylistModal(pl) {
  openModal(`
    <div class="modal-kicker" style="color:var(--red)">TASDIQLASH</div>
    <h3 class="modal-title">Pleylistni oʻchirish</h3>
    <p class="info-desc" style="margin:10px 0 20px">«${esc(pl.name)}» pleylistini oʻchirasizmi? Bu amalni bekor qilib boʻlmaydi.</p>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button type="button" class="btn-ghost" id="mCancel">Bekor qilish</button>
      <button type="button" class="btn-primary" id="mOk" style="background:var(--red);color:#fff">Oʻchirish</button>
    </div>
  `);
  $('#mCancel').addEventListener('click', closeModal);
  $('#mOk').addEventListener('click', () => {
    closeModal();
    deletePlaylist(pl.id);
  });
}

function openAddToPlaylistModal(tid) {
  const renderRows = () => S.playlists.map((p) => {
    const arr = p.tracks || p.songs || [];
    const has = arr.includes(tid);
    return `<div class="song-row ${has ? 'is-now' : ''}" data-pid="${esc(p.id)}">
      ${collageHtml(arr,plCovers.get(p.id)||p.cover)}
      <div class="song-info"><div class="song-t">${esc(p.name)}</div><div class="song-a">${arr.length} ta qoʻshiq</div></div>
      <span class="chip">${has ? '✓ Qoʻshilgan' : '+ Qoʻshish'}</span>
    </div>`;
  }).join('');

  openModal(`
    <div class="modal-kicker">KUTUBXONA</div>
    <h3 class="modal-title">Pleylistga qoʻshish</h3>
    <div class="song-list" id="mPlList" style="max-height:260px;overflow-y:auto;margin:14px 0">${renderRows() || '<div class="empty-msg">Pleylistlar yoʻq</div>'}</div>
    <div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px">
      <button type="button" class="btn-primary" id="mNewPl">+ Yangi pleylist</button>
      <button type="button" class="btn-ghost" id="mClose">Yopish</button>
    </div>
  `);
  const bindList = () => {
    $$('.song-row', $('#mPlList')).forEach((el) => {
      el.addEventListener('click', () => {
        const pid = el.dataset.pid;
        const pl = S.playlists.find((x) => x.id === pid);
        const arr = pl?.tracks || pl?.songs || [];
        if (arr.includes(tid)) removeTrackFromPlaylist(pid, tid);
        else addTrackToPlaylist(pid, tid);
        if(S.view==='library'&&!S.libPage)renderLibrary();
        $('#mPlList').innerHTML = renderRows();
        bindList();
      });
    });
  };
  bindList();
  $('#mClose').addEventListener('click', closeModal);
  $('#mNewPl').addEventListener('click', () => openCreatePlaylistModal(tid));
}

let chatUnreadCount = 0;
function updateChatUnreadUI() {
  const el = $('#chatUnread');
  if (!el) return;
  if (chatUnreadCount > 0) {
    el.hidden = false;
    el.textContent = chatUnreadCount > 99 ? '99+' : String(chatUnreadCount);
  } else {
    el.hidden = true;
  }
}
function clearChatUnread() {
  chatUnreadCount = 0;
  updateChatUnreadUI();
}

/* ───────────── Navigation & Views */
function switchView(view) {
  Collection.hideMenu();
  if (view !== 'efir' && S.karaoke) toggleKaraoke(false);
  if (S.focus && view !== 'efir') toggleFocus(false,false);
  if(view==='library' && S.view!=='library' && S.libPage?.startsWith('ar:')){
    ArtistPage.remember(S.view,S.libPage);$('#libraryRoot').dataset.from=S.view;
  }
  S.view = view;
  document.body.classList.toggle('is-overlay', view !== 'efir');
  $$('.tb-nav-btn[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('is-on', v.id === 'view-' + view));

  const chatWidget = $('#chatWidget');
  if (view === 'efir' && S.rightPane === 'chat') {
    chatWidget.hidden = false;
    $('#sideChatSlot').appendChild(chatWidget);
    clearChatUnread();
    scrollChatBottom();
  } else {
    chatWidget.hidden = true;
  }

  Studio.navigate(view);
  if (view === 'library') renderLibrary();
  if (view === 'search') renderSearch();
  if (view === 'profile') renderProfile();
  if (view === 'settings') renderSettings();
  syncPaneInfoClass();
  syncListening();
}

$('#btnHomeBrand')?.addEventListener('click', () => switchView('efir'));
$$('.tb-nav-btn[data-view]').forEach((b) => {
  b.addEventListener('click', () => {
    const target = b.dataset.view;
    if (target === 'library' && S.view === 'library' && S.libPage) {
      S.libPage = null;
      renderLibrary();
      return;
    }
    if (S.view === target) { switchView('efir'); return; }
    if (target === 'library') S.libPage = null;
    switchView(target);
  });
});

$$('#rightTabs .r-tab').forEach((b) => {
  b.addEventListener('click', () => {
    S.rightPane = b.dataset.pane;
    $$('#rightTabs .r-tab').forEach((t) => t.classList.toggle('is-on', t.dataset.pane === S.rightPane));
    $$('.r-pane').forEach((p) => p.classList.toggle('is-on', p.id === 'pane-' + S.rightPane));
    syncPaneInfoClass();
    const chatWidget = $('#chatWidget');
    if (S.rightPane === 'chat' && S.view === 'efir') {
      chatWidget.hidden = false;
      $('#sideChatSlot').appendChild(chatWidget);
      clearChatUnread();
      scrollChatBottom();
    } else {
      chatWidget.hidden = true;
    }
    syncListening();
  });
});

/* ───────────── Radio Catalog Extra APIs (Plays, Monthly Listeners, Discography) */
let radioPlaysCache = { data: null, at: 0 };
async function getRadioPlays() {
  const now = Date.now();
  if (radioPlaysCache.data && now - radioPlaysCache.at < 10 * 60 * 1000) return radioPlaysCache.data;
  try {
    const r = await fetch(API + '/chat/stats');
    if (r.ok) {
      const j = await r.json();
      radioPlaysCache = { data: j.plays || {}, at: now };
      return radioPlaysCache.data;
    }
  } catch {}
  return radioPlaysCache.data || {};
}

const radioDiscoCache = new Map();
async function getRadioDisco(deezerId) {
  if (!deezerId) return null;
  if (radioDiscoCache.has(deezerId)) return radioDiscoCache.get(deezerId);
  try {
    const r = await fetch(`${API}/files/data/disco-${deezerId}.json`);
    if (r.ok) {
      const j = await r.json();
      radioDiscoCache.set(deezerId, j);
      return j;
    }
  } catch {}
  return null;
}

const radioMonthlyCache = new Map();
async function getRadioMonthly(arId, songIds) {
  if (!songIds.length) return 0;
  if (radioMonthlyCache.has(arId)) return radioMonthlyCache.get(arId);
  try {
    const r = await fetch(`${API}/chat/listeners?ids=${encodeURIComponent(songIds.slice(0, 400).join(','))}`);
    if (r.ok) {
      const j = await r.json();
      if (typeof j.n === 'number') {
        radioMonthlyCache.set(arId, j.n);
        return j.n;
      }
    }
  } catch {}
  return null;
}

function artistTracks(ar) {
  return catalogByArtist.get(ar.id)||[];
}

/* ───────────── Kutubxona View */
function songRowHtml(t, opts = {}) {
  const on = cur?.track?.id === t.id;
  return `<div class="song-row ${on ? 'is-now' : ''}" data-tid="${esc(t.id)}">
    ${opts.num != null ? `<span class="song-num">${opts.num}</span>` : ''}
    <img class="song-cov" src="${esc(safeMediaUrl(t.coverArt)||'assets/scene-night.webp')}" alt="" loading="${opts.num<=10?'eager':'lazy'}">
    <div class="song-info">
      <div class="song-t">${esc(t.title)}</div>
      <div class="song-a">${esc(opts.sub || t.artist)}</div>
    </div>
    ${opts.plays ? `<span class="song-plays">${opts.plays}×</span>` : `<span class="song-cat">${esc(t.category || '')}</span>`}
    <button type="button" class="act-btn row-like ${S.liked.has(t.id) ? 'is-liked' : ''}" data-like="${esc(t.id)}" title="Sevimli">
      <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
    </button>
    <button type="button" class="act-btn row-add" data-add="${esc(t.id)}" title="Pleylistga">
      <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
    </button>
    ${opts.removePlId ? `<button type="button" class="act-btn row-rem" data-rem-pl="${esc(opts.removePlId)}" data-rem-tid="${esc(t.id)}" title="Pleylistdan oʻchirish">×</button>` : ''}
    <span class="song-dur">${fmtTime(t.duration)}</span>
  </div>`;
}

function bindSongRows(root, list, label) {
  $$('.song-row[data-tid]', root).forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const t = tracks.get(el.dataset.tid);
      if (t) playPick(t, list, label);
    });
  });
  $$('.row-like', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); toggleLike(b.dataset.like); }));
  $$('.row-add', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openAddToPlaylistModal(b.dataset.add); }));
  $$('.row-rem', root).forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    removeTrackFromPlaylist(b.dataset.remPl, b.dataset.remTid);
  }));
}

function collageHtml(songIds, customCover) {
  const safeCov = safeMediaUrl(customCover, true);
  if (safeCov) {
    return `<div class="pl-art"><img src="${esc(safeCov)}" alt=""></div>`;
  }
  const imgs = (songIds || []).map((id) => safeMediaUrl(tracks.get(id)?.coverArt)).filter(Boolean).slice(0, 4);
  if (imgs.length >= 4) {
    return `<div class="pl-art grid2">${imgs.map((c) => `<img src="${esc(c)}" alt="">`).join('')}</div>`;
  }
  if (imgs.length >= 1) {
    return `<div class="pl-art"><img src="${esc(imgs[0])}" alt=""></div>`;
  }
  return `<div class="pl-art" style="color:var(--fg-50)">♪</div>`;
}

function renderReleaseCards(releases, arId) {
  return `<div class="rel-grid">${releases.map((r) => {
    const cov = safeMediaUrl(r.cover || r.thumb);
    const kind = r.type === 'single' ? 'Singl' : (r.type === 'ep' ? 'EP' : 'Albom');
    const oursCount = (r.tracks || []).filter((rt) => rt.track && tracks.has(rt.track)).length;
    return `<div class="rel-card" data-rel="${esc(r.id)}" data-arid="${esc(arId)}">
      <div class="rel-art" style="${cov ? `background-image:url('${esc(cov)}')` : ''}">
        ${cov ? '' : '<span>♪</span>'}
        ${oursCount ? `<span class="rel-ours">${oursCount} ▶</span>` : ''}
      </div>
      <div class="rel-title">${esc(r.title)}</div>
      <div class="rel-meta">${r.year ? r.year + ' · ' : ''}${kind}</div>
    </div>`;
  }).join('')}</div>`;
}

async function renderLibrary() {
  const root = $('#libraryRoot');
  const p = S.libPage;
  Studio.library(p);

  if(p==='liked'){Fifth.liked(root);return}
  if (p === 'all') {
    const label = 'Barcha qoʻshiqlar';
    const list = [...tracks.values()];
    root.innerHTML = `
      <div class="pg-head">
        <div>
          <h2 class="pg-title">${label}</h2>
          <div class="pg-sub">${list.length} ta qoʻshiq</div>
        </div>
        ${list.length ? `
          <div style="display:flex;gap:8px">
            <button type="button" class="btn-primary" id="libPlayAll">▶ Ijro etish</button>
            <button type="button" class="btn-ghost" id="libShuffle">Aralash</button>
          </div>
        ` : ''}
      </div>
      <div class="song-list">${list.length ? list.map((t) => songRowHtml(t)).join('') : '<div class="empty-msg">Hozircha boʻsh</div>'}</div>
    `;
    $('#libPlayAll')?.addEventListener('click', () => playPick(list[0], list, label));
    $('#libShuffle')?.addEventListener('click', () => {
      const shuf = [...list].sort(() => Math.random() - 0.5);
      playPick(shuf[0], shuf, label);
    });
    bindSongRows(root, list, label);
    return;
  }

  if (p === 'artists') {
    Collection.directory(root);
    return;
  }

  if (p && p.startsWith('pl:')) {
    const plId = p.slice(3);
    const pl = S.playlists.find((x) => x.id === plId);
    if (!pl) { S.libPage = null; renderLibrary(); return; }
    const arr = pl.tracks || pl.songs || [];
    const list = arr.map((id) => tracks.get(id)).filter(Boolean);
    const totalSec = list.reduce((s, t) => s + (t.duration || 0), 0);
    Collection.playlist(root,pl,list,totalSec);
    $('#libPlayAll')?.addEventListener('click', () => playPick(list[0], list, pl.name));
    $('#libShuffle')?.addEventListener('click', () => {
      const shuf = [...list].sort(() => Math.random() - 0.5);
      playPick(shuf[0], shuf, pl.name);
    });
    bindSongRows(root, list, pl.name);
    return;
  }

  if (p && p.startsWith('al:')) {
    const [, arId, relId] = p.split(':');
    const ar = artistsById.get(arId);
    if (!ar) { S.libPage = null; renderLibrary(); return; }
    root.innerHTML = `<div class="empty-msg">Reliz yuklanmoqda…</div>`;
    const disco = await getRadioDisco(ar.deezer);
    if (S.libPage !== p) return;
    const rel = disco?.releases?.find((r) => String(r.id) === String(relId));
    if (!rel) { S.libPage = 'ar:' + arId; renderLibrary(); return; }

    const cov = safeMediaUrl(rel.cover || rel.thumb);
    const kind = rel.type === 'single' ? 'SINGL' : (rel.type === 'ep' ? 'EP' : 'ALBOM');
    const oursSongs = (rel.tracks || []).map((rt) => (rt.track ? tracks.get(rt.track) : null)).filter(Boolean);

    root.innerHTML = `
      <div class="ar-stage">
        ${cov ? `<div class="ar-atmo" style="background-image:url('${esc(cov)}')"></div>` : ''}
        <div class="ar-stage-grid is-album">
          <div class="ar-portrait" style="${cov ? `background-image:url('${esc(cov)}')` : ''}">${cov ? '' : '♪'}</div>
          <div class="ar-head-col">
            <div class="ar-kicker-row">
              <span class="ar-tag-mono">${kind}</span>
              ${rel.year ? `<span class="ar-meta-dot">·</span><span class="ar-meta-mono">${rel.year}</span>` : ''}
              <span class="ar-meta-dot">·</span>
              <span class="ar-meta-mono">${(rel.tracks || []).length} ta qoʻshiq</span>
            </div>
            <h2 class="ar-title">${esc(rel.title)}</h2>
            <div class="ar-sub-row">
              <button type="button" class="btn-link" id="alArtistBtn" style="font-size:14px">${esc(ar.name)}</button>
              ${oursSongs.length ? `<span class="ar-meta-mono"> · ${oursSongs.length} ta radioda</span>` : ''}
            </div>
            ${oursSongs.length ? `
              <div class="ar-actions-bar">
                <button type="button" class="btn-primary" id="alPlayAll">▶ Tinglash</button>
                <button type="button" class="btn-ghost" id="alShuffle">Aralash</button>
              </div>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="ar-sec">
        <div class="ar-sec-head"><h3 class="ar-sec-title">Qoʻshiqlar roʻyxati</h3></div>
        <div class="song-list">
          ${(rel.tracks || []).map((rt, idx) => {
            const t = rt.track ? tracks.get(rt.track) : null;
            if (t) return songRowHtml(t, { num: rt.n || idx + 1 });
            return `<div class="song-row is-unavail">
              <span class="song-num">${rt.n || idx + 1}</span>
              <div class="song-info">
                <div class="song-t">${esc(rt.title || 'Nomaʼlum')}</div>
                <div class="song-a">Katalogda hozircha yoʻq</div>
              </div>
              <span class="song-dur">${fmtTime(rt.duration || 0)}</span>
            </div>`;
          }).join('')}
        </div>
      </div>
    `;
    $('#alArtistBtn')?.addEventListener('click', () => { S.libPage = 'ar:' + arId; renderLibrary(); });
    $('#alPlayAll')?.addEventListener('click', () => playPick(oursSongs[0], oursSongs, rel.title));
    $('#alShuffle')?.addEventListener('click', () => {
      const shuf = [...oursSongs].sort(() => Math.random() - 0.5);
      playPick(shuf[0], shuf, rel.title);
    });
    bindSongRows(root, oursSongs, rel.title);
    return;
  }

  if (p && p.startsWith('ar:')) {
    const ar = artistsById.get(p.slice(3));
    if (!ar) { S.libPage = null; renderLibrary(); return; }
    ArtistPage.render(root,ar);
    return;
  }

  Collection.home(root);
}

/* ───────────── Qidiruv View */
function renderSearch() {
  const root = $('#searchRoot');
  if (!$('#srchInp', root)) {
    root.innerHTML = `
      <h2 class="pg-title">Qidiruv</h2>
      <div class="srch-hero">
        <svg class="srch-ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text" id="srchInp" aria-label="Qidiruv" placeholder="Qoʻshiq, ijrochi yoki janr qidiring…" value="${esc(S.searchQ)}">
        <span class="srch-cnt" id="srchCount"></span>
        <button type="button" class="search-clear" id="srchClear" title="Tozalash" ${S.searchQ ? '' : 'hidden'}>×</button>
      </div>
      <div class="srch-rail">
        <div class="u-tabs" style="border-bottom:0">
          <button type="button" class="u-tab ${S.searchStation === 'all' ? 'is-on' : ''}" data-st="all">Barchasi</button>
          <button type="button" class="u-tab ${S.searchStation === 'jpop' ? 'is-on' : ''}" data-st="jpop">J-POP</button>
          <button type="button" class="u-tab ${S.searchStation === 'ost' ? 'is-on' : ''}" data-st="ost">OST</button>
          <button type="button" class="u-tab ${S.searchStation === 'riot' ? 'is-on' : ''}" data-st="riot">RIOT</button>
        </div>
        <button id="searchFilters" aria-haspopup="dialog" aria-label="Filtrlar" title="Filtrlar">${Fifth.icon('filter')}<b hidden></b></button>
      </div>
      <div id="appliedFilters"></div>
      <div id="srchRes"></div>
    `;
    const inp = $('#srchInp', root);
    const clr = $('#srchClear', root);
    inp.addEventListener('input', (e) => {
      S.searchQ = e.target.value;
      S.searchLimit = 50;
      clr.hidden = !S.searchQ;
      updateSearchResults();
    });
    clr.addEventListener('click', () => {
      S.searchQ = '';
      S.searchLimit = 50;
      inp.value = '';
      clr.hidden = true;
      inp.focus();
      updateSearchResults();
    });
    $$('[data-st]', root).forEach((b) => b.addEventListener('click', () => {
      S.searchStation = b.dataset.st;
      S.searchLimit = 50;
      $$('[data-st]', root).forEach((x) => x.classList.toggle('is-on', x.dataset.st === S.searchStation));
      updateSearchResults();
    }));
    $('#searchFilters').onclick=()=>Fifth.filterPanel();
  }
  updateSearchResults();
  setTimeout(() => {if(S.view==='search'&&$('#modalBackdrop').hidden)$('#srchInp',root)?.focus()},30);
}

function updateSearchResults() {
  const box = $('#srchRes');
  if (!box) return;
  const q = S.searchQ.trim().toLowerCase();
  const matched=Fifth.selectTracks(S);
  Fifth.showFilters();
  const total = matched.length;
  const shown = matched.slice(0, S.searchLimit);
  const cntEl = $('#srchCount');
  if (cntEl) cntEl.textContent = `${total} ta`;

  const filtered=Fifth.restricted();
  const artistIds=filtered?new Set(matched.flatMap(t=>creditedArtists(t.artist).map(a=>a.id))):null;
  const arStrip=topArtistsCache.filter(a=>(!filtered||artistIds.has(a.id))&&(!q||[a.name,...(a.aliases||[])].some(n=>n.toLowerCase().includes(q)))).slice(0,14);
  const arHeading=q||filtered?'IJROCHILAR':'MASHHUR IJROCHILAR';

  let html = '';
  if (arStrip.length) {
    html += `<div class="set-kicker" style="margin:18px 0 12px">${arHeading}</div><div class="ar-row">${arStrip.map((a) => `
      <div class="ar-bubble" data-ar="${esc(a.id)}">
        ${Studio.portrait(a)}
        <div class="ar-name">${esc(a.name)}</div>
      </div>`).join('')}</div>`;
  }
  html += `<div class="set-kicker" style="margin:20px 0 8px">QOʻSHIQLAR · ${total}</div><div class="song-list">${shown.length ? shown.map((t) => songRowHtml(t)).join('') : '<div class="empty-msg">Hech narsa topilmadi</div>'}</div>`;
  if (total > shown.length) {
    html += `<div style="display:flex;justify-content:center;margin-top:16px"><button type="button" class="btn-ghost" id="srchMoreBtn">Koʻproq koʻrsatish (${total - shown.length} ta qoldi)</button></div>`;
  }
  box.innerHTML = html;
  Studio.result(box, q, matched);
  for(const img of $$('.ar-bubble img',box)){
    img.onerror=()=>{
      img.onerror=null;
      const ar=artistsById.get(img.closest('[data-ar]').dataset.ar);
      const alt=ar&&safeMediaUrl(artistTracks(ar)[0]?.coverArt);
      if(alt&&alt!==img.src)img.src=alt;else img.remove();
    };
  }

  $('#srchMoreBtn', box)?.addEventListener('click', () => {
    S.searchLimit += 100;
    updateSearchResults();
  });
  $$('.ar-bubble', box).forEach((el) => el.addEventListener('click', () => { S.libPage = 'ar:' + el.dataset.ar; switchView('library'); }));
  bindSongRows(box, matched, S.searchQ ? `Qidiruv: ${S.searchQ}` : 'Qidiruv');
}

/* ───────────── Chat WebSocket & Kawaii ID */
function chatId() {
  let id = store.get('chat', null);
  if (!id) {
    const r = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
    id = { uid: 'desk-' + r(8), key: r(24) };
    store.set('chat', id);
  }
  return id;
}

function avatarUrl(a) {
  if (!a || typeof a !== 'string') return '';
  if (a.startsWith('k:')) return safeMediaUrl(a.slice(2), false);
  if (a.startsWith('u:')) {
    const p = a.split(':');
    if (p.length >= 3 && /^[a-zA-Z0-9_-]{1,64}$/.test(p[1]) && /^[0-9]{1,20}$/.test(p[2])) {
      return `${API}/files/avatars/${p[1]}.jpg?v=${p[2]}`;
    }
  }
  return '';
}

const INKS = ['#ffcf7a', '#7fe9ff', '#ff9fd8', '#9dff9a', '#c8b0ff', '#ffa98a'];
function nameInk(n) { let h = 0; for (const c of String(n || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return INKS[h % INKS.length]; }

/* ───────────── Unified Kawaii Chat (wss://chat.kawaii.uz/v1/ws via Rust bridge) */
const KCHAT_CDN = 'https://cdn.kawaii.uz/kawaii-id-media/id/stickers/';
const STICKER_KEY_RE = /^[a-zA-Z0-9_-]{4,32}$/;
const QUICK_REACT = ['❤️', '🔥', '😂', '😭', '👍'];

let kchatOnline = false;
let kchatReady = false;
let kchatYou = { kawaii_id: null, role: 'guest', can_write: false, muted_until: null, mute_reason: null };
let kchatRoom = { slow_mode: 0, locked: false, pin: null };
let kchatHasMore = false;
let kchatLoadingOlder = false;
let kchatReadSent = 0;
let kchatReadTimer = null;
let kchatListenersBound = false;
let replyTo = null;
let editMsg = null;
const msgMap = new Map();
const myReactions = new Map();
const typingUsers = new Map();
let typingCleanTimer = null;
let lastTypingSent = 0;
let chatScrollUnread = 0;
let pinnedMsgMeta = null;

function kchatSend(obj) {
  if (!kchatOnline || !tauri?.core) return false;
  invoke('kchat_send', { payload: JSON.stringify(obj) }).catch(() => {});
  return true;
}

function setStickersOpen(open) {
  const tray = $('#chStickers');
  const btn = $('#chStickerBtn');
  if (!tray) return;
  tray.hidden = !open;
  btn?.classList.toggle('is-on', !!open);
  updateChatScrollBtn();
}

async function loadStickers() {
  const tray = $('#chStickers');
  if (!tray) return;
  try {
    const raw = await invoke('kchat_stickers');
    const j = raw ? JSON.parse(raw) : {};
    const packs = Array.isArray(j.data) ? j.data : (Array.isArray(j.packs) ? j.packs : (Array.isArray(j) ? j : []));
    const keys = [];
    for (const p of packs) {
      const list = Array.isArray(p.stickers) ? p.stickers : (Array.isArray(p.items) ? p.items : []);
      for (const item of list) {
        const key = typeof item === 'string' ? item : (item?.key || item?.id || '');
        if (STICKER_KEY_RE.test(key) && !keys.includes(key)) keys.push(key);
      }
    }
    if (!keys.length) {
      tray.innerHTML = `
        <div class="ch-stk-head">
          <span class="ch-stk-title">STIKERLAR</span>
          <button type="button" class="ch-stk-close" id="chStkClose" title="Yopish">×</button>
        </div>
        <div class="ch-empty-stk">Sizda hali stiker toʻplami yoʻq. Kawaii Marketʼdan olishingiz mumkin.</div>
      `;
      $('#chStkClose', tray)?.addEventListener('click', () => setStickersOpen(false));
      return;
    }
    const itemsHtml = keys.map((key) =>
      `<button type="button" class="ch-stk-btn" data-st="${esc(key)}"><img src="${KCHAT_CDN}${esc(key)}.webp" alt="" loading="lazy"></button>`
    ).join('');
    tray.innerHTML = `
      <div class="ch-stk-head">
        <span class="ch-stk-title">STIKERLAR</span>
        <span class="ch-stk-cnt">${keys.length} ta</span>
        <button type="button" class="ch-stk-close" id="chStkClose" title="Yopish">×</button>
      </div>
      <div class="ch-stk-grid">${itemsHtml}</div>
    `;
    $('#chStkClose', tray)?.addEventListener('click', () => setStickersOpen(false));
    $$('.ch-stk-btn', tray).forEach((b) => {
      b.addEventListener('click', () => {
        sendChat({ kind: 'sticker', body: b.dataset.st });
        setStickersOpen(false);
      });
    });
  } catch {}
}

document.addEventListener('mousedown', (e) => {
  const tray = $('#chStickers');
  if (tray && !tray.hidden && !e.target.closest('#chStickers, #chStickerBtn')) {
    setStickersOpen(false);
  }
});

function updateChatAuthUI() {
  const form = $('#chForm');
  const gate = $('#chGuestGate');
  const gateSpan = gate?.querySelector('span');
  const gateBtn = $('#chGuestLogin');
  const staff = kchatYou.role === 'moderator' || kchatYou.role === 'admin';
  const signedIn = !!kchatYou.kawaii_id;
  const muted = !!(signedIn && !kchatYou.can_write && kchatYou.muted_until);
  const locked = !!(signedIn && kchatRoom.locked && !staff);
  const canWrite = signedIn && kchatYou.can_write && !locked;

  if (form) form.hidden = !canWrite;
  if (gate) gate.hidden = canWrite || !kchatReady;
  if (gateSpan && gateBtn) {
    if (!signedIn) {
      gateSpan.textContent = kid.acc
        ? 'Umumiy chatda yozish uchun Kawaii ID sessiyasini yangilang'
        : 'Umumiy chatda yozish uchun Kawaii ID bilan kiring';
      gateBtn.textContent = kid.acc ? 'Kirishni yangilash' : 'Kirish';
      gateBtn.hidden = false;
    } else if (muted) {
      gateSpan.textContent = kchatYou.mute_reason ? `Yozish cheklangan: ${kchatYou.mute_reason}` : 'Yozish vaqtincha cheklangan';
      gateBtn.hidden = true;
    } else if (locked) {
      gateSpan.textContent = 'Chat vaqtincha yopilgan';
      gateBtn.hidden = true;
    }
  }
  if (!canWrite) {
    setStickersOpen(false);
    clearChatDraftMode();
  }
}

function clearChatDraftMode() {
  replyTo = null;
  editMsg = null;
  const rep = $('#chReply');
  if (rep) rep.hidden = true;
}

$('#chGuestLogin')?.addEventListener('click', kidLogin);

function renderTypingBar() {
  const el = $('#chTyping');
  if (!el) return;
  const now = Date.now();
  for (const [id, info] of typingUsers.entries()) {
    if (info.until <= now) typingUsers.delete(id);
  }
  const names = [...typingUsers.values()].map((x) => x.name).filter(Boolean);
  if (!names.length) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = names.length === 1 ? `${names[0]} yozmoqda…` : `${names.slice(0, 2).join(', ')} yozmoqda…`;
}

function sanitizeChatHtml(raw) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(raw || '');
  function walk(node) {
    if (node.nodeType === 3) return esc(node.nodeValue || '');
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    const inner = Array.from(node.childNodes).map(walk).join('');
    if (tag === 'br') return '<br>';
    if (tag === 'b' || tag === 'strong') return `<b>${inner}</b>`;
    if (tag === 'i' || tag === 'em') return `<i>${inner}</i>`;
    if (tag === 'u') return `<u>${inner}</u>`;
    if (tag === 's' || tag === 'del') return `<s>${inner}</s>`;
    if (tag === 'blockquote') return `<blockquote class="ch-bq">${inner}</blockquote>`;
    if (tag === 'span' && node.classList.contains('spoiler')) {
      return `<span class="ch-spoiler" role="button" tabindex="0">${inner}</span>`;
    }
    if (tag === 'a') {
      const href = safeMediaUrl(node.getAttribute('href') || '', false);
      if (href) return `<a class="ch-link" href="${esc(href)}" data-ext="${esc(href)}">${inner || esc(href)}</a>`;
    }
    return inner;
  }
  return Array.from(tpl.content.childNodes).map(walk).join('');
}

function stripChatPreview(kind, body) {
  if (kind === 'sticker') return '[stiker]';
  if (kind === 'track') {
    const t = tracks.get(String(body || '').trim());
    return t ? `♪ ${t.title} — ${t.artist}` : '[qoʻshiq]';
  }
  if (kind === 'title') {
    const first = String(body || '').split('\n')[0].trim();
    return first || '[havola]';
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = String(body || '').replace(/<span class="spoiler">[\s\S]*?<\/span>/gi, '[spoyler]');
  return (tpl.content.textContent || '').replace(/\s+/g, ' ').trim();
}

async function openAuthorCardModal(a) {
  if (!a) return;
  const av = safeMediaUrl(a.avatar_url || '', false);
  const name = a.display_name || a.username || 'Foydalanuvchi';
  const roleTag = a.role === 'admin'
    ? '<span class="prof-badge is-adm">ADMIN</span>'
    : (a.role === 'moderator' ? '<span class="prof-badge is-adm">MOD</span>' : '');
  openModal(`
    <div class="uc-head">
      <div class="uc-av" style="${av ? cssBg(av) : ''}">${av ? '' : esc(name[0].toUpperCase())}</div>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span style="font-family:var(--display);font-size:17px;font-weight:700">${esc(name)}</span>
          ${roleTag}
        </div>
        ${a.kawaii_pass ? `<div class="pr-kp-row is-compact"><span class="pr-kp-tag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z"/></svg><span>KAWAII PASS</span></span></div>` : ''}
        <div style="font-size:12px;color:var(--fg-50);margin-top:2px">
          ${a.username ? '@' + esc(a.username) : ''}
        </div>
        <div id="ucBadges" style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
          ${a.level ? `<span class="chip" style="color:var(--p);border-color:var(--p-25)">LVL ${Number(a.level)}</span>` : ''}
        </div>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      ${a.username ? `<button type="button" class="btn-ghost" id="ucOpenKid">Kawaii ID ↗</button>` : ''}
      <button type="button" class="btn-primary" id="ucClose">Yopish</button>
    </div>
  `);
  $('#ucClose')?.addEventListener('click', closeModal);
  $('#ucOpenKid')?.addEventListener('click', () => invoke('open_external_url', { url: `https://id.kawaii.uz/u/${encodeURIComponent(a.username || '')}` }));
  if (a.username) {
    try {
      const [st, txt] = await invoke('kid_public', { username: a.username });
      if (st === 200) {
        const pub = JSON.parse(txt)?.account || JSON.parse(txt);
        const rank = pub?.rank?.display_label || pub?.displayLabel;
        const box = $('#ucBadges');
        if (box && rank) box.insertAdjacentHTML('beforeend', `<span class="chip">${esc(rank)}</span>`);
      }
    } catch {}
  }
}

function msgHtml(m) {
  const id = Number(m.id);
  msgMap.set(id, m);
  const a = m.author || {};
  const authorName = a.display_name || a.username || 'Mehmon';
  const av = safeMediaUrl(a.avatar_url || '', false);
  const tsMs = Date.parse(m.created_at || '') || Date.now();
  const time = new Date(tsMs).toTimeString().slice(0, 5);
  const isSticker = m.kind === 'sticker';
  let body = '';

  if (isSticker) {
    const key = String(m.body || '').trim();
    if (STICKER_KEY_RE.test(key)) {
      body = `<img class="ch-st" src="${KCHAT_CDN}${esc(key)}.webp" alt="" loading="lazy">`;
    } else {
      body = `<div class="ch-txt">[stiker]</div>`;
    }
  } else if (m.kind === 'track') {
    const tr = tracks.get(String(m.body || '').trim());
    if (tr) {
      body = `<button type="button" class="ch-card ch-track-card" data-play-tid="${esc(tr.id)}">
        <img src="${esc(safeMediaUrl(tr.coverArt) || 'assets/scene-night.webp')}" alt="">
        <span><b>${esc(tr.title)}</b><small>${esc(tr.artist)}</small></span>
      </button>`;
    } else {
      body = `<div class="ch-txt">♪ ${esc(m.body || 'Qoʻshiq')}</div>`;
    }
  } else if (m.kind === 'title') {
    const parts = String(m.body || '').split('\n');
    const title = (parts[0] || '').trim();
    const href = safeMediaUrl((parts[1] || '').trim(), false);
    if (href) {
      let host = 'kawaii.uz';
      try { host = new URL(href).hostname; } catch {}
      body = `<a class="ch-card ch-title-card" href="${esc(href)}" data-ext="${esc(href)}">
        <span><b>${esc(title || host)}</b><small>${esc(host)} ↗</small></span>
      </a>`;
    } else {
      body = `<div class="ch-txt">${esc(title || m.body)}</div>`;
    }
  } else {
    body = `<div class="ch-txt">${sanitizeChatHtml(m.body)}</div>`;
  }

  const rep = m.reply;
  const repPreview = rep ? stripChatPreview(rep.kind, rep.body).slice(0, 80) : '';
  const quote = rep
    ? `<div class="ch-quote" data-jump="${esc(rep.id || '')}" data-jtxt="${esc(repPreview)}" data-jname="${esc(rep.author_name || '')}" title="Xabarga oʻtish">↩ ${esc(rep.author_name || '')}: ${esc(repPreview)}</div>`
    : '';

  const myRx = myReactions.get(id) || null;
  const reacts = m.reactions && typeof m.reactions === 'object'
    ? Object.entries(m.reactions).filter(([, cnt]) => Number(cnt) > 0).map(([em, cnt]) =>
        `<button type="button" class="ch-rx ${myRx === em ? 'is-me' : ''}" data-rx="${esc(em)}">${esc(em)} ${Number(cnt)}</button>`
      ).join('')
    : '';

  const myKidId = kchatYou.kawaii_id || null;
  const isMe = !!(myKidId && a.kawaii_id && a.kawaii_id === myKidId);
  const isStaff = kchatYou.role === 'moderator' || kchatYou.role === 'admin';
  const canDel = !!(isMe || isStaff);
  const canEdit = !!(isMe && m.kind === 'text');
  const canPin = isStaff;
  const badge = a.role === 'admin'
    ? '<span class="ch-adm">ADMIN</span>'
    : (a.role === 'moderator' ? '<span class="ch-adm ch-mod">MOD</span>' : '');
  const color = (typeof a.name_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(a.name_color)) ? a.name_color : nameInk(authorName);
  const ini = esc((Array.from(authorName.trim())[0] || '?').toUpperCase());
  const avHtml = av
    ? `<div class="ch-av" style="${cssBg(av)}" data-author="${id}"></div>`
    : `<div class="ch-av" style="color:${color}" data-author="${id}">${ini}</div>`;
  const metaExtra = `${m.edited_at ? '<span class="ch-edited">tahrirlandi</span>' : ''}${isMe && m.seen ? '<span class="ch-seen" title="Koʻrildi">✓✓</span>' : ''}`;

  return `<div class="ch-msg ${isMe ? 'is-me' : ''}" data-id="${id}" data-uid="${esc(a.kawaii_id || '')}" data-ts="${tsMs}" data-rep-flag="${rep ? '1' : '0'}">
    <span class="ch-cont-ts">${time}</span>
    ${avHtml}
    <div class="ch-bd ${isSticker ? 'is-sticker' : ''}">
      <div class="ch-meta">
        <span class="ch-name" style="color:${color}" data-author="${id}">${esc(authorName)}</span>
        ${badge}
        <span class="ch-ts">${time}</span>
        ${metaExtra}
      </div>
      ${quote}${body}
      <div class="ch-reacts">${reacts}</div>
    </div>
    <div class="ch-hover">
      ${QUICK_REACT.map((em) => `<button type="button" data-qrx="${em}">${em}</button>`).join('')}
      <button type="button" data-rep="1" title="Javob"><svg viewBox="0 0 24 24" width="13" height="13"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg></button>
      ${canEdit ? `<button type="button" data-edit="1" title="Tahrirlash"><svg viewBox="0 0 24 24" width="13" height="13"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>` : ''}
      ${canPin ? `<button type="button" data-pin="1" title="Qadash"><svg viewBox="0 0 24 24" width="13" height="13"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg></button>` : ''}
      ${canDel ? `<button type="button" data-del="1" title="Oʻchirish"><svg viewBox="0 0 24 24" width="13" height="13"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>` : ''}
    </div>
  </div>`;
}

function groupChatMsgs() {
  const rows = $$('.ch-msg', $('#chMsgs'));
  let prev = null;
  for (const row of rows) {
    const sameUid = prev && row.dataset.uid && row.dataset.uid === prev.dataset.uid;
    const noRep = row.dataset.repFlag !== '1';
    const dt = prev ? Math.abs(Number(row.dataset.ts || 0) - Number(prev.dataset.ts || 0)) : Infinity;
    row.classList.toggle('is-cont', !!(sameUid && noRep && dt < 300000));
    prev = row;
  }
}

function updateChatScrollBtn() {
  const box = $('#chMsgs');
  const btn = $('#chToBottom');
  if (!box || !btn) return;
  const dist = box.scrollHeight - box.scrollTop - box.clientHeight;
  const stkOpen = !$('#chStickers')?.hidden;
  if (dist <= 40) {
    btn.hidden = true;
    chatScrollUnread = 0;
    const cnt = $('#chBotCnt');
    if (cnt) cnt.hidden = true;
  } else if (dist > 110 && !stkOpen) {
    btn.hidden = false;
  } else if (stkOpen) {
    btn.hidden = true;
  }
}

function scrollChatBottom(smooth = false) {
  const box = $('#chMsgs');
  if (!box) return;
  box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  chatScrollUnread = 0;
  const btn = $('#chToBottom');
  const cnt = $('#chBotCnt');
  if (btn) btn.hidden = true;
  if (cnt) cnt.hidden = true;
  scheduleChatRead();
}

function scheduleChatRead() {
  if (!kchatYou.kawaii_id || !kchatOnline) return;
  if (S.view !== 'efir' || S.rightPane !== 'chat' || document.hidden) return;
  let maxId = 0;
  for (const id of msgMap.keys()) if (id > maxId) maxId = id;
  if (maxId <= kchatReadSent) return;
  clearTimeout(kchatReadTimer);
  kchatReadTimer = setTimeout(() => {
    let latest = 0;
    for (const id of msgMap.keys()) if (id > latest) latest = id;
    if (latest > kchatReadSent) {
      kchatReadSent = latest;
      kchatSend({ type: 'read', id: latest });
    }
  }, 900);
}

function addMsgs(list, replace = false) {
  const box = $('#chMsgs');
  if (!box) return;
  if (replace) { box.innerHTML = ''; msgMap.clear(); chatScrollUnread = 0; }
  const fresh = list.filter((m) => replace || !msgMap.has(Number(m.id)));
  if (!fresh.length && !replace) return;
  const atEnd = replace || box.scrollHeight - box.scrollTop - box.clientHeight < 70;
  box.insertAdjacentHTML('beforeend', fresh.map(msgHtml).join(''));
  groupChatMsgs();
  if (atEnd) {
    scrollChatBottom(false);
  } else {
    chatScrollUnread += fresh.length;
    const cnt = $('#chBotCnt');
    if (cnt && chatScrollUnread > 0) {
      cnt.textContent = chatScrollUnread > 99 ? '99+' : String(chatScrollUnread);
      cnt.hidden = false;
    }
    updateChatScrollBtn();
  }
}

function prependMsgs(list) {
  const box = $('#chMsgs');
  if (!box || !list.length) return;
  const fresh = list.filter((m) => !msgMap.has(Number(m.id)));
  if (!fresh.length) return;
  const prevH = box.scrollHeight;
  const prevTop = box.scrollTop;
  box.insertAdjacentHTML('afterbegin', fresh.map(msgHtml).join(''));
  groupChatMsgs();
  box.scrollTop = prevTop + (box.scrollHeight - prevH);
}

function jumpToChatMsg(id, fallbackText = '', fallbackName = '') {
  const box = $('#chMsgs');
  if (!box) return;
  let target = id ? $(`.ch-msg[data-id="${CSS.escape(String(id))}"]`, box) : null;
  if (!target && fallbackText) {
    const needle = fallbackText.toLowerCase();
    const rows = [...$$('.ch-msg', box)].reverse();
    target = rows.find((el) => {
      const txt = ($('.ch-txt', el)?.textContent || '').trim().toLowerCase();
      if (!txt || (!txt.includes(needle) && !needle.includes(txt.slice(0, 24)))) return false;
      if (fallbackName) {
        const who = ($('.ch-name', el)?.textContent || '').trim();
        if (who && who !== fallbackName) return false;
      }
      return true;
    }) || null;
  }
  if (!target) {
    toast('XABAR TARIXDAN TOPILMADI');
    return;
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.remove('is-jump-flash');
  void target.offsetWidth;
  target.classList.add('is-jump-flash');
  setTimeout(() => target.classList.remove('is-jump-flash'), 1500);
}

$('#chMsgs').addEventListener('scroll', () => {
  updateChatScrollBtn();
  const box = $('#chMsgs');
  if (box.scrollTop < 60 && kchatHasMore && !kchatLoadingOlder && kchatOnline) {
    const first = $('.ch-msg', box);
    const beforeId = first ? Number(first.dataset.id) : 0;
    if (beforeId > 0) {
      kchatLoadingOlder = true;
      kchatSend({ type: 'history', before: beforeId });
    }
  }
}, { passive: true });
$('#chToBottom').addEventListener('click', () => scrollChatBottom(true));
$('#chPin')?.addEventListener('click', () => {
  if (pinnedMsgMeta) jumpToChatMsg(pinnedMsgMeta.id, pinnedMsgMeta.text, pinnedMsgMeta.name);
});

$('#chMsgs').addEventListener('click', (e) => {
  const sp = e.target.closest('.ch-spoiler');
  if (sp) { sp.classList.toggle('is-open'); return; }
  const ext = e.target.closest('[data-ext]');
  if (ext) {
    e.preventDefault();
    invoke('open_external_url', { url: ext.dataset.ext });
    return;
  }
  const trBtn = e.target.closest('[data-play-tid]');
  if (trBtn) {
    const tr = tracks.get(trBtn.dataset.playTid);
    if (tr) playPick(tr, [tr], 'Chat');
    return;
  }
  const qEl = e.target.closest('.ch-quote');
  if (qEl) {
    jumpToChatMsg(qEl.dataset.jump, qEl.dataset.jtxt, qEl.dataset.jname);
    return;
  }
  const whoEl = e.target.closest('[data-author]');
  if (whoEl) {
    const m = msgMap.get(Number(whoEl.dataset.author));
    if (m?.author) openAuthorCardModal(m.author);
    return;
  }
  const msgEl = e.target.closest('.ch-msg');
  if (!msgEl) return;
  const id = Number(msgEl.dataset.id);
  const qrx = e.target.closest('[data-qrx]');
  const rx = e.target.closest('[data-rx]');
  if (qrx || rx) {
    if (!kchatYou.kawaii_id) { toast('REAKSIYA UCHUN KAWAII ID BILAN KIRING'); kidLogin(); return; }
    const emoji = (qrx || rx).dataset.qrx || (qrx || rx).dataset.rx;
    const nextEmoji = myReactions.get(id) === emoji ? null : emoji;
    kchatSend({ type: 'react', id, emoji: nextEmoji });
    return;
  }
  if (e.target.closest('[data-del]')) {
    kchatSend({ type: 'delete', id });
    return;
  }
  if (e.target.closest('[data-pin]')) {
    const isPinned = kchatRoom.pin && Number(kchatRoom.pin.id) === id;
    kchatSend({ type: 'pin', id: isPinned ? null : id });
    return;
  }
  if (e.target.closest('[data-edit]')) {
    const m = msgMap.get(id);
    if (m && m.kind === 'text') {
      replyTo = null;
      editMsg = m;
      $('#chReply').hidden = false;
      $('#chReplyTxt').textContent = 'Tahrirlash';
      const inp = $('#chInput');
      inp.value = stripChatPreview('text', m.body);
      sizeComposer();
      inp.focus();
    }
    return;
  }
  if (e.target.closest('[data-rep]')) {
    if (!kchatYou.kawaii_id) { kidLogin(); return; }
    const m = msgMap.get(id);
    if (m) {
      editMsg = null;
      replyTo = m;
      const author = m.author?.display_name || m.author?.username || '';
      $('#chReply').hidden = false;
      $('#chReplyTxt').textContent = `Javob: ${author} — ${stripChatPreview(m.kind, m.body).slice(0, 42)}`;
      $('#chInput').focus();
    }
  }
});

$('#chReplyCancel').addEventListener('click', () => {
  const wasEdit = !!editMsg;
  clearChatDraftMode();
  if (wasEdit) {
    $('#chInput').value = '';
    sizeComposer();
  }
});
$('#chStickerBtn').addEventListener('click', () => {
  if (!kchatYou.kawaii_id) { kidLogin(); return; }
  setStickersOpen($('#chStickers').hidden);
});

const chatInput = $('#chInput');
function sizeComposer() {
  const box = $('#chMsgs');
  const follow = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const scroll = chatInput.scrollTop;
  chatInput.style.height = 'auto';
  const height = chatInput.scrollHeight;
  chatInput.style.height = `${height}px`;
  chatInput.style.overflowY = height > chatInput.clientHeight ? 'auto' : 'hidden';
  if (height > chatInput.clientHeight) chatInput.scrollTop = chatInput.selectionEnd === chatInput.value.length ? height : scroll;
  $('#chForm').classList.toggle('has-text', !!chatInput.value.trim());
  if (follow) box.scrollTop = box.scrollHeight;
}
let inputWidth = 0;
new ResizeObserver((entries) => {
  const width = entries[0].contentRect.width;
  if (width && width !== inputWidth) sizeComposer();
  inputWidth = width;
}).observe(chatInput);
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    if (!e.repeat) $('.ch-send').click();
  }
});

chatInput.addEventListener('input', () => {
  sizeComposer();
  if (!kchatYou.can_write || !kchatOnline) return;
  const now = Date.now();
  if (now - lastTypingSent > 2800) {
    lastTypingSent = now;
    kchatSend({ type: 'typing' });
  }
});

function sendChat(payload) {
  if (!kchatYou.kawaii_id) { kidLogin(); return false; }
  if (!kchatOnline) { toast('CHAT ULANMAGAN'); return false; }
  if (editMsg && payload.kind === 'text') {
    const ok = kchatSend({ type: 'edit', id: Number(editMsg.id), body: payload.body });
    clearChatDraftMode();
    return ok;
  }
  const msg = { type: 'send', kind: payload.kind, body: payload.body };
  if (replyTo) msg.reply_to = Number(replyTo.id);
  const ok = kchatSend(msg);
  clearChatDraftMode();
  return ok;
}

$('#chForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#chInput');
  const txt = inp.value.trim();
  if (!txt) return;
  if (!sendChat({ kind: 'text', body: txt })) return;
  inp.value = '';
  sizeComposer();
});

function handleKchatFrame(raw) {
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  switch (m.type) {
    case 'welcome': {
      kchatOnline = true;
      kchatReady = true;
      kchatLoadingOlder = false;
      kchatYou = m.you || { kawaii_id: null, role: 'guest', can_write: false };
      kchatRoom = m.room || { slow_mode: 0, locked: false, pin: null };
      kchatHasMore = !!m.has_more;
      myReactions.clear();
      if (m.my_reactions && typeof m.my_reactions === 'object') {
        for (const [mid, em] of Object.entries(m.my_reactions)) myReactions.set(Number(mid), em);
      }
      addMsgs(Array.isArray(m.messages) ? m.messages : [], true);
      presence(m);
      roomPin(kchatRoom);
      updateChatAuthUI();
      if (kchatYou.kawaii_id) loadStickers();
      break;
    }
    case 'message': {
      const msg = m.message;
      if (!msg) break;
      if (msg.author?.kawaii_id) typingUsers.delete(msg.author.kawaii_id);
      renderTypingBar();
      addMsgs([msg]);
      const viewingChat = S.view === 'efir' && S.rightPane === 'chat';
      if (viewingChat) {
        scheduleChatRead();
      } else if (msg.author?.kawaii_id !== kchatYou.kawaii_id) {
        chatUnreadCount++;
        updateChatUnreadUI();
      }
      break;
    }
    case 'history': {
      kchatLoadingOlder = false;
      if (m.my_reactions && typeof m.my_reactions === 'object') {
        for (const [mid, em] of Object.entries(m.my_reactions)) myReactions.set(Number(mid), em);
      }
      if (m.mode === 'before') {
        kchatHasMore = !!m.has_more;
        prependMsgs(Array.isArray(m.messages) ? m.messages : []);
      }
      break;
    }
    case 'edited': {
      const msg = m.message;
      if (!msg) break;
      const el = $(`.ch-msg[data-id="${Number(msg.id)}"]`);
      if (el) el.outerHTML = msgHtml(msg);
      else msgMap.set(Number(msg.id), msg);
      groupChatMsgs();
      break;
    }
    case 'deleted': {
      const id = Number(m.id);
      $(`.ch-msg[data-id="${id}"]`)?.remove();
      msgMap.delete(id);
      myReactions.delete(id);
      groupChatMsgs();
      break;
    }
    case 'purged': {
      const who = String(m.kawaii_id || '');
      $$(`.ch-msg[data-uid="${CSS.escape(who)}"]`).forEach((el) => {
        const id = Number(el.dataset.id);
        msgMap.delete(id);
        myReactions.delete(id);
        el.remove();
      });
      groupChatMsgs();
      break;
    }
    case 'expired': {
      const upTo = Number(m.up_to || 0);
      const keep = m.keep != null ? Number(m.keep) : null;
      for (const id of [...msgMap.keys()]) {
        if (id <= upTo && id !== keep) {
          $(`.ch-msg[data-id="${id}"]`)?.remove();
          msgMap.delete(id);
          myReactions.delete(id);
        }
      }
      groupChatMsgs();
      break;
    }
    case 'reactions': {
      const id = Number(m.id);
      if (m.kawaii_id && m.kawaii_id === kchatYou.kawaii_id) {
        if (m.emoji) myReactions.set(id, m.emoji);
        else myReactions.delete(id);
      }
      const msg = msgMap.get(id);
      if (msg) {
        msg.reactions = m.reactions || {};
        const el = $(`.ch-msg[data-id="${id}"]`);
        if (el) el.outerHTML = msgHtml(msg);
        groupChatMsgs();
      }
      break;
    }
    case 'seen': {
      const ids = Array.isArray(m.ids) ? m.ids.map(Number) : [];
      for (const id of ids) {
        const msg = msgMap.get(id);
        if (msg && !msg.seen) {
          msg.seen = true;
          const el = $(`.ch-msg[data-id="${id}"]`);
          if (el) el.outerHTML = msgHtml(msg);
        }
      }
      groupChatMsgs();
      break;
    }
    case 'typing': {
      if (m.kawaii_id && m.kawaii_id !== kchatYou.kawaii_id) {
        typingUsers.set(m.kawaii_id, { name: m.name || 'Kimdir', until: Date.now() + 4000 });
        renderTypingBar();
        clearTimeout(typingCleanTimer);
        typingCleanTimer = setTimeout(renderTypingBar, 4100);
      }
      break;
    }
    case 'presence': {
      presence(m);
      break;
    }
    case 'room': {
      if (m.room) {
        kchatRoom = m.room;
        roomPin(kchatRoom);
        updateChatAuthUI();
      }
      break;
    }
    case 'author': {
      const a = m.author;
      if (!a?.kawaii_id) break;
      for (const [mid, msg] of msgMap.entries()) {
        if (msg.author?.kawaii_id === a.kawaii_id) {
          msg.author = a;
          const el = $(`.ch-msg[data-id="${mid}"]`);
          if (el) el.outerHTML = msgHtml(msg);
        }
      }
      groupChatMsgs();
      break;
    }
    case 'you': {
      if (m.you) {
        kchatYou = m.you;
        updateChatAuthUI();
        if (kchatYou.kawaii_id) loadStickers();
      }
      break;
    }
    case 'error': {
      if (m.code !== 'REAUTH' && m.message) {
        toast(String(m.message).toUpperCase());
      }
      break;
    }
  }
}

async function connectChat() {
  if (!tauri?.event || !tauri?.core) return;
  if (!kchatListenersBound) {
    kchatListenersBound = true;
    await Promise.all([
      tauri.event.listen('kchat-frame', ({ payload }) => {
        if (typeof payload === 'string') handleKchatFrame(payload);
      }).catch(() => {}),
      tauri.event.listen('kchat-status', ({ payload }) => {
        if (payload === 'online') {
          kchatOnline = true;
        } else {
          kchatOnline = false;
          $('#chOnline').textContent = payload === 'connecting' ? 'ulanmoqda…' : 'qayta ulanmoqda…';
        }
      }).catch(() => {}),
    ]);
  }
  invoke('kchat_start').catch(() => {});
}

function presence(m) {
  if (m.online == null) return;
  const n = Number(m.online) || 0;
  $('#chOnline').textContent = `${n} onlayn`;
  $('#sideOnline').textContent = n;
  const row = $('#listenersRow');
  if (row) row.hidden = n <= 0;
  $('#listenersNum').textContent = n;
  $('#listenersTxt').textContent = 'onlayn';
}

function roomPin(r) {
  const p = r?.pin || r?.pinned;
  const box = $('#chPin');
  if (p && p.body) {
    const clean = stripChatPreview(p.kind || 'text', p.body);
    const author = p.author?.display_name || p.author?.username || p.name || '';
    pinnedMsgMeta = { id: p.id || '', text: clean, name: author };
    box.hidden = false;
    $('#chPinTxt').textContent = clean + (author ? ` — ${author}` : '');
  } else {
    pinnedMsgMeta = null;
    box.hidden = true;
  }
}

let playTimer = null;
function reportPlayTimer(tid) {
  clearTimeout(playTimer);
  playTimer = setTimeout(async () => {
    if (S.playing && !audio.paused && cur?.track?.id === tid) {
      const id = chatId();
      try {
        await invoke('kid_api', { path: '/chat/play', uid: id.uid, key: id.key, body: JSON.stringify({ uid: id.uid, key: id.key, id: tid }) });
      } catch {}
    }
  }, 30000);
}

function syncListening() {
  scheduleChatRead();
}

/* ───────────── Kawaii ID Auth & Safe Sync */
function updateAccountUI() {
  const a = kid.acc;
  const av = $('#sbAv');
  if (av) {
    if (a) {
      const safeAv = safeMediaUrl(a.avatar);
      if (safeAv) { av.style.backgroundImage = `url('${safeAv}')`; av.textContent = ''; }
      else { av.style.backgroundImage = ''; av.textContent = (a.name || 'K')[0].toUpperCase(); }
    } else {
      av.style.backgroundImage = '';
      av.textContent = 'K';
    }
  }
  updateChatAuthUI();
  if (S.view === 'profile') renderProfile();
}

async function kidMe() {
  if (!kid.authed) return;
  try {
    const id = chatId();
    const [st, txt] = await invoke('kid_api', { path: '/auth/me', uid: id.uid, key: id.key, body: null });
    if (st === 200) {
      const j = JSON.parse(txt);
      kid.verified = true;
      kid.acc = j.account || j.acc || j;
      store.set('kidAcc', kid.acc);
      updateAccountUI();
      window.KawaiiConnect?.syncAuth(true);
    } else if (st === 401) {
      kid.authed = false; kid.verified = false; kid.acc = null;
      store.set('kidAcc', null);
      updateAccountUI();
      window.KawaiiConnect?.syncAuth(false);
    }
  } catch {}
}

let kidLoginPoll = null;
async function kidLogin() {
  if (kidLoginPoll) { clearInterval(kidLoginPoll); kidLoginPoll = null; }
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    await invoke('kid_login', { state });
    kidLoginPoll = setInterval(async () => {
      const ok = await invoke('kid_take');
      if (ok) {
        clearInterval(kidLoginPoll);
        kidLoginPoll = null;
        kid.authed = true;
        await kidMe();
        await syncProgress();
        invoke('kchat_reconnect').catch(() => {});
        loadStickers();
        syncListening();
        toast('KAWAII ID · KIRILDI');
        return;
      }
      const open = await invoke('kid_open');
      if (!open) { clearInterval(kidLoginPoll); kidLoginPoll = null; }
    }, 350);
  } catch {
    toast('KIRISH OYNASI OCHILMADI');
  }
}

$('#sbUser').addEventListener('click', () => {
  if (kid.acc) switchView('profile');
  else kidLogin();
});

const DESK_SLOT = 'desk-' + chatId().uid.slice(5, 13);
let syncing = false, syncDebounce = null, syncGen = 0;
function scheduleSync() {
  syncGen++;
  clearTimeout(syncDebounce);
  syncDebounce = setTimeout(syncProgress, 2500);
}

async function syncProgress() {
  if (!kid.authed || syncing) return;
  syncing = true;
  const gen = syncGen;
  const id = chatId();
  const call = (body) => invoke('kid_api', { path: '/auth/sync', uid: id.uid, key: id.key, body });
  try {
    const [st, txt] = await call(null);
    if (st !== 200) return;
    if (gen !== syncGen) { scheduleSync(); return; }
    const remote = (JSON.parse(txt).data) || {};
    const now = Date.now(), cutoff = now - 180 * 864e5;
    let la = store.get('likesAt', null);
    if (!la) { la = {}; for (const t of S.liked) la[t] = now; }
    const ua = store.get('unlikedAt', {});
    const max = (x, y) => { const o = { ...x }; for (const [k, v] of Object.entries(y || {})) o[k] = Math.max(o[k] || 0, v); return o; };
    const likedAt = max(la, remote.likes), unAt = Object.fromEntries(Object.entries(max(ua, remote.unliked)).filter(([, t]) => t > cutoff));
    const likes = Object.fromEntries(Object.entries(likedAt).filter(([t, at]) => at > (unAt[t] || 0)).sort((x, y) => x[1] - y[1]));
    const unliked = Object.fromEntries(Object.entries(unAt).filter(([t]) => !(t in likes)));
    const stats = {};
    for (const [t, v] of Object.entries(store.get('listeningStats', {}))) stats[t] = { plays: v.plays || 0, seconds: v.seconds || 0, last: v.last || 0, radio: v.radio || 0 };
    const devices = { ...(remote.devices || {}) };
    devices[DESK_SLOT] = { ...(devices[DESK_SLOT] || {}), stats, seen: now };
    delete devices.desk;

    // Merge local & remote playlists safely (strip heavy local base64 covers from cloud payload)
    const delPl = { ...(remote.deletedPlaylists || {}), ...(S.deletedPlaylists || {}) };
    const plMap = new Map();
    for (const pl of (remote.playlists || [])) if (!delPl[pl.id]) plMap.set(pl.id, pl);
    for (const pl of S.playlists) {
      if (delPl[pl.id]) continue;
      const ex = plMap.get(pl.id);
      if (!ex || (pl.updated || 0) >= (ex.updated || 0)) plMap.set(pl.id, pl);
    }
    const mergedPlaylists = [...plMap.values()].map(({ cover, ...rest }) => rest);
    const merged = { ...remote, likes, unliked, playlists: mergedPlaylists, deletedPlaylists: delPl, devices };
    const [st2] = await call(JSON.stringify(merged));
    if (st2 !== 200) return;
    if (gen !== syncGen) { scheduleSync(); return; }

    store.set('likesAt', likes); store.set('unlikedAt', unliked);
    S.liked = new Set(Object.keys(likes)); store.set('liked', [...S.liked]);
    S.playlists = mergedPlaylists; store.set('playlists', S.playlists);
    store.set('deletedPlaylists', delPl);
    updateLikeUI();
    renderSidebarPlaylists();
    if (S.view === 'library' && !S.libPage?.startsWith('ar:')) renderLibrary();
  } catch {} finally { syncing = false; }
}

/* ───────────── Profil & Sozlamalar Views */
function fmtDurLong(sec) {
  const m = Math.round((sec || 0) / 60);
  if (m < 60) return `${m} daq`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} soat ${r} daq` : `${h} soat`;
}

function fmtDateShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

function fmtRelTime(ts) {
  if (!ts) return '';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return 'Hozirgina';
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins} daq oldin`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} soat oldin`;
  return `${Math.floor(hrs / 24)} kun oldin`;
}

async function renderProfile(skipFetch = false) {
  const root = $('#profileRoot');
  const oldScroll=root.scrollTop;
  const listenedSec = store.get('listened', 0);
  const songs = store.get('songs', 0);
  const a = kid.acc;
  const pub = kid.pub;
  const pubAcc = pub?.account || {};

  // Compute local listening analytics
  const rawStats = store.get('listeningStats', {});
  const statEntries = Object.entries(rawStats)
    .map(([id, v]) => ({ id, plays: v.plays || 0, sec: v.seconds || 0, last: v.last || 0, tr: tracks.get(id) }))
    .filter((x) => x.tr);
  statEntries.sort((x, y) => (y.plays - x.plays) || (y.sec - x.sec));

  const counted=statEntries.filter(x=>x.plays>0);
  const topTracks=counted.slice(0,5);

  const recentTracks = statEntries
    .filter((x) => x.last > 0)
    .sort((x, y) => y.last - x.last)
    .slice(0, 6);

  // Station breakdown
  const stCounts = { jpop: 0, ost: 0, riot: 0 };
  for(const item of counted){
    const st=stationOf(item.tr);
    if(st in stCounts)stCounts[st]+=item.plays;
  }
  const stTotal = stCounts.jpop + stCounts.ost + stCounts.riot;

  // Top artists
  const arMap=new Map();
  for(const item of counted){
    for(const ar of creditedArtists(item.tr.artist)){
      arMap.set(ar,(arMap.get(ar)||0)+item.plays);
    }
  }
  const topArtists=[...arMap].sort((a,b)=>b[1]-a[1]).slice(0,6)
    .map(([ar,cnt])=>({ar,name:ar.name,cnt}));

  const bannerUrl = safeMediaUrl(pubAcc.banner_url);

  const displayName = a ? (pubAcc.display_name || a.name || a.username) : 'Mehmon';
  const avatarSrc = safeMediaUrl(pubAcc.avatar_url || a?.avatar);
  const kpUntil = pub?.kawaii_pass_until ? fmtDateShort(pub.kawaii_pass_until) : '';
  const joinedAt = pubAcc.created_at ? fmtDateShort(pubAcc.created_at) : '';

  const xpInto = pub?.xp_into_level || 0;
  const xpNeed = Math.max(1, pub?.xp_needed || 100);
  const xpPct = Math.min(100, Math.round((xpInto / xpNeed) * 100));

  const r = pub?.rank;
  const rankPct = r?.next_xp ? Math.min(100, Math.round(((r.season_xp || 0) / r.next_xp) * 100)) : 0;

  root.innerHTML = `
    <div class="pr-hero">
      <div class="pr-banner-wrap">
        ${bannerUrl ? `<div class="pr-banner-glow" style="background-image:url('${esc(bannerUrl)}')"></div>` : ''}
        ${bannerUrl ? `<div class="pr-banner" style="background-image:url('${esc(bannerUrl)}')"></div>` : `<div class="pr-banner is-empty"></div>`}
      </div>
      <div class="pr-id-row">
        <div class="pr-av" style="${avatarSrc ? `background-image:url('${esc(avatarSrc)}')` : ''}">${avatarSrc ? '' : a ? esc(Array.from(displayName||'K')[0].toUpperCase()) : Tuner.rabbit()}</div>
        <div class="pr-id-col">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h2 class="pr-name">${esc(displayName)}</h2>
            ${pub?.is_admin ? '<span class="prof-badge is-adm">ADMIN</span>' : ''}
          </div>
          ${(hasKp() || kpUntil) ? `<div class="pr-kp-row">
            <span class="pr-kp-tag">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z"/></svg>
              <span>KAWAII PASS</span>
            </span>
            ${kpUntil ? `<span class="pr-kp-exp">${esc(kpUntil)} gacha</span>` : ''}
          </div>` : ''}
          <div class="pr-meta">
            ${a ? '@' + esc(a.username || '') + (joinedAt ? ` · Aʼzo: ${joinedAt}` : '') : 'Kawaii ID orqali kiring — sevimlilar va pleylistlar hamma qurilmada saqlanadi'}
          </div>
          ${pubAcc.mood ? `<div class="pr-mood">«${esc(pubAcc.mood)}»</div>` : ''}
          ${pubAcc.bio ? `<div class="pr-bio">${esc(pubAcc.bio)}</div>` : ''}
        </div>
        <div class="pr-actions">
          ${a?.username ? `<button type="button" class="btn-ghost" id="btnOpenKid">Kawaii ID ↗</button>` : ''}
          ${a ? `<button type="button" class="btn-ghost" id="btnLogout">Chiqish</button>` : `<button type="button" class="btn-primary" id="btnLogin">Kawaii ID · Kirish</button>`}
        </div>
      </div>
    </div>

    <div class="pr-kpi-strip">
      <div class="pr-kpi"><div class="pr-kpi-v">${fmtDurLong(listenedSec)}</div><div class="pr-kpi-k">Tinglangan vaqt</div></div>
      <div class="pr-kpi"><div class="pr-kpi-v">${songs}</div><div class="pr-kpi-k">Qoʻshiqlar</div></div>
      <button type="button" class="pr-kpi is-click" id="profFavBtn"><div class="pr-kpi-v">${S.liked.size}</div><div class="pr-kpi-k">Sevimlilar ›</div></button>
      <button type="button" class="pr-kpi is-click" id="profPlBtn"><div class="pr-kpi-v">${S.playlists.length}</div><div class="pr-kpi-k">Pleylistlar ›</div></button>
    </div>

    ${a ? `
    <div class="pr-sec pr-cols-2">
      <div class="pr-col">
        <div class="pr-head-line">
          <span class="pr-sec-t">Daraja va Tajriba</span>
          <span class="pr-mono-val">${pub ? `${xpInto} / ${xpNeed} XP` : '…'}</span>
        </div>
        ${pub ? `
          <div class="pr-big-val">Level ${pub.level || 1}</div>
          <div class="pr-bar"><div class="pr-bar-fill" style="width:${xpPct}%"></div></div>
          <div class="pr-meta-line">
            Umumiy: <b>${pub.xp_total ?? 0} XP</b> · Honor LVL ${pub.honor_level ?? 1} (${esc(pub.honor_name || 'STANDARD')}) · Seriya: <b>${pub.streak_days ?? 0} kun</b> (rekord: ${pub.best_streak ?? 0})
          </div>
        ` : `<div class="pr-meta-line">Kawaii ID maʼlumotlari yuklanmoqda…</div>`}
      </div>

      <div class="pr-col">
        <div class="pr-head-line">
          <span class="pr-sec-t">Mavsumiy Reyting</span>
          <span class="pr-mono-val">${r?.next_xp ? `${r.season_xp ?? 0} / ${r.next_xp} XP` : ''}</span>
        </div>
        ${r ? `
          <div class="pr-big-row">
            <span class="pr-big-val is-white">${esc(r.display_label || r.display_rank || r.label || '')}</span>
            <span class="pr-rank-tag">${esc(r.label || '')}</span>
          </div>
          ${r.next_xp ? `<div class="pr-bar"><div class="pr-bar-fill" style="width:${rankPct}%"></div></div>` : ''}
          <div class="pr-meta-line">
            Mavsum <b>#${r.season_id ?? 1}</b> · Honor ball: <b>${pub.honor_points ?? 0}</b>${r.next_label ? ` · Keyingi: <b>${esc(r.next_label)}</b>` : ''}
          </div>
        ` : `<div class="pr-meta-line">${pub?'Hali reyting yoʻq':'Reyting maʼlumotlari yuklanmoqda…'}</div>`}
      </div>
    </div>` : ''}

    <div class="pr-sec pr-cols-2 ${recentTracks.length ? '' : 'is-last'}">
      <div class="pr-col">
        <div class="pr-head-line"><span class="pr-sec-t">Eng koʻp tinglanganlar</span></div>
        ${topTracks.length ? `
          <div class="prof-top-list">
            ${topTracks.map((x, idx) => `
              <div class="prof-top-row" data-tid="${esc(x.tr.id)}">
                <span class="prof-top-idx">${idx + 1}</span>
                <img class="song-cov" src="${absUrl(x.tr.coverArt)}" alt="" style="width:38px;height:38px">
                <div class="song-info">
                  <div class="song-t">${esc(x.tr.title)}</div>
                  <div class="song-a">${esc(x.tr.artist)}</div>
                </div>
                <span class="prof-top-cnt">${x.plays}×</span>
              </div>
            `).join('')}
          </div>
        ` : `<div class="pr-meta-line">Hozircha tinglangan qoʻshiqlar yoʻq</div>`}
      </div>

      <div class="pr-col">
        <div class="pr-head-line"><span class="pr-sec-t">${stTotal?'Stansiyalar boʻyicha':'Hozir efirda'}</span></div>
        ${Fifth.stationMix(stCounts,stTotal)}

        ${topArtists.length ? `
          <div class="pr-head-line" style="margin-top:24px"><span class="pr-sec-t">Sevimli ijrochilar</span></div>
          <div class="pr-ar-row">
            ${topArtists.map(({ name, cnt, ar }) => {
              const pic = ar ? safeMediaUrl(ar.thumb || ar.picture || ar.photo || ar.image) || safeMediaUrl(artistTracks(ar)[0]?.coverArt) : '';
              return `
              <button type="button" class="pr-ar-item" ${ar ? `data-ar="${esc(ar.id)}"` : ''}>
                <div class="pr-ar-pic" style="${cssBg(pic)}">
                  ${pic ? '' : esc((name[0] || 'K').toUpperCase())}
                  <span class="pr-ar-cnt">${cnt}×</span>
                </div>
                <span class="pr-ar-name">${esc(name)}</span>
              </button>`;
            }).join('')}
          </div>
        ` : ''}
      </div>
    </div>

    ${recentTracks.length ? `
      <div class="pr-sec is-last">
        <div class="pr-head-line"><span class="pr-sec-t">Soʻnggi tinglanganlar</span></div>
        <div class="pr-rec-grid">
          ${recentTracks.map((x) => `
            <div class="prof-top-row" data-rec="${esc(x.tr.id)}">
              <img class="song-cov" src="${absUrl(x.tr.coverArt)}" alt="" style="width:38px;height:38px">
              <div class="song-info">
                <div class="song-t">${esc(x.tr.title)}</div>
                <div class="song-a">${esc(x.tr.artist)}</div>
              </div>
              <span class="prof-rec-time">${fmtRelTime(x.last)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}
  `;

  Fifth.profile(root);
  $('#btnLogin', root)?.addEventListener('click', kidLogin);
  $('#btnOpenKid', root)?.addEventListener('click', () => {
    invoke('open_external_url', { url: `https://id.kawaii.uz/u/${encodeURIComponent(a.username || '')}` });
  });
  $('#profFavBtn', root)?.addEventListener('click', () => { S.libPage = 'liked'; switchView('library'); });
  $('#profPlBtn', root)?.addEventListener('click', () => { S.libPage = null; switchView('library'); });
  $('#profNowCard', root)?.addEventListener('click', () => switchView('efir'));
  $('#btnLogout', root)?.addEventListener('click', async () => {
    try { const id = chatId(); await invoke('kid_api', { path: '/auth/logout', uid: id.uid, key: id.key, body: null }); } catch {}
    kid.authed = false; kid.verified = false; kid.acc = null; kid.pub = null;
    store.set('kidAcc', null);
    updateAccountUI();
    window.KawaiiConnect?.syncAuth(false);
  });

  $$('[data-tid]', root).forEach((el) => el.addEventListener('click', () => {
    const tr = tracks.get(el.dataset.tid);
    if (tr) playPick(tr, topTracks.map((x) => x.tr), 'Eng koʻp tinglanganlar');
  }));
  $$('[data-rec]', root).forEach((el) => el.addEventListener('click', () => {
    const tr = tracks.get(el.dataset.rec);
    if (tr) playPick(tr, recentTracks.map((x) => x.tr), 'Soʻnggi tinglanganlar');
  }));
  $$('[data-ar]', root).forEach((el) => el.addEventListener('click', () => {
    S.libPage = 'ar:' + el.dataset.ar;
    switchView('library');
  }));

  if(skipFetch)root.scrollTop=oldScroll;
  if (a?.username && !skipFetch) {
    try {
      const [st, txt] = await invoke('kid_public', { username: a.username });
      if (st === 200 && kid.acc?.username === a.username) {
        kid.pub = JSON.parse(txt);
        if (S.view === 'profile') renderProfile(true);
      }
    } catch {}
  }
}

let activeSleepMin = 0;

function renderSettings() {
  const root = $('#settingsRoot');
  const wBadge = liveWeather
    ? `${liveWeather.city} · ${Math.round(liveWeather.temp)}°C · ${WEATHER_LABELS[liveWeather.kind] || liveWeather.kind}`
    : '';

  const shownScenes = SCENE_THEMES.filter(([, , , , isAnim, cat]) => (
    S.sceneFilter === 'all' || (S.sceneFilter === 'anim' ? isAnim : cat === S.sceneFilter)
  ));

  let bodyHtml = '';
  if (S.settingsTab === 'look') {
    bodyHtml = Studio.appearance();
  } else if (S.settingsTab === 'scenes') {
    bodyHtml = `
      <div class="set-block is-last">
        <div class="set-sec-head">
          <div>
            <div class="set-t">Fon animatsiyalari va manzaralar</div>
            <div class="set-d">Jonli piksel-art, vokaloidlar va anime</div>
          </div>
          <div class="u-tabs">
            ${[['all', 'Barchasi'], ['anim', 'Jonli'], ['anime', 'Anime'], ['japan', 'Yaponiya'], ['vocaloid', 'Vokaloid']].map(([k, lbl]) => `
              <button type="button" class="u-tab ${S.sceneFilter === k ? 'is-on' : ''}" data-sf="${k}">${lbl}</button>
            `).join('')}
          </div>
        </div>
        <div class="sc-gallery">
          <button type="button" class="sc-tile ${S.sceneTheme === 'custom' ? 'is-on' : ''}" id="btnCustomScene">
            ${S.customVideoUrl
              ? `<div class="sc-img is-add"><span class="sc-tag">VIDEO</span><span class="sc-chg" id="btnChangeCustom" title="Boshqa fayl yuklash">↻</span>▶</div>`
              : S.customSceneImg
                ? `<div class="sc-img" style="${cssBg(S.customSceneImg, true)}"><span class="sc-chg" id="btnChangeCustom" title="Boshqa fayl yuklash">↻</span></div>`
                : `<div class="sc-img is-add">+</div>`}
            <div class="sc-name">Oʻz rasmingiz / video</div>
            <div class="sc-sub">${S.customVideoUrl ? 'Video faqat shu seansda' : (S.customSceneImg ? 'Tanlangan fon' : 'Rasm yoki MP4/WebM')}</div>
          </button>
          ${shownScenes.map(([id, name, sub, thumb, isAnim]) => `
            <button type="button" class="sc-tile ${S.sceneTheme === id ? 'is-on' : ''}" data-st="${id}">
              <div class="sc-img" style="background-image:url('${thumb}')">
                ${isAnim ? '<span class="sc-tag">ANIM</span>' : ''}
              </div>
              <div class="sc-name">${name}</div>
              <div class="sc-sub">${sub}</div>
            </button>
          `).join('')}
        </div>
        <input type="file" id="inpCustomScene" accept="image/*,video/mp4,video/webm" hidden>
      </div>
    `;
  } else if (S.settingsTab === 'atmo') {
    const SCENE_ICONS = {
      live: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/></svg>',
      auto: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
      day: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
      sunset: '<svg viewBox="0 0 24 24"><path d="M17 18a5 5 0 0 0-10 0"/><line x1="12" y1="2" x2="12" y2="9"/><line x1="4.2" y1="10.2" x2="5.6" y2="11.6"/><line x1="1" y1="18" x2="3" y2="18"/><line x1="21" y1="18" x2="23" y2="18"/><line x1="18.4" y1="11.6" x2="19.8" y2="10.2"/><line x1="23" y1="22" x2="1" y2="22"/></svg>',
      night: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
      clouds: '<svg viewBox="0 0 24 24"><path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/></svg>',
      off: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="9" y1="12" x2="15" y2="12"/></svg>',
    };
    bodyHtml = Tuner.atmosphere(SCENE_ICONS);
  } else {
    const remMs = S.sleepUntil ? Math.max(0, S.sleepUntil - Date.now()) : 0;
    const sleepText = remMs > 0
      ? `${Math.floor(remMs / 60000)} daq ${String(Math.floor((remMs % 60000) / 1000)).padStart(2, '0')} son qoldi`
      : 'Oʻchirilgan';
    bodyHtml = `
      <div class="set-block">
        <div class="set-sec-head">
          <div>
            <div class="set-t">Uyqu taymeri</div>
          </div>
          <span class="set-meta-mono" id="sleepSub">${sleepText}</span>
        </div>
        <div class="seg-row">
          ${[0, 15, 30, 60].map((m) => `<button type="button" class="seg-btn ${(S.sleepUntil ? activeSleepMin === m : m === 0) ? 'is-on' : ''}" data-sleep="${m}">${m === 0 ? "O'chirish" : m + ' daq'}</button>`).join('')}
        </div>
      </div>

      <div class="set-block is-last">
        <div class="set-sec-head">
          <div>
            <div class="set-t">Tezkor tugmalar</div>
          </div>
        </div>
        <div class="hk-table">
          <div class="hk-row"><span>Ijro / Pauza</span><span class="hk-keys"><kbd>Space</kbd></span></div>
          <div class="hk-row"><span>Stansiyalar</span><span class="hk-keys"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd></span></div>
          <div class="hk-row"><span>Aralash / Takrorlash</span><span class="hk-keys"><kbd>S</kbd><kbd>R</kbd></span></div>
          <div class="hk-row"><span>Ovoz balandligi</span><span class="hk-keys"><kbd>↑</kbd><kbd>↓</kbd><kbd>M</kbd></span></div>
          <div class="hk-row"><span>Zen / Sevimli</span><span class="hk-keys"><kbd>Z</kbd><kbd>L</kbd></span></div>
          <div class="hk-row"><span>Karaoke rejimi</span><span class="hk-keys"><kbd>K</kbd></span></div>
          <div class="hk-row"><span>Qidiruv</span><span class="hk-keys"><kbd>Ctrl</kbd><kbd>K</kbd></span></div>
          <div class="hk-row"><span>Toʻliq ekran</span><span class="hk-keys"><kbd>F11</kbd></span></div>
          <div class="hk-row"><span>Yopish / Chiqish</span><span class="hk-keys"><kbd>Esc</kbd></span></div>
        </div>
      </div>
    `;
  }

  Studio.settings(root, bodyHtml, wBadge);
  $$('[data-stab]', root).forEach((b) => b.addEventListener('click', () => {
    S.settingsTab = b.dataset.stab;
    root.scrollTop = 0;
    renderSettings();
  }));

  $$('[data-ac]', root).forEach((b) => b.addEventListener('click', () => {
    S.accent = b.dataset.ac;
    store.set('accent', S.accent);
    $$('[data-ac]', root).forEach((x) => x.classList.toggle('is-on', x.dataset.ac === S.accent));
    applyTheme();
  }));

  $$('[data-rs]', root).forEach((b) => b.addEventListener('click', () => {
    if (['off','clouds'].includes(S.sceneMode)) { S.sceneMode='live'; store.set('sceneMode',S.sceneMode); }
    S.renderStyle = b.dataset.rs;
    store.set('renderStyle', S.renderStyle);
    $$('[data-rs]', root).forEach((x) => x.classList.toggle('is-on', x.dataset.rs === S.renderStyle));
    applyTheme();
  }));

  const dimRange = $('#setDimRange', root);
  if (dimRange) {
    dimRange.style.setProperty('--vol-pct', (((S.scrimDim - 15) / 65) * 100).toFixed(1) + '%');
    dimRange.addEventListener('input', (e) => {
      S.scrimDim = parseInt(e.target.value, 10);
      store.set('scrimDim', S.scrimDim);
      $('#setDimVal', root).textContent = `${S.scrimDim}%`;
      dimRange.style.setProperty('--vol-pct', (((S.scrimDim - 15) / 65) * 100).toFixed(1) + '%');
      document.documentElement.style.setProperty('--scrim-dim',S.scrimDim/100);
      $('#previewStage')?.style.setProperty('--shade',S.scrimDim/100);
    });
  }

  $$('[data-sf]', root).forEach((b) => b.addEventListener('click', () => {
    S.sceneFilter = b.dataset.sf;
    renderSettings();
  }));

  $$('[data-st]', root).forEach((b) => b.addEventListener('click', () => {
    S.sceneTheme = b.dataset.st;
    store.set('sceneTheme', S.sceneTheme);
    if (S.sceneMode === 'clouds' || S.sceneMode === 'off') {
      S.sceneMode = 'live';
      store.set('sceneMode', S.sceneMode);
    }
    $$('[data-st]', root).forEach((x) => x.classList.toggle('is-on', x.dataset.st === S.sceneTheme));
    $('#btnCustomScene', root)?.classList.remove('is-on');
    applyTheme();
  }));

  const inpCustom = $('#inpCustomScene', root);
  $('#btnChangeCustom', root)?.addEventListener('click', (e) => {
    e.stopPropagation();
    inpCustom?.click();
  });
  $('#btnCustomScene', root)?.addEventListener('click', () => {
    if ((S.customSceneImg || S.customVideoUrl) && S.sceneTheme !== 'custom') {
      S.sceneTheme = 'custom';
      store.set('sceneTheme', S.sceneTheme);
      if (S.sceneMode === 'clouds' || S.sceneMode === 'off') {
        S.sceneMode = 'live';
        store.set('sceneMode', S.sceneMode);
      }
      $$('[data-st]', root).forEach((x) => x.classList.remove('is-on'));
      $('#btnCustomScene', root)?.classList.add('is-on');
      applyTheme();
    } else {
      inpCustom?.click();
    }
  });
  inpCustom?.addEventListener('change', () => {
    const file = inpCustom.files?.[0];
    if (!file) return;
    if (file.type.startsWith('video/')) {
      if (S.customVideoUrl) URL.revokeObjectURL(S.customVideoUrl);
      S.customVideoUrl = URL.createObjectURL(file);
      S.sceneTheme = 'custom';
      store.set('sceneTheme', 'custom');
      if (S.sceneMode === 'clouds' || S.sceneMode === 'off') {
        S.sceneMode = 'live';
        store.set('sceneMode', S.sceneMode);
      }
      applyTheme();
      toast('VIDEO FAOL · FAQAT SHU SEANS UCHUN');
      renderSettings();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1280 / img.width, 720 / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = cv.toDataURL('image/jpeg', 0.85);
        S.customVideoUrl = '';
        S.customSceneImg = dataUrl;
        blobDB.set('customSceneImg', dataUrl);
        S.sceneTheme = 'custom';
        store.set('sceneTheme', 'custom');
        if (S.sceneMode === 'clouds' || S.sceneMode === 'off') {
          S.sceneMode = 'live';
          store.set('sceneMode', S.sceneMode);
        }
        applyTheme();
        renderSettings();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $$('[data-sleep]', root).forEach((b) => b.addEventListener('click', () => {
    const m = parseInt(b.dataset.sleep, 10);
    activeSleepMin = m;
    S.sleepUntil = m > 0 ? Date.now() + m * 60000 : 0;
    $$('[data-sleep]', root).forEach((x) => x.classList.toggle('is-on', Number(x.dataset.sleep) === m));
    const sub = $('#sleepSub', root);
    if (sub) sub.textContent = m > 0 ? `${m} daq 00 son qoldi` : 'Oʻchirilgan';
    toast(m > 0 ? `UYQU TAYMERI · ${m} DAQIQA` : 'UYQU TAYMERI OʻCHIRILDI');
  }));
}

/* ───────────── Hotkeys & Tray Events */
window.addEventListener('keydown', (e) => {
  const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyK' || e.code === 'KeyF')) {
    e.preventDefault();
    switchView('search');
    return;
  }
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if (e.key === 'F11') { e.preventDefault(); invoke('window_action', { action: 'fullscreen' }); return; }
  if (e.key === 'Escape' && !$('#modalBackdrop').hidden) { closeModal(); return; }
  if (e.key === 'Escape') { closeModal(); setStickersOpen(false); if (S.focus) toggleFocus(false); if (S.karaoke) toggleKaraoke(false); if (S.view !== 'efir') switchView('efir'); return; }
  if (inInput || e.metaKey || e.ctrlKey || e.altKey || (e.code === 'Space' && document.activeElement?.matches('button:focus-visible'))) return;

  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.key === '1') tuneStation('jpop');
  else if (e.key === '2') tuneStation('ost');
  else if (e.key === '3') tuneStation('riot');
  else if (e.code === 'KeyS' && S.mode === 'pick') toggleShuffle();
  else if (e.code === 'KeyR' && S.mode === 'pick') cycleRepeat();
  else if (e.code === 'KeyZ') toggleZen();
  else if (e.code === 'KeyK') toggleKaraoke();
  else if (e.code === 'KeyL') toggleLike();
  else if (e.code === 'KeyM') $('#btnMute').click();
  else if (e.key === 'ArrowUp') { e.preventDefault(); setVolume(S.volume + 0.05); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); setVolume(S.volume - 0.05); }
  else if (e.key === 'ArrowRight' && S.mode === 'pick' && audio.duration) { audio.currentTime = Math.min(audio.duration, audio.currentTime + 5); }
  else if (e.key === 'ArrowLeft' && S.mode === 'pick' && audio.duration) { audio.currentTime = Math.max(0, audio.currentTime - 5); }
});

if (tauri && tauri.event) {
  tauri.event.listen('tray-toggle', () => togglePlay());
  tauri.event.listen('tray-next', () => {
    if (S.mode === 'pick') {
      playNextTrack(false);
    } else {
      const idx = STATIONS.findIndex((x) => x.id === S.station);
      const next = STATIONS[(idx + 1) % STATIONS.length];
      if (next) tuneStation(next.id);
    }
  });
}

/* ───────────── Frame Loop */
function frame(now) {
  let pos = 0, dur = 0;
  let playingUi = S.playing;
  let seekableUi = S.mode === 'pick';
  if (window.KawaiiConnect?.isRemote()) {
    const pb = window.KawaiiConnect.getState().playback;
    playingUi = !!pb?.playing;
    seekableUi = pb?.mode === 'pick';
    if (pb?.mode === 'pick') {
      pos = window.KawaiiConnect.remotePositionSec();
      dur = (pb.duration_ms ? pb.duration_ms / 1000 : (cur?.track?.duration || 0));
    } else if (cur?.slot) {
      dur = (cur.slot.duration || 0) / 1000;
      pos = Math.max(0, Math.min(dur, (liveNow() - cur.slot.start) / 1000));
    }
  } else if (cur?.track) {
    if (S.mode === 'pick') {
      pos = audio.currentTime || 0;
      dur = audio.duration || cur.track.duration || 0;
    } else if (cur.slot) {
      dur = (cur.slot.duration || 0) / 1000;
      pos = Math.max(0, Math.min(dur, (liveNow() - cur.slot.start) / 1000));
    }
  }
  const pct = dur > 0 ? Math.max(0, Math.min(1, pos / dur)) : 0;

  $('#posTime').textContent = fmtTime(pos);
  $('#durTime').textContent = fmtTime(dur);

  const ac = currentAccent();
  vinyl.setState({ playing: playingUi, progress: pct, dark: true, accentHex: ac.hex, accentRgb: ac.rgb });
  vinyl.render(now);

  pixelBar.setState({ progress: pct, playing: playingUi, dark: true, seekable: seekableUi, accentRgb: ac.rgb });
  pixelBar.render(now);

  updateLyricHighlight(pos);
  requestAnimationFrame(frame);
}

async function hydrateBlobs() {
  // Migrate heavy images & cache out of localStorage into IndexedDB
  const legacyScene = store.get('customSceneImg', '');
  if (legacyScene) {
    await blobDB.set('customSceneImg', legacyScene);
    try { localStorage.removeItem('kr2.customSceneImg'); } catch {}
  }
  if (localStorage.getItem('kr2.playlistCache')) {
    try { localStorage.removeItem('kr2.playlistCache'); } catch {}
  }
  let plChanged = false;
  for (const pl of S.playlists) {
    if (pl.cover) {
      plCovers.set(pl.id, pl.cover);
      if(await blobDB.set('plCover:' + pl.id, pl.cover)){
        delete pl.cover;
        plChanged = true;
      }
    } else {
      const c = await blobDB.get('plCover:' + pl.id);
      if (c) plCovers.set(pl.id, c);
    }
  }
  if (plChanged) store.set('playlists', S.playlists);

  const savedScene = await blobDB.get('customSceneImg');
  if (savedScene) {
    S.customSceneImg = savedScene;
    applyTheme();
  }
}

/* ───────────── Boot */
(async function boot() {
  Studio.init();
  RadioUpdates.start();
  applyTheme();
  await hydrateBlobs();

  // Migrate any legacy plain-text localStorage token into Windows DPAPI vault
  const legTok = store.get('kidToken', null) || (() => { try { return JSON.parse(localStorage.getItem('kr.kidToken') || 'null'); } catch { return null; } })();
  if (legTok && typeof legTok === 'string') {
    try { await invoke('kid_migrate_token', { token: legTok }); } catch {}
    try { localStorage.removeItem('kr2.kidToken'); localStorage.removeItem('kr.kidToken'); } catch {}
  }
  try { kid.authed = !!(await invoke('kid_has_token')); } catch {}

  updateAccountUI();
  renderSidebarPlaylists();
  updateModeUI();
  requestAnimationFrame(frame);

  await loadTracks();
  Studio.refreshCatalog();
  loadArtists().then(() => Studio.refreshCatalog());
  loadStickers();
  refreshWeather();
  setInterval(refreshWeather, 15 * 60 * 1000);
  await tuneStation(S.station, true);
  connectChat();

  // Kawaii Connect — qurilmalararo ijro sinxroni va masofadan boshqarish
  window.KawaiiConnect?.init({
    apiUrl: API,
    getChatId: () => chatId(),
    getVolume: () => (S.muted ? 0 : S.volume),
    isLocalPlaying: () => S.playing && !audio.paused,
    onLogin: kidLogin,
    toast,
    getLocalSnapshot: () => {
      const idx = S.mode === 'pick' && cur?.track ? Math.max(0, pickQueue.findIndex((x) => x.id === cur.track.id)) : 0;
      return {
        playing: !!S.playing,
        mode: S.mode === 'pick' ? 'pick' : 'live',
        station: S.station,
        track_id: cur?.track?.id || null,
        position_ms: S.mode === 'pick' ? Math.round((audio.currentTime || 0) * 1000) : 0,
        duration_ms: Math.round(((audio.duration || cur?.track?.duration || 0)) * 1000),
        queue: S.mode === 'pick' ? pickQueue.slice(0, 200).map((x) => x.id) : [],
        queue_index: idx,
        shuffle: !!S.shuffle,
        repeat: S.repeat === 'one' ? 2 : (S.repeat === 'all' ? 1 : 0),
        volume: S.muted ? 0 : S.volume,
      };
    },
    onRemoteState: (pb, remote) => {
      if (!remote || !pb) return;
      // Boshqa qurilmadagi ijroni ekranda ko'rsatamiz (ovozni yoqmasdan)
      if (S.playing) { S.playing = false; audio.pause(); }
      document.body.classList.toggle('is-playing', !!pb.playing);
      document.body.classList.toggle('is-paused', !pb.playing);
      S.mode = pb.mode === 'pick' ? 'pick' : 'live';
      if (pb.station) S.station = pb.station;
      S.shuffle = !!pb.shuffle;
      S.repeat = pb.repeat === 2 ? 'one' : (pb.repeat === 1 ? 'all' : 'off');
      if (typeof pb.volume === 'number') {
        S.volume = Math.max(0, Math.min(1, pb.volume));
        S.muted = S.volume === 0;
        renderVolumeUI();
      }
      updateModeUI();
      if (pb.mode === 'pick' && pb.track_id) {
        const t = tracks.get(pb.track_id);
        if (t && cur?.track?.id !== t.id) {
          if (Array.isArray(pb.queue) && pb.queue.length) {
            const q = pb.queue.map((id) => tracks.get(id)).filter(Boolean);
            if (q.length) pickQueue = q;
          }
          cur = { track: t, slot: null };
          onTrack(t);
        }
      } else if (pb.mode === 'live' && pb.station) {
        if (schedule.station !== pb.station) loadSchedule(pb.station).then(() => tune(true));
        else tune(false);
      }
    },
    onPause: (reason, byName) => {
      S.playing = false;
      audio.pause();
      document.body.classList.remove('is-playing');
      document.body.classList.add('is-paused');
      syncListening();
      toast(reason === 'transfer' ? 'IJRO BOSHQA QURILMAGA KOʻCHIRILDI' : (byName ? `${byName.toUpperCase()} DA BOSHLANDI` : 'BOSHQA QURILMADA BOSHLANDI'));
    },
    onLoad: async (pb) => {
      S.shuffle = !!pb.shuffle;
      S.repeat = pb.repeat === 2 ? 'one' : (pb.repeat === 1 ? 'all' : 'off');
      if (pb.mode === 'pick' && pb.track_id) {
        const t = tracks.get(pb.track_id);
        if (t) {
          const q = (pb.queue || []).map((id) => tracks.get(id)).filter(Boolean);
          pickQueue = q.length ? q : [t];
          S.mode = 'pick';
          cur = { track: t, slot: null };
          if (audio.dataset.id !== t.id) {
            audio.dataset.id = t.id;
            audio.src = absUrl(t.audioSrc);
          }
          const seekSec = Math.max(0, (pb.position_ms || 0) / 1000);
          const applySeek = () => { try { audio.currentTime = seekSec; } catch {} };
          if (audio.readyState >= 1) applySeek();
          else audio.addEventListener('loadedmetadata', applySeek, { once: true });
          S.playing = !!pb.playing;
          document.body.classList.toggle('is-playing', S.playing);
          document.body.classList.toggle('is-paused', !S.playing);
          if (S.playing) audio.play().catch(() => {});
          else audio.pause();
          updateModeUI();
          onTrack(t);
          syncListening();
          window.KawaiiConnect.report(true);
          toast('IJRO SHU QURILMAGA KOʻCHIRILDI');
          return;
        }
      }
      S.mode = 'live';
      S.playing = !!pb.playing;
      document.body.classList.toggle('is-playing', S.playing);
      document.body.classList.toggle('is-paused', !S.playing);
      await tuneStation(pb.station || S.station, true, true);
      if (S.playing) audio.play().catch(() => {});
      else audio.pause();
      syncListening();
      window.KawaiiConnect.report(true);
      toast('IJRO SHU QURILMAGA KOʻCHIRILDI');
    },
    onCommand: (cmd) => {
      switch (cmd.action) {
        case 'play': if (!S.playing) togglePlay(true); break;
        case 'pause': if (S.playing) togglePlay(true); break;
        case 'toggle': togglePlay(true); break;
        case 'next': playNextTrack(false, true); break;
        case 'prev': playPrevTrack(true); break;
        case 'seek':
          if (S.mode === 'pick' && typeof cmd.position_ms === 'number') {
            try { audio.currentTime = Math.max(0, cmd.position_ms / 1000); } catch {}
            window.KawaiiConnect.report(false);
          }
          break;
        case 'volume':
          if (typeof cmd.volume === 'number') setVolume(cmd.volume, true);
          window.KawaiiConnect.report(false);
          break;
        case 'station':
          if (cmd.station) tuneStation(cmd.station, true, true);
          window.KawaiiConnect.report(true);
          break;
        case 'play_track': {
          const t = tracks.get(cmd.track_id);
          if (t) {
            const q = Array.isArray(cmd.queue) ? cmd.queue.map((id) => tracks.get(id)).filter(Boolean) : [t];
            playPick(t, q.length ? q : [t], undefined, true);
          }
          break;
        }
        case 'shuffle':
          if (typeof cmd.value === 'boolean') S.shuffle = cmd.value;
          else S.shuffle = !S.shuffle;
          store.set('shuffle', S.shuffle);
          updatePlaybackControlsUI();
          window.KawaiiConnect.report(false);
          break;
        case 'repeat':
          S.repeat = cmd.value === 2 ? 'one' : (cmd.value === 1 ? 'all' : 'off');
          store.set('repeat', S.repeat);
          updatePlaybackControlsUI();
          window.KawaiiConnect.report(false);
          break;
      }
    },
  });

  if (kid.authed) {
    await kidMe();
    await syncProgress();
  }
  setInterval(() => { if (kid.authed) syncProgress(); }, 5 * 60 * 1000);
})();
