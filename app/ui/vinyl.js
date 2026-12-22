/* Kawaii Radio — Vinyl Disc (95% cover, 5% vinyl rim), 2-Row Pixel Progress Bar, and Spectrum */
'use strict';

function trailAlpha(i, filled, t) {
  const u = (i + 1) / Math.max(1, filled);
  const base = 0.35 + 0.65 * u * u;
  const wave = 0.5 + 0.5 * Math.sin(2 * Math.PI * (i / 14 - t * 0.3));
  return Math.min(1, Math.max(0.25, Math.ceil(base * (0.62 + 0.38 * wave) * 4) / 4));
}

class VinylDisc {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.angle = 0;
    this.rpm = 0;
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)');
    this.playing = false;
    this.progress = 0;
    this.dark = true;
    this.accentHex = '#FF9F40';
    this.accentRgb = [255, 159, 64];
    this.coverImg = null;
    this.prevImg = null;
    this.fade = 1;
    this.coverUrl = null;
    this.lastTs = 0;
    this.t = 0;
  }

  setCover(url) {
    if (!url || url === this.coverUrl) return;
    this.coverUrl = url;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (this.coverUrl !== url) return;
      this.prevImg = this.coverImg;
      this.coverImg = im;
      this.fade = this.prevImg ? 0 : 1;
    };
    im.src = url;
  }

  setState({ playing, progress, dark, accentHex, accentRgb }) {
    this.playing = !!playing;
    if (typeof progress === 'number') this.progress = Math.max(0, Math.min(1, progress));
    if (typeof dark === 'boolean') this.dark = dark;
    if (accentHex) this.accentHex = accentHex;
    if (Array.isArray(accentRgb) && accentRgb.length === 3) this.accentRgb = accentRgb;
  }

  render(now) {
    const dt = this.lastTs ? Math.min(0.1, (now - this.lastTs) / 1000) : 0;
    this.lastTs = now;
    this.rpm = Math.min(1, Math.max(0, this.rpm + dt * (this.playing ? 1.8 : -1.25)));
    if (this.rpm && !this.reduce.matches) {
      this.angle = (this.angle + dt * 0.205 * this.rpm ** 2 * (3 - 2 * this.rpm)) % (Math.PI * 2);
      this.t += dt;
    }
    if (this.fade < 1) {
      this.fade = Math.min(1, this.reduce.matches ? 1 : this.fade + dt * 1.8);
      if (this.fade >= 1) this.prevImg = null;
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssSize = this.cv.clientWidth || 210;
    const pxSize = Math.round(cssSize * dpr);
    if (this.cv.width !== pxSize || this.cv.height !== pxSize) {
      this.cv.width = pxSize;
      this.cv.height = pxSize;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const isMini = cssSize < 120;
    const cell = isMini ? 1.8 : Math.max(3.0, Math.min(5.2, cssSize * 0.0104));
    const gap = isMini ? 1.5 : cell * 0.68;
    const pad = isMini ? 2 : Math.ceil(cell * 1.4 + 4);
    const ringR = cssSize / 2 - pad;
    const n = Math.max(28, Math.floor((2 * Math.PI * ringR) / (cell + gap)));
    const filled = this.progress * n;
    const at = Math.min(n - 1, Math.floor(filled));
    const emptyCol = 'rgba(255,255,255,0.16)';

    const [ar, ag, ab] = this.accentRgb;
    // 1. Pixel Progress Ring
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((2 * Math.PI * i) / n);
      let s = cell;
      if (this.progress > 0 && i === at) {
        s = isMini ? cell : cell + 0.9;
        ctx.shadowColor = this.accentHex;
        ctx.shadowBlur = isMini ? 4 : 12;
        ctx.fillStyle = '#FFFFFF';
      } else if (i < filled) {
        const a = trailAlpha(i, filled, this.t);
        ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${a.toFixed(2)})`;
      } else {
        ctx.fillStyle = emptyCol;
      }
      ctx.fillRect(-s / 2, -ringR - s / 2, s, s);
      ctx.restore();
    }

    // 2. Glossy Black Vinyl Rim (6% outer rim)
    const discR = ringR - (isMini ? 3 : Math.max(8, cell * 2.0));
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.fillStyle = '#09090d';
    ctx.fill();

    // 3D Chamfered metallic outer bevel
    const rimGrad = ctx.createLinearGradient(cx - discR, cy - discR, cx + discR, cy + discR);
    rimGrad.addColorStop(0, 'rgba(255,255,255,0.34)');
    rimGrad.addColorStop(0.35, 'rgba(255,255,255,0.06)');
    rimGrad.addColorStop(0.7, `rgba(${ar},${ag},${ab},0.12)`);
    rimGrad.addColorStop(1, `rgba(${ar},${ag},${ab},0.34)`);
    ctx.beginPath();
    ctx.arc(cx, cy, discR - 0.9, 0, Math.PI * 2);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 94% Picture-Disc Cover Label
    const labelR = discR * 0.94;
    let g = labelR + 1.2;
    let k = 0;
    while (g < discR - 1.5) {
      ctx.beginPath();
      ctx.arc(cx, cy, g, 0, Math.PI * 2);
      ctx.strokeStyle = k % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      g += 1.5;
      k++;
    }

    // 3. Rotating High-Res Cover Label
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#141418';
    ctx.fillRect(cx - labelR, cy - labelR, labelR * 2, labelR * 2);

    const drawCover = (im, alpha) => {
      if (!im || !im.complete || !im.naturalWidth) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);
      const side=Math.min(im.naturalWidth,im.naturalHeight);
      ctx.drawImage(im,(im.naturalWidth-side)/2,(im.naturalHeight-side)/2,side,side,-labelR,-labelR,labelR*2,labelR*2);
      ctx.restore();
    };
    if (this.prevImg && this.fade < 1) drawCover(this.prevImg, 1);
    if (this.coverImg) drawCover(this.coverImg, this.fade);

    // Delicate pressed picture-disc micro-grooves over cover
    for (let gr = labelR * 0.24; gr < labelR - 2; gr += 3.2) {
      ctx.beginPath();
      ctx.arc(cx, cy, gr, 0, Math.PI * 2);
      ctx.strokeStyle = ((gr | 0) % 2 === 0) ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.075)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // Inner recessed edge ring + subtle vignette
    const innerRing = ctx.createRadialGradient(cx, cy, labelR * 0.74, cx, cy, labelR);
    innerRing.addColorStop(0, 'transparent');
    innerRing.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = innerRing;
    ctx.fillRect(cx - labelR, cy - labelR, labelR * 2, labelR * 2);
    ctx.beginPath();
    ctx.arc(cx, cy, labelR - 0.8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // 4. Studio Anisotropic Gloss Reflections & Glass Sheen
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.clip();
    const drawSlice = (a0, a1, col) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, discR, a0, a1);
      ctx.closePath();
      const grad = ctx.createRadialGradient(cx, cy, labelR * 0.12, cx, cy, discR);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.55, col);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fill();
    };
    const shift = Math.sin(this.angle * 2) * 0.12 + Math.sin(this.fade * Math.PI) * .45;
    drawSlice(-1.05 + shift, -0.35 + shift, 'rgba(255,255,255,0.18)');
    drawSlice(2.05, 2.75, `rgba(${ar},${ag},${ab},0.20)`);

    // Soft top-left studio glass sheen
    const sheen = ctx.createLinearGradient(cx - discR, cy - discR, cx + discR * 0.4, cy + discR * 0.4);
    sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(1, 'transparent');
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - discR, cy - discR, discR * 2, discR * 2);
    ctx.restore();

    // 5. Brushed Metallic Center Collar & Spindle Hole
    ctx.beginPath();
    ctx.arc(cx, cy, labelR * 0.072, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
    const spCol = ctx.createLinearGradient(cx - 8, cy - 8, cx + 8, cy + 8);
    spCol.addColorStop(0, 'rgba(255,255,255,0.45)');
    spCol.addColorStop(1, 'rgba(255,255,255,0.08)');
    ctx.beginPath();
    ctx.arc(cx, cy, labelR * 0.056, 0, Math.PI * 2);
    ctx.strokeStyle = spCol;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, labelR * 0.032, 0, Math.PI * 2);
    ctx.fillStyle = '#090a0e';
    ctx.fill();

    ctx.restore();
  }
}

class PixelBar {
  constructor(canvas, onSeek) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.progress = 0;
    this.playing = false;
    this.dark = true;
    this.seekable = false;
    this.accentRgb = [255, 159, 64];
    this.t = 0;
    this.lastTs = 0;

    let dragging = false;
    const emitSeek = (e) => {
      if (!this.seekable || !onSeek) return;
      const r = this.cv.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      onSeek(p);
    };
    this.cv.addEventListener('mousedown', (e) => {
      if (!this.seekable) return;
      dragging = true;
      emitSeek(e);
    });
    window.addEventListener('mousemove', (e) => { if (dragging) emitSeek(e); });
    window.addEventListener('mouseup', () => { dragging = false; });
  }

  setState({ progress, playing, dark, seekable, accentRgb }) {
    if (typeof progress === 'number') this.progress = Math.max(0, Math.min(1, progress));
    if (typeof playing === 'boolean') this.playing = playing;
    if (typeof dark === 'boolean') this.dark = dark;
    if (Array.isArray(accentRgb) && accentRgb.length === 3) this.accentRgb = accentRgb;
    if (typeof seekable === 'boolean') {
      this.seekable = seekable;
      this.cv.style.cursor = seekable ? 'pointer' : 'default';
    }
  }

  render(now) {
    const dt = this.lastTs ? Math.min(0.1, (now - this.lastTs) / 1000) : 0;
    this.lastTs = now;
    if (this.playing) this.t += dt;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.cv.clientWidth || 300;
    const h = 10;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) {
      this.cv.width = Math.round(w * dpr);
      this.cv.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const cell = 3;
    const gap = 1.5;
    const cols = Math.max(4, Math.floor((w + gap) / (cell + gap)));
    const dx = (w - cols * cell) / (cols - 1);
    const y0 = (h - (2 * cell + gap)) / 2;
    const filled = this.progress * cols;
    const at = Math.min(cols - 1, Math.floor(filled));
    const emptyCol = 'rgba(255,255,255,0.12)';

    const [ar, ag, ab] = this.accentRgb;
    for (let x = 0; x < cols; x++) {
      const px = x * (cell + dx);
      for (let y = 0; y < 2; y++) {
        if (this.progress > 0 && x === at) {
          ctx.fillStyle = '#FFFFFF';
        } else if (x < filled) {
          const a = trailAlpha(x + y * 0.5, filled, this.t);
          ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${a.toFixed(2)})`;
        } else {
          ctx.fillStyle = emptyCol;
        }
        ctx.fillRect(px, y0 + y * (cell + gap), cell, cell);
      }
    }
    ctx.restore();
  }
}

class SpectrumBar {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.enabled = true;
    this.dark = true;
    this.bins = new Uint8Array(64);
    this.smooth = new Float32Array(20);
  }

  render(analyser, playing) {
    const ctx = this.ctx;
    const w = this.cv.width;
    const h = this.cv.height;
    ctx.clearRect(0, 0, w, h);
    if (!this.enabled || !playing) {
      this.cv.style.opacity = '0';
      return;
    }
    this.cv.style.opacity = '1';

    if (analyser) analyser.getByteFrequencyData(this.bins);
    const cols = 20;
    const cell = 3;
    const gapX = (w - cols * cell) / (cols - 1);
    const rows = 4;
    const gapY = (h - rows * cell) / (rows - 1);

    for (let c = 0; c < cols; c++) {
      const idx = Math.floor((c / cols) * 36) + 1;
      const target = analyser ? this.bins[idx] / 255 : 0.2 + 0.15 * Math.sin(Date.now() / 220 + c);
      this.smooth[c] += (target - this.smooth[c]) * 0.3;
      const activeRows = Math.round(this.smooth[c] * rows);
      for (let r = 0; r < rows; r++) {
        const y = (rows - 1 - r) * (cell + gapY);
        const x = c * (cell + gapX);
        if (r < activeRows) {
          ctx.fillStyle = r === rows - 1 ? '#FFFFFF' : 'rgba(255, 159, 64, 0.9)';
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
        }
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }
}

window.VinylDisc = VinylDisc;
window.PixelBar = PixelBar;
window.SpectrumBar = SpectrumBar;
