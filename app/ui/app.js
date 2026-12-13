/* Kawaii Radio Desktop v2 — Main Application */
'use strict';

const API = 'https://radio.kawaii.uz';
const VERSION = '0.9.0-test.1';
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
  theme: store.get('theme', 'dark'),
  accent: store.get('accent', 'radio'),
  sceneTheme: normalizeSceneId(store.get('sceneTheme', 'kamakura')),
  sceneFilter: 'all',
  customSceneImg: store.get('customSceneImg', ''),
  customVideoUrl: '',
  sceneMode: store.get('sceneMode', 'live'),
  weatherOverride: store.get('weatherOverride', 'auto'),
  renderStyle: store.get('renderStyle', 'ascii'),
  dotMatrix: store.get('dotMatrix', true),
  zen: false,
  focus: false,
  station: store.get('station', 'jpop'),
  volume: store.get('volume', 0.75),
  muted: false,
  clouds: store.get('clouds', true),
  viz: store.get('viz', true),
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
  libPage: null, // null | 'liked' | 'all' | 'pl:<id>' | 'ar:<id>'
  searchQ: '',
  searchStation: 'all',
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
  const isDark = S.theme !== 'light';
  document.documentElement.classList.toggle('light', !isDark);
  document.documentElement.classList.toggle('dark', isDark);

  const ac = currentAccent();
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--p', ac.hex);
  rootStyle.setProperty('--p-hi', ac.hi);
  rootStyle.setProperty('--p-rgb', ac.rgb.join(', '));
  rootStyle.setProperty('--p-10', `rgba(${ac.rgb.join(',')}, 0.14)`);
  rootStyle.setProperty('--p-25', `rgba(${ac.rgb.join(',')}, 0.28)`);

  const useClouds = S.sceneMode === 'clouds' && S.clouds;
  window.KawaiiClouds?.setTheme(isDark);
  window.KawaiiClouds?.setEnabled(useClouds);
  window.KawaiiScene?.setTheme(isDark);
  if (S.customVideoUrl) window.KawaiiScene?.setCustomVideo(S.customVideoUrl);
  else if (S.customSceneImg) window.KawaiiScene?.setCustomImage(S.customSceneImg);
  window.KawaiiScene?.setScene(S.sceneTheme);
  window.KawaiiScene?.setMode(S.sceneMode);
  window.KawaiiScene?.setRenderStyle(S.renderStyle);
  window.KawaiiScene?.setWeather(activeWeatherKind());
  if (S.view === 'settings') renderSettings();
}

async function refreshWeather() {
  try {
    const res = await invoke('get_weather');
    if (res && res.kind) {
      liveWeather = res;
      applyTheme();
    }
  } catch {}
}

function toggleZen() {
  S.zen = !S.zen;
  document.body.classList.toggle('is-zen', S.zen);
  $('#btnZen')?.classList.toggle('is-on', S.zen);
}
$('#btnZen')?.addEventListener('click', toggleZen);

function toggleFocus(want) {
  S.focus = typeof want === 'boolean' ? want : !S.focus;
  document.body.classList.toggle('is-focus', S.focus);
}

// Window controls & drag/resize
$('#winMin').addEventListener('click', () => invoke('window_action', { action: 'minimize' }));
$('#winMax').addEventListener('click', () => invoke('window_action', { action: 'maximize' }));
$('#winClose').addEventListener('click', () => invoke('window_action', { action: 'close' }));

$('#titlebar').addEventListener('mousedown', (e) => {
  if (e.button !== 0 || e.target.closest('button, .mode-pill')) return;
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
$('#volRange').value = S.volume;

const vinyl = new window.VinylDisc($('#vinylCanvas'));
const pixelBar = new window.PixelBar($('#pixelBar'), (pct) => {
  if (S.mode !== 'pick' || !cur || !audio.duration) return;
  audio.currentTime = pct * audio.duration;
});

let actx = null, analyser = null, srcNode = null;
function ensureAnalyser() {
  if (analyser) {
    if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
    return;
  }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = actx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.78;
    srcNode = actx.createMediaElementSource(audio);
    srcNode.connect(analyser);
    analyser.connect(actx.destination);
  } catch {}
}

function setVolume(v) {
  S.volume = Math.max(0, Math.min(1, v));
  S.muted = S.volume === 0;
  audio.volume = S.muted ? 0 : S.volume;
  const pct = (S.volume * 100).toFixed(1) + '%';
  $('#volRange').value = S.volume;
  $('#volRange').style.setProperty('--vol-pct', pct);
  document.body.classList.toggle('is-muted', S.muted);
  store.set('volume', S.volume);
}
$('#volRange').style.setProperty('--vol-pct', (S.volume * 100).toFixed(1) + '%');

$('#volRange').addEventListener('input', (e) => setVolume(parseFloat(e.target.value)));
$('#volWrap')?.addEventListener('wheel', (e) => {
  e.preventDefault();
  setVolume(S.volume + (e.deltaY < 0 ? 0.05 : -0.05));
}, { passive: false });
$('#btnMute').addEventListener('click', () => {
  S.muted = !S.muted;
  audio.volume = S.muted ? 0 : S.volume;
  document.body.classList.toggle('is-muted', S.muted);
});

audio.addEventListener('waiting', () => { S.loading = true; document.body.classList.add('is-loading'); });
audio.addEventListener('playing', () => { S.loading = false; document.body.classList.remove('is-loading'); });
audio.addEventListener('canplay', () => { S.loading = false; document.body.classList.remove('is-loading'); });
audio.addEventListener('ended', () => {
  setTimeout(() => {
    if (S.mode === 'pick') playNextTrack();
    else tune(true);
  }, 200);
});

/* ───────────── Data: Playlist, Schedule, Artists */
const tracks = new Map();
let artistsList = [];
const artistsById = new Map();
let schedule = { slots: [], skew: 0, station: null };
let cur = null; // { track, slot }
let pickQueue = [];

function stationOf(t) {
  const c = String(t?.category || '').toLowerCase();
  if (c.includes('riot') || c.includes('arcane') || c.includes('valorant') || c.includes('league')) return 'riot';
  if (c.includes('ost') || c.includes('instrumental') || c.includes('soundtrack')) return 'ost';
  return 'jpop';
}

async function loadTracks() {
  const cached = store.get('playlistCache', null);
  if (cached && Array.isArray(cached.tracks)) {
    for (const t of cached.tracks) tracks.set(t.id, t);
  }
  try {
    const r = await fetch(API + '/playlist.json', { cache: 'no-cache' });
    if (r.ok) {
      const j = await r.json();
      tracks.clear();
      for (const t of j.tracks || []) tracks.set(t.id, t);
      store.set('playlistCache', { tracks: j.tracks || [] });
    }
  } catch {}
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
const kid = { token: store.get('kidToken', null), acc: store.get('kidAcc', null), you: null, pub: null };
function hasKp() {
  const a = kid.acc;
  if (!a) return false;
  if (a.kpUntil && a.kpUntil > Date.now()) return true;
  if (a.adm) return true;
  if (a.roles && a.roles.length) return true;
  if (kid.you && (kid.you.admin || kid.you.owner)) return true;
  return false;
}

function updateModeUI() {
  $$('#modePill .mp-btn').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === S.mode));
  $$('#stationTabs .st-tab').forEach((b) => b.classList.toggle('is-on', S.mode === 'live' && b.dataset.station === S.station));
  const isPick = S.mode === 'pick';
  $('#btnPrev').hidden = !isPick;
  $('#btnNext').hidden = !isPick;
  $('#liveDot').hidden = isPick;
  $('#listenersRow').hidden = isPick;
  $('#queueTitle').textContent = isPick ? 'NAVBAT' : 'EFIRDA';
  $('#queueSub').textContent = isPick ? "O'z tanlovim" : 'Jonli jadval';
}

function setMode(want) {
  if (want === S.mode) return;
  if (want === 'pick') {
    if (!hasKp()) {
      toast("O'Z TANLOVIM · KAWAII PASS KERAK");
      return;
    }
    S.mode = 'pick';
    if (!pickQueue.length) pickQueue = [...tracks.values()];
    updateModeUI();
    renderQueue();
    toast("O'Z TANLOVIM");
    if (S.view === 'efir' && !cur) playPick(pickQueue[0]);
  } else {
    S.mode = 'live';
    updateModeUI();
    tuneStation(S.station, true);
    toast(`JONLI EFIR · ${STATIONS.find((x) => x.id === S.station)?.name || ''}`);
  }
  syncListening();
}

$$('#modePill .mp-btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

async function tuneStation(st, force = false) {
  S.mode = 'live';
  if (st !== S.station || !schedule.slots.length || force) {
    S.station = st;
    store.set('station', st);
    updateModeUI();
    await loadSchedule(st);
  }
  updateModeUI();
  tune(true);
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

function playPick(t, list) {
  if (!t) return;
  if (!hasKp()) {
    toast("O'Z TANLOVIM · KAWAII PASS KERAK");
    return;
  }
  if (Array.isArray(list) && list.length) pickQueue = list;
  else if (!pickQueue.length) pickQueue = [...tracks.values()];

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
  ensureAnalyser();
  audio.play().catch(() => {});
  updateModeUI();
  onTrack(t);
  syncListening();
}

function playNextTrack() {
  if (S.mode !== 'pick' || !pickQueue.length) return;
  const idx = cur ? pickQueue.findIndex((t) => t.id === cur.track.id) : -1;
  playPick(pickQueue[(idx + 1) % pickQueue.length], pickQueue);
}

function playPrevTrack() {
  if (S.mode !== 'pick' || !pickQueue.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  const idx = cur ? pickQueue.findIndex((t) => t.id === cur.track.id) : 0;
  playPick(pickQueue[(idx - 1 + pickQueue.length) % pickQueue.length], pickQueue);
}

function togglePlay() {
  S.playing = !S.playing;
  document.body.classList.toggle('is-playing', S.playing);
  document.body.classList.toggle('is-paused', !S.playing);
  if (S.playing) {
    ensureAnalyser();
    if (S.mode === 'pick') {
      if (!cur && tracks.size) playPick([...tracks.values()][0]);
      else audio.play().catch(() => {});
    } else {
      tune(true);
      audio.play().catch(() => {});
    }
  } else {
    audio.pause();
  }
  syncListening();
}

$('#btnPlay').addEventListener('click', togglePlay);
$('#discToggle').addEventListener('click', () => toggleFocus());
$('#btnNext').addEventListener('click', playNextTrack);
$('#btnPrev').addEventListener('click', playPrevTrack);

// Live broadcast watchdog & listening stats counter
let lastStatTs = Date.now();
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
      stats[cur.track.id] = st;
      store.set('listeningStats', stats);
    }
  }
  lastStatTs = now;

  if (S.sleepUntil && now >= S.sleepUntil) {
    S.sleepUntil = 0;
    if (S.playing) togglePlay();
    toast('UYQU TAYMERI · TOʻXTATILDI');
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
  if (t?.lyrics?.uzbek) langs.push(['uzbek', 'Oʻzbekcha']);

  const langBar = $('#langBar');
  if (langs.length > 1) {
    langBar.hidden = false;
    if (!langs.some(([k]) => k === S.lang)) S.lang = langs[0][0];
    langBar.innerHTML = langs.map(([k, lbl]) => `<button type="button" class="lang-btn ${S.lang === k ? 'is-on' : ''}" data-lang="${k}">${lbl}</button>`).join('');
    $$('.lang-btn', langBar).forEach((b) => {
      b.addEventListener('click', () => {
        S.lang = b.dataset.lang;
        store.set('lang', S.lang);
        renderLyrics(cur?.track);
      });
    });
  } else {
    langBar.hidden = true;
    if (langs.length === 1) S.lang = langs[0][0];
  }

  const src = t?.lyrics?.[S.lang] || t?.lyrics?.romaji || t?.lyrics?.kanji || t?.lyrics?.uzbek || '';
  parsedLyrics = parseLrc(src);
  activeLyricIdx = -1;

  const box = $('#lyrLines');
  if (!parsedLyrics.length) {
    box.innerHTML = `<div class="empty-msg">Bu qoʻshiq uchun matn yoʻq</div>`;
    return;
  }
  const timed = parsedLyrics[0].t >= 0;
  const pick = S.mode === 'pick';
  box.innerHTML = parsedLyrics.map((l, i) =>
    `<div class="lyr-line ${timed ? '' : 'is-plain'} ${pick && timed ? 'is-pick' : ''}" data-idx="${i}">${esc(l.text)}</div>`
  ).join('');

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
  lines.forEach((el, i) => el.classList.toggle('is-on', i === idx));
  if (idx >= 0 && lines[idx] && S.view === 'efir' && S.rightPane === 'lyr') {
    const target = lines[idx].offsetTop - box.clientHeight / 2 + lines[idx].clientHeight / 2;
    box.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }
}

function renderInfo(t) {
  const pane = $('#infoPane');
  if (!t) { pane.innerHTML = '<div class="empty-msg">Tavsif yuklanmoqda…</div>'; return; }
  const chips = [
    t.category,
    t.bpm ? `${Math.round(t.bpm)} BPM` : null,
    t.energy ? `Energiya ${Math.round(t.energy)}%` : null,
  ].filter(Boolean);

  let html = '';
  if (chips.length) {
    html += `<div class="chips">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>`;
  }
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
    const items = pickQueue.slice(0, 40);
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
  const cov = absUrl(t.coverArt);
  vinyl.setCover(cov);
  $('#trackCat').textContent = (S.mode === 'pick' ? "TANLOV · " : '') + (t.category || 'J-POP');
  $('#trackTitle').textContent = t.title;
  $('#trackArtistBtn').textContent = t.artist;

  const stats = store.get('listeningStats', {});
  const st = stats[t.id] || { plays: 0, seconds: 0, last: 0, radio: 0 };
  st.plays = (st.plays || 0) + 1;
  stats[t.id] = st;
  store.set('listeningStats', stats);
  store.set('songs', store.get('songs', 0) + 1);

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
  const ar = artistsList.find((a) => a.name.toLowerCase() === cur.track.artist.toLowerCase()) ||
    artistsList.find((a) => cur.track.artist.toLowerCase().includes(a.name.toLowerCase()));
  if (ar) {
    S.libPage = 'ar:' + ar.id;
    switchView('library');
  } else {
    S.searchQ = cur.track.artist;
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
  if (S.view === 'library') renderLibrary();
  scheduleSync();
}

$('#btnLike').addEventListener('click', () => toggleLike());
$('#btnAddPl').addEventListener('click', () => { if (cur?.track) openAddToPlaylistModal(cur.track.id); });

function renderSidebarPlaylists() {}

function createPlaylist(name) {
  const id = 'pl-' + Date.now().toString(36);
  const pl = { id, name: name.trim() || 'Yangi pleylist', tracks: [], updated: Date.now(), plays: 0 };
  S.playlists.unshift(pl);
  store.set('playlists', S.playlists);
  renderSidebarPlaylists();
  scheduleSync();
  return id;
}

function addTrackToPlaylist(plId, tid) {
  const pl = S.playlists.find((p) => p.id === plId);
  if (!pl) return;
  pl.tracks = pl.tracks || pl.songs || [];
  if (!pl.tracks.includes(tid)) {
    pl.tracks.push(tid);
    pl.updated = Date.now();
    store.set('playlists', S.playlists);
    renderSidebarPlaylists();
    scheduleSync();
    toast(`«${pl.name}» GA QOʻSHILDI`);
  }
}

/* ───────────── Modals */
function openModal(html) {
  $('#modalBox').innerHTML = html;
  $('#modalBackdrop').hidden = false;
}
function closeModal() {
  $('#modalBackdrop').hidden = true;
  $('#modalBox').innerHTML = '';
}
$('#modalBackdrop').addEventListener('click', (e) => {
  if (e.target === $('#modalBackdrop')) closeModal();
});

function openCreatePlaylistModal() {
  openModal(`
    <h3 class="sec-h" style="margin-top:0">Yangi pleylist</h3>
    <input type="text" class="modal-input" id="mPlName" placeholder="Pleylist nomi…" maxlength="50">
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button type="button" class="btn-ghost" id="mCancel">Bekor qilish</button>
      <button type="button" class="btn-primary" id="mOk">Yaratish</button>
    </div>
  `);
  const inp = $('#mPlName');
  inp.focus();
  $('#mCancel').addEventListener('click', closeModal);
  const submit = () => {
    const id = createPlaylist(inp.value);
    closeModal();
    S.libPage = 'pl:' + id;
    switchView('library');
  };
  $('#mOk').addEventListener('click', submit);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
}

function openAddToPlaylistModal(tid) {
  const rows = S.playlists.map((p) => {
    const arr = p.tracks || p.songs || [];
    const has = arr.includes(tid);
    return `<div class="song-row" data-pid="${esc(p.id)}">
      <div class="song-info"><div class="song-t">${esc(p.name)}</div><div class="song-a">${arr.length} ta qoʻshiq</div></div>
      <span class="chip">${has ? 'Qoʻshilgan' : '+ Qoʻshish'}</span>
    </div>`;
  }).join('');
  openModal(`
    <h3 class="sec-h" style="margin-top:0">Pleylistga qoʻshish</h3>
    <div class="song-list" style="max-height:280px;overflow-y:auto;margin:10px 0">${rows || '<div class="empty-msg">Pleylistlar yoʻq</div>'}</div>
    <div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px">
      <button type="button" class="btn-primary" id="mNewPl">+ Yangi pleylist</button>
      <button type="button" class="btn-ghost" id="mClose">Yopish</button>
    </div>
  `);
  $$('.song-row', $('#modalBox')).forEach((el) => {
    el.addEventListener('click', () => { addTrackToPlaylist(el.dataset.pid, tid); closeModal(); });
  });
  $('#mClose').addEventListener('click', closeModal);
  $('#mNewPl').addEventListener('click', () => {
    const id = createPlaylist('Mening pleylistim');
    addTrackToPlaylist(id, tid);
    closeModal();
  });
}

/* ───────────── Navigation & Views */
function switchView(view) {
  S.view = view;
  document.body.classList.toggle('is-overlay', view !== 'efir');
  $$('.tb-nav-btn[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('is-on', v.id === 'view-' + view));

  const chatWidget = $('#chatWidget');
  if (view === 'efir' && S.rightPane === 'chat') {
    chatWidget.hidden = false;
    $('#sideChatSlot').appendChild(chatWidget);
    scrollChatBottom();
  } else {
    chatWidget.hidden = true;
  }

  if (view === 'library') renderLibrary();
  if (view === 'search') renderSearch();
  if (view === 'profile') renderProfile();
  if (view === 'settings') renderSettings();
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
    const chatWidget = $('#chatWidget');
    if (S.rightPane === 'chat' && S.view === 'efir') {
      chatWidget.hidden = false;
      $('#sideChatSlot').appendChild(chatWidget);
      scrollChatBottom();
    } else {
      chatWidget.hidden = true;
    }
  });
});

/* ───────────── Kutubxona View */
function songRowHtml(t) {
  const on = cur?.track?.id === t.id;
  return `<div class="song-row ${on ? 'is-now' : ''}" data-tid="${esc(t.id)}">
    <img class="song-cov" src="${absUrl(t.coverArt)}" alt="" loading="lazy">
    <div class="song-info">
      <div class="song-t">${esc(t.title)}</div>
      <div class="song-a">${esc(t.artist)}</div>
    </div>
    <span class="song-cat">${esc(t.category || '')}</span>
    <button type="button" class="act-btn row-like ${S.liked.has(t.id) ? 'is-liked' : ''}" data-like="${esc(t.id)}" title="Sevimli">
      <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
    </button>
    <button type="button" class="act-btn row-add" data-add="${esc(t.id)}" title="Pleylistga">
      <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
    </button>
    <span class="song-dur">${fmtTime(t.duration)}</span>
  </div>`;
}

function bindSongRows(root, list) {
  $$('.song-row', root).forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const t = tracks.get(el.dataset.tid);
      if (t) playPick(t, list);
    });
  });
  $$('.row-like', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); toggleLike(b.dataset.like); }));
  $$('.row-add', root).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openAddToPlaylistModal(b.dataset.add); }));
}

function collageHtml(songIds) {
  const imgs = (songIds || []).map((id) => tracks.get(id)?.coverArt).filter(Boolean).slice(0, 4);
  if (imgs.length >= 4) {
    return `<div class="pl-art grid2">${imgs.map((c) => `<img src="${absUrl(c)}" alt="">`).join('')}</div>`;
  }
  if (imgs.length >= 1) {
    return `<div class="pl-art"><img src="${absUrl(imgs[0])}" alt=""></div>`;
  }
  return `<div class="pl-art" style="color:var(--fg-50)">♪</div>`;
}

async function renderLibrary() {
  const root = $('#libraryRoot');
  const p = S.libPage;

  if (p === 'liked' || p === 'all') {
    const list = p === 'liked' ? [...S.liked].map((id) => tracks.get(id)).filter(Boolean) : [...tracks.values()];
    root.innerHTML = `
      <div class="pg-head">
        <div>
          <button type="button" class="btn-ghost" id="libBack" style="margin-bottom:10px">‹ Orqaga</button>
          <h2 class="pg-title">${p === 'liked' ? 'Sevimlilar' : 'Barcha qoʻshiqlar'}</h2>
          <div class="pg-sub">${list.length} ta qoʻshiq</div>
        </div>
        ${list.length ? `<button type="button" class="btn-primary" id="libPlayAll">Hammasini ijro etish</button>` : ''}
      </div>
      <div class="song-list">${list.length ? list.map(songRowHtml).join('') : '<div class="empty-msg">Hozircha boʻsh</div>'}</div>
    `;
    $('#libBack').addEventListener('click', () => { S.libPage = null; renderLibrary(); });
    $('#libPlayAll')?.addEventListener('click', () => playPick(list[0], list));
    bindSongRows(root, list);
    return;
  }

  if (p && p.startsWith('pl:')) {
    const plId = p.slice(3);
    const pl = S.playlists.find((x) => x.id === plId);
    if (!pl) { S.libPage = null; renderLibrary(); return; }
    const arr = pl.tracks || pl.songs || [];
    const list = arr.map((id) => tracks.get(id)).filter(Boolean);
    root.innerHTML = `
      <div class="pg-head">
        <div>
          <button type="button" class="btn-ghost" id="libBack" style="margin-bottom:10px">‹ Orqaga</button>
          <h2 class="pg-title">${esc(pl.name)}</h2>
          <div class="pg-sub">${list.length} ta qoʻshiq</div>
        </div>
        <div style="display:flex;gap:8px">
          ${list.length ? `<button type="button" class="btn-primary" id="libPlayAll">Ijro etish</button>` : ''}
          <button type="button" class="btn-ghost" id="libDelPl" style="color:var(--red)">Oʻchirish</button>
        </div>
      </div>
      <div class="song-list">${list.length ? list.map(songRowHtml).join('') : '<div class="empty-msg">Qoʻshiqlar yoʻq — + tugmasi orqali qoʻshing</div>'}</div>
    `;
    $('#libBack').addEventListener('click', () => { S.libPage = null; renderLibrary(); });
    $('#libPlayAll')?.addEventListener('click', () => playPick(list[0], list));
    $('#libDelPl').addEventListener('click', () => {
      S.playlists = S.playlists.filter((x) => x.id !== plId);
      S.deletedPlaylists[plId] = Date.now();
      store.set('playlists', S.playlists);
      store.set('deletedPlaylists', S.deletedPlaylists);
      renderSidebarPlaylists();
      scheduleSync();
      S.libPage = null;
      renderLibrary();
    });
    bindSongRows(root, list);
    return;
  }

  if (p && p.startsWith('ar:')) {
    const ar = artistsById.get(p.slice(3));
    if (!ar) { S.libPage = null; renderLibrary(); return; }
    const list = [...tracks.values()].filter((t) => t.artist.toLowerCase().includes(ar.name.toLowerCase()));
    const totalSec = list.reduce((s, t) => s + (t.duration || 0), 0);
    const pic = absUrl(ar.picture || ar.photo || ar.image);
    const bioClean = ar.bio ? String(ar.bio).replace(/\.,\s*/g, '. ') : '';

    root.innerHTML = `
      <div class="card-box ar-hero-card">
        ${pic ? `<div class="ar-backdrop" style="background-image:url('${pic}')"></div>` : ''}
        <div class="ar-hero-inner">
          <div class="ar-hero-pic" style="${pic ? `background-image:url('${pic}')` : ''}">${pic ? '' : esc((ar.name[0] || 'K').toUpperCase())}</div>
          <div style="flex:1;min-width:180px">
            <span class="prof-badge is-adm">IJROCHI</span>
            <h2 class="ar-hero-name">${esc(ar.name)}</h2>
            <div class="ar-hero-meta">${list.length} ta qoʻshiq · ${fmtDurLong(totalSec)}</div>
          </div>
          ${list.length ? `
            <div class="ar-hero-actions">
              <button type="button" class="btn-primary" id="libPlayAll">▶ Ijro etish</button>
              <button type="button" class="btn-ghost" id="libShuffle">Aralash</button>
            </div>
          ` : ''}
        </div>
      </div>
      ${bioClean ? `
        <div class="card-box ar-bio-card">
          <div class="sec-h" style="margin:0 0 8px">Ijrochi haqida</div>
          <p class="info-desc" style="margin:0">${esc(bioClean)}</p>
        </div>
      ` : ''}
      <div class="card-box">
        <div class="sec-h" style="margin-top:0">Qoʻshiqlar (${list.length})</div>
        <div class="song-list">${list.map(songRowHtml).join('')}</div>
      </div>
    `;
    $('#libPlayAll')?.addEventListener('click', () => playPick(list[0], list));
    $('#libShuffle')?.addEventListener('click', () => {
      const shuf = [...list].sort(() => Math.random() - 0.5);
      playPick(shuf[0], shuf);
    });
    bindSongRows(root, list);
    return;
  }

  // Library Home
  const allList = [...tracks.values()];
  root.innerHTML = `
    <div class="pg-head">
      <div>
        <h2 class="pg-title">Kutubxona</h2>
        <div class="pg-sub">${S.playlists.length} ta pleylist · ${S.liked.size} ta sevimli · ${kid.acc ? 'Kawaii ID bilan sinxron' : 'Faqat shu kompyuterda'}</div>
      </div>
      <button type="button" class="btn-primary" id="libNewPl">+ Yangi pleylist</button>
    </div>

    <div class="tiles-2">
      <div class="tile-card" id="tileLiked">
        <div class="tile-ico"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></div>
        <div><div class="tile-t">Sevimlilar</div><div class="tile-s">${S.liked.size} ta qoʻshiq</div></div>
      </div>
      <div class="tile-card" id="tileAll">
        <div class="tile-ico"><svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div>
        <div><div class="tile-t">Barcha qoʻshiqlar</div><div class="tile-s">${allList.length} ta qoʻshiq</div></div>
      </div>
    </div>

    ${artistsList.length ? `<div class="sec-h">Ijrochilar</div>
      <div class="ar-row">${artistsList.slice(0, 24).map((a) => `
        <div class="ar-bubble" data-ar="${esc(a.id)}">
          <div class="ar-pic" style="background-image:url('${absUrl(a.picture || a.photo || a.image)}')"></div>
          <div class="ar-name">${esc(a.name)}</div>
        </div>`).join('')}
      </div>` : ''}

    <div class="sec-h">Pleylistlar</div>
    <div class="pl-grid">
      <div class="pl-card" id="plCreateCard">
        <div class="pl-art new">+</div>
        <div class="pl-name">Yangi pleylist</div>
        <div class="pl-sub">Yaratish</div>
      </div>
      ${S.playlists.map((pl) => {
        const arr = pl.tracks || pl.songs || [];
        return `<div class="pl-card" data-pl="${esc(pl.id)}">
          ${collageHtml(arr)}
          <div class="pl-name">${esc(pl.name)}</div>
          <div class="pl-sub">${arr.length} ta qoʻshiq</div>
        </div>`;
      }).join('')}
    </div>
  `;

  $('#libNewPl').addEventListener('click', openCreatePlaylistModal);
  $('#plCreateCard').addEventListener('click', openCreatePlaylistModal);
  $('#tileLiked').addEventListener('click', () => { S.libPage = 'liked'; renderLibrary(); });
  $('#tileAll').addEventListener('click', () => { S.libPage = 'all'; renderLibrary(); });
  $$('.ar-bubble', root).forEach((el) => el.addEventListener('click', () => { S.libPage = 'ar:' + el.dataset.ar; renderLibrary(); }));
  $$('.pl-card[data-pl]', root).forEach((el) => el.addEventListener('click', () => { S.libPage = 'pl:' + el.dataset.pl; renderLibrary(); }));
}

/* ───────────── Qidiruv View */
function renderSearch() {
  const root = $('#searchRoot');
  if (!$('#srchInp', root)) {
    root.innerHTML = `
      <div class="pg-head">
        <div>
          <h2 class="pg-title">Qidiruv</h2>
        </div>
      </div>
      <div class="search-bar">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text" id="srchInp" placeholder="Qoʻshiq, ijrochi yoki janr…" value="${esc(S.searchQ)}">
      </div>
      <div class="filter-pills">
        <button type="button" class="f-pill ${S.searchStation === 'all' ? 'is-on' : ''}" data-st="all">Barchasi</button>
        <button type="button" class="f-pill ${S.searchStation === 'jpop' ? 'is-on' : ''}" data-st="jpop">J-POP FM</button>
        <button type="button" class="f-pill ${S.searchStation === 'ost' ? 'is-on' : ''}" data-st="ost">OST FM</button>
        <button type="button" class="f-pill ${S.searchStation === 'riot' ? 'is-on' : ''}" data-st="riot">RIOT FM</button>
      </div>
      <div id="srchRes"></div>
    `;
    $('#srchInp', root).addEventListener('input', (e) => {
      S.searchQ = e.target.value;
      updateSearchResults();
    });
    $$('.f-pill', root).forEach((b) => b.addEventListener('click', () => {
      S.searchStation = b.dataset.st;
      $$('.f-pill', root).forEach((x) => x.classList.toggle('is-on', x.dataset.st === S.searchStation));
      updateSearchResults();
    }));
  }
  updateSearchResults();
  setTimeout(() => $('#srchInp', root)?.focus(), 30);
}

function updateSearchResults() {
  const box = $('#srchRes');
  if (!box) return;
  const q = S.searchQ.trim().toLowerCase();
  const list = [...tracks.values()].filter((t) => {
    if (S.searchStation !== 'all' && stationOf(t) !== S.searchStation) return false;
    if (!q) return true;
    return t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q);
  }).slice(0, 120);

  const arFound = q ? artistsList.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 10) : [];
  let html = '';
  if (arFound.length) {
    html += `<div class="sec-h">Ijrochilar</div><div class="ar-row">${arFound.map((a) => `
      <div class="ar-bubble" data-ar="${esc(a.id)}">
        <div class="ar-pic" style="background-image:url('${absUrl(a.picture || a.photo || a.image)}')"></div>
        <div class="ar-name">${esc(a.name)}</div>
      </div>`).join('')}</div>`;
  }
  html += `<div class="sec-h">Qoʻshiqlar (${list.length})</div><div class="song-list">${list.length ? list.map(songRowHtml).join('') : '<div class="empty-msg">Hech narsa topilmadi</div>'}</div>`;
  box.innerHTML = html;
  $$('.ar-bubble', box).forEach((el) => el.addEventListener('click', () => { S.libPage = 'ar:' + el.dataset.ar; switchView('library'); }));
  bindSongRows(box, list);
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
  if (!a) return '';
  if (a.startsWith('k:')) return a.slice(2);
  if (a.startsWith('u:')) { const p = a.split(':'); return `${API}/files/avatars/${p[1]}.jpg?v=${p[2]}`; }
  return '';
}

const INKS = ['#ffcf7a', '#7fe9ff', '#ff9fd8', '#9dff9a', '#c8b0ff', '#ffa98a'];
function nameInk(n) { let h = 0; for (const c of String(n || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return INKS[h % INKS.length]; }

const stickers = new Map();
async function loadStickers() {
  try {
    const j = await (await fetch(API + '/files/stickers/pack.json')).json();
    for (const st of j.stickers || []) stickers.set(st.id, st.file);
    const tray = $('#chStickers');
    tray.innerHTML = (j.stickers || []).map((st) => {
      const f = absUrl(st.file);
      const media = /\.(webm|mp4)$/.test(f)
        ? `<video src="${f}" autoplay loop muted playsinline></video>`
        : `<img src="${f}" alt="">`;
      return `<button type="button" class="ch-stk-btn" data-st="${esc(st.id)}">${media}</button>`;
    }).join('');
    $$('.ch-stk-btn', tray).forEach((b) => {
      b.addEventListener('click', () => {
        sendChat({ kind: 'sticker', body: b.dataset.st });
        tray.hidden = true;
      });
    });
  } catch {}
}

let replyTo = null;
const msgMap = new Map();
const QUICK_REACT = ['❤️', '🔥', '😂', '😭'];

function msgHtml(m) {
  msgMap.set(m.id, m);
  const av = avatarUrl(m.avatar);
  const time = new Date(m.ts).toTimeString().slice(0, 5);
  let body = '';
  if (m.kind === 'sticker') {
    const f = stickers.get(m.body) || (m.body.startsWith('/') || m.body.startsWith('http') ? m.body : `/files/stickers/${m.body}.webp`);
    body = /\.(webm|mp4)$/.test(f) ? `<video class="ch-st" src="${absUrl(f)}" autoplay loop muted playsinline></video>` : `<img class="ch-st" src="${absUrl(f)}">`;
  } else {
    body = `<div class="ch-txt">${esc(m.body).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</div>`;
  }
  const quote = m.replyTo ? `<div class="ch-quote">↩ ${esc(m.replyTo.name || '')}: ${esc(m.replyTo.body || '')}</div>` : '';
  const reacts = m.reactions ? Object.entries(m.reactions).filter(([, arr]) => arr.length).map(([em, arr]) =>
    `<button type="button" class="ch-rx ${arr.includes(chatId().uid) ? 'is-me' : ''}" data-rx="${esc(em)}">${em} ${arr.length}</button>`
  ).join('') : '';

  const isMe = m.uid === chatId().uid;
  const isSticker = m.kind === 'sticker';
  return `<div class="ch-msg ${isMe ? 'is-me' : ''}" data-id="${esc(m.id)}">
    <div class="ch-av" style="${av ? `background-image:url('${av}')` : ''}" data-who="${esc(m.uid || '')}"></div>
    <div class="ch-bd ${isSticker ? 'is-sticker' : ''}">
      <div class="ch-meta">
        <span class="ch-name" style="color:${nameInk(m.name)}" data-who="${esc(m.uid || '')}">${esc(m.name)}</span>
        ${m.admin ? '<span class="ch-adm">ADMIN</span>' : ''}
        <span class="ch-ts">${time}</span>
      </div>
      ${quote}${body}
      <div class="ch-reacts">${reacts}</div>
    </div>
    <div class="ch-hover">
      ${QUICK_REACT.map((em) => `<button type="button" data-qrx="${em}">${em}</button>`).join('')}
      <button type="button" data-rep="1" title="Javob">↩</button>
    </div>
  </div>`;
}

function scrollChatBottom() {
  const box = $('#chMsgs');
  box.scrollTop = box.scrollHeight;
  $('#chToBottom').hidden = true;
}

function addMsgs(list, replace = false) {
  const box = $('#chMsgs');
  if (replace) { box.innerHTML = ''; msgMap.clear(); }
  const atEnd = replace || box.scrollHeight - box.scrollTop - box.clientHeight < 70;
  box.insertAdjacentHTML('beforeend', list.map(msgHtml).join(''));
  if (atEnd) scrollChatBottom();
  else $('#chToBottom').hidden = false;
}

$('#chToBottom').addEventListener('click', scrollChatBottom);

$('#chMsgs').addEventListener('click', (e) => {
  const msgEl = e.target.closest('.ch-msg');
  if (!msgEl) return;
  const id = msgEl.dataset.id;
  const qrx = e.target.closest('[data-qrx]');
  const rx = e.target.closest('[data-rx]');
  if (qrx || rx) {
    const emoji = (qrx || rx).dataset.qrx || (qrx || rx).dataset.rx;
    if (chatWs && chatWs.readyState === 1) chatWs.send(JSON.stringify({ type: 'react', id, emoji }));
    return;
  }
  if (e.target.closest('[data-rep]')) {
    const m = msgMap.get(id);
    if (m) {
      replyTo = m;
      $('#chReply').hidden = false;
      $('#chReplyTxt').textContent = `Javob: ${m.name} — ${(m.body || '').slice(0, 40)}`;
      $('#chInput').focus();
    }
  }
});

$('#chReplyCancel').addEventListener('click', () => { replyTo = null; $('#chReply').hidden = true; });
$('#chStickerBtn').addEventListener('click', () => {
  if (!kid.acc) { kidLogin(); return; }
  $('#chStickers').hidden = !$('#chStickers').hidden;
});

function sendChat(payload) {
  if (!kid.acc) { kidLogin(); return; }
  if (!chatWs || chatWs.readyState !== 1) { toast('CHAT ULANMAGAN'); return; }
  chatWs.send(JSON.stringify({ type: 'send', ...payload, reply: replyTo ? replyTo.id : undefined }));
  replyTo = null;
  $('#chReply').hidden = true;
}

$('#chForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#chInput');
  const txt = inp.value.trim();
  if (!txt) return;
  sendChat({ kind: 'text', body: txt });
  inp.value = '';
});

let chatWs = null;
function connectChat() {
  let ws;
  try { ws = new WebSocket(API.replace('https', 'wss') + '/chat'); } catch { return; }
  chatWs = ws;
  ws.onopen = () => {
    const id = chatId();
    const nowId = (S.playing && cur?.track) ? cur.track.id : null;
    ws.send(JSON.stringify({
      type: 'hello',
      uid: id.uid,
      key: id.key,
      name: kid.acc ? (kid.acc.name || kid.acc.username) : 'Mehmon',
      avatar: kid.acc ? (kid.acc.avatar ? 'k:' + kid.acc.avatar : 'p:0') : 'p:0',
      live: S.mode !== 'pick' && S.playing,
      fg: !document.hidden,
      card: { now: nowId, likes: S.liked.size, plays: store.get('songs', 0), minutes: Math.round(store.get('listened', 0) / 60) },
    }));
  };
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'welcome') {
      addMsgs(m.history || [], true);
      presence(m);
      roomPin(m.room);
      kid.you = m.you || null;
      if (kid.token) kidMe();
      syncListening();
    } else if (m.type === 'you') {
      kid.you = m.you || m;
    } else if (m.type === 'msg') {
      addMsgs([m.m]);
    } else if (m.type === 'presence') {
      presence(m);
    } else if (m.type === 'deleted') {
      $(`.ch-msg[data-id="${m.id}"]`)?.remove();
    } else if (m.type === 'cleared') {
      $('#chMsgs').innerHTML = '';
    } else if (m.type === 'room') {
      roomPin(m);
    } else if (m.type === 'react') {
      const msg = msgMap.get(m.id);
      if (msg) {
        msg.reactions = m.reactions;
        const el = $(`.ch-msg[data-id="${m.id}"]`);
        if (el) el.outerHTML = msgHtml(msg);
      }
    } else if (m.type === 'error') {
      toast(String(m.text || 'XATO').toUpperCase());
    }
  };
  ws.onclose = () => {
    if (chatWs === ws) chatWs = null;
    $('#chOnline').textContent = 'qayta ulanmoqda…';
    setTimeout(connectChat, 4000);
  };
  const ping = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); else if (ws.readyState > 1) clearInterval(ping); }, 25000);
}

function presence(m) {
  if (m.online == null) return;
  $('#chOnline').textContent = `${m.online} onlayn · ${m.live ?? 0} radioda`;
  $('#sideOnline').textContent = m.online;
  const n = m.live ?? m.online;
  $('#listenersNum').textContent = n;
  $('#listenersTxt').textContent = n > 0 ? 'kishi hozir tinglayapti' : 'Hozircha hech kim';
}

function roomPin(r) {
  const p = r?.pinned || r?.pin;
  const box = $('#chPin');
  if (p && (p.body || p.text)) {
    box.hidden = false;
    $('#chPinTxt').textContent = (p.body || p.text || '').replace(/\*\*/g, '').trim() + (p.name ? ` — ${p.name}` : '');
  } else {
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
        await invoke('kid_api', { path: '/chat/play', token: kid.token || '', uid: id.uid, key: id.key, body: JSON.stringify({ uid: id.uid, key: id.key, id: tid }) });
      } catch {}
    }
  }, 30000);
}

function syncListening() {
  if (!chatWs || chatWs.readyState !== 1) return;
  const nowId = (S.playing && cur?.track) ? cur.track.id : null;
  chatWs.send(JSON.stringify({
    type: 'profile',
    name: kid.acc ? (kid.acc.name || kid.acc.username) : 'Mehmon',
    avatar: kid.acc ? (kid.acc.avatar ? 'k:' + kid.acc.avatar : 'p:0') : 'p:0',
    card: { now: nowId, likes: S.liked.size, plays: store.get('songs', 0), minutes: Math.round(store.get('listened', 0) / 60) },
  }));
  chatWs.send(JSON.stringify({ type: 'presence', live: S.mode !== 'pick' && S.playing, viewing: true, fg: !document.hidden }));
}

/* ───────────── Kawaii ID Auth & Safe Sync */
function updateAccountUI() {
  const a = kid.acc;
  const av = $('#sbAv');
  if (!av) return;
  if (a) {
    if (a.avatar) { av.style.backgroundImage = `url('${a.avatar}')`; av.textContent = ''; }
    else { av.style.backgroundImage = ''; av.textContent = (a.name || 'K')[0].toUpperCase(); }
  } else {
    av.style.backgroundImage = '';
    av.textContent = 'K';
  }
  if (S.view === 'profile') renderProfile();
}

async function kidMe() {
  if (!kid.token) return;
  try {
    const id = chatId();
    const [st, txt] = await invoke('kid_api', { path: '/auth/me', token: kid.token, uid: id.uid, key: id.key, body: null });
    if (st === 200) {
      const j = JSON.parse(txt);
      kid.acc = j.account || j.acc || j;
      store.set('kidAcc', kid.acc);
      updateAccountUI();
    } else if (st === 401) {
      kid.token = null; kid.acc = null;
      store.set('kidToken', null); store.set('kidAcc', null);
      updateAccountUI();
    }
  } catch {}
}

async function kidLogin() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    await invoke('kid_login', { state });
    const poll = setInterval(async () => {
      const tok = await invoke('kid_take');
      if (tok) {
        clearInterval(poll);
        kid.token = tok;
        store.set('kidToken', tok);
        await kidMe();
        await syncProgress();
        syncListening();
        toast('KAWAII ID · KIRILDI');
        return;
      }
      const open = await invoke('kid_open');
      if (!open) clearInterval(poll);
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
let syncing = false, syncDebounce = null;
function scheduleSync() {
  clearTimeout(syncDebounce);
  syncDebounce = setTimeout(syncProgress, 2500);
}

async function syncProgress() {
  if (!kid.token || syncing) return;
  syncing = true;
  const id = chatId();
  const call = (body) => invoke('kid_api', { path: '/auth/sync', token: kid.token, uid: id.uid, key: id.key, body });
  try {
    const [st, txt] = await call(null);
    if (st !== 200) return;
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

    // Merge local & remote playlists safely
    const delPl = { ...(remote.deletedPlaylists || {}), ...(S.deletedPlaylists || {}) };
    const plMap = new Map();
    for (const pl of (remote.playlists || [])) if (!delPl[pl.id]) plMap.set(pl.id, pl);
    for (const pl of S.playlists) {
      if (delPl[pl.id]) continue;
      const ex = plMap.get(pl.id);
      if (!ex || (pl.updated || 0) >= (ex.updated || 0)) plMap.set(pl.id, pl);
    }
    const mergedPlaylists = [...plMap.values()];
    const merged = { ...remote, likes, unliked, playlists: mergedPlaylists, deletedPlaylists: delPl, devices };
    const [st2] = await call(JSON.stringify(merged));
    if (st2 !== 200) return;

    store.set('likesAt', likes); store.set('unlikedAt', unliked);
    S.liked = new Set(Object.keys(likes)); store.set('liked', [...S.liked]);
    S.playlists = mergedPlaylists; store.set('playlists', S.playlists);
    store.set('deletedPlaylists', delPl);
    updateLikeUI();
    renderSidebarPlaylists();
    if (S.view === 'library') renderLibrary();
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

async function renderProfile(skipFetch = false) {
  const root = $('#profileRoot');
  const listenedSec = store.get('listened', 0);
  const songs = store.get('songs', 0);
  const a = kid.acc;
  const pub = kid.pub;
  const pubAcc = pub?.account || {};

  // Compute local listening analytics
  const rawStats = store.get('listeningStats', {});
  const statEntries = Object.entries(rawStats)
    .map(([id, v]) => ({ id, plays: v.plays || 0, sec: v.seconds || 0, tr: tracks.get(id) }))
    .filter((x) => x.tr);
  statEntries.sort((x, y) => (y.plays - x.plays) || (y.sec - x.sec));

  const topTracks = statEntries.length
    ? statEntries.slice(0, 5)
    : [...S.liked].slice(0, 5).map((id) => ({ id, plays: 1, sec: 0, tr: tracks.get(id) })).filter((x) => x.tr);

  // Station breakdown
  const stCounts = { jpop: 0, ost: 0, riot: 0 };
  const stSource = statEntries.length ? statEntries : [...S.liked].map((id) => ({ plays: 1, tr: tracks.get(id) })).filter((x) => x.tr);
  for (const item of stSource) {
    const st = stationOf(item.tr);
    if (st in stCounts) stCounts[st] += Math.max(1, item.plays || 1);
  }
  const stTotal = Math.max(1, stCounts.jpop + stCounts.ost + stCounts.riot);

  // Top artists
  const arMap = new Map();
  for (const item of stSource) {
    const name = item.tr.artist || '';
    if (!name) continue;
    arMap.set(name, (arMap.get(name) || 0) + Math.max(1, item.plays || 1));
  }
  const topArtists = [...arMap.entries()]
    .sort((x, y) => y[1] - x[1])
    .slice(0, 6)
    .map(([name, cnt]) => {
      const ar = artistsList.find((x) => x.name.toLowerCase() === name.toLowerCase())
        || artistsList.find((x) => name.toLowerCase().includes(x.name.toLowerCase()));
      return { name, cnt, ar };
    });

  const bannerUrl = pubAcc.banner_url || '';
  const accentCol = pubAcc.profile_color || 'var(--p)';
  const displayName = a ? (pubAcc.display_name || a.name || a.username) : 'Mehmon';
  const avatarSrc = pubAcc.avatar_url || a?.avatar || '';
  const kpUntil = pub?.kawaii_pass_until ? fmtDateShort(pub.kawaii_pass_until) : '';
  const joinedAt = pubAcc.created_at ? fmtDateShort(pubAcc.created_at) : '';

  const xpInto = pub?.xp_into_level || 0;
  const xpNeed = Math.max(1, pub?.xp_needed || 100);
  const xpPct = Math.min(100, Math.round((xpInto / xpNeed) * 100));

  const r = pub?.rank;
  const rankPct = r?.next_xp ? Math.min(100, Math.round(((r.season_xp || 0) / r.next_xp) * 100)) : 0;

  root.innerHTML = `
    <div class="pg-head">
      <div>
        <h2 class="pg-title">Profil</h2>
      </div>
    </div>

    <div class="card-box prof-card">
      ${bannerUrl ? `<div class="prof-banner" style="background-image:url('${esc(bannerUrl)}')"></div>` : `<div class="prof-banner is-empty" style="--ac:${esc(accentCol)}"></div>`}
      <div class="prof-body">
        <div class="prof-hero">
          <div class="prof-av" style="${avatarSrc ? `background-image:url('${esc(avatarSrc)}')` : ''}">${avatarSrc ? '' : (displayName[0] || 'K').toUpperCase()}</div>
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span style="font-family:var(--display);font-size:20px;font-weight:600">${esc(displayName)}</span>
              ${pub?.is_admin ? '<span class="prof-badge is-adm">ADMIN</span>' : ''}
              ${(hasKp() || kpUntil) ? `<span class="prof-badge is-kp">KAWAII PASS${kpUntil ? ' · ' + kpUntil + ' gacha' : ''}</span>` : ''}
            </div>
            <div style="font-size:12.5px;color:var(--fg-50);margin-top:3px">
              ${a ? '@' + esc(a.username || '') + (joinedAt ? ` · Aʼzo: ${joinedAt}` : '') : 'Kawaii ID orqali kiring — sevimlilar va pleylistlar hamma qurilmada saqlanadi'}
            </div>
            ${pubAcc.mood ? `<div class="prof-mood">${esc(pubAcc.mood)}</div>` : ''}
            ${pubAcc.bio ? `<div class="prof-bio">${esc(pubAcc.bio)}</div>` : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${a?.username ? `<button type="button" class="btn-ghost" id="btnOpenKid">Kawaii ID ↗</button>` : ''}
            ${a ? `<button type="button" class="btn-ghost" id="btnLogout">Chiqish</button>` : `<button type="button" class="btn-primary" id="btnLogin">Kawaii ID · Kirish</button>`}
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card"><div class="stat-v">${fmtDurLong(listenedSec)}</div><div class="stat-k">Tinglangan vaqt</div></div>
          <div class="stat-card"><div class="stat-v">${songs}</div><div class="stat-k">Qoʻshiqlar</div></div>
          <button type="button" class="stat-card is-click" id="profFavBtn"><div class="stat-v">${S.liked.size}</div><div class="stat-k">Sevimlilar ›</div></button>
          <button type="button" class="stat-card is-click" id="profPlBtn"><div class="stat-v">${S.playlists.length}</div><div class="stat-k">Pleylistlar ›</div></button>
        </div>

        ${cur?.track ? `
          <div class="prof-now" id="profNowCard">
            <img class="song-cov" src="${absUrl(cur.track.coverArt)}" alt="" style="width:42px;height:42px">
            <div class="song-info">
              <div class="prof-now-tag">${S.mode === 'pick' ? 'TANLOV' : (STATIONS.find((x) => x.id === S.station)?.name || 'EFIR')} · ${S.playing ? 'HOZIR IJRODA' : 'PAUZA'}</div>
              <div class="song-t">${esc(cur.track.title)}</div>
              <div class="song-a">${esc(cur.track.artist)}</div>
            </div>
            <span class="btn-ghost" style="font-size:11.5px;padding:6px 10px">Efirga ›</span>
          </div>
        ` : ''}
      </div>
    </div>

    ${a ? `
    <div class="prof-grid-2">
      <div class="card-box">
        <div class="sec-h" style="margin-top:0">Daraja va Tajriba (XP)</div>
        ${pub ? `
          <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px">
            <span style="font-family:var(--display);font-size:22px;font-weight:700;color:var(--p)">LEVEL ${pub.level || 1}</span>
            <span style="font-family:var(--mono);font-size:12px;color:var(--fg-50)">${xpInto} / ${xpNeed} XP</span>
          </div>
          <div class="xp-bar"><div class="xp-fill" style="width:${xpPct}%"></div></div>
          <div class="prof-kv">
            <span>Umumiy XP</span><b>${pub.xp_total ?? 0} XP</b>
            <span>Honor darajasi</span><b>LVL ${pub.honor_level ?? 1} · ${esc(pub.honor_name || 'STANDARD')}</b>
            <span>Faollik seriyasi</span><b>${pub.streak_days ?? 0} kun (rekord: ${pub.best_streak ?? 0})</b>
          </div>
        ` : `<div style="font-size:12.5px;color:var(--fg-50)">Kawaii ID maʼlumotlari yuklanmoqda…</div>`}
      </div>
      <div class="card-box">
        <div class="sec-h" style="margin-top:0">Mavsumiy Reyting</div>
        ${r ? `
          <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px">
            <span style="font-family:var(--display);font-size:18px;font-weight:700">${esc(r.display_label || r.display_rank || r.label || '')}</span>
            <span style="font-family:var(--mono);font-size:12px;color:var(--p)">${esc(r.label || '')}</span>
          </div>
          ${r.next_xp ? `
            <div class="xp-bar"><div class="xp-fill" style="width:${rankPct}%"></div></div>
            <div style="font-family:var(--mono);font-size:11px;color:var(--fg-50);margin-top:6px">Keyingi daraja (${esc(r.next_label || '')}): ${r.season_xp ?? 0} / ${r.next_xp} XP</div>
          ` : ''}
          <div class="prof-kv" style="margin-top:12px">
            <span>Mavsum</span><b>#${r.season_id ?? 1}</b>
            <span>Honor ball</span><b>${pub.honor_points ?? 0}</b>
            <span>Holat</span><b>${pub.online ? 'Onlayn' : 'Desktop ilova'}</b>
          </div>
        ` : `<div style="font-size:12.5px;color:var(--fg-50)">Reyting maʼlumotlari yuklanmoqda…</div>`}
      </div>
    </div>` : ''}

    <div class="prof-grid-2">
      <div class="card-box">
        <div class="sec-h" style="margin-top:0">Eng koʻp tinglanganlar</div>
        ${topTracks.length ? `
          <div class="prof-top-list">
            ${topTracks.map((x, idx) => `
              <div class="prof-top-row" data-tid="${esc(x.tr.id)}">
                <span class="prof-top-idx">${idx + 1}</span>
                <img class="song-cov" src="${absUrl(x.tr.coverArt)}" alt="" style="width:36px;height:36px">
                <div class="song-info">
                  <div class="song-t">${esc(x.tr.title)}</div>
                  <div class="song-a">${esc(x.tr.artist)}</div>
                </div>
                <span class="prof-top-cnt">${x.plays}×</span>
              </div>
            `).join('')}
          </div>
        ` : `<div style="font-size:12.5px;color:var(--fg-50)">Hozircha tinglangan qoʻshiqlar yoʻq</div>`}
      </div>

      <div class="card-box">
        <div class="sec-h" style="margin-top:0">Stansiyalar boʻyicha</div>
        <div class="st-bars">
          ${[['jpop', 'J-POP FM'], ['ost', 'OST FM'], ['riot', 'RIOT FM']].map(([k, lbl]) => {
            const pct = Math.round((stCounts[k] / stTotal) * 100);
            return `
              <div class="st-bar-row">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                  <span style="font-weight:700">${lbl}</span>
                  <span style="font-family:var(--mono);color:var(--fg-50)">${pct}%</span>
                </div>
                <div class="st-bar-track"><div class="st-bar-fill" style="width:${pct}%"></div></div>
              </div>`;
          }).join('')}
        </div>

        ${topArtists.length ? `
          <div class="sec-h" style="margin:18px 0 10px">Sevimli ijrochilar</div>
          <div class="prof-ar-grid">
            ${topArtists.map(({ name, cnt, ar }) => {
              const pic = ar ? absUrl(ar.picture || ar.photo || ar.image) : '';
              return `
              <button type="button" class="prof-ar-chip" ${ar ? `data-ar="${esc(ar.id)}"` : ''}>
                <div class="prof-ar-pic" style="${pic ? `background-image:url('${pic}')` : ''}">${pic ? '' : esc((name[0] || 'K').toUpperCase())}</div>
                <span class="prof-ar-name">${esc(name)}</span>
                <span class="prof-ar-cnt">${cnt}×</span>
              </button>`;
            }).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  $('#btnLogin', root)?.addEventListener('click', kidLogin);
  $('#btnOpenKid', root)?.addEventListener('click', () => {
    invoke('open_external_url', { url: `https://id.kawaii.uz/u/${a.username}` });
  });
  $('#profFavBtn', root)?.addEventListener('click', () => { S.libPage = 'liked'; switchView('library'); });
  $('#profPlBtn', root)?.addEventListener('click', () => { S.libPage = null; switchView('library'); });
  $('#profNowCard', root)?.addEventListener('click', () => switchView('efir'));
  $('#btnLogout', root)?.addEventListener('click', async () => {
    try { const id = chatId(); await invoke('kid_api', { path: '/auth/logout', token: kid.token || '', uid: id.uid, key: id.key, body: null }); } catch {}
    kid.token = null; kid.acc = null; kid.pub = null;
    store.set('kidToken', null); store.set('kidAcc', null);
    updateAccountUI();
  });

  $$('[data-tid]', root).forEach((el) => el.addEventListener('click', () => {
    const tr = tracks.get(el.dataset.tid);
    if (tr) playPick(tr, topTracks.map((x) => x.tr));
  }));
  $$('[data-ar]', root).forEach((el) => el.addEventListener('click', () => {
    S.libPage = 'ar:' + el.dataset.ar;
    switchView('library');
  }));

  if (a?.username && !skipFetch) {
    try {
      const [st, txt] = await invoke('kid_public', { username: a.username });
      if (st === 200) {
        kid.pub = JSON.parse(txt);
        if (S.view === 'profile') renderProfile(true);
      }
    } catch {}
  }
}

function renderSettings() {
  const root = $('#settingsRoot');
  const wBadge = liveWeather
    ? `${liveWeather.city} · ${Math.round(liveWeather.temp)}°C · ${WEATHER_LABELS[liveWeather.kind] || liveWeather.kind}`
    : 'Joylashuv aniqlanmoqda…';

  const shownScenes = SCENE_THEMES.filter(([, , , , isAnim, cat]) => (
    S.sceneFilter === 'all' || (S.sceneFilter === 'anim' ? isAnim : cat === S.sceneFilter)
  ));

  root.innerHTML = `
    <div class="pg-head">
      <div>
        <h2 class="pg-title">Sozlamalar</h2>
        <div class="pg-sub">Kawaii Radio Desktop v${VERSION} (redesign-v2)</div>
      </div>
    </div>

    <div class="card-box">
      <div class="set-head">
        <div>
          <div class="set-t">Ilova rangi (Kawaii Ecosystem)</div>
          <div class="set-d">Kawaii ekotizimidagi servislar rangini tanlang</div>
        </div>
      </div>
      <div class="accent-grid">
        ${ACCENT_THEMES.map((ac) => `
          <button type="button" class="accent-card ${S.accent === ac.id ? 'is-on' : ''}" data-ac="${ac.id}">
            <span class="accent-dot" style="background:${ac.hex};box-shadow:0 0 12px ${ac.hex}88"></span>
            <div style="min-width:0">
              <div class="accent-name">${ac.name}</div>
              <div class="accent-sub">${ac.sub}</div>
            </div>
          </button>
        `).join('')}
      </div>
    </div>

    <div class="card-box">
      <div class="scene-block" style="border-bottom:0;padding-bottom:0">
        <div class="set-head">
          <div>
            <div class="set-t">Sahna mavzusi</div>
            <div class="set-d">Jonli piksel-art animatsiyalar, vokaloidlar va anime manzaralari</div>
          </div>
          <div class="set-tabs">
            ${[['all', 'Barchasi'], ['anim', 'Jonli (ANIM)'], ['anime', 'Anime'], ['japan', 'Yaponiya'], ['vocaloid', 'Vokaloid & J-Pop']].map(([k, lbl]) => `
              <button type="button" class="f-pill ${S.sceneFilter === k ? 'is-on' : ''}" data-sf="${k}">${lbl}</button>
            `).join('')}
          </div>
        </div>
        <div class="scene-grid">
          ${shownScenes.map(([id, name, sub, thumb, isAnim]) => `
            <button type="button" class="scene-card ${S.sceneTheme === id ? 'is-on' : ''}" data-st="${id}">
              <div class="scene-thumb" style="background-image:url('${thumb}')">${isAnim ? '<span class="scene-badge">ANIM</span>' : ''}</div>
              <div class="scene-name">${name}</div>
              <div class="scene-sub">${sub}</div>
            </button>
          `).join('')}
          <button type="button" class="scene-card ${S.sceneTheme === 'custom' ? 'is-on' : ''}" id="btnCustomScene">
            ${S.customVideoUrl
              ? `<div class="scene-thumb is-add"><span class="scene-badge">VIDEO</span>▶</div>`
              : S.customSceneImg
                ? `<div class="scene-thumb" style="background-image:url('${S.customSceneImg}')"></div>`
                : `<div class="scene-thumb is-add">+</div>`}
            <div class="scene-name">Oʻz rasmingiz / video</div>
            <div class="scene-sub">${(S.customSceneImg || S.customVideoUrl) ? 'Boshqa fayl yuklash' : 'Rasm yoki MP4/WebM tanlang'}</div>
          </button>
        </div>
        <input type="file" id="inpCustomScene" accept="image/*,video/mp4,video/webm" hidden>
      </div>
    </div>

    <div class="card-box">
      <div class="sec-h" style="margin-top:0">Atmosfera va ob-havo</div>
      <div class="set-row">
        <div>
          <div class="set-t">Fon sahnasi va vaqt</div>
          <div class="set-d">${esc(wBadge)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:440px">
          ${SCENE_MODES.map(([k, lbl]) => `<button type="button" class="f-pill ${S.sceneMode === k ? 'is-on' : ''}" data-sc="${k}">${lbl}</button>`).join('')}
        </div>
      </div>
      <div class="set-row">
        <div>
          <div class="set-t">Ob-havo effekti</div>
          <div class="set-d">Avtomatik joylashuv boʻyicha yoki qoʻlda tanlang</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:440px">
          ${WEATHER_MODES.map(([k, lbl]) => `<button type="button" class="f-pill ${S.weatherOverride === k ? 'is-on' : ''}" data-wt="${k}">${lbl}</button>`).join('')}
        </div>
      </div>
      <div class="set-row">
        <div>
          <div class="set-t">Render uslubi</div>
          <div class="set-d">Rangli ASCII belgilar, LED piksel toʻri yoki asl HD sifat</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
          ${[['ascii', 'ASCII Art'], ['dots', 'LED nuqta'], ['clean', 'Asl (HD)']].map(([k, lbl]) => `
            <button type="button" class="f-pill ${S.renderStyle === k ? 'is-on' : ''}" data-rs="${k}">${lbl}</button>
          `).join('')}
        </div>
      </div>
      <div class="set-row">
        <div><div class="set-t">Qorongʻi mavzu</div><div class="set-d">Qora / oq interfeys</div></div>
        <button type="button" class="switch ${S.theme !== 'light' ? 'is-on' : ''}" id="setTheme"></button>
      </div>
      <div class="set-row">
        <div><div class="set-t">Piksel bulutlar</div><div class="set-d">«Bulut» fon rejimida jonli bulutlar</div></div>
        <button type="button" class="switch ${S.clouds ? 'is-on' : ''}" id="setClouds"></button>
      </div>
    </div>

    <div class="card-box">
      <div class="set-row" style="padding-top:0">
        <div><div class="set-t">Uyqu taymeri</div><div class="set-d" id="sleepSub">${S.sleepUntil ? 'Faol' : 'Oʻchirilgan'}</div></div>
        <div style="display:flex;gap:6px">
          ${[0, 15, 30, 60].map((m) => `<button type="button" class="f-pill" data-sleep="${m}">${m === 0 ? "O'chirish" : m + ' daq'}</button>`).join('')}
        </div>
      </div>
      <div class="sec-h" style="margin:14px 0 10px">Tezkor tugmalar</div>
      <div class="hk-grid">
        <div class="hk-item"><span>Ijro / Pauza</span><span class="chip">Space</span></div>
        <div class="hk-item"><span>Stansiyalar</span><span class="chip">1 · 2 · 3</span></div>
        <div class="hk-item"><span>Ovoz / Oʻchirish</span><span class="chip">↑ · ↓ · M</span></div>
        <div class="hk-item"><span>Zen / Sevimli / Qidiruv</span><span class="chip">Z · L · Ctrl+K</span></div>
        <div class="hk-item"><span>Toʻliq ekran</span><span class="chip">F11</span></div>
      </div>
    </div>
  `;

  $$('[data-ac]', root).forEach((b) => b.addEventListener('click', () => {
    S.accent = b.dataset.ac;
    store.set('accent', S.accent);
    applyTheme();
    renderSettings();
  }));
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
    applyTheme();
    renderSettings();
  }));
  const inpCustom = $('#inpCustomScene', root);
  $('#btnCustomScene', root)?.addEventListener('click', () => {
    if ((S.customSceneImg || S.customVideoUrl) && S.sceneTheme !== 'custom') {
      S.sceneTheme = 'custom';
      store.set('sceneTheme', S.sceneTheme);
      if (S.sceneMode === 'clouds' || S.sceneMode === 'off') {
        S.sceneMode = 'live';
        store.set('sceneMode', S.sceneMode);
      }
      applyTheme();
      renderSettings();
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
        store.set('customSceneImg', dataUrl);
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
  $$('[data-sc]', root).forEach((b) => b.addEventListener('click', () => {
    S.sceneMode = b.dataset.sc;
    store.set('sceneMode', S.sceneMode);
    applyTheme();
    renderSettings();
  }));
  $$('[data-wt]', root).forEach((b) => b.addEventListener('click', () => {
    S.weatherOverride = b.dataset.wt;
    store.set('weatherOverride', S.weatherOverride);
    applyTheme();
    renderSettings();
  }));
  $$('[data-rs]', root).forEach((b) => b.addEventListener('click', () => {
    S.renderStyle = b.dataset.rs;
    store.set('renderStyle', S.renderStyle);
    applyTheme();
    renderSettings();
  }));
  $('#setTheme', root).addEventListener('click', () => {
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', S.theme);
    applyTheme();
    renderSettings();
  });
  $('#setClouds', root).addEventListener('click', () => {
    S.clouds = !S.clouds;
    store.set('clouds', S.clouds);
    applyTheme();
    renderSettings();
  });
  $$('[data-sleep]', root).forEach((b) => b.addEventListener('click', () => {
    const m = parseInt(b.dataset.sleep, 10);
    S.sleepUntil = m > 0 ? Date.now() + m * 60000 : 0;
    toast(m > 0 ? `UYQU TAYMERI · ${m} DAQIQA` : 'UYQU TAYMERI OʻCHIRILDI');
    renderSettings();
  }));
}

/* ───────────── Hotkeys & Tray Events */
window.addEventListener('keydown', (e) => {
  const inInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'f')) {
    e.preventDefault();
    switchView('search');
    return;
  }
  if (e.key === 'F11') { e.preventDefault(); invoke('window_action', { action: 'fullscreen' }); return; }
  if (e.key === 'Escape') { closeModal(); if (S.focus) toggleFocus(false); if (S.view !== 'efir') switchView('efir'); return; }
  if (inInput) return;

  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.key === '1') tuneStation('jpop');
  else if (e.key === '2') tuneStation('ost');
  else if (e.key === '3') tuneStation('riot');
  else if (e.key.toLowerCase() === 'z') toggleZen();
  else if (e.key.toLowerCase() === 'l') toggleLike();
  else if (e.key.toLowerCase() === 'm') $('#btnMute').click();
  else if (e.key === 'ArrowUp') { e.preventDefault(); setVolume(S.volume + 0.05); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); setVolume(S.volume - 0.05); }
  else if (e.key === 'ArrowRight' && S.mode === 'pick' && audio.duration) { audio.currentTime = Math.min(audio.duration, audio.currentTime + 5); }
  else if (e.key === 'ArrowLeft' && S.mode === 'pick' && audio.duration) { audio.currentTime = Math.max(0, audio.currentTime - 5); }
});

if (tauri && tauri.event) {
  tauri.event.listen('tray-toggle', () => togglePlay());
  tauri.event.listen('tray-next', () => playNextTrack());
}

/* ───────────── Frame Loop */
function frame(now) {
  let pos = 0, dur = 0;
  if (cur?.track) {
    if (S.mode === 'pick') {
      pos = audio.currentTime || 0;
      dur = audio.duration || cur.track.duration || 0;
    } else if (cur.slot) {
      dur = (cur.slot.duration || 0) / 1000;
      pos = Math.max(0, Math.min(dur, (liveNow() - cur.slot.start) / 1000));
    }
  }
  const pct = dur > 0 ? Math.max(0, Math.min(1, pos / dur)) : 0;
  const isDark = S.theme !== 'light';

  $('#posTime').textContent = fmtTime(pos);
  $('#durTime').textContent = fmtTime(dur);

  const ac = currentAccent();
  vinyl.setState({ playing: S.playing, progress: pct, dark: isDark, accentHex: ac.hex, accentRgb: ac.rgb });
  vinyl.render(now);

  pixelBar.setState({ progress: pct, playing: S.playing, dark: isDark, seekable: S.mode === 'pick', accentRgb: ac.rgb });
  pixelBar.render(now);

  updateLyricHighlight(pos);
  requestAnimationFrame(frame);
}

/* ───────────── Boot */
(async function boot() {
  applyTheme();
  updateAccountUI();
  renderSidebarPlaylists();
  updateModeUI();
  requestAnimationFrame(frame);

  await loadTracks();
  loadArtists();
  loadStickers();
  refreshWeather();
  setInterval(refreshWeather, 15 * 60 * 1000);
  await tuneStation(S.station, true);
  connectChat();
  if (kid.token) {
    await kidMe();
    await syncProgress();
  }
  setInterval(() => { if (kid.token) syncProgress(); }, 5 * 60 * 1000);
})();
