/* Kawaii Radio — Vinyl Disc with Pixel Ring, 2-Row Pixel Progress Bar, and Dot-Matrix Spectrum */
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
    this.playing = false;
    this.progress = 0;
    this.dark = true;
    this.accent = '#FF9F40';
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

  setState({ playing, progress, dark }) {
    this.playing = !!playing;
    if (typeof progress === 'number') this.progress = Math.max(0, Math.min(1, progress));
    if (typeof dark === 'boolean') this.dark = dark;
  }

  render(now) {
    const dt = this.lastTs ? Math.min(0.1, (now - this.lastTs) / 1000) : 0;
    this.lastTs = now;
    if (this.playing) {
      this.angle = (this.angle + dt * 9 * Math.PI / 180) % (Math.PI * 2); // 1 rev / 40s
      this.t += dt;
    }
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt * 2.5);
      if (this.fade >= 1) this.prevImg = null;
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssSize = this.cv.clientWidth || 340;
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
    const cell = 3;
    const ringR = cssSize / 2 - cell - 2;
    const n = Math.max(16, Math.floor((2 * Math.PI * ringR) / (cell + 1.8)));
    const filled = this.progress * n;
    const at = Math.min(n - 1, Math.floor(filled));
    const emptyCol = this.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
    const headCol = this.dark ? '#FFFFFF' : '#000000';
    const bgCol = this.dark ? '#000000' : '#FFFFFF';

    // 1. Pixel Progress Ring
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((2 * Math.PI * i) / n);
      if (this.progress > 0 && i === at) {
        ctx.fillStyle = headCol;
      } else if (i < filled) {
        const a = trailAlpha(i, filled, this.t);
        ctx.fillStyle = `rgba(255, 159, 64, ${a.toFixed(2)})`;
      } else {
        ctx.fillStyle = emptyCol;
      }
      ctx.fillRect(-cell / 2, -ringR - cell / 2, cell, cell);
      ctx.restore();
    }

    // 2. Vinyl Disc
    const discR = cssSize / 2 - 14;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.fillStyle = '#111114';
    ctx.fill();
    ctx.restore();

    // Grooves
    const labelR = discR * 0.88;
    let g = labelR + 2;
    let k = 0;
    while (g < discR - 2) {
      ctx.beginPath();
      ctx.arc(cx, cy, g, 0, Math.PI * 2);
      ctx.strokeStyle = k % 5 === 0 ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      g += 1.7 + ((k * 7) % 3) * 0.3;
      k++;
    }

    // Outer rim highlight
    ctx.beginPath();
    ctx.arc(cx, cy, discR - 0.8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 3. Spinning Cover Label
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = this.dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(cx - labelR, cy - labelR, labelR * 2, labelR * 2);

    const drawCover = (im, alpha) => {
      if (!im || !im.complete || !im.naturalWidth) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.rotate(this.angle);
      const s = labelR * 2;
      ctx.drawImage(im, -labelR, -labelR, s, s);
      ctx.restore();
    };
    if (this.prevImg && this.fade < 1) drawCover(this.prevImg, 1 - this.fade);
    if (this.coverImg) drawCover(this.coverImg, this.fade);

    // Label border
    ctx.beginPath();
    ctx.arc(cx, cy, labelR - 0.75, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 4. Fixed Vinyl Reflections (white + orange)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.clip();
    const drawSlice = (a0, a1, col) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, discR, a0, a1);
      ctx.closePath();
      const grad = ctx.createRadialGradient(cx, cy, labelR * 0.2, cx, cy, discR);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.55, col);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fill();
    };
    drawSlice(-0.9, -0.35, 'rgba(255,255,255,0.14)');
    drawSlice(2.2, 2.75, 'rgba(255,159,64,0.18)');
    ctx.restore();

    // 5. Center Spindle Hole
    ctx.beginPath();
    ctx.arc(cx, cy, labelR * 0.065, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, labelR * 0.038, 0, Math.PI * 2);
    ctx.fillStyle = bgCol;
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

  setState({ progress, playing, dark, seekable }) {
    if (typeof progress === 'number') this.progress = Math.max(0, Math.min(1, progress));
    if (typeof playing === 'boolean') this.playing = playing;
    if (typeof dark === 'boolean') this.dark = dark;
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
    const emptyCol = this.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)';
    const headCol = this.dark ? '#FFFFFF' : '#000000';

    for (let x = 0; x < cols; x++) {
      const px = x * (cell + dx);
      for (let y = 0; y < 2; y++) {
        if (this.progress > 0 && x === at) {
          ctx.fillStyle = headCol;
        } else if (x < filled) {
          const a = trailAlpha(x + y * 0.5, filled, this.t);
          ctx.fillStyle = `rgba(255, 159, 64, ${a.toFixed(2)})`;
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
    this.smooth = new Float32Array(28);
  }

  render(analyser, playing) {
    const ctx = this.ctx;
    const w = this.cv.width;
    const h = this.cv.height;
    ctx.clearRect(0, 0, w, h);
    if (!this.enabled) return;

    if (analyser && playing) {
      analyser.getByteFrequencyData(this.bins);
    }
    const cols = 28;
    const cell = 3;
    const gapX = (w - cols * cell) / (cols - 1);
    const rows = 5;
    const gapY = (h - rows * cell) / (rows - 1);

    for (let c = 0; c < cols; c++) {
      const idx = Math.floor((c / cols) * 40) + 1;
      const target = playing ? (analyser ? this.bins[idx] / 255 : 0.15 + 0.15 * Math.sin(Date.now() / 250 + c)) : 0;
      this.smooth[c] += (target - this.smooth[c]) * 0.28;
      const activeRows = Math.round(this.smooth[c] * rows);
      for (let r = 0; r < rows; r++) {
        const y = (rows - 1 - r) * (cell + gapY);
        const x = c * (cell + gapX);
        if (r < activeRows) {
          ctx.fillStyle = r === rows - 1 ? (this.dark ? '#FFFFFF' : '#FF9F40') : 'rgba(255, 159, 64, 0.85)';
        } else {
          ctx.fillStyle = this.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        }
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }
}

window.VinylDisc = VinylDisc;
window.PixelBar = PixelBar;
window.SpectrumBar = SpectrumBar;
