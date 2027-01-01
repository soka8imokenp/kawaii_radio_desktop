/* Desktop layout. Keep the original deck, audio element and WebGL context alive across views. */
const Studio = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const icons = {
    efir:'<circle cx="12" cy="12" r="3"/><path d="M6 6a9 9 0 0 0 0 12M18 6a9 9 0 0 1 0 12M3 3a13 13 0 0 0 0 18M21 3a13 13 0 0 1 0 18"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    library:'<path d="M3 4v16M8 4v16M13 5l6-1 3 15-6 1z"/>',
    profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    panel:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    prev:'<path d="m15 5-7 7 7 7"/>', next:'<path d="m9 5 7 7-7 7"/>',
    plus:'<path d="M5 12h14M12 5v14"/>', check:'<path d="m5 12 4 4 10-10"/>',
    heart:'<path d="M12 21 3 12C-2 6 6-1 12 6c6-7 14 0 9 6z"/>',
    play:'<path fill="currentColor" d="M7 4v16l13-8Z"/>',
    expand:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>'
  };
  const icon = id => '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[id]+'</svg>';
  const looks = [['cinema','Cinema'],['clean','Asl'],['ascii','ASCII'],['dots','LED'],['dream','Dream'],['dither','Dither'],['mono','Mono']];
  function enter(el) {
    if (!el || reduced.matches) return;
    el.animate([{transform:'translateY(5px)'},{transform:'none'}],{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  function portrait(a,large=false){
    const url=safeMediaUrl(a.thumb||a.picture||a.photo||a.image)||safeMediaUrl(artistTracks(a)[0]?.coverArt);
    const letter=Array.from(a.name||'K')[0];

    return `<div class="ar-pic${large?' lg':''}"><span>${esc(letter.toUpperCase())}</span>${url?'<img alt="" loading="lazy" src="'+esc(url)+'">':''}</div>`;
  }
  function init(){
    document.addEventListener('error',e=>{
      if(e.target.matches?.('.ar-pic img')) e.target.remove();
      if(e.target.matches?.('.song-cov,.pl-art img,.bestMatch img')&&!e.target.dataset.fallback){
        e.target.dataset.fallback='1';e.target.src='assets/scene-night.webp';
      }
    },true);
    icons.settings=$('.tb-nav-btn[data-view=settings] svg').innerHTML;
    const nav = (view,title) => `<button data-go="${view}" title="${title}" aria-label="${title}">${icon(view)}<span>${title}</span></button>`;
    $('#rail').innerHTML=`
      <div class="railTop"><span>MENYU</span><button id="shrink" title="Menyuni yigʻish" aria-label="Menyu">${icon('panel')}</button></div>
      ${nav('efir','Efir')}${nav('search','Qidiruv')}${nav('library','Kutubxona')}
      <button data-go="liked" title="Sevimlilar">${icon('heart')}<span>Sevimlilar</span></button>
      <div class="railTop"><span>PLEYLISTLAR</span><button id="newMix" aria-label="Yangi pleylist" title="Yangi pleylist">${icon('plus')}</button></div>
      <div id="railLists"></div>
      ${nav('profile','Profil')}${nav('settings','Sozlamalar')}`;
    document.body.classList.toggle('fold',!!store.get('fold',false));
    $('#shrink').onclick=()=>store.set('fold',document.body.classList.toggle('fold'));
    $('#newMix').onclick=()=>openCreatePlaylistModal();
    $$('[data-go]').forEach(b=>b.onclick=()=>{
      const page=b.dataset.go;
      if(page==='library'||page==='liked') S.libPage=page==='liked'?'liked':null;
      switchView(page==='liked'?'library':page);
    });
    $('#railLists').onclick=e=>{
      const item=e.target.closest('[data-mix]');
      if(item){ S.libPage='pl:'+item.dataset.mix; switchView('library'); }
    };
    window.addEventListener('keydown',e=>{
      if((e.metaKey||e.ctrlKey)&&e.key===','){e.preventDefault();switchView('settings')}
    });
    Collection.initMenu();
    $('#discToggle').title='Efir / Fokus';
    $('#btnLike').addEventListener('click',()=>{
      if (!reduced.matches && $('#btnLike').classList.contains('is-liked'))
        $('#btnLike svg').animate([{transform:'scale(.8)'},{transform:'scale(1.32)'},{transform:'scale(1)'}],340);
    });
    document.querySelectorAll('.tb-nav-btn').forEach(b=>b.setAttribute('aria-label',b.title));
    const side=$('#rail');
    side.addEventListener('keydown',e=>{if(e.key===' ')e.stopPropagation()});
    for(const key of ['library','search','settings']){
      const b=$('.tb-nav-btn[data-view='+key+']');
      const label=document.createElement('span');label.textContent=b.title.split(' (')[0];b.append(label);
    }
  }
  function playlists(){
    const area=$('#railLists'); if(!area)return;
    area.innerHTML=S.playlists.map(pl=>`<button data-mix="${esc(pl.id)}" title="${esc(pl.name)}">${collageHtml(pl.tracks||pl.songs||[],plCovers.get(pl.id)||pl.cover)}<span>${esc(pl.name)}</span></button>`).join('');
    if(!S.playlists.length){
      const button=document.createElement('button');
      button.className='createFirst';button.innerHTML=icon('plus')+'<span>Yangi pleylist</span>';
      button.onclick=()=>openCreatePlaylistModal();area.append(button);
    }
    highlight();
  }
  function highlight(){
    const pl=S.view==='library'&&!!S.libPage?.startsWith('pl:');
    const active=S.view==='library'&&S.libPage==='liked'?'liked':S.view;
    $$('[data-go]').forEach(b=>b.classList.toggle('selected',!pl&&b.dataset.go===active));
    $$('[data-mix]').forEach(b=>b.classList.toggle('selected',pl&&'pl:'+b.dataset.mix===S.libPage));
  }
  function refreshCatalog(){
    playlists();
    Collection.preload();
    if(S.view==='library'&&(!S.libPage||['liked','artists'].includes(S.libPage)))renderLibrary();
    if(S.view==='search')updateSearchResults();
  }
  function library(p){
    highlight();
    Fifth.dismissHeartSort?.();
    const el=$('#libraryRoot');
    if(S.view==='library' && el.dataset.page!==p&&!el.dataset.from)ArtistPage.remember('library',p);
    delete el.dataset.from;
    if(el.dataset.page!==(p||'')){el.scrollTop=0;enter(el)}
    el.dataset.page=p||'';
  }
  function navigate(view){
    Fifth.dismissHeartSort?.();
    document.body.classList.toggle('profile-view',view==='profile');
    const deck=$('.hud-deck'), live=view==='efir', target=live?$('.hud-left'):$('#dock');
    if(deck.parentElement!==target){
      const disc=$('.disc-wrap');
      const before=disc.getBoundingClientRect();
      target.append(deck);
      const after=disc.getBoundingClientRect();
      if(!reduced.matches&&before.width&&after.width){
        const x=before.left+before.width/2-after.left-after.width/2;
        const y=before.top+before.height/2-after.top-after.height/2;
        disc.animate([{transform:'translate('+x+'px,'+y+'px) scale('+Math.min(2,before.width/after.width)+')'},{transform:'none'}],{duration:400,easing:'cubic-bezier(.2,.85,.23,1)'});
      }
    }
    $('#discToggle').setAttribute('aria-label',live?'Fokus':'Efirga qaytish');
    highlight();
    if(view!=='settings')mountStage(null);
    enter($('#view-'+view));
  }
  function track(t){
    Fifth.syncPlayer(t);
    enter($('.track-row'));
    $$('.song-row[data-tid]').forEach(e=>e.classList.toggle('is-now',e.dataset.tid===t.id));
  }
  function result(box,query,matched){
    if(!query||!matched.length)return;
    const top=matched.find(t=>t.title.toLowerCase()===query)||matched[0];
    const el=document.createElement('button');el.className='bestMatch';
    const art=safeMediaUrl(top.coverArt);
    el.innerHTML=`${art?'<img src="'+esc(art)+'" alt="">':''}<span><small>ENG MOS NATIJA</small><strong>${esc(top.title)}</strong><span>${esc(top.artist)}</span></span><i>${icon('play')}</i>`;
    el.onclick=()=>playPick(top,matched,'Qidiruv');box.prepend(el);
  }
  function slider(id,label,key,min,max,unit){
    return `<label class="tuneLine" data-opt="${key}"><strong>${label}</strong><input type="range" aria-label="${label}" id="${id}" min="${min}" max="${max}" value="${Number(S[key])}" step="1"><span id="${key==='scrimDim'?'setDimVal':id+'Val'}">${Number(S[key])}${unit}</span></label>`;
  }
  function appearance(){
    return `<div class="looks">${looks.map(([id,name])=>`
      <button data-rs="${id}" class="${S.renderStyle===id?'is-on':''}"><canvas width="240" height="148"></canvas><span>${name}</span><i>${icon('check')}</i></button>`).join('')}</div>
      <div class="options">
      ${slider('lookStrength','Effekt kuchi','strength',0,100,'%')}
      ${slider('lookPitch','Piksel oʻlchami','pitch',3,12,' px')}
      ${slider('setDimRange','Fon qoraytirish','scrimDim',15,80,'%')}
      <div class="tuneLine palette"><strong>Ilova rangi</strong><div>${ACCENT_THEMES.map(a=>`<button title="${a.name}" aria-label="${a.name}" class="${a.id===S.accent?'is-on':''}" data-ac="${a.id}" style="--sw:${a.hex}">${icon('check')}</button>`).join('')}</div></div></div>`;
  }
  function mountStage(slot){
    const parent=slot||document.body;
    for(const id of ['sceneCanvas','clouds']){
      const canvas=$('#'+id);
      if(canvas.parentNode!==parent)parent.prepend(canvas);
    }
    window.KawaiiScene?.setSurface?.(slot,S.view==='efir'||!!slot);
  }
  function theme(){
    $('#clouds').hidden=S.sceneMode!=='clouds';
    const current=SCENE_THEMES.find(a=>a[0]===S.sceneTheme);
    const active=!['off','clouds'].includes(S.sceneMode);
    $('.looks')?.classList.toggle('inactive',!active);
    const title=active?(current?.[1]||'Oʻz sahnangiz'):S.sceneMode==='off'?'Sokin':'Bulutlar';
    const poster=current?.[3]||'assets/scene-night.webp';
    document.documentElement.style.setProperty('--poster','url("'+poster+'")');
    document.documentElement.style.setProperty('--btn-fg','#101014');
    $('#previewName')?.replaceChildren(title);
    const label=$('#previewLabel');
    if(label)label.textContent=active?(looks.find(v=>v[0]===S.renderStyle)?.[1]||'Asl')+'  ·  '+(WEATHER_LABELS[activeWeatherKind()]||''):'SAHNA';
    const slot=$('#previewStage');
    const compare=$('#compareScene');
    if(compare)compare.hidden=!active||S.renderStyle==='clean';
    for(const el of $$(".tuneLine input"))el.style.setProperty("--vol-pct",100*(el.value-el.min)/(el.max-el.min)+"%");
    if(slot)slot.style.setProperty('--shade',String(S.scrimDim/100));
    const dot=$('[data-opt=pitch]');
    if(dot)dot.hidden=!active||!['dots','ascii','dither'].includes(S.renderStyle);
    const amount=$('[data-opt=strength]');
    if(amount)amount.hidden=!active||S.renderStyle==='clean';
    for(const el of $$('[data-rs], [data-ac]'))el.setAttribute('aria-pressed',String(el.classList.contains('is-on')));
    window.KawaiiScene?.setWeather(activeWeatherKind(),S.weatherPower,S.weatherOverride==='auto'?liveWeather:null);
    const power=$('[data-opt=weatherPower]');
    if(power)Tuner.syncAtmosphere(active);
    window.KawaiiScene?.setOptics?.(S.strength,S.pitch,currentAccent().rgb);
  }
  function settings(root,html,weather){
    const tabs=[['look','Koʻrinish'],['scenes','Sahnalar'],['atmo','Atmosfera'],['system','Tizim']];
    const preview=S.settingsTab==='look';
    const scene=$('#sceneCanvas'),clouds=$('#clouds');
    if(root.contains(scene)){document.body.prepend(scene,clouds)}
    root.innerHTML=`<div class="pg-head"><h2 class="pg-title">Sozlamalar</h2><span class="weatherBadge" id="setWeatherBadge">${esc(weather)}</span></div>
      <nav class="studioTabs">${tabs.map(([id,txt])=>`<button data-stab="${id}" aria-pressed="${S.settingsTab===id}">${txt}</button>`).join('')}</nav>
      ${preview?`<div id="previewStage"><div class="sceneCaption"><small id="previewLabel"></small><h2 id="previewName"></h2></div>
       <div class="previewTools"><button id="compareScene" title="Asl rasmni koʻrish uchun bosib turing" aria-label="Asl tasvir"><svg viewBox="0 0 24 24"><path d="M12 2v20M9 5H4v14h5m6-14h5v14h-5"/><path d="M15 9h5m-5 3h5m-5 3h5"/></svg></button><button data-step="-1" aria-label="Oldingi sahna">${icon('prev')}</button><button data-step="1" aria-label="Keyingi sahna">${icon('next')}</button><button id="seeScene" title="Efirda koʻrish" aria-label="Efirda koʻrish">${icon('expand')}</button></div></div>`:''}
      <div class="set-main">${html}</div>
      ${S.settingsTab==='system'?`<div class="releaseActions"><span class="buildTag">Kawaii Radio · ${esc(VERSION)}</span>
        <label class="autoUpToggle"><input type="checkbox" id="autoUpdateToggle" checked><span>Avto-yangilanish</span></label>
        <span id="versionStatus" role="status"></span><button id="checkVersion" class="btn-ghost"></button></div>`:''}`;
    if(S.settingsTab==='system')RadioUpdates.render();
    if(S.settingsTab==='atmo')Tuner.bindAtmosphere(root);
    mountStage($('#previewStage'));theme();enter($('.set-main',root));
    $$('[data-step]',root).forEach(b=>b.onclick=()=>{
      const n=SCENE_THEMES.length, i=SCENE_THEMES.findIndex(a=>a[0]===S.sceneTheme);
      S.sceneTheme=SCENE_THEMES[(i+Number(b.dataset.step)+n)%n][0];store.set('sceneTheme',S.sceneTheme);
      if(['off','clouds'].includes(S.sceneMode)){S.sceneMode='live';store.set('sceneMode','live')}
      applyTheme();
    });
    const compare=$('#compareScene');
    if(compare){
      const show=raw=>{
        window.KawaiiScene?.setOptics?.(raw?0:S.strength,S.pitch,currentAccent().rgb);
        compare.classList.toggle('pressed',raw);
      };
      compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);show(true)};
      compare.onlostpointercapture=()=>show(false);
      compare.onkeydown=e=>{if(e.code==='Space'||e.code==='Enter')show(true)};
      compare.onkeyup=compare.onblur=()=>show(false);
    }
    $('#seeScene')?.addEventListener('click',()=>switchView('efir'));
    for(const key of ['strength','pitch','weatherPower']){
      const el=$('[data-opt='+key+'] input',root);if(!el)continue;
      el.oninput=()=>{S[key]=Number(el.value);store.set(key,S[key]);$('#'+el.id+'Val').textContent=el.value+(key==='pitch'?' px':'%');theme()};
    }
  }
  return {slider,portrait,init,navigate,settings,theme,appearance,track,playlists,refreshCatalog,library,result};
})();
