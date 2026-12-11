/* Kawaii Radio — OrangeClouds pixel-cloud background (ported from kawaii-anime-app PixelBg.kt) */
'use strict';

window.KawaiiClouds = (() => {
  const CELL = 9;
  const GAP = 2;
  const SIDE = CELL - GAP;
  const cv = document.getElementById('clouds');
  const ctx = cv.getContext('2d', { alpha: false });

  // Deterministic permutation table (mulberry32, seed 0x6b617761)
  const P = new Uint8Array(512);
  const R = new Float32Array(256);
  let seed = 0x6b617761;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 256; i++) { P[i] = i; R[i] = rand(); }
  for (let i = 255; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    const tmp = P[i]; P[i] = P[j]; P[j] = tmp;
  }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];

  const noise = (x, y) => {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = R[P[P[xi] + yi]];
    const b = R[P[P[xi + 1] + yi]];
    const c = R[P[P[xi] + yi + 1]];
    const d = R[P[P[xi + 1] + yi + 1]];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  // 4x4 Bayer dithering matrix
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);

  let W = 1, H = 1, colW = null;
  let enabled = true;
  let dark = true;
  let t = 0;

  function resize() {
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    cv.width = cw;
    cv.height = ch;
    cv.style.width = cw + 'px';
    cv.style.height = ch + 'px';
    W = Math.max(1, Math.ceil(cw / CELL));
    H = Math.max(1, Math.ceil(ch / CELL));
    colW = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const d = Math.abs((x + 0.5) / W - 0.5) * 2;
      colW[x] = 0.42 + 0.58 * d * d;
    }
    draw();
  }

  function draw() {
    ctx.fillStyle = dark ? '#000000' : '#ffffff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    if (!enabled || !colW) return;

    // OrangeClouds: dark (168, 78, 12, 105), light (122, 55, 8, 46)
    const cr = dark ? 168 : 122;
    const cg = dark ? 78 : 55;
    const cb = dark ? 12 : 8;
    const amax = dark ? 105 : 46;
    const drift = t * 0.08;
    const scale = 0.075;

    // Bucket cells into 8 alpha steps to minimize fillStyle changes
    const buckets = Array.from({ length: 8 }, () => []);
    for (let y = 0; y < H; y++) {
      const by = (y & 3) << 2;
      const ny = y * scale + drift * 0.35;
      for (let x = 0; x < W; x++) {
        const nx = x * scale + drift;
        const n1 = noise(nx, ny);
        const n2 = noise(nx * 2.1 - drift * 0.5, ny * 2.1 + drift * 0.2);
        const v = (n1 * 0.68 + n2 * 0.32 - 0.42) * 1.9;
        if (v > BAYER[by + (x & 3)]) {
          const a = (amax * colW[x] * Math.min(1, 0.35 + v * 0.65)) / 255;
          const b = Math.min(7, Math.max(0, Math.floor(a * 16)));
          buckets[b].push(x * CELL, y * CELL);
        }
      }
    }

    for (let b = 0; b < 8; b++) {
      const pts = buckets[b];
      if (!pts.length) continue;
      const alpha = ((b + 1) / 16).toFixed(3);
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha})`;
      for (let i = 0; i < pts.length; i += 2) {
        ctx.fillRect(pts[i], pts[i + 1], SIDE, SIDE);
      }
    }
  }

  function tick() {
    if (!enabled || document.hidden) return;
    t += 0.05;
    draw();
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && enabled) draw();
  });
  resize();
  setInterval(tick, 50);

  return {
    setTheme(isDark) { dark = !!isDark; draw(); },
    setEnabled(on) {
      enabled = !!on;
      draw();
    },
  };
})();
