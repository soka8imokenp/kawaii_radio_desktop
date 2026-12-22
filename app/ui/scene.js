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
  let wind=.195;
  const amounts=new Float32Array(5), goals=new Float32Array(5);
  const types=['rain','snow','storm','fog','cloudy'];
  let lastDraw = 0;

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
  const MIKU_STATIC = new Set(['miku', 'miku2', 'miku3', 'miku4']);
  const TETO_STATIC = new Set(['teto1', 'teto2']);

  function sceneShaderType(id) {
    if (id === 'kamakura') return 0.0;
    if (VIDEO_SCENES[id] || (id === 'custom' && customIsVideo)) return 1.0;
    if (MIKU_STATIC.has(id)) return 2.0;
    if (TETO_STATIC.has(id)) return 3.0;
    return 4.0;
  }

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

    uniform float uStreet;
    uniform float uWind;
    // Fixed cell seeds keep each particle on its trajectory across frames.
    float streaks(vec2 p, float scale, float fall, float tilt, float width, float amount) {
      p.x -= p.y * tilt;
      vec2 grid = p * vec2(scale, scale*.135);
      float lane = hash(vec2(floor(grid.x),scale));
      grid.y -= uTime*fall*scale*.135*(.8+.4*lane)+lane*13.;
      vec2 id=floor(grid), f=fract(grid);
      float seed=hash(id);
      float x=abs(f.x-.12-.76*fract(seed*31.));
      float d=f.y-(.25+.48*fract(seed*47.));
      float head=.08+.15*fract(seed*15.);
      float tail=smoothstep(-head,0.,d)*(1.-smoothstep(.0,.04,d));
      float line=1.-smoothstep(.0,width,x);
      return tail*line*(.48+.52*lane)*smoothstep(1.-amount*.95,1.03,seed);
    }

    float flakes(vec2 p, float scale, float fall, float radius, float softness, float amount) {
      p.x -= uWind*fall*(uTime*.93+sin(uTime*.87+p.y*3.)*.58);
      vec2 grid=p*scale;
      float lane=hash(vec2(floor(grid.x),scale));
      grid.y-=uTime*fall*scale*(.7+.48*lane)+lane*23.;
      vec2 id=floor(grid);
      float seed=hash(id);
      vec2 q=fract(grid)-.5;
      q.x+=.15*sin(uTime*(.8+seed)+lane*24.+seed*6.)+.38*(fract(seed*26.)-.5);
      q.y+=.53*(fract(seed*59.)-.5);
      float size=radius*(.52+.72*fract(seed*15.));
      return (1.-smoothstep(size*(1.-softness),size*(1.+softness),length(q)))*
            (.6+.4*lane)*smoothstep(.0,.22,amount-seed);
    }

    // Perspective rings at the road surface, staggered by independent impacts.
    float rings(vec2 p) {
      vec2 grid=p*vec2(23.,85.);
      float h=hash(floor(grid));
      float age=fract(uTime*(1.1+h)+h*9.);
      vec2 pos=fract(grid)-.5+.28*(vec2(h,fract(h*19.))-.5);
      float d=length(pos);
      float rim=1.-smoothstep(.005,.048,abs(d-.36*age));
      return rim*(1.-age)*smoothstep(.2,.8,h);
    }

    vec3 sampleScene(vec2 uv) {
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

      } else {
        col = texture2D(uTexSingle, uv).rgb;

        // Gentle time-of-day grading (keep anime/night art vivid)
        vec3 dayTint = vec3(1.05, 1.04, 1.03);
        vec3 sunTint = vec3(1.06, 0.97, 0.92);
        vec3 nightTint = mix(vec3(0.92, 0.94, 1.02), vec3(0.96, 0.98, 1.04), step(1.5, uSceneId) * step(uSceneId, 3.5));
        col *= (dayTint * uWeights.x + sunTint * uWeights.y + nightTint * uWeights.z);

      }
      float wet=uWeather.x+uWeather.z;
      float snow=uWeather.y, storm=uWeather.z, fog=uWeather.w;
      float sky=1.-smoothstep(.18,.78,uv.y);
      vec2 p=uv*vec2(1.77778,1.);
      if(wet+snow+fog+uCloudy>.001){
        vec2 flow=vec2(uTime*(.014+abs(uWind)*.06)*sign(uWind),0.);
        float bank=noise(p*vec2(2.5,4.2)-flow);
        float haze=.58*bank+.29*noise(p*vec2(5.,10.)-flow*1.7+bank)+.13*noise(p*vec2(12.,21.)-flow*3.);
        float veil=smoothstep(.16,.8,haze);
        float horizon=1.-smoothstep(.03,.46,abs(uv.y-.59+.14*(bank-.5)));
        float shade=wet*.63+snow*.33+uCloudy*.8;
        float light=dot(col,vec3(.21,.72,.07));
        col=mix(col,vec3(light)*vec3(.75,.88,1.03),shade*.48+fog*.45);
        col*=1.-(.09+sky*veil*.41)*shade-storm*.13;
        vec3 air=mix(vec3(.68,.77,.91),vec3(.34,.44,.63),max(uWeights.z,uStreet*.86));
        float density=(.12+.7*horizon)*(.28+.72*veil);
        col=mix(col,air,density*(wet*.37+snow*.56+fog*.94)+fog*.16);
        col=mix(col,air,sky*veil*uCloudy*.38);
        if(uStreet>.5){
          // Warm diffusion from the two light sources in the street painting.
          vec2 offset=(uv-vec2(.373,.204))*vec2(1.78,1.);
          float pool=exp(-length(offset)*12.)+exp(-length((uv-vec2(.926,.14))*vec2(1.78,1.))*8.);
          col+=vec3(1.,.69,.37)*pool*(wet*.37+snow*.29+fog*.4)*(.65+.55*veil);
        }
        if(storm>.01){
          float cycle=mod(uTime,10.7);
          float glow=exp(-pow(abs(cycle-4.5)*2.65,2.));
          col+=vec3(.52,.65,.94)*glow*storm*(.07+.4*sky*veil);
        }
      }
      if(wet>.001){
        if(uStreet>.5 && uv.y>.63){
          float depth=smoothstep(.63,.97,uv.y);
          float road=smoothstep(.64,.73,uv.y)*(1.-smoothstep(.03,.085,abs(uv.x-.54)-1.1*(uv.y-.63)));
          float grain=noise(vec2(p.x*130.,p.y*550.+uTime*2.))-.5;
          float wave=noise(vec2(p.x*65.,p.y*240.-uTime*1.7))-.5;
          vec2 mirror=vec2(uv.x+.009*wave,1.284-uv.y+.055*grain+.035*wave);
          vec3 lights=texture2D(uTexSingle,mirror).rgb;
          lights=.5*lights+.25*(texture2D(uTexSingle,mirror+vec2(0.,.038)).rgb+texture2D(uTexSingle,mirror-vec2(0.,.038)).rgb);
          vec3 sheen=lights*lights*(1.3+grain*.8)+vec3(.52,.75,1.)*rings(p)*.47;
          col=mix(col,col*.55+sheen,road*wet*(.51+.43*depth));
        }
        float tilt=uWind*(1.+storm*.78);
        p.x-=uWind*(.04*sin(uTime*1.2)+.015*sin(uTime*2.3+p.y));
        float layers=streaks(p,106.,.84,tilt,.105,wet)*.39
                    +streaks(p+.33,58.,1.16,tilt*.88,.083,wet)*.66
                    +streaks(p+.77,29.,1.64,tilt*1.07,.065,wet)*.62;
        col+=vec3(.73,.87,1.)*layers*(.65+.35*wet+.35*storm);
      }
      if(snow>.001){
        float fl=flakes(p,39.,.052,.054,.58,snow)*.49
                +flakes(p+.41,22.,.084,.055,.43,snow)*.86
                +flakes(p+.62,11.,.139,.046,.42,snow)*.95
                +flakes(p+.17,5.4,.195,.048,.96,snow)*.62;
        col=mix(col,vec3(.92,.965,1.),min(1.,fl));
      }

      return col;
    }
    void main(){
      gl_FragColor=vec4(clamp(sampleScene(coverUv(vUv,uRes,16.0/9.0)),0.,1.),1.);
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
      if(!gl.isTexture(tex))return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      refresh = true; render(performance.now(), true);
    };
    im.onerror = () => { if (fallbackTex) im.src = fallbackTex; };
    im.src = url;
    return tex;
  }

  function buildAsciiAtlas() {
    const glyphs = Array.from(" .',:;~-=+*oxe%#&@│─/\\");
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
    const active = enabled && !document.hidden && !reduced.matches && mode !== 'clouds' && mode !== 'off';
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
      if (Object.keys(extraTex).length>=6) {
        const oldest=Object.keys(extraTex)[0];
        gl.deleteTexture(extraTex[oldest]);delete extraTex[oldest];
      }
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
  const uStreet=gl.getUniformLocation(prog,'uStreet');
  const uWind=gl.getUniformLocation(prog,'uWind');
  const uCloudy = gl.getUniformLocation(prog, 'uCloudy');
  const uTime = gl.getUniformLocation(prog, 'uTime');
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

  // One pass for the animated scene, one for display optics. All thumbnails
  // sample the same frame, including video, weather and the current time.
  const post = gl.createProgram();
  const POST = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D imageTex;
    uniform sampler2D letters;
    uniform vec2 size, texel;
    uniform vec3 tint;
    uniform float effect, power, stepPx, crop;
    uniform vec2 onGlass;
    vec3 readColor(vec2 p){return texture2D(imageTex,vec2(.5+(p.x-.5)*crop,1.-p.y)).rgb;}
    // A thin refractive edge on the nearest drops, mostly at the sides of the window.
    vec3 water(vec2 uv,vec3 base){
      vec2 p=uv*size/820.*13.;
      vec2 cell=floor(p);
      vec3 h=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
      h+=dot(h,h.yzx+33.33);
      h=fract((h.xxy+h.yzz)*h.zyx);
      float phase=fract(onGlass.y*(.12+.09*h.x)+h.y);
      float fall=pow(phase,4.);
      vec2 q=fract(p)-vec2(.18+.64*h.y,.15+.28*h.x+.44*fall);
      q.y*=1.-.52*fall;
      q.x+=fall*.017*sin(phase*31.+h.x*23.);
      q/= .027+.064*h.z*h.z;
      float d=dot(q,q);
      float a=smoothstep(.02,.32,phase)*(1.-smoothstep(.83,1.,phase))*onGlass.x;
      a*=.29+.71*smoothstep(.07,.46,abs(uv.x-.5));
      vec3 refraction=readColor(uv-q*vec2(.012,.023));
      float glint=1.-smoothstep(.05,.46,length(q+vec2(.33,.45)));
      refraction=refraction*(.83+.3*q.y)+vec3(.73,.85,1.)*(.66*glint+.18*smoothstep(.56,.99,d));
      return mix(base,refraction,(1.-smoothstep(.69,1.1,d))*a);
    }
    float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}

    float noiseAt(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.00584))));}
    float rank2(vec2 p){return 2.*abs(p.x-p.y)+p.y;}
    vec3 haze(vec2 p, vec2 radius){
      return (readColor(p+radius)+readColor(p-radius)+readColor(p+vec2(-radius.x,radius.y))+readColor(p+vec2(radius.x,-radius.y)))*.25;
    }
    void main(){
      vec2 px=vUv*size;
      vec3 src=readColor(vUv);
      if(onGlass.x>.01 && size.x>300.)src=water(vUv,src);
      vec3 c=src;
      float grain=noiseAt(floor(px))-.5;
      if(effect>5.5){
        float y=luma(src);
        c=mix(vec3(.018,.022,.055),tint,pow(y,.85))+.47*smoothstep(.58,1.,y)*(1.-tint);
      } else if(effect>4.5){
        vec2 k=floor(px/max(1.,floor(stepPx*.47)));
        float d=(4.*rank2(mod(k,2.))+rank2(mod(floor(k*.5),2.))+.5)/16.;
        float y=floor(clamp(luma(src)*6.+d,0.,6.))/6.;
        c=mix(vec3(.045,.047,.13),vec3(.32,.35,.68),smoothstep(0.,.49,y));
        c=mix(c,vec3(.99,.60,.47),smoothstep(.46,.85,y));
        c=mix(c,vec3(1.,.956,.79),smoothstep(.83,1.,y));
      } else if(effect>3.5){
        vec3 blur=haze(vUv,texel*3.)*.5+haze(vUv,texel*9.)*.32+haze(vUv,texel*18.)*.18;
        c=mix(src,blur,.34)+blur*blur*.49+vec3(.055,.025,.075)+grain*.023;
      } else if(effect>2.5){
        vec3 b=haze(vUv,texel*4.);
        vec3 s=src*(.87+src*(.64-.51*src));
        float y=luma(s);
        c=mix(vec3(y),s,1.11)+vec3(.008,.019,.043)*(1.-y)+vec3(.071,.038,.012)*y;
        c+=b*b*smoothstep(.38,.93,luma(b))*.23;
        c*=1.-.38*dot(vUv-.5,vUv-.5);
        c+=grain*.026;
      } else if(effect>.5){
        bool ascii=effect>1.5;
        vec2 pitch=ascii?vec2(1.55,2.)*stepPx:vec2(stepPx);
        vec2 center=(floor(px/pitch)+.5)*pitch/size;
        vec2 local=fract(px/pitch);
        vec2 d=pitch/size*.26;
        vec3 a=readColor(center-d),b=readColor(center+d);
        vec3 e=readColor(center+vec2(d.x,-d.y)),f=readColor(center+vec2(-d.x,d.y));
        vec3 avg=(a+b+e+f)*.25;
        float y=luma(avg);
        if(ascii){
          vec2 edge=vec2(luma(b+e-a-f),luma(b+f-a-e))*.5;
          float index=min(17.,floor(pow(y,.76)*18.));
          if(length(edge)>.117){
            if(abs(edge.x)>abs(edge.y)*2.)index=18.;
            else if(abs(edge.y)>abs(edge.x)*2.)index=19.;
            else index=edge.x*edge.y>0.?20.:21.;
          }
          float ink=texture2D(letters,vec2((index+clamp(local.x,.035,.965))/22.,clamp(local.y,.03,.97))).r;
          c=avg*(.19+ink*1.45)+vec3(.04,.056,.08)*ink+src*.12;
        }else{
          float dist=length(local-.5);
          float aa=.48/stepPx;
          float r=.307+.119*sqrt(y);
          float core=1.-smoothstep(r-aa,r+aa,dist);
          float glow=exp(-dist*dist*6.)*smoothstep(.26,.83,y);
          c=avg*(.11+core*1.19+glow*.39)+vec3(.008,.009,.017);
        }
      }
      gl_FragColor=vec4(mix(src,clamp(c,0.,1.),power),1.);
    }`;
  gl.attachShader(post,compile(gl.VERTEX_SHADER,VS));
  gl.attachShader(post,compile(gl.FRAGMENT_SHADER,POST));
  gl.bindAttribLocation(post,loc,'aPos');
  gl.linkProgram(post);
  if (!gl.getProgramParameter(post,gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(post));
  const uniforms={};
  for(const key of ['imageTex','letters','size','texel','tint','effect','power','stepPx','crop','onGlass']) uniforms[key]=gl.getUniformLocation(post,key);
  const target=gl.createFramebuffer(), surface=gl.createTexture();
  const effects=['clean','dots','ascii','cinema','dream','dither','mono'];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let intensity=.68, stepPx=5, tint=[1,.6,.3], slot=null, enabled=true, refresh=true, ratio=1;
  const observe=new ResizeObserver(()=>resize());

  function present(){
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(post);
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,surface);
    gl.uniform1i(uniforms.imageTex,5);gl.uniform1i(uniforms.letters,4);
    gl.uniform3fv(uniforms.tint,tint);
    gl.uniform2f(uniforms.onGlass,amounts[0]*.8+amounts[2],t);
    gl.uniform2f(uniforms.texel,ratio/cv.width,ratio/cv.height);
    const pass=(style,w,h,strength,pitch,sample)=>{
      gl.viewport(0,0,w,h);
      gl.uniform2f(uniforms.size,w,h);
      gl.uniform1f(uniforms.effect,Math.max(0,effects.indexOf(style)));
      gl.uniform1f(uniforms.stepPx,pitch);
      gl.uniform1f(uniforms.power,strength);
      gl.uniform1f(uniforms.crop,sample?Math.min(1,w*cv.height/(cv.width*h)):1);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
    if(refresh&&slot){
      for(const thumb of document.querySelectorAll('.looks canvas')){
        const w=Math.min(cv.width,thumb.width),h=Math.min(cv.height,thumb.height);
        pass(thumb.parentElement.dataset.rs,w,h,.92,6,true);
        thumb.getContext('2d').drawImage(cv,0,cv.height-h,w,h,0,0,thumb.width,thumb.height);
      }
    }
    refresh=false;
    pass(renderStyle,cv.width,cv.height,intensity,stepPx*ratio,false);
    gl.useProgram(prog);
  }
  function resize(){
    if(!enabled)return;
    const w=slot?slot.clientWidth:window.innerWidth,h=slot?slot.clientHeight:window.innerHeight;
    if(!w||!h)return;
    ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3000000/(w*h)));
    cv.width=Math.max(1,Math.round(w*ratio));cv.height=Math.max(1,Math.round(h*ratio));
    cv.style.width=w+'px';cv.style.height=h+'px';
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,surface);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,cv.width,cv.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,surface,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    refresh=true;render(performance.now(),true);
  }

  function render(now, force = false) {
    if (!enabled || mode === 'clouds' || mode === 'off') return;
    const dt=now-lastDraw;
    const moving=mode==='auto'||sceneShaderType(sceneId)<1.5||amounts.some((v,i)=>v>0||goals[i]>0);
    if(!force&&!moving&&!refresh&&mode!=='live'&&mode!=='auto')return;
    if (!force && (document.hidden || dt < (reduced.matches?1500:moving?32:1200))) return;
    lastDraw=now;
    if(!force&&!reduced.matches)t+=Math.min(.12,dt/1000);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.viewport(0,0,cv.width,cv.height);

    const w = weights();
    const blend=reduced.matches?1:1-Math.exp(-Math.min(Math.max(dt,0),160)/165);
    for(let i=0;i<5;i++){
      amounts[i]+=blend*(goals[i]-amounts[i]);
      if(Math.abs(goals[i]-amounts[i])<.002)amounts[i]=goals[i];
    }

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
        if(!customVideoEl.dataset.first){refresh=true;customVideoEl.dataset.first='1'}
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, customVideoEl);
      }
    } else if (VIDEO_SCENES[sceneId] && videoTex[sceneId]) {
      gl.bindTexture(gl.TEXTURE_2D, videoTex[sceneId]);
      const vid = videoEls[sceneId];
      if (vid && vid.readyState >= 2) {
        if(!vid.dataset.first){refresh=true;vid.dataset.first='1'}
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
    gl.uniform4f(uWeather, amounts[0], amounts[1], amounts[2], amounts[3]);
    gl.uniform1f(uStreet,sceneId==='jp-night'?1:0);
    gl.uniform1f(uWind,wind);
    gl.uniform1f(uCloudy, amounts[4]);
    gl.uniform1f(uTime, t);
    gl.uniform1f(uSceneId, sceneShaderType(sceneId));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    present();
  }

  function loop(now) {
    render(now);
    requestAnimationFrame(loop);
  }

  document.addEventListener('visibilitychange',syncVideoPlayback);
  reduced.addEventListener('change',syncVideoPlayback);
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(loop);

  return {
    setOptics(amount,pitch,rgb){
      refresh=refresh||rgb.some((c,i)=>c/255!==tint[i]);
      intensity=amount/100; stepPx=pitch; tint=rgb.map(n=>n/255);
      render(performance.now(),true);
    },
    setSurface(el,on){
      observe.disconnect();slot=el;enabled=on;
      if(el)observe.observe(el);
      syncVideoPlayback();resize();
    },
    setMode(m) {
      if(mode!==m)refresh=true;
      mode = m || 'live';
      const active = mode !== 'clouds' && mode !== 'off';
      cv.style.display = active ? 'block' : 'none';
      syncVideoPlayback();

    },
    setTheme(d) { dark = !!d; },
    setDotMatrix(v) {
      renderStyle = v ? 'dots' : 'clean';
      if (mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
    setRenderStyle(s) {
      if(renderStyle!==s && slot && !reduced.matches)cv.animate([{opacity:.65},{opacity:1}],{duration:240});
      renderStyle = s || 'ascii';

    },
    setWeather(kind,power=82,live=null) {
      let rate=Math.max(0,Math.min(1,power/100));
      if(live?.precipitation!=null&&['snow','storm','rain'].includes(kind))
        rate=Math.min(1,rate*(.65+.25*Math.sqrt(Math.max(0,live.precipitation))));
      if(live?.cloud!=null&&kind==='cloudy')rate*=.5+live.cloud/200;
      wind=live?.wind==null ? .195:-Math.sin((live.direction??270)*Math.PI/180)*Math.min(.46,.055+live.wind*.015);
      if(weather!==kind)refresh=true;
      weather=kind||'clear';
      for(let i=0;i<5;i++)goals[i]=weather===types[i]?rate:0;
    },
    setScene(id) {
      if (id === 'cyber') id = 'miku';
      else if (id === 'teto') id = 'teto1';
      else if (id === 'castle' || id === 'kyoto' || id === 'japan' || id === 'tokyo') id = 'jp-village';
      if(id!==sceneId)refresh=true;
      if(id!==sceneId && !reduced.matches)cv.animate([{opacity:.45},{opacity:1}],{duration:450});
      sceneId = id ? String(id) : 'kamakura';
      ensureSceneTex(sceneId);
      syncVideoPlayback();

    },
    setCustomImage(dataUrl) {
      if (!dataUrl) return;
      customIsVideo = false;
      syncVideoPlayback();
      if (dataUrl === lastCustomUrl) return;
      lastCustomUrl = dataUrl;
      if(customTex)gl.deleteTexture(customTex);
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
        delete customVideoEl.dataset.first; customVideoEl.src = url;
      }
      syncVideoPlayback();
      if (sceneId === 'custom' && mode !== 'clouds' && mode !== 'off') render(performance.now(), true);
    },
  };
})();
