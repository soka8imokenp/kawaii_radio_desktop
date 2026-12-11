/* Kawaii Radio — WebGL Studio Anime Scene + LED Dot-Matrix & Bloom Shader */
'use strict';

window.KawaiiScene = (() => {
  const cv = document.getElementById('sceneCanvas');
  if (!cv) return { setMode() {}, setTheme() {}, setDotMatrix() {} };

  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' })
    || cv.getContext('experimental-webgl', { alpha: false, antialias: false });

  let mode = 'auto'; // 'auto' | 'sunset' | 'night' | 'day' | 'clouds' | 'off'
  let dotMatrix = true;
  let dark = true;
  let t = 8; // start in rich golden sunset
  let lastDraw = 0;

  if (!gl) {
    // Minimal fallback if WebGL unavailable
    const ctx2 = cv.getContext('2d');
    const drawFallback = () => {
      if (!ctx2 || mode === 'clouds' || mode === 'off') return;
      cv.width = window.innerWidth; cv.height = window.innerHeight;
      const g = ctx2.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, '#121324'); g.addColorStop(0.55, '#3b2038'); g.addColorStop(1, '#090a0e');
      ctx2.fillStyle = g; ctx2.fillRect(0, 0, cv.width, cv.height);
    };
    window.addEventListener('resize', drawFallback);
    drawFallback();
    return {
      setMode(m) { mode = m || 'auto'; cv.style.display = (mode !== 'clouds' && mode !== 'off') ? 'block' : 'none'; drawFallback(); },
      setTheme(d) { dark = !!d; },
      setDotMatrix(v) { dotMatrix = !!v; },
    };
  }

  const VS = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      vUv.y = 1.0 - vUv.y;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FS = `
    precision highp float;
    varying vec2 vUv;

    uniform sampler2D uTexSunset;
    uniform sampler2D uTexNight;
    uniform sampler2D uTexDay;
    uniform vec2 uRes;
    uniform vec3 uWeights; // x=day, y=sunset, z=night
    uniform float uTime;
    uniform float uDotMatrix; // 1.0 = LED dot-matrix, 0.0 = smooth painting

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    vec2 coverUv(vec2 uv, vec2 res, float texAspect) {
      float winAspect = res.x / max(1.0, res.y);
      vec2 u = uv - 0.5;
      if (winAspect > texAspect) {
        u.y *= texAspect / winAspect;
      } else {
        u.x *= winAspect / texAspect;
      }
      return u + 0.5;
    }

    vec3 sampleScene(vec2 uv) {
      // Gentle ocean shimmer on horizon band
      float seaMask = smoothstep(0.49, 0.53, uv.y) * (1.0 - smoothstep(0.59, 0.63, uv.y));
      vec2 suv = uv;
      suv.x += sin(uv.y * 140.0 + uTime * 2.2) * 0.0018 * seaMask;

      vec3 cDay = texture2D(uTexDay, suv).rgb;
      vec3 cSun = texture2D(uTexSunset, suv).rgb;
      vec3 cNight = texture2D(uTexNight, suv).rgb;
      vec3 col = cDay * uWeights.x + cSun * uWeights.y + cNight * uWeights.z;

      // Subtle animated water sparkles
      float sp = sin(suv.x * 220.0 + uTime * 3.0) * sin(suv.y * 160.0 - uTime * 2.0);
      col += vec3(1.0, 0.85, 0.65) * max(0.0, sp - 0.82) * 0.9 * seaMask;

      // Alternating blinking red railway crossing lamps (left & right fumikiri)
      float blinkA = step(0.0, sin(uTime * 5.2));
      float blinkB = 1.0 - blinkA;
      float dL = length((uv - vec2(0.271, 0.532)) * vec2(1.77, 1.0));
      float dR = length((uv - vec2(0.746, 0.532)) * vec2(1.77, 1.0));
      float dusk = clamp(uWeights.y * 0.7 + uWeights.z, 0.0, 1.0);
      col += vec3(1.0, 0.16, 0.22) * exp(-dL * 42.0) * (0.35 + 0.85 * blinkA) * dusk;
      col += vec3(1.0, 0.16, 0.22) * exp(-dR * 42.0) * (0.35 + 0.85 * blinkB) * dusk;

      // Rising golden sea lanterns at dusk/night
      if (dusk > 0.05) {
        for (int i = 0; i < 10; i++) {
          float fi = float(i);
          float prog = fract(uTime * (0.018 + hash(vec2(fi, 1.0)) * 0.014) + hash(vec2(fi, 2.0)));
          float lx = 0.22 + hash(vec2(fi, 3.0)) * 0.58 + sin(uTime * 0.9 + fi) * 0.012;
          float ly = mix(0.55, 0.08, prog);
          float fade = sin(prog * 3.14159) * dusk;
          float dl = length((uv - vec2(lx, ly)) * vec2(1.77, 1.0));
          col += vec3(1.0, 0.68, 0.28) * exp(-dl * 140.0) * fade * 0.95;
        }
      }

      // Drifting glowing autumn maple leaves
      for (int j = 0; j < 12; j++) {
        float fj = float(j);
        float px = fract(hash(vec2(fj, 10.0)) * 0.6 + uTime * (0.032 + hash(vec2(fj, 11.0)) * 0.02) + sin(uTime + fj) * 0.02);
        float py = fract(hash(vec2(fj, 12.0)) * 0.5 + uTime * (0.028 + hash(vec2(fj, 13.0)) * 0.018));
        float dl = length((uv - vec2(px, py)) * vec2(1.77, 1.0));
        col += vec3(1.0, 0.45, 0.16) * smoothstep(0.006, 0.001, dl) * 0.75;
      }

      return col;
    }

    void main() {
      vec2 baseUv = coverUv(vUv, uRes, 16.0 / 9.0);

      if (uDotMatrix > 0.5) {
        // High-density LED dot-matrix grid (~220 dots across width)
        float pitch = max(4.0, floor(uRes.x / 225.0));
        vec2 px = vUv * uRes;
        vec2 cellIdx = floor(px / pitch);
        vec2 cellUv = fract(px / pitch) - 0.5;

        vec2 sampleUv = coverUv(((cellIdx + 0.5) * pitch) / uRes, uRes, 16.0 / 9.0);
        vec3 col = sampleScene(sampleUv);

        // Soft highlight bloom inside dot matrix
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 bloom = col * smoothstep(0.55, 1.0, luma) * 0.35;

        // Crisp rounded-square LED dot mask with dark grid gap
        float d = max(abs(cellUv.x), abs(cellUv.y));
        float dotMask = smoothstep(0.43, 0.34, d);
        float gridBg = 0.12;
        vec3 finalCol = clamp((col + bloom) * mix(gridBg, 1.12, dotMask), 0.0, 1.0);
        gl_FragColor = vec4(finalCol, 1.0);
      } else {
        vec3 col = clamp(sampleScene(baseUv), 0.0, 1.0);
        gl_FragColor = vec4(col, 1.0);
      }
    }
  `;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  function loadTex(unit, url, fallbackTex) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([14, 14, 20, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const im = new Image();
    im.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      render(performance.now(), true);
    };
    im.onerror = () => {
      if (fallbackTex) im.src = fallbackTex;
    };
    im.src = url;
    return tex;
  }

  loadTex(0, 'assets/scene-sunset.webp');
  loadTex(1, 'assets/scene-night.webp', 'assets/scene-sunset.webp');
  loadTex(2, 'assets/scene-day.webp', 'assets/scene-sunset.webp');

  gl.uniform1i(gl.getUniformLocation(prog, 'uTexSunset'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTexNight'), 1);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTexDay'), 2);

  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uWeights = gl.getUniformLocation(prog, 'uWeights');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uDotMatrix = gl.getUniformLocation(prog, 'uDotMatrix');

  const smoothstep = (e0, e1, x) => {
    const k = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return k * k * (3 - 2 * k);
  };

  function weights() {
    if (mode === 'day') return [1, 0, 0];
    if (mode === 'sunset') return [0, 1, 0];
    if (mode === 'night') return [0, 0, 1];
    // 90s smooth cycle: sunset -> night -> day -> sunset
    const p = (t % 90) / 30;
    if (p < 1) { const k = smoothstep(0.7, 1.0, p); return [0, 1 - k, k]; }
    if (p < 2) { const k = smoothstep(1.7, 2.0, p); return [k, 0, 1 - k]; }
    const k = smoothstep(2.7, 3.0, p);
    return [1 - k, k, 0];
  }

  function resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    cv.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    cv.style.width = window.innerWidth + 'px';
    cv.style.height = window.innerHeight + 'px';
    gl.viewport(0, 0, cv.width, cv.height);
    render(performance.now(), true);
  }

  function render(now, force = false) {
    if (mode === 'clouds' || mode === 'off') return;
    if (!force && (document.hidden || now - lastDraw < 33)) return;
    lastDraw = now;
    if (!force) t += 0.033;

    const w = weights();
    gl.uniform2f(uRes, cv.width, cv.height);
    gl.uniform3f(uWeights, w[0], w[1], w[2]);
    gl.uniform1f(uTime, t);
    gl.uniform1f(uDotMatrix, dotMatrix ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
    setTheme(d) { dark = !!d; },
    setDotMatrix(v) {
      dotMatrix = !!v;
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
  };
})();
