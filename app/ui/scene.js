/* Kawaii Radio — WebGL Studio Anime Scene + Live Clock + Weather Shader (Rain, Snow, Storm, Fog) */
'use strict';

window.KawaiiScene = (() => {
  const cv = document.getElementById('sceneCanvas');
  if (!cv) return { setMode() {}, setTheme() {}, setDotMatrix() {}, setRenderStyle() {}, setWeather() {}, setScene() {}, setCustomImage() {}, setCustomVideo() {} };

  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' })
    || cv.getContext('experimental-webgl', { alpha: false, antialias: false });

  let mode = 'live'; // 'live' | 'auto' | 'sunset' | 'night' | 'day' | 'clouds' | 'off'
  let weather = 'clear'; // 'clear' | 'cloudy' | 'rain' | 'snow' | 'storm' | 'fog'
  let sceneId = 'kamakura';
  let renderStyle = 'ascii'; // 'ascii' | 'dots' | 'clean'
  let dark = true;
  let t = 8;
  let lastDraw = 0;

  const SCENE_NUM = {
    kamakura: 0, cat: 1, sakura: 2, lane: 3, walk: 4, rush: 5, city: 6,
    drive: 7, river: 8, miku_live: 9, miku: 10, teto: 11, castle: 12,
    kyoto: 13, japan: 14, tokyo: 15, custom: 16,
  };
  const VIDEO_SCENES = {
    cat: 'assets/scene-cat-anim.mp4',
    sakura: 'assets/scene-sakura-anim.mp4',
    lane: 'assets/scene-pink-lane.mp4',
    walk: 'assets/scene-night-walk.mp4',
    rush: 'assets/scene-night-drive.mp4',
    city: 'assets/scene-pixel-city.mp4',
    drive: 'assets/scene-cyber-drive.mp4',
    river: 'assets/scene-kyoto-anim.mp4',
    miku_live: 'assets/scene-miku-live.mp4',
  };

  if (!gl) {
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
      setMode(m) { mode = m || 'live'; cv.style.display = (mode !== 'clouds' && mode !== 'off') ? 'block' : 'none'; drawFallback(); },
      setTheme(d) { dark = !!d; },
      setDotMatrix(v) { renderStyle = v ? 'dots' : 'clean'; },
      setRenderStyle(s) { renderStyle = s || 'ascii'; },
      setWeather(w) { weather = w || 'clear'; },
      setScene(s) { sceneId = s || 'kamakura'; },
      setCustomImage() {},
      setCustomVideo() {},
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
    uniform sampler2D uTexSingle;
    uniform sampler2D uTexAtlas;
    uniform vec2 uRes;
    uniform vec3 uWeights; // x=day, y=sunset, z=night
    uniform vec4 uWeather; // x=rain, y=snow, z=storm, w=fog
    uniform float uCloudy;
    uniform float uTime;
    uniform float uRenderMode; // 0=clean, 1=dots, 2=ascii
    uniform float uSceneId;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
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

    float rainLayer(vec2 uv, float scale, float speed, float slant) {
      vec2 st = uv;
      st.x += st.y * slant;
      st *= vec2(scale * 1.8, scale * 0.22);
      st.y -= uTime * speed;
      vec2 id = floor(st);
      vec2 f = fract(st);
      float n = hash(id);
      float drop = smoothstep(0.14, 0.0, abs(f.x - (0.2 + 0.6 * n)));
      float len = smoothstep(0.0, 0.25, f.y) * smoothstep(1.0, 0.35, f.y);
      float vis = step(0.68, fract(n * 17.3));
      return drop * len * vis;
    }

    float snowLayer(vec2 uv, float scale, float speed, float drift) {
      vec2 st = uv * vec2(scale * 1.77, scale);
      st.y -= uTime * speed;
      st.x += sin(uTime * 1.3 + st.y * 0.6) * drift;
      vec2 id = floor(st);
      vec2 f = fract(st) - 0.5;
      float n = hash(id);
      if (n < 0.72) return 0.0;
      vec2 off = vec2(fract(n * 13.7) - 0.5, fract(n * 29.1) - 0.5) * 0.45;
      float d = length(f - off);
      return smoothstep(0.24, 0.06, d) * (0.55 + 0.45 * fract(n * 41.0));
    }

    vec3 sampleScene(vec2 uv) {
      // Subtle 2.2% camera breathing on static scenes
      if (uSceneId < 0.5 || uSceneId > 9.5) {
        float breath = 1.0 - 0.022 * (0.5 + 0.5 * sin(uTime * 0.38));
        uv = (uv - 0.5) * breath + 0.5;
      }

      vec3 col;
      if (uSceneId < 0.5) {
        // Gentle ocean shimmer on horizon band
        float seaMask = smoothstep(0.49, 0.53, uv.y) * (1.0 - smoothstep(0.59, 0.63, uv.y));
        vec2 suv = uv;
        suv.x += sin(uv.y * 140.0 + uTime * 2.2) * 0.0018 * seaMask;

        vec3 cDay = texture2D(uTexDay, suv).rgb;
        vec3 cSun = texture2D(uTexSunset, suv).rgb;
        vec3 cNight = texture2D(uTexNight, suv).rgb;
        col = cDay * uWeights.x + cSun * uWeights.y + cNight * uWeights.z;

        // Subtle animated water sparkles
        float sp = sin(suv.x * 220.0 + uTime * 3.0) * sin(suv.y * 160.0 - uTime * 2.0);
        col += vec3(1.0, 0.85, 0.65) * max(0.0, sp - 0.82) * 0.85 * seaMask * (1.0 - 0.6 * uWeather.x);

        // Alternating blinking red railway crossing lamps (left & right fumikiri)
        float blinkA = step(0.0, sin(uTime * 5.2));
        float blinkB = 1.0 - blinkA;
        float dL = length((uv - vec2(0.271, 0.532)) * vec2(1.77, 1.0));
        float dR = length((uv - vec2(0.746, 0.532)) * vec2(1.77, 1.0));
        float dusk = clamp(uWeights.y * 0.7 + uWeights.z + uWeather.z * 0.4, 0.0, 1.0);
        col += vec3(1.0, 0.16, 0.22) * exp(-dL * 42.0) * (0.35 + 0.85 * blinkA) * dusk;
        col += vec3(1.0, 0.16, 0.22) * exp(-dR * 42.0) * (0.35 + 0.85 * blinkB) * dusk;

        // Rising golden sea lanterns when clear/cloudy at dusk/night
        float clearSky = 1.0 - clamp(uWeather.x + uWeather.y + uWeather.z, 0.0, 1.0);
        if (dusk > 0.05 && clearSky > 0.2) {
          for (int i = 0; i < 10; i++) {
            float fi = float(i);
            float prog = fract(uTime * (0.018 + hash(vec2(fi, 1.0)) * 0.014) + hash(vec2(fi, 2.0)));
            float lx = 0.22 + hash(vec2(fi, 3.0)) * 0.58 + sin(uTime * 0.9 + fi) * 0.012;
            float ly = mix(0.55, 0.08, prog);
            float fade = sin(prog * 3.14159) * dusk * clearSky;
            float dl = length((uv - vec2(lx, ly)) * vec2(1.77, 1.0));
            col += vec3(1.0, 0.68, 0.28) * exp(-dl * 140.0) * fade * 0.95;
          }
        }

        // Drifting maple leaves (when not snowing)
        if (uWeather.y < 0.5) {
          for (int j = 0; j < 10; j++) {
            float fj = float(j);
            float px = fract(hash(vec2(fj, 10.0)) * 0.6 + uTime * (0.032 + hash(vec2(fj, 11.0)) * 0.02) + sin(uTime + fj) * 0.02);
            float py = fract(hash(vec2(fj, 12.0)) * 0.5 + uTime * (0.028 + hash(vec2(fj, 13.0)) * 0.018));
            float dl = length((uv - vec2(px, py)) * vec2(1.77, 1.0));
            col += vec3(1.0, 0.45, 0.16) * smoothstep(0.006, 0.001, dl) * 0.72;
          }
        }
      } else {
        vec2 suv = uv;
        vec3 c0 = texture2D(uTexSingle, suv).rgb;

        // Color-masked hair wave animation with face protection
        if (uSceneId > 9.5 && uSceneId < 10.5) {
          float hairMask = smoothstep(0.06, 0.24, c0.b - c0.r) * smoothstep(0.18, 0.50, c0.b);
          float faceProt = smoothstep(0.15, 0.30, length((uv - vec2(0.50, 0.50)) * vec2(1.4, 1.0)));
          suv.x += 0.0045 * sin(uTime * 1.9 - uv.y * 14.0) * hairMask * faceProt;
        } else if (uSceneId > 10.5 && uSceneId < 11.5) {
          float hairMask = smoothstep(0.14, 0.34, c0.r - c0.g) * smoothstep(0.24, 0.55, c0.r);
          float faceProt = smoothstep(0.14, 0.28, length((uv - vec2(0.45, 0.44)) * vec2(1.4, 1.0)));
          suv.x += 0.0045 * sin(uTime * 2.1 - uv.y * 15.0) * hairMask * faceProt;
        }

        col = texture2D(uTexSingle, suv).rgb;

        // Gentle time-of-day grading
        vec3 dayTint = vec3(1.06, 1.05, 1.04);
        vec3 sunTint = vec3(1.08, 0.96, 0.90);
        float isNightNative = (step(0.5, uSceneId) * step(uSceneId, 1.5))
          + (step(2.5, uSceneId) * step(uSceneId, 7.5))
          + (step(8.5, uSceneId) * step(uSceneId, 10.5))
          + (step(11.5, uSceneId) * step(uSceneId, 15.5));
        vec3 nightTint = mix(vec3(0.78, 0.82, 0.96), vec3(0.96, 0.98, 1.04), isNightNative);
        col *= (dayTint * uWeights.x + sunTint * uWeights.y + nightTint * uWeights.z);

        // Theme-specific ambient GPU particles only on static scenes (when not snowing)
        if (uWeather.y < 0.5) {
          if (uSceneId > 9.5 && uSceneId < 10.5) {
            // Hatsune Miku: 12 rising turquoise & magenta sparkles + subtle breathing pulse
            float pulse = 0.96 + 0.06 * sin(uTime * 1.4);
            col *= pulse;
            for (int k = 0; k < 12; k++) {
              float fk = float(k);
              float px = fract(hash(vec2(fk, 41.0)) + sin(uTime * 0.7 + fk) * 0.015);
              float py = fract(hash(vec2(fk, 42.0)) - uTime * (0.026 + hash(vec2(fk, 43.0)) * 0.018));
              float dl = length((uv - vec2(px, py)) * vec2(1.77, 1.0));
              vec3 hCol = mod(fk, 2.0) < 0.5 ? vec3(0.22, 0.92, 0.88) : vec3(1.0, 0.34, 0.74);
              col += hCol * exp(-dl * 110.0) * 0.65;
            }
          } else if (uSceneId > 10.5 && uSceneId < 11.5) {
            // Kasane Teto: 12 rising crimson-ruby & pink sparkles + gentle pulse
            float pulse = 0.96 + 0.05 * sin(uTime * 1.6);
            col *= pulse;
            for (int k = 0; k < 12; k++) {
              float fk = float(k);
              float px = fract(hash(vec2(fk, 51.0)) + sin(uTime * 0.8 + fk) * 0.018);
              float py = fract(hash(vec2(fk, 52.0)) - uTime * (0.024 + hash(vec2(fk, 53.0)) * 0.016));
              float dl = length((uv - vec2(px, py)) * vec2(1.77, 1.0));
              vec3 tCol = mod(fk, 2.0) < 0.5 ? vec3(1.0, 0.24, 0.42) : vec3(1.0, 0.58, 0.72);
              col += tCol * exp(-dl * 110.0) * 0.58;
            }
          } else if (uSceneId > 12.5 && uSceneId < 15.5) {
            // Kyoto / Japan / Tokyo: 10 soft warm amber & cyan bokeh motes
            for (int k = 0; k < 10; k++) {
              float fk = float(k);
              float px = fract(hash(vec2(fk, 31.0)) + sin(uTime * 0.3 + fk) * 0.03);
              float py = fract(hash(vec2(fk, 32.0)) - uTime * (0.012 + hash(vec2(fk, 33.0)) * 0.01));
              float dl = length((uv - vec2(px, py)) * vec2(1.77, 1.0));
              vec3 bCol = mod(fk, 2.0) < 0.5 ? vec3(1.0, 0.68, 0.28) : vec3(0.25, 0.90, 1.0);
              col += bCol * exp(-dl * 85.0) * 0.38;
            }
          }
        }
      }

      // ─── Weather Grading & Animated Passes ───
      // Cloudy / Overcast tint
      float overcast = clamp(uCloudy + uWeather.x * 0.65 + uWeather.z * 0.85, 0.0, 1.0);
      if (overcast > 0.01) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 slate = mix(col, vec3(lum) * vec3(0.84, 0.90, 1.05), 0.36 * overcast);
        col = mix(col, slate * (1.0 - 0.14 * overcast), overcast);
      }

      // Rain & Storm
      float rainAmt = clamp(uWeather.x + uWeather.z * 1.25, 0.0, 1.3);
      if (rainAmt > 0.01) {
        float r1 = rainLayer(uv, 42.0, 5.4, 0.14);
        float r2 = rainLayer(uv + vec2(0.37, 0.19), 64.0, 7.2, 0.14);
        float streaks = (r1 * 0.7 + r2 * 0.45) * rainAmt;
        col += vec3(0.68, 0.82, 1.0) * streaks * 0.42;

        // Wet road raindrop shimmer
        float roadMask = smoothstep(0.62, 0.72, uv.y);
        float splash = sin(uv.x * 180.0 + uTime * 9.0) * sin(uv.y * 160.0 - uTime * 7.0);
        col += vec3(0.6, 0.75, 0.95) * max(0.0, splash - 0.88) * 0.45 * roadMask * rainAmt;
      }

      // Storm Lightning Flash
      if (uWeather.z > 0.01) {
        float cycle = mod(uTime, 7.5);
        float flash = exp(-pow((cycle - 1.2) * 8.0, 2.0)) + 0.65 * exp(-pow((cycle - 1.45) * 11.0, 2.0));
        float skyMask = 1.0 - smoothstep(0.35, 0.68, uv.y);
        col += vec3(0.75, 0.84, 1.0) * flash * 0.55 * skyMask * uWeather.z;
      }

      // Snow
      if (uWeather.y > 0.01) {
        col = mix(col, col * vec3(0.92, 0.97, 1.06), 0.45 * uWeather.y);
        float s1 = snowLayer(uv, 28.0, 0.45, 0.35);
        float s2 = snowLayer(uv + vec2(0.51, 0.23), 46.0, 0.68, 0.25);
        col += vec3(0.95, 0.98, 1.0) * (s1 * 0.85 + s2 * 0.55) * uWeather.y;
      }

      // Fog / Mist
      if (uWeather.w > 0.01) {
        float f1 = noise(vec2(uv.x * 3.5 + uTime * 0.05, uv.y * 4.5));
        float f2 = noise(vec2(uv.x * 7.0 - uTime * 0.08, uv.y * 6.0));
        float band = smoothstep(0.25, 0.78, uv.y);
        float fogAmt = (0.35 + 0.65 * (f1 * 0.6 + f2 * 0.4)) * band * uWeather.w * 0.68;
        vec3 fogCol = mix(vec3(0.68, 0.74, 0.84), vec3(0.16, 0.20, 0.28), uWeights.z);
        col = mix(col, fogCol, fogAmt);
      }

      // Cinematic diagonal light sweep
      float sweepPos = fract(uTime / 12.0) * 2.4 - 0.7;
      float sweep = exp(-pow((uv.x * 0.65 + uv.y * 0.35) - sweepPos, 2.0) * 32.0);
      col += col * sweep * 0.22;

      return col;
    }

    void main() {
      vec2 baseUv = coverUv(vUv, uRes, 16.0 / 9.0);

      if (uRenderMode > 1.5) {
        // Real-time Color ASCII Art (Consolas glyph atlas + 2x2 supersampling + 20% colored backdrop)
        float cw = max(7.0, floor(uRes.x / 162.0));
        float ch = floor(cw * 1.25);
        vec2 px = vUv * uRes;
        vec2 cellIdx = floor(px / vec2(cw, ch));
        vec2 cellUv = fract(px / vec2(cw, ch));

        vec2 cellOrigin = cellIdx * vec2(cw, ch);
        vec2 uv00 = coverUv((cellOrigin + vec2(0.25, 0.25) * vec2(cw, ch)) / uRes, uRes, 16.0 / 9.0);
        vec2 uv10 = coverUv((cellOrigin + vec2(0.75, 0.25) * vec2(cw, ch)) / uRes, uRes, 16.0 / 9.0);
        vec2 uv01 = coverUv((cellOrigin + vec2(0.25, 0.75) * vec2(cw, ch)) / uRes, uRes, 16.0 / 9.0);
        vec2 uv11 = coverUv((cellOrigin + vec2(0.75, 0.75) * vec2(cw, ch)) / uRes, uRes, 16.0 / 9.0);
        vec3 col = 0.25 * (sampleScene(uv00) + sampleScene(uv10) + sampleScene(uv01) + sampleScene(uv11));

        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        float idx = floor(clamp(luma, 0.0, 0.999) * 18.0);
        vec3 glyphTint = col * 1.28 + col * smoothstep(0.62, 1.0, luma) * 0.25;

        // Zone-specific special characters: digital rain 0/1 in dark areas
        if (luma < 0.13) {
          float rainCol = hash(vec2(cellIdx.x, floor(cellIdx.y - uTime * 4.5)));
          if (rainCol > 0.93) {
            idx = 18.0 + step(0.5, fract(rainCol * 37.0));
            glyphTint = mix(col * 1.4, vec3(0.30, 0.85, 0.95), 0.35);
          }
        }
        // Musical notes ♪ ♫ on Miku / Teto scenes
        if (uSceneId > 8.5 && uSceneId < 11.5 && luma > 0.25 && luma < 0.78) {
          float noteH = hash(vec2(cellIdx.x, floor(cellIdx.y + uTime * 1.4)));
          if (noteH > 0.988) {
            idx = 20.0 + step(0.5, fract(noteH * 53.0));
            glyphTint = mix(col * 1.45, vec3(1.0, 0.85, 0.95), 0.35);
          }
        }

        vec2 aUv = vec2((idx + clamp(cellUv.x, 0.04, 0.96)) / 22.0, clamp(cellUv.y, 0.04, 0.96));
        float mask = texture2D(uTexAtlas, aUv).r;
        vec3 bgCol = col * 0.20;
        vec3 finalCol = clamp(mix(bgCol, glyphTint, mask), 0.0, 1.0);
        gl_FragColor = vec4(finalCol, 1.0);
      } else if (uRenderMode > 0.5) {
        float pitch = max(4.0, floor(uRes.x / 225.0));
        vec2 px = vUv * uRes;
        vec2 cellIdx = floor(px / pitch);
        vec2 cellUv = fract(px / pitch) - 0.5;

        vec2 sampleUv = coverUv(((cellIdx + 0.5) * pitch) / uRes, uRes, 16.0 / 9.0);
        vec3 col = sampleScene(sampleUv);

        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 bloom = col * smoothstep(0.55, 1.0, luma) * 0.32;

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
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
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
    im.onerror = () => { if (fallbackTex) im.src = fallbackTex; };
    im.src = url;
    return tex;
  }

  function buildAsciiAtlas() {
    const glyphs = Array.from(" .',:;~-=+*oxe%#&@01♪♫");
    const cw = 16, ch = 20;
    const ac = document.createElement('canvas');
    ac.width = glyphs.length * cw;
    ac.height = ch;
    const cx = ac.getContext('2d');
    cx.fillStyle = '#000';
    cx.fillRect(0, 0, ac.width, ac.height);
    cx.fillStyle = '#fff';
    cx.font = '700 15px Consolas, "DM Mono", monospace';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    for (let i = 0; i < glyphs.length; i++) {
      cx.fillText(glyphs[i], i * cw + cw / 2, ch / 2 + 0.5);
    }
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ac);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  const texSunset = loadTex(0, 'assets/scene-sunset.webp');
  const texNight = loadTex(1, 'assets/scene-night.webp', 'assets/scene-sunset.webp');
  const texDay = loadTex(2, 'assets/scene-day.webp', 'assets/scene-sunset.webp');
  const texAtlas = buildAsciiAtlas();
  const extraTex = {};
  const videoEls = {};
  const videoTex = {};
  let customTex = null;
  let lastCustomUrl = '';
  let customVideoEl = null;
  let customVideoTex = null;
  let customIsVideo = false;
  let lastCustomVideoUrl = '';

  function ensureVideoScene(id) {
    if (!VIDEO_SCENES[id] || videoEls[id]) return;
    const vid = document.createElement('video');
    vid.muted = true;
    vid.loop = true;
    vid.autoplay = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.src = VIDEO_SCENES[id];
    videoEls[id] = vid;

    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([14, 14, 20, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    videoTex[id] = tex;
  }

  function syncVideoPlayback() {
    const active = mode !== 'clouds' && mode !== 'off';
    for (const [id, vid] of Object.entries(videoEls)) {
      if (active && id === sceneId) {
        vid.play().catch(() => {});
      } else if (!vid.paused) {
        vid.pause();
      }
    }
    if (customVideoEl) {
      if (active && sceneId === 'custom' && customIsVideo) {
        customVideoEl.play().catch(() => {});
      } else if (!customVideoEl.paused) {
        customVideoEl.pause();
      }
    }
  }

  function ensureSceneTex(id) {
    if (id === 'kamakura' || id === 'custom') return;
    if (VIDEO_SCENES[id]) {
      ensureVideoScene(id);
      return;
    }
    if (!extraTex[id]) {
      extraTex[id] = loadTex(3, `assets/scene-${id}.webp`, 'assets/scene-sunset.webp');
    }
  }

  gl.uniform1i(gl.getUniformLocation(prog, 'uTexSunset'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTexNight'), 1);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTexDay'), 2);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTexSingle'), 3);
  gl.uniform1i(gl.getUniformLocation(prog, 'uTexAtlas'), 4);

  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uWeights = gl.getUniformLocation(prog, 'uWeights');
  const uWeather = gl.getUniformLocation(prog, 'uWeather');
  const uCloudy = gl.getUniformLocation(prog, 'uCloudy');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uRenderMode = gl.getUniformLocation(prog, 'uRenderMode');
  const uSceneId = gl.getUniformLocation(prog, 'uSceneId');

  const smoothstep = (e0, e1, x) => {
    const k = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return k * k * (3 - 2 * k);
  };

  function liveClockWeights() {
    const d = new Date();
    const h = d.getHours() + d.getMinutes() / 60;
    // 05:30 - 07:30 dawn (night -> day)
    if (h >= 5.5 && h < 7.5) {
      const k = smoothstep(5.5, 7.5, h);
      return [k * 0.7, Math.sin(k * Math.PI) * 0.6, (1 - k) * 0.8];
    }
    // 07:30 - 17:00 day
    if (h >= 7.5 && h < 17.0) return [1, 0, 0];
    // 17:00 - 18:30 golden hour (day -> sunset)
    if (h >= 17.0 && h < 18.5) {
      const k = smoothstep(17.0, 18.5, h);
      return [1 - k, k, 0];
    }
    // 18:30 - 20:00 dusk (sunset -> night)
    if (h >= 18.5 && h < 20.0) {
      const k = smoothstep(18.5, 20.0, h);
      return [0, 1 - k, k];
    }
    // 20:00 - 05:30 night
    return [0, 0, 1];
  }

  function weights() {
    if (mode === 'live') {
      const w = liveClockWeights();
      const s = w[0] + w[1] + w[2] || 1;
      return [w[0] / s, w[1] / s, w[2] / s];
    }
    if (mode === 'day') return [1, 0, 0];
    if (mode === 'sunset') return [0, 1, 0];
    if (mode === 'night') return [0, 0, 1];
    // 90s demo cycle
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
    const wRain = weather === 'rain' ? 1.0 : 0.0;
    const wSnow = weather === 'snow' ? 1.0 : 0.0;
    const wStorm = weather === 'storm' ? 1.0 : 0.0;
    const wFog = weather === 'fog' ? 1.0 : 0.0;
    const wCloudy = weather === 'cloudy' ? 1.0 : 0.0;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texSunset);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texNight);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texDay);
    gl.activeTexture(gl.TEXTURE3);
    if (sceneId === 'custom' && customIsVideo && customVideoTex) {
      gl.bindTexture(gl.TEXTURE_2D, customVideoTex);
      if (customVideoEl && customVideoEl.readyState >= 2) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, customVideoEl);
      }
    } else if (VIDEO_SCENES[sceneId] && videoTex[sceneId]) {
      gl.bindTexture(gl.TEXTURE_2D, videoTex[sceneId]);
      const vid = videoEls[sceneId];
      if (vid && vid.readyState >= 2) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
      }
    } else {
      const singleTex = sceneId === 'custom' ? (customTex || texSunset) : (extraTex[sceneId] || texSunset);
      gl.bindTexture(gl.TEXTURE_2D, singleTex);
    }

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, texAtlas);

    gl.uniform2f(uRes, cv.width, cv.height);
    gl.uniform3f(uWeights, w[0], w[1], w[2]);
    gl.uniform4f(uWeather, wRain, wSnow, wStorm, wFog);
    gl.uniform1f(uCloudy, wCloudy);
    gl.uniform1f(uTime, t);
    gl.uniform1f(uRenderMode, renderStyle === 'ascii' ? 2.0 : renderStyle === 'dots' ? 1.0 : 0.0);
    gl.uniform1f(uSceneId, SCENE_NUM[sceneId] || 0);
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
      mode = m || 'live';
      const active = mode !== 'clouds' && mode !== 'off';
      cv.style.display = active ? 'block' : 'none';
      syncVideoPlayback();
      if (active) render(performance.now(), true);
    },
    setTheme(d) { dark = !!d; },
    setDotMatrix(v) {
      renderStyle = v ? 'dots' : 'clean';
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
    setRenderStyle(s) {
      renderStyle = s || 'ascii';
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
    setWeather(kind) {
      weather = kind || 'clear';
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
    setScene(id) {
      if (id === 'cyber') id = 'miku';
      sceneId = SCENE_NUM[id] != null ? id : 'kamakura';
      ensureSceneTex(sceneId);
      syncVideoPlayback();
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
    setCustomImage(dataUrl) {
      if (!dataUrl) return;
      customIsVideo = false;
      syncVideoPlayback();
      if (dataUrl === lastCustomUrl) return;
      lastCustomUrl = dataUrl;
      customTex = loadTex(3, dataUrl, 'assets/scene-sunset.webp');
      if (sceneId === 'custom' && mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
    setCustomVideo(url) {
      if (!url) return;
      customIsVideo = true;
      if (url !== lastCustomVideoUrl) {
        lastCustomVideoUrl = url;
        if (!customVideoEl) {
          customVideoEl = document.createElement('video');
          customVideoEl.muted = true;
          customVideoEl.loop = true;
          customVideoEl.autoplay = true;
          customVideoEl.playsInline = true;
          customVideoEl.preload = 'auto';
          customVideoTex = gl.createTexture();
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, customVideoTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([14, 14, 20, 255]));
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        }
        customVideoEl.src = url;
      }
      syncVideoPlayback();
      if (sceneId === 'custom' && mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
  };
})();
