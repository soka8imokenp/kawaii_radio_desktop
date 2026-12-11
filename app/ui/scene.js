/* Kawaii Radio — Procedural Pixel-Dot "Kamakura Crossing" Scene (inspired by autumn_crossing.py) */
'use strict';

window.KawaiiScene = (() => {
  const cv = document.getElementById('sceneCanvas');
  const ctx = cv ? cv.getContext('2d', { alpha: false }) : null;
  if (!cv || !ctx) return { setMode() {}, setTheme() {}, isRunning() { return false; } };

  const DOT_STEP = 7; // 6px dot + 1px dark grid gap
  const DOT_SIZE = 6;
  let W = 180, H = 114;
  let grid = new Uint8Array(W * H * 3); // RGB buffer
  let mode = 'auto'; // 'auto' | 'sunset' | 'night' | 'day' | 'clouds' | 'off'
  let dark = true;
  let t = 14; // start at golden sunset/dusk!
  let lastDraw = 0;

  // Deterministic pseudo-random helper
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const smoothstep = (e0, e1, x) => {
    const k = clamp((x - e0) / (e1 - e0), 0, 1);
    return k * k * (3 - 2 * k);
  };

  function mixCol(c1, c2, k) {
    return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
  }

  function resize() {
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    cv.width = cw;
    cv.height = ch;
    W = Math.max(96, Math.ceil(cw / DOT_STEP));
    H = Math.max(64, Math.ceil(ch / DOT_STEP));
    grid = new Uint8Array(W * H * 3);
    render(performance.now(), true);
  }

  function setPx(x, y, r, g, b) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const i = (y * W + x) * 3;
    grid[i] = clamp(r, 0, 255) | 0;
    grid[i + 1] = clamp(g, 0, 255) | 0;
    grid[i + 2] = clamp(b, 0, 255) | 0;
  }

  function addGlow(x, y, r, g, b, a) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const i = (y * W + x) * 3;
    grid[i] = clamp(grid[i] + r * a, 0, 255) | 0;
    grid[i + 1] = clamp(grid[i + 1] + g * a, 0, 255) | 0;
    grid[i + 2] = clamp(grid[i + 2] + b * a, 0, 255) | 0;
  }

  function blendPx(x, y, r, g, b, a) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const i = (y * W + x) * 3;
    grid[i] = (grid[i] * (1 - a) + r * a) | 0;
    grid[i + 1] = (grid[i + 1] * (1 - a) + g * a) | 0;
    grid[i + 2] = (grid[i + 2] * (1 - a) + b * a) | 0;
  }

  // Stars & lanterns precomputed
  const stars = Array.from({ length: 75 }, (_, i) => ({
    x: hash(i * 3 + 1),
    y: hash(i * 3 + 2) * 0.44,
    phase: hash(i * 3 + 3) * 6.28,
  }));
  const lanterns = Array.from({ length: 16 }, (_, i) => ({
    x: 0.25 + hash(i * 7 + 11) * 0.55,
    speed: 0.014 + hash(i * 7 + 12) * 0.015,
    offset: hash(i * 7 + 13),
    sway: hash(i * 7 + 14) * 6.28,
  }));
  const leaves = Array.from({ length: 22 }, (_, i) => ({
    x0: hash(i * 5 + 21) * 0.5,
    y0: hash(i * 5 + 22) * 0.65,
    vx: 0.028 + hash(i * 5 + 23) * 0.03,
    vy: 0.025 + hash(i * 5 + 24) * 0.025,
    phase: hash(i * 5 + 25) * 6.28,
    col: i % 3 === 0 ? [255, 110, 45] : i % 3 === 1 ? [255, 165, 55] : [225, 55, 45],
  }));

  function phaseWeights() {
    // Returns { sunset, night, day } weights summing to 1
    if (mode === 'day') return { day: 1, sunset: 0, night: 0 };
    if (mode === 'sunset') return { day: 0, sunset: 1, night: 0 };
    if (mode === 'night') return { day: 0, sunset: 0, night: 1 };
    // Auto cycle: 90s period (0..30 sunset, 30..60 night, 60..90 day)
    const p = (t % 90) / 30;
    if (p < 1) {
      const k = smoothstep(0.65, 1.0, p);
      return { sunset: 1 - k, night: k, day: 0 };
    }
    if (p < 2) {
      const k = smoothstep(1.65, 2.0, p);
      return { sunset: 0, night: 1 - k, day: k };
    }
    const k = smoothstep(2.65, 3.0, p);
    return { sunset: k, night: 0, day: 1 - k };
  }

  function drawScene() {
    const { day, sunset, night } = phaseWeights();
    const horizonY = Math.floor(H * 0.46);
    const railY = Math.floor(H * 0.57);
    const roadTopY = railY + 3;

    // Sky palettes
    const skyTop = [
      38 * day + 42 * sunset + 8 * night,
      112 * day + 35 * sunset + 12 * night,
      205 * day + 82 * sunset + 34 * night,
    ];
    const skyMid = [
      95 * day + 178 * sunset + 16 * night,
      168 * day + 74 * sunset + 26 * night,
      235 * day + 96 * sunset + 62 * night,
    ];
    const skyBot = [
      185 * day + 255 * sunset + 34 * night,
      224 * day + 148 * sunset + 44 * night,
      248 * day + 82 * sunset + 88 * night,
    ];

    // 1. Sky + Clouds + Sun/Moon
    const celestialX = Math.floor(W * 0.56);
    const celestialY = Math.floor(H * (0.24 - 0.06 * night + 0.08 * sunset));

    for (let y = 0; y < horizonY; y++) {
      const u = y / Math.max(1, horizonY - 1);
      const col = u < 0.55 ? mixCol(skyTop, skyMid, u / 0.55) : mixCol(skyMid, skyBot, (u - 0.55) / 0.45);
      for (let x = 0; x < W; x++) {
        // Subtle drifting clouds
        const cx = x * 0.055 + t * 0.05;
        const cy = y * 0.14;
        const cNoise = Math.sin(cx + Math.sin(cy * 1.4)) * 0.5 + Math.sin(cx * 2.3 - t * 0.03) * 0.5;
        let r = col[0], g = col[1], b = col[2];
        if (cNoise > 0.25 && y < horizonY - 3) {
          const cf = (cNoise - 0.25) * 0.45 * (1 - u * 0.4);
          const clR = 255 * day + 255 * sunset + 58 * night;
          const clG = 255 * day + 175 * sunset + 68 * night;
          const clB = 255 * day + 135 * sunset + 108 * night;
          r = lerp(r, clR, cf);
          g = lerp(g, clG, cf);
          b = lerp(b, clB, cf);
        }
        setPx(x, y, r, g, b);
      }
    }

    // Stars at dusk/night
    const starVis = clamp(night + sunset * 0.35, 0, 1);
    if (starVis > 0.05) {
      for (const s of stars) {
        const sx = Math.floor(s.x * W);
        const sy = Math.floor(s.y * H);
        const tw = (0.45 + 0.55 * Math.sin(t * 2.2 + s.phase)) * starVis;
        addGlow(sx, sy, 235, 240, 255, tw * 0.85);
      }
    }

    // Sun / Moon disc & halo
    const discR = Math.max(4, Math.floor(H * 0.065));
    for (let dy = -discR * 4; dy <= discR * 4; dy++) {
      for (let dx = -discR * 4; dx <= discR * 4; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= discR) {
          const mr = 255 * (day + sunset) + 252 * night;
          const mg = 252 * day + 220 * sunset + 240 * night;
          const mb = 235 * day + 140 * sunset + 195 * night;
          blendPx(celestialX + dx, celestialY + dy, mr, mg, mb, 0.95);
        } else if (d <= discR * 4) {
          const halo = Math.pow(1 - (d - discR) / (discR * 3), 2.2) * (0.45 * sunset + 0.32 * night + 0.25 * day);
          addGlow(celestialX + dx, celestialY + dy, 255, 185 * (sunset + night) + 235 * day, 95 * sunset + 165 * night + 200 * day, halo);
        }
      }
    }

    // 2. Ocean
    for (let y = horizonY; y < railY; y++) {
      const u = (y - horizonY) / Math.max(1, railY - horizonY);
      const seaTop = [32 * day + 85 * sunset + 16 * night, 118 * day + 62 * sunset + 28 * night, 188 * day + 96 * sunset + 62 * night];
      const seaBot = [24 * day + 52 * sunset + 10 * night, 96 * day + 42 * sunset + 20 * night, 158 * day + 78 * sunset + 48 * night];
      const base = mixCol(seaTop, seaBot, u);
      for (let x = 0; x < W; x++) {
        let r = base[0], g = base[1], b = base[2];
        // Wave shimmer & sun/moon reflection path
        const wave = Math.sin(x * 0.28 + t * 2.0 + y * 1.4);
        const pathW = 6 + u * 18;
        const inPath = Math.exp(-Math.pow((x - celestialX) / pathW, 2));
        if (inPath > 0.15 && wave > 0.1) {
          const sp = inPath * wave * (0.65 * sunset + 0.5 * night + 0.45 * day);
          r += 255 * sp;
          g += (205 * sunset + 230 * (day + night)) * sp;
          b += (120 * sunset + 190 * night + 230 * day) * sp;
        } else if (wave > 0.72) {
          r += 22; g += 26; b += 34;
        }
        setPx(x, y, r, g, b);
      }
    }

    // Sea lanterns rising at dusk/night
    const lanternVis = clamp(night * 0.95 + sunset * 0.65, 0, 1);
    if (lanternVis > 0.05) {
      for (const l of lanterns) {
        const prog = (t * l.speed + l.offset) % 1;
        const lx = Math.floor((l.x + Math.sin(t * 0.8 + l.sway) * 0.018) * W);
        const ly = Math.floor(lerp(horizonY + 2, 4, prog));
        const fade = Math.sin(prog * Math.PI) * lanternVis;
        addGlow(lx, ly, 255, 175, 70, fade * 0.95);
        addGlow(lx - 1, ly, 255, 130, 40, fade * 0.35);
        addGlow(lx + 1, ly, 255, 130, 40, fade * 0.35);
        addGlow(lx, ly - 1, 255, 130, 40, fade * 0.35);
      }
    }

    // 3. Sea Wall & Railway Track
    for (let x = 0; x < W; x++) {
      setPx(x, railY - 1, 55, 58, 66);
      setPx(x, railY, 34, 36, 42);
      setPx(x, railY + 1, 78, 72, 68);
      setPx(x, railY + 2, 46, 44, 48);
      if (x % 3 === 0) setPx(x, railY + 1, 42, 36, 32); // sleepers
      // Catenary wire
      if (horizonY - 9 >= 0) blendPx(x, horizonY - 9, 40, 45, 55, 0.4);
    }

    // Passing Japanese Commuter Train (every 14s)
    const trainCycle = t % 14;
    const trainActive = trainCycle < 6.5;
    const trainApproach = trainCycle < 8.0;
    if (trainActive) {
      const tx = Math.floor(lerp(-58, W + 12, trainCycle / 6.5));
      const trainW = 54;
      const trainH = 9;
      const ty = railY - trainH;
      const dusk = clamp(sunset * 0.7 + night, 0, 1);
      for (let dx = 0; dx < trainW; dx++) {
        const px = tx + dx;
        if (dx === 26 || dx === 27) continue; // gap between 2 cars
        for (let dy = 0; dy < trainH; dy++) {
          const py = ty + dy;
          let cr = 232, cg = 228, cb = 212;
          if (dy === 0) { cr = 110; cg = 116; cb = 122; } // roof
          else if (dy === 5) { cr = 46; cg = 118; cb = 74; } // Enoden green stripe
          else if (dy >= 2 && dy <= 4 && (dx % 6 >= 2 && dx % 6 <= 4) && dx > 2 && dx < trainW - 3) {
            // lit windows
            cr = lerp(115, 255, dusk);
            cg = lerp(155, 222, dusk);
            cb = lerp(185, 130, dusk);
          } else if (dy >= 7) { cr = 36; cg = 38; cb = 44; }
          if (night > 0.2 && !(dy >= 2 && dy <= 4 && (dx % 6 >= 2 && dx % 6 <= 4))) {
            cr *= 0.45; cg *= 0.48; cb *= 0.58;
          }
          setPx(px, py, cr, cg, cb);
        }
      }
      // Headlight cone
      if (dusk > 0.1) {
        const hx = tx + trainW;
        const hy = ty + 6;
        for (let k = 1; k < 14; k++) {
          addGlow(hx + k, hy, 255, 235, 160, (1 - k / 14) * 0.45 * dusk);
          addGlow(hx + k, hy + 1, 255, 235, 160, (1 - k / 14) * 0.25 * dusk);
        }
      }
    }

    // 4. Perspective Road & Crosswalk
    const roadCenter = Math.floor(W * 0.50);
    for (let y = roadTopY; y < H; y++) {
      const u = (y - roadTopY) / Math.max(1, H - roadTopY);
      const halfW = Math.floor(lerp(W * 0.11, W * 0.36, u));
      const asphaltBase = 36 * day + 28 * sunset + 16 * night;
      for (let x = 0; x < W; x++) {
        const dx = Math.abs(x - roadCenter);
        if (dx <= halfW) {
          let r = asphaltBase + 4, g = asphaltBase + 5, b = asphaltBase + 10;
          // White crosswalk bars near crossing
          if (u > 0.14 && u < 0.34 && ((x - roadCenter + 100) % 7 < 3)) {
            const stripe = 195 * day + 175 * sunset + 115 * night;
            r = stripe; g = stripe; b = stripe + 8;
          }
          // Center dashed line
          if (u > 0.40 && dx <= 1 && (y % 6 < 3)) {
            r = 225; g = 165; b = 60;
          }
          setPx(x, y, r, g, b);
        } else {
          // Sidewalk / embankment
          const side = 42 * day + 30 * sunset + 14 * night;
          setPx(x, y, side, side * 0.95, side * 1.05);
        }
      }
    }

    // 5. Two Railway Crossing Signals (Fumikiri)
    const blinkA = trainApproach ? Math.floor(t * 3.2) % 2 === 0 : false;
    const drawCrossing = (cx) => {
      const baseY = roadTopY + 5;
      const topY = Math.max(4, railY - 21);
      for (let y = topY; y <= baseY; y++) {
        const yellow = (y % 4) < 2;
        setPx(cx, y, yellow ? 235 : 28, yellow ? 185 : 28, yellow ? 35 : 32);
      }
      // Crossbuck X
      for (let d = -3; d <= 3; d++) {
        setPx(cx + d, topY + 3 + Math.floor(d * 0.5), 235, 235, 235);
        setPx(cx + d, topY + 3 - Math.floor(d * 0.5), 235, 235, 235);
      }
      // Signal lamps
      const ly = topY + 8;
      const drawLamp = (lx, on) => {
        setPx(lx, ly, on ? 255 : 75, on ? 55 : 22, on ? 65 : 26);
        if (on) {
          for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
              const dist = Math.hypot(dx, dy);
              if (dist > 0 && dist <= 3.2) addGlow(lx + dx, ly + dy, 255, 50, 65, (1 - dist / 3.4) * 0.65);
            }
          }
        }
      };
      drawLamp(cx - 2, blinkA);
      drawLamp(cx + 2, trainApproach && !blinkA);
    };
    drawCrossing(Math.floor(W * 0.36));
    drawCrossing(Math.floor(W * 0.64));

    // 6. Right-Side Street Lamp
    const lampX = Math.floor(W * 0.78);
    const lampTop = Math.floor(H * 0.25);
    for (let y = lampTop; y < H - 4; y++) setPx(lampX, y, 42, 46, 54);
    for (let x = lampX - 5; x <= lampX; x++) setPx(x, lampTop, 42, 46, 54);
    const lampLit = clamp(sunset * 0.65 + night, 0, 1);
    if (lampLit > 0.05) {
      setPx(lampX - 5, lampTop + 1, 255, 235, 175);
      for (let dy = 0; dy < 22; dy++) {
        const w = 2 + dy * 0.45;
        for (let dx = -Math.floor(w); dx <= Math.floor(w); dx++) {
          const a = (1 - dy / 22) * (1 - Math.abs(dx) / (w + 1)) * 0.28 * lampLit;
          addGlow(lampX - 5 + dx, lampTop + 2 + dy, 255, 195, 105, a);
        }
      }
    }

    // 7. Left-Side Autumn Maple Tree + Falling Leaves
    const trunkX = Math.floor(W * 0.08);
    for (let y = Math.floor(H * 0.26); y < H; y++) {
      setPx(trunkX, y, 38, 24, 20);
      setPx(trunkX + 1, y, 48, 30, 24);
    }
    const clusters = [
      [0.06, 0.16, 16], [0.14, 0.14, 14], [0.22, 0.18, 12],
      [0.10, 0.24, 15], [0.19, 0.26, 11], [0.05, 0.30, 11],
    ];
    for (const [cxp, cyp, rad] of clusters) {
      const ccx = Math.floor(W * cxp), ccy = Math.floor(H * cyp);
      const rScale = Math.max(5, Math.floor(rad * (W / 180)));
      for (let dy = -rScale; dy <= rScale; dy++) {
        for (let dx = -rScale; dx <= rScale; dx++) {
          const n = hash((ccx + dx) * 19 + (ccy + dy) * 37);
          const dist = Math.hypot(dx * 0.85, dy) / rScale;
          if (dist < 0.72 + n * 0.35) {
            const shade = clamp(1 - night * 0.55, 0.35, 1);
            const isGold = n > 0.62;
            const lr = (isGold ? 245 : 208) * shade;
            const lg = (isGold ? 132 : 54) * shade;
            const lb = (isGold ? 34 : 32) * shade;
            setPx(ccx + dx, ccy + dy, lr, lg, lb);
          }
        }
      }
    }

    // Falling glowing maple leaves
    for (const lf of leaves) {
      const px = Math.floor(((lf.x0 + t * lf.vx + Math.sin(t * 1.4 + lf.phase) * 0.03) % 1) * W);
      const py = Math.floor(((lf.y0 + t * lf.vy) % 0.92) * H);
      addGlow(px, py, lf.col[0], lf.col[1], lf.col[2], 0.9);
    }

    // Paint crisp pixel dots with 1px dark grid gap
    ctx.fillStyle = dark ? '#040406' : '#e6e8ee';
    ctx.fillRect(0, 0, cv.width, cv.height);

    for (let y = 0; y < H; y++) {
      const py = y * DOT_STEP;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        ctx.fillStyle = `rgb(${grid[i]},${grid[i + 1]},${grid[i + 2]})`;
        ctx.fillRect(x * DOT_STEP, py, DOT_SIZE, DOT_SIZE);
      }
    }
  }

  function render(now, force = false) {
    if (mode === 'clouds' || mode === 'off') return;
    if (!force && (document.hidden || now - lastDraw < 42)) return;
    lastDraw = now;
    if (!force) t += 0.042;
    drawScene();
  }

  function loop(now) {
    render(now);
    requestAnimationFrame(loop);
  }

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(loop);

  return {
    setMode(m) {
      mode = m || 'auto';
      const active = mode !== 'clouds' && mode !== 'off';
      cv.style.display = active ? 'block' : 'none';
      if (active) render(performance.now(), true);
    },
    setTheme(isDark) {
      dark = !!isDark;
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
  };
})();
