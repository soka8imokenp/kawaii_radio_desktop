/* Physical controls for playback and the atmosphere preview. */
const Tuner = (() => {
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  function showMode(mode){
    const group=$('#modePill');
    group.dataset.mode=mode;
    $$('.mp-btn',group).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  }
  function arrows(group,buttons,onChoose){
    group.addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      const index=buttons.indexOf(e.target);
      if(index<0)return;
      const n=buttons.length;
      const next={ArrowLeft:(index+n-1)%n,ArrowUp:(index+n-1)%n,ArrowDown:(index+1)%n,ArrowRight:(index+1)%n,Home:0,End:n-1}[e.key];
      if(next==null)return;
      e.preventDefault();e.stopPropagation();
      buttons[next].focus({preventScroll:true});
      onChoose(buttons[next]);
    });
  }
  // macOS can end a drag with mouseup even if WebKit omits pointerup.
  function trackDrag(move,finish){
    function end(event){
      if(event.type==='mouseup'&&event.button!==0)return;
      window.removeEventListener('mousemove',move,true);
      window.removeEventListener('mouseup',end,true);
      window.removeEventListener('blur',end);
      finish(event.type==='mouseup'?event:null);
    }
    window.addEventListener('mousemove',move,true);
    window.addEventListener('mouseup',end,true);
    window.addEventListener('blur',end);
  }
  function bindMode(){
    const group=$('#modePill'),buttons=$$('.mp-btn',group);
    buttons.forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
    arrows(group,buttons,b=>setMode(b.dataset.mode));
    const rail=$('.switchTravel',group), slot=$('.switchSlot',rail);
    const offset=e=>clamp((e.clientX-slot.getBoundingClientRect().left-10)/(slot.clientWidth-20),0,1);
    rail.onmousedown=start=>{
      if(start.button!==0)return;
      start.preventDefault();
      const original=S.mode;
      trackDrag(e=>{
        if(Math.abs(e.clientX-start.clientX)<2)return;
        rail.classList.add('sliding');
        slot.style.setProperty('--position',offset(e));
      },e=>{
        rail.classList.remove('sliding');
        slot.style.removeProperty('--position');
        if(!e)return;
        const pick=Math.abs(e.clientX-start.clientX)<3?original==='live':offset(e)>.5;
        setMode(pick?'pick':'live');
      });
    };
  }

  const glyph={
    auto:'<circle cx="12" cy="12" r="9"/><path d="m8.5 15.5 3.5-8 3.5 8M10 13h4"/>',
    clear:'<circle cx="12" cy="12" r="4.4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    cloudy:'<path d="M6 18a4.5 4.5 0 0 1 0-9 6 6 0 0 1 11.5 1 4 4 0 1 1 .5 8Z"/>',
    rain:'<path d="M5 14a4 4 0 0 1 .4-8 6.2 6.2 0 0 1 11.7 1A3.7 3.7 0 0 1 19 14M9 13l-2 5m6-3-2 6m6-8-2 5"/>',
    snow:'<path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7m-11-3L12 6.5 14.4 4M9.6 20l2.4-2.5 2.4 2.5M4 10l3.2-.8L6.4 6M20 14l-3.2.8.8 3.2M4 14l3.2.8-.8 3.2M20 10l-3.2-.8.8-3.2"/>',
    storm:'<path d="M5 15a4 4 0 0 1 .4-8 6 6 0 0 1 11.7 1A3.7 3.7 0 0 1 19 15M13 10l-4.5 6H14l-4 6"/>',
    fog:'<path d="M3 8h12m3 0h2M6 12h15M3 16h3m3 0h9"/>',
    prev:'<path d="m15 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',
    compare:'<path d="M12 2v20M9 5H4v14h5m6-14h5v14h-5"/>',
    expand:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>'
  };
  const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+glyph[k]+'</svg>';
  const degrees=360/7;
  // Pixel art drawn on the same grid as the little weather effects.
  function rabbit(){
    const sprite=[
      '     aa        aa     ',
      '     waa      aaw     ',
      '     wpaa    aapw     ',
      '     wppa    appw     ',
      '      apa    apa      ',
      '      aaaawwaaaa      ',
      '    waaaaaaaaaaaaw    ',
      '   waaaaaaaaaaaaaaw   ',
      '  naaaaaawwwwaaaaaan  ',
      '  naaawwwwwwwwwwaaan  ',
      ' nnawwwkkwwwwkkwwwann ',
      ' nnawwwkkwwwwkkwwwann ',
      ' nnawppwwwwwwwwppwann ',
      ' nnawwwwwkwwkwwwwwann ',
      '  nnaawwwwkkwwwwaann  ',
      '     aaawwwwwwaaa     ',
      '        aaaaaa        '
    ];
    const colors={w:'#fff1cc',a:'var(--p)',p:'#fa9678',k:'#19181e',n:'#939db9'};
    const paths={};
    sprite.forEach((row,y)=>[...row].forEach((v,x)=>{
      if(v===' ')return;
      const k=v==='k'&&y<=11?'eyes':v;
      paths[k]=(paths[k]||'')+'M'+(x+5)+' '+(y+4)+'h1v1h-1z';
    }));
    return '<svg class="dialBunny" aria-hidden="true" viewBox="0 0 32 23" shape-rendering="crispEdges">'+
      Object.entries(paths).map(([k,d])=>'<path class="pixel-'+k+'" fill="'+(colors[k]||colors.k)+'" d="'+d+'"/>').join('')+
      '<g class="pixelSky" fill="#adc9ff"><path d="M2 8h1v2H2zM6 1h1v3H6zM26 6h1v2h-1zM29 14h1v3h-1zM3 18h1v2H3z"/></g>'+
      '<path class="pixelSun" fill="#ffe890" d="M24 2h3v1h1v3h-1v1h-3V6h-1V3h1zM21 1h1v1h-1zM29 7h1v1h-1z"/>'+
      '<path class="pixelBolt" fill="#ffe890" d="M26 1h3l-2 3h2l-5 6 1-4h-2z"/>'+
      '<path class="pixelMist" fill="#abd2eb" d="M1 6h5v1H1zM3 8h6v1H3zM24 2h5v1h-5zM25 4h6v1h-6z"/></svg>';
  }
  function atmosphere(icons){
    const ticks=Array.from({length:84},(_,i)=>'<i style="transform:rotate('+i*degrees/12+'deg)"></i>').join('');
    const stops=WEATHER_MODES.map(([k,label],i)=>{
      const angle=i*degrees*Math.PI/180;
      return `<button data-wt="${k}" title="${label}" aria-label="${label}" style="left:${50+41*Math.sin(angle)}%;top:${50-41*Math.cos(angle)}%">${icon(k)}<span>${label}</span></button>`;
    }).join('');
    return `<div id="previewStage" class="skyStage">
      <div class="previewTools">
        <button id="seeScene" aria-label="Efirda koʻrish" title="Efirda koʻrish">${icon('expand')}</button>
        <button id="compareScene" aria-label="Asl tasvir" title="Asl rasmni koʻrish uchun bosib turing">${icon('compare')}</button>
      </div>
      <div class="skyCaption">
        <div class="skyWeather" id="skyCondition"></div>
        <div class="skyName"><h2 id="previewName"></h2>
        <button data-step="-1" title="Oldingi sahna" aria-label="Oldingi sahna">${icon('prev')}</button>
        <button data-step="1" title="Keyingi sahna" aria-label="Keyingi sahna">${icon('next')}</button></div>
        ${Studio.slider('weatherPower','Ob-havo kuchi','weatherPower',0,100,'%')}
      </div>
      <div class="skyDial" role="group" aria-label="Ob-havo">
        <div class="dialFace" aria-hidden="true"><div class="dialScale">${ticks}</div><div class="dialNeedle"></div>
          <div class="dialHub">${rabbit()}</div>
        </div>
        ${stops}
      </div>
    </div>
    <div class="timeStrip" role="group" aria-label="Fon va kun vaqti">
      <h3>Fon va kun vaqti</h3>
      <div class="timeOptions">${SCENE_MODES.map(([k,label])=>`<button data-sc="${k}">${icons[k]}<span>${label}</span></button>`).join('')}</div>
    </div>`;
  }

  function syncAtmosphere(active){
    const dial=$('.skyDial');
    if(!dial)return;
    const chosen=WEATHER_MODES.findIndex(([key])=>key===S.weatherOverride);
    const index=Math.max(0,chosen),kind=activeWeatherKind();
    const previous=Number(dial.dataset.angle??index*degrees);
    const delta=(index*degrees-previous)%360;
    const angle=previous+(delta>180?delta-360:delta< -180?delta+360:delta);
    dial.style.setProperty('--angle',angle+'deg');
    dial.dataset.angle=String(angle);
    dial.dataset.sky=active?kind:'off';
    dial.classList.toggle('asleep',!active);
    const automatic=active&&S.weatherOverride==='auto';
    $('#skyCondition').innerHTML=automatic?icon(kind)+'<span>'+esc(WEATHER_LABELS[kind])+'</span>':'';
    for(const el of $$('[data-wt]',dial))el.setAttribute('aria-pressed',String(active&&el.dataset.wt===S.weatherOverride));
    for(const el of $$('.timeOptions button'))el.setAttribute('aria-pressed',String(el.dataset.sc===S.sceneMode));
    $('[data-opt=weatherPower]').hidden=!active||kind==='clear';
  }

  function bindAtmosphere(root){
    const dial=$('.skyDial',root),stops=$$('[data-wt]',dial);
    const times=$$('.timeOptions button',root);
    const changeWeather=button=>{
      if(S.sceneMode==='clouds'||S.sceneMode==='off'){
        S.sceneMode='live';
        store.set('sceneMode',S.sceneMode);
      }else if(S.weatherOverride===button.dataset.wt)return;
      S.weatherOverride=button.dataset.wt;
      store.set('weatherOverride',S.weatherOverride);
      applyTheme();
    };
    const changeTime=button=>{
      S.sceneMode=button.dataset.sc;
      store.set('sceneMode',S.sceneMode);
      applyTheme();
    };
    stops.forEach(b=>b.onclick=()=>changeWeather(b));
    times.forEach(b=>b.onclick=()=>changeTime(b));
    arrows(dial,stops,changeWeather);
    arrows($('.timeOptions',root),times,changeTime);
    const step=delta=>{
      const i=stops.findIndex(el=>el.dataset.wt===S.weatherOverride);
      changeWeather(stops[(i+delta+stops.length)%stops.length]);
    };
    dial.onmousedown=start=>{
      if(start.button!==0||start.target.closest('button'))return;
      const rect=dial.getBoundingClientRect(),r=rect.width/2;
      const x=rect.left+r,y=rect.top+r;
      const radius=Math.hypot(start.clientX-x,start.clientY-y);
      if(radius>r)return;
      start.preventDefault();
      let moved=false;
      const turn=e=>{
        const dx=e.clientX-x,dy=e.clientY-y;
        if(Math.hypot(dx,dy)<r*.22||!dial.isConnected)return;
        const n=stops.length;
        const index=(Math.round(Math.atan2(dx,-dy)*n/(2*Math.PI))+n)%n;
        changeWeather(stops[index]);
      };
      dial.classList.add('turning');
      if(radius>r*.52)turn(start);
      trackDrag(e=>{
        if(Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<3&&!moved)return;
        moved=true;
        turn(e);
      },e=>{
        dial.classList.remove('turning');
        if(!e||!dial.isConnected)return;
        if(!moved&&radius<=r*.52&&Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<3)step(1);
        else turn(e);
      });
    };
    let sum=0,last=0,hold=0;
    dial.addEventListener('wheel',e=>{
      if(e.ctrlKey||!e.deltaY)return;
      e.preventDefault();
      const now=performance.now();
      const trackpad=e.deltaMode===0&&Math.abs(e.deltaY)<80;
      if(now-last>160)sum=0;
      last=now;
      if(now<hold){if(trackpad)hold=now+105;return}
      sum+=e.deltaY*(e.deltaMode===0?1:36);
      if(Math.abs(sum)<30)return;
      step(Math.sign(sum));
      hold=now+(trackpad?155:90);sum=0;
    },{passive:false});
  }
  return {rabbit,atmosphere,bindAtmosphere,syncAtmosphere,bindMode,showMode};
})();

