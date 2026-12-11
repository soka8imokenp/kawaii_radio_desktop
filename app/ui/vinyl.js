/* Kawaii Radio — Premium Tactile Vinyl Disc with Pivoting Tonearm, 2-Row Pixel Progress Bar, and Spectrum */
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
    this.armAngle = 0; // 0 = parked, 1 = on groove
    this.playing = false;
    this.progress = 0;
    this.dark = true;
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
      this.angle = (this.angle + dt * 10 * Math.PI / 180) % (Math.PI * 2);
      this.t += dt;
    }
    const targetArm = this.playing ? 1 : 0;
    this.armAngle += (targetArm - this.armAngle) * Math.min(1, dt * 8);
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt * 2.5);
      if (this.fade >= 1) this.prevImg = null;
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssSize = this.cv.clientWidth || 184;
    const pxSize = Math.round(cssSize * dpr);
    if (this.cv.width !== pxSize || this.cv.height !== pxSize) {
      this.cv.width = pxSize;
      this.cv.height = pxSize;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const cx = cssSize * 0.48;
    const cy = cssSize * 0.52;
    const cell = 2.6;
    const ringR = cssSize * 0.44;
    const n = Math.max(24, Math.floor((2 * Math.PI * ringR) / (cell + 1.6)));
    const filled = this.progress * n;
    const at = Math.min(n - 1, Math.floor(filled));
    const emptyCol = 'rgba(255,255,255,0.12)';

    // 1. Pixel Progress Ring
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((2 * Math.PI * i) / n);
      if (this.progress > 0 && i === at) {
        ctx.shadowColor = '#FF9F40';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#FFFFFF';
      } else if (i < filled) {
        const a = trailAlpha(i, filled, this.t);
        ctx.fillStyle = `rgba(255, 159, 64, ${a.toFixed(2)})`;
      } else {
        ctx.fillStyle = emptyCol;
      }
      ctx.fillRect(-cell / 2, -ringR - cell / 2, cell, cell);
      ctx.restore();
    }

    // 2. Glossy Black Vinyl Disc with Metallic Rim
    const discR = ringR - 8;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.fillStyle = '#0b0b0f';
    ctx.fill();
    ctx.restore();

    // Beveled outer metallic edge
    const rimGrad = ctx.createLinearGradient(cx - discR, cy - discR, cx + discR, cy + discR);
    rimGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
    rimGrad.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    rimGrad.addColorStop(1, 'rgba(255,159,64,0.22)');
    ctx.beginPath();
    ctx.arc(cx, cy, discR - 0.7, 0, Math.PI * 2);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Micro-grooves
    const labelR = discR * 0.74;
    let g = labelR + 2;
    let k = 0;
    while (g < discR - 2.5) {
      ctx.beginPath();
      ctx.arc(cx, cy, g, 0, Math.PI * 2);
      ctx.strokeStyle = k % 4 === 0 ? 'rgba(255,255,255,0.085)' : 'rgba(255,255,255,0.03)';
      ctx.lineWidth = 0.65;
      ctx.stroke();
      g += 1.65 + ((k * 5) % 3) * 0.25;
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
      ctx.drawImage(im, -labelR, -labelR, labelR * 2, labelR * 2);
      ctx.restore();
    };
    if (this.prevImg && this.fade < 1) drawCover(this.prevImg, 1 - this.fade);
    if (this.coverImg) drawCover(this.coverImg, this.fade);

    // Inner label vignette & border
    const innerRing = ctx.createRadialGradient(cx, cy, labelR * 0.65, cx, cy, labelR);
    innerRing.addColorStop(0, 'transparent');
    innerRing.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = innerRing;
    ctx.fillRect(cx - labelR, cy - labelR, labelR * 2, labelR * 2);
    ctx.restore();

    // 4. Anisotropic Gloss Reflections (fixed light + warm orange sheen)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, discR, 0, Math.PI * 2);
    ctx.clip();
    const drawSlice = (a0, a1, col) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, discR, a0, a1);
      ctx.closePath();
      const grad = ctx.createRadialGradient(cx, cy, labelR * 0.15, cx, cy, discR);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.58, col);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fill();
    };
    drawSlice(-0.95, -0.35, 'rgba(255,255,255,0.16)');
    drawSlice(2.15, 2.75, 'rgba(255,159,64,0.20)');
    ctx.restore();

    // 5. Brushed Chrome Center Spindle
    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fill();
    const spGrad = ctx.createLinearGradient(cx - 5, cy - 5, cx + 5, cy + 5);
    spGrad.addColorStop(0, '#f4f4f6');
    spGrad.addColorStop(0.5, '#9ea0aa');
    spGrad.addColorStop(1, '#585a64');
    ctx.beginPath();
    ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = spGrad;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = '#090a0e';
    ctx.fill();

    // 6. Pivoting Metallic Tonearm (top-right)
    const pivotX = cssSize * 0.88;
    const pivotY = cssSize * 0.14;
    const armLen = cssSize * 0.50;
    const rot = -0.38 + this.armAngle * 0.42; // parked -> on vinyl groove

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(rot);

    // Arm shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.strokeStyle = '#c8cad4';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(0, -armLen * 0.72);
    ctx.lineTo(-9, -armLen * 0.92);
    ctx.stroke();
    ctx.restore();

    // Counterweight
    ctx.fillStyle = '#2a2c34';
    ctx.fillRect(-4.5, 5, 9, 10);
    ctx.fillStyle = '#8b8f9c';
    ctx.fillRect(-4.5, 5, 9, 2);

    // Headshell & glowing orange cartridge dot
    ctx.save();
    ctx.translate(-9, -armLen * 0.92);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#1c1d24';
    ctx.fillRect(-3.5, -9, 7, 11);
    ctx.beginPath();
    ctx.arc(0, -6, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = this.playing ? '#FF9F40' : '#555';
    ctx.fill();
    ctx.restore();

    // Pivot base
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1d24';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#d4d6e0';
    ctx.fill();

    ctx.restore();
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
    const emptyCol = 'rgba(255,255,255,0.12)';

    for (let x = 0; x < cols; x++) {
      const px = x * (cell + dx);
      for (let y = 0; y < 2; y++) {
        if (this.progress > 0 && x === at) {
          ctx.fillStyle = '#FFFFFF';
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

class PixelVolume {
  constructor(canvas, onChange) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.value = 0.75;
    this.muted = false;
    let dragging = false;

    const emit = (e) => {
      const r = this.cv.getBoundingClientRect();
      const v = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      if (onChange) onChange(v);
    };
    this.cv.addEventListener('mousedown', (e) => { dragging = true; emit(e); });
    window.addEventListener('mousemove', (e) => { if (dragging) emit(e); });
    window.addEventListener('mouseup', () => { dragging = false; });
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (onChange) onChange(Math.max(0, Math.min(1, this.value + (e.deltaY < 0 ? 0.05 : -0.05))));
    }, { passive: false });
  }

  setState(value, muted) {
    this.value = Math.max(0, Math.min(1, value));
    this.muted = !!muted;
    this.draw();
  }

  draw() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.cv.clientWidth || 108;
    const h = 20;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) {
      this.cv.width = Math.round(w * dpr);
      this.cv.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const bars = 16;
    const bw = 4;
    const gap = (w - bars * bw) / (bars - 1);
    const active = this.muted ? 0 : Math.round(this.value * bars);

    for (let i = 0; i < bars; i++) {
      const barH = Math.round(5 + (i / (bars - 1)) * 13);
      const x = i * (bw + gap);
      const y = h - barH;
      if (i < active) {
        ctx.fillStyle = (i === active - 1) ? '#FFFFFF' : `rgba(255, 159, 64, ${(0.55 + 0.45 * (i / bars)).toFixed(2)})`;
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      }
      ctx.fillRect(x, y, bw, barH);
    }
    ctx.restore();
  }
}

window.VinylDisc = VinylDisc;
window.PixelBar = PixelBar;
window.SpectrumBar = SpectrumBar;
window.PixelVolume = PixelVolume;
