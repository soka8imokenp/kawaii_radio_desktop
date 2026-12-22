
'use strict';
const Collection = {
  paths:{
    back:'<path d="m15 5-7 7 7 7"/>',
    next:'<path d="m9 5 7 7-7 7"/>',
    plus:'<path d="M4 12h16M12 4v16"/>',
    cross:'<path d="m6 6 12 12M18 6 6 18"/>',
    heart:'<path d="M12 21 3 12C-2 6 6-1 12 6c6-7 14-0.1 9 6z"/>',
    song:'<path d="M8 18V6l12-3v12M8 10l12-3"/><ellipse cx="5" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/>',
    pin:'<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    edit:'<path d="M4 20l4-1L21 6l-3-3L5 16l-1 4zM15 6l3 3"/>',
    delete:'<path d="M3 6h18m-3 0-1 15H7L6 6m3 0V3h6v3m-5 4v7m4-7v7"/>',
    photo:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m4 17 5-5 3 3 4-4 5 5"/><circle cx="8" cy="9" r="1"/>',
    play:'<path fill="currentColor" d="M7 4v16l13-8z"/>',
    check:'<path d="m4 13 5 5 11-12"/>'
  },
  icon(k){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+this.paths[k]+'</svg>'},
  hideMenu(){
    $('#homeMenu').setAttribute('aria-expanded','false');
    const links=$('#homeLinks');
    if(!links.hidden){
      links.hidden=true;
      $('#app').inert=false;
      $('#homeMenu').focus({preventScroll:true});
    }
  },
  initMenu(){
    const button=$('#homeMenu'),links=$('#homeLinks');
    Fifth.initMenu(button,links);
    $('#btnKaraoke').setAttribute('aria-label','Karaoke');
    window.addEventListener('keydown',e=>{
      if(!$('#modalBackdrop').hidden){
        if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeModal()}
        if(e.key==='Tab'){
          const focus=$$('#modalBox button,#modalBox input,#modalBox [tabindex="0"]').filter(el=>!el.disabled&&el.getClientRects().length);
          if(!focus.length)return;
          const i=focus.indexOf(document.activeElement);
          if(i<0||(!e.shiftKey&&i===focus.length-1)||(e.shiftKey&&i===0)){
            e.preventDefault();(e.shiftKey?focus[focus.length-1]:focus[0]).focus();
          }
        }
        e.stopImmediatePropagation();return;
      }
      if((e.metaKey||e.ctrlKey)&&e.code==='KeyB'){
        e.preventDefault();S.libPage=null;switchView('library');return;
      }
      if(!links.hidden)Fifth.menuKeys(e,links);
    },true);
  },
  go(page){S.libPage=page;renderLibrary()},
  artists(saved=false){
    const pinned=ArtistPage.savedArtists();
    if(saved)return pinned;
    const ids=new Set(pinned.map(a=>a.id));
    return pinned.concat((topArtistsCache.length?topArtistsCache:artistsList).filter(a=>!ids.has(a.id)));
  },
  posters(box,artists){
    const pinned=new Set(ArtistPage.savedArtists().map(a=>a.id));
    box.innerHTML=artists.map((a,i)=>{
      const src=safeMediaUrl(a.thumb||a.picture||a.photo||a.image);
      const alt=safeMediaUrl(artistTracks(a)[0]?.coverArt);
      const art=src||alt;
      const n=artistTrackCounts.get(a.id)||0;
      return `<div class="poster">
        <button class="posterOpen" title="${esc(a.name)}" data-ar="${esc(a.id)}">
          <i class="portraitDisc"><em>${esc(Array.from(a.name)[0]||"♪")}</em>${art?`<img alt="" data-alt="${esc(alt)}" ${i>6?'loading="lazy"':''} src="${esc(art)}">`:''}</i>
          <span><b>${esc(a.name)}</b><small>${n} ta qoʻshiq</small></span>
        </button>
        <button class="pinArtist" aria-pressed="${pinned.has(a.id)}" title="Saqlash" aria-label="${esc(a.name)} · Saqlash">${this.icon('pin')}</button>
      </div>`;
    }).join('')||'<div class="empty-msg">Ijrochi topilmadi</div>';
    for(const el of $$('.poster img',box))el.onerror=()=>{
      if(el.dataset.alt&&el.src!==el.dataset.alt){el.src=el.dataset.alt;delete el.dataset.alt}
      else el.remove();
    };
    box.onclick=e=>{
      const item=e.target.closest('.poster');if(!item)return;
      const id=$('[data-ar]',item).dataset.ar;
      const pin=e.target.closest('.pinArtist');
      if(!pin){
        if(box.id==='artistLine')this.offset=box.scrollLeft;
        this.go('ar:'+id);return;
      }
      ArtistPage.togglePin(id);
      const selected=pin.getAttribute('aria-pressed')!=='true';
      pin.setAttribute('aria-pressed',String(selected));
      if(this.onlySaved&&!selected){
        if(!ArtistPage.savedArtists().length)this.onlySaved=false;
        renderLibrary();
      }
    };
  },
  offset:0,onlySaved:false,
  preload(){
    for(const ar of this.artists().slice(0,6)){
      const art=safeMediaUrl(ar.thumb||ar.picture);
      if(art)new Image().src=art;
    }
  },
  home(root){
    const logo=k=>this.icon(k);
    this.onlySaved=false;
    const list=this.artists(),mixes=S.playlists;
    root.innerHTML=`<div class="shelfHeading"><h2 class="pg-title">Kutubxona</h2>
      <button id="tileLiked">${logo('heart')}Sevimlilar <span>${S.liked.size}</span></button>
      <button id="tileAll">${logo('song')}Barcha qoʻshiqlar <span>${tracks.size}</span></button></div>
      <section class="artistShelf">
        <div class="shelfHeading"><h3>Ijrochilar</h3>
          <button id="libAllArtists"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>Barchasi</button>
        </div>
        <div id="artistLine"></div>
      </section>
      <section class="mixShelf">
        <div class="shelfHeading"><h3>Pleylistlar</h3>
          ${mixes.length?`<button class="newTape" id="libNewPl">${logo('plus')}Yangi pleylist</button>`:''}
        </div>
        ${mixes.length?`<div class="mixGrid">${mixes.map((pl,i)=>`<button class="mix" data-pl="${esc(pl.id)}" title="${esc(pl.name)}">
          ${this.tape(pl.name,this.cover(pl,i))}<span class="mixDetails"><b>${esc(pl.name)}</b><small>${(pl.tracks||pl.songs||[]).length} ta qoʻshiq</small></span>
          </button>`).join('')}</div>`:`<button class="firstMix" id="libNewPl">
          ${this.tape('Kawaii Radio',this.presets[0][0])}
          <span><b>Yangi pleylist</b><small>Nom va muqova tanlang, sevimli qoʻshiqlaringizni jamlang.</small></span>
          <i>${logo('plus')}</i></button>`}
      </section>`;
    const row=$('#artistLine',root);
    this.posters(row,list.slice(0,24));row.scrollLeft=this.offset;
    $('#libAllArtists').onclick=()=>{this.offset=row.scrollLeft;this.go('artists')};
    $('#tileLiked').onclick=()=>this.go('liked');
    $('#tileAll').onclick=()=>this.go('all');
    $('#libNewPl').onclick=()=>openCreatePlaylistModal();
    $$('[data-pl]',root).forEach(b=>b.onclick=()=>this.go('pl:'+b.dataset.pl));
  },
  directory(root){
    root.innerHTML=`<button class="collectionBack">${this.icon('back')}Kutubxona</button>
      <div class="shelfHeading"><h2 class="pg-title">Ijrochilar</h2>
      <button id="showPins" aria-pressed="${this.onlySaved}">${this.icon('pin')}Saqlangan</button>
      <label class="findArtist">${this.icon('search')}<input type="search" id="arSearchInp" value="${esc(S.allArtistsQ)}" placeholder="Ijrochi qidirish…" aria-label="Ijrochi qidirish"></label></div>
      <div id="arAllGrid"></div>`;
    const draw=()=>{
      const q=(S.allArtistsQ||'').trim().toLowerCase();
      const items=this.artists(this.onlySaved).filter(a=>[a.name,...(a.aliases||[])].some(v=>v.toLowerCase().includes(q)));
      this.posters($('#arAllGrid'),items);
    };
    $('.collectionBack',root).onclick=()=>this.go(null);
    $('#showPins').onclick=e=>{this.onlySaved=!this.onlySaved;e.currentTarget.setAttribute('aria-pressed',String(this.onlySaved));draw()};
    $('#arSearchInp').oninput=e=>{S.allArtistsQ=e.target.value;draw()};
    draw();
  },
  presets:[
    ['assets/scene-sunset.webp','Shom'],['assets/scene-jp-night.webp','Tungi koʻcha'],
    ['assets/scene-jp-train.webp','Poyezd'],['assets/scene-jp-torii.webp','Torii'],
    ['assets/scene-pixel-city.webp','Megapolis'],['assets/scene-jp-shrine.webp','Qor']
  ],
  cover(pl,i=0){
    const ids=pl.tracks||pl.songs||[];
    const custom=safeMediaUrl(plCovers.get(pl.id)||pl.cover,true);
    return custom||safeMediaUrl(tracks.get(ids[0])?.coverArt)||this.presets[i%this.presets.length][0];
  },
  tape(title,url){
    return `<span class="cassette" aria-hidden="true">
      <span class="tapeLabel"><img src="${esc(url)}" alt=""><strong>${esc(title)}</strong>
      <span class="reels"><i></i><em></em><i></i></span></span>
      <span class="tapeBase"><i></i><i></i></span>
    </span>`;
  }
};


Object.assign(Collection,{
  editMix(pl,trackId){
    const current=pl&&safeMediaUrl(plCovers.get(pl.id)||pl.cover,true);
    const fallback=pl?safeMediaUrl(tracks.get((pl.tracks||pl.songs||[])[0])?.coverArt):safeMediaUrl(tracks.get(trackId)?.coverArt);
    let selection=pl?current||'':this.presets[S.playlists.length%this.presets.length][0];
    const options=[...this.presets];
    if(current&&!options.some(item=>item[0]===current))options.unshift([current,'Joriy muqova']);
    const title=pl?'Pleylistni tahrirlash':'Yangi pleylist';
    openModal(`<div class="editor" role="dialog" aria-modal="true" aria-labelledby="editTitle">
      <div class="proof">${this.tape(pl?.name||title,selection||fallback||this.presets[0][0])}
        <button id="pickFile">${this.icon('photo')} Rasm tanlash</button>
        <input type="file" id="inpPlCover" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
      </div>
      <div class="editForm">
        <h2 id="editTitle">${title}</h2>
        <label for="mPlName">Pleylist nomi</label>
        <input id="mPlName" value="${esc(pl?.name||'')}" maxlength="50" placeholder="Masalan, Tokyo Nights" autocomplete="off">
        <div class="coverCap">Muqova<button id="clearArt">Avto</button></div>
        <div class="samples">${options.map(([src,label],i)=>`<button data-art="${i}" aria-label="${label}" title="${label}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>
        <p id="tapeHint" role="status"></p>
        <div class="editActions"><button id="mCancel">Bekor qilish</button><button id="mOk" class="btn-primary">${pl?'Saqlash':'Yaratish'}</button></div>
      </div></div>`);
    const box=$('#modalBox');box.classList.add('tapeModal');
    const editor=$('.editor'),cover=$('.tapeLabel img',editor),caption=$('.tapeLabel strong',editor);
    const name=$('#mPlName'),ok=$('#mOk'),hint=$('#tapeHint'),file=$('#inpPlCover');
    const sync=()=>{
      cover.src=selection||fallback||this.presets[0][0];
      $$('.samples button',editor).forEach(b=>b.setAttribute('aria-pressed',String(selection===options[b.dataset.art][0])));
      $('#clearArt').setAttribute('aria-pressed',String(!selection));
      hint.textContent=selection?'Muqova shu qurilmada saqlanadi.':'Birinchi qoʻshiq muqovasi ishlatiladi.';
    };
    sync();
    name.oninput=()=>caption.textContent=name.value.trim()||'Yangi pleylist';
    let revision=0;
    function select(url){revision++;selection=url;ok.disabled=false;sync()}
    $$('.samples button',editor).forEach(b=>b.onclick=()=>select(options[b.dataset.art][0]));
    $('#clearArt').onclick=()=>select('');
    $('#pickFile').onclick=()=>file.click();
    file.onchange=async()=>{
      const src=file.files?.[0];if(!src)return;
      file.value='';
      const token=++revision;
      ok.disabled=true;
      const tmp=URL.createObjectURL(src);
      try{
        const img=new Image();img.src=tmp;await img.decode();
        if(!editor.isConnected||revision!==token)return;
        const size=Math.min(img.naturalWidth,img.naturalHeight);
        const cv=document.createElement('canvas');
        cv.width=cv.height=Math.min(768,size);
        const ctx=cv.getContext('2d');
        ctx.fillStyle='#181922';ctx.fillRect(0,0,cv.width,cv.height);
        ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,cv.width,cv.height);
        select(cv.toDataURL('image/jpeg',.9));
      }catch{
        if(token===revision){hint.textContent='Rasm ochilmadi. Boshqa faylni tanlang.';ok.disabled=false}
      }finally{URL.revokeObjectURL(tmp)}
    };
    $('#mCancel').onclick=closeModal;
    name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)ok.click()};
    ok.onclick=async()=>{
      const clean=name.value.trim();
      if(!clean){name.focus();hint.textContent='Pleylist nomini kiriting.';return}
      if(pl&&!S.playlists.some(p=>p.id===pl.id)){closeModal();return}
      const id=pl?.id||'pl-'+Date.now().toString(36);
      const key='plCover:'+id;
      const changed=selection!==(current||'');
      if(changed){
        ok.disabled=true;
        editor.inert=true;
        box.dataset.saving='true';
        const saved=selection?await blobDB.set(key,selection):await blobDB.del(key);
        delete box.dataset.saving;
        if(!editor.isConnected)return;
        ok.disabled=false;editor.inert=false;
        if(!saved){hint.textContent='Muqova saqlanmadi. Qayta urinib koʻring.';return}
        if(selection)plCovers.set(id,selection);else plCovers.delete(id);
      }
      closeModal();
      if(pl&&changed)delete pl.cover;
      if(pl){renamePlaylist(id,clean);return}
      createPlaylist(clean,id);
      if(trackId){
        addTrackToPlaylist(id,trackId);
        if(S.view==='library'&&!S.libPage)renderLibrary();
      }else{
        S.libPage='pl:'+id;switchView('library');
      }
    };
    name.focus();if(pl)name.select();
  },
  playlist(root,pl,list,total){
    const logo=k=>this.icon(k);
    const cover=this.cover(pl,S.playlists.indexOf(pl));
    root.innerHTML=`<button class="collectionBack">${logo('back')}Kutubxona</button>
      <div class="tapeHero"><button id="plCoverDrop" aria-label="Muqovani oʻzgartirish">${this.tape(pl.name,cover)}</button>
      <div><small>PLEYLIST &nbsp; · &nbsp; ${list.length} ta qoʻshiq ${total?' · '+fmtDurLong(total):''}</small>
      <h2>${esc(pl.name)}</h2><div class="mixActions">
        ${list.length?`<button id="libPlayAll" class="btn-primary">${logo('play')}Tinglash</button>
         <button id="libShuffle" class="btn-ghost">Aralash</button>`:''}
        <button id="libRenPl" aria-label="Tahrirlash" title="Tahrirlash">${logo('edit')}</button>
        <button id="libDelPl" aria-label="Oʻchirish" title="Oʻchirish">${logo('delete')}</button>
      </div></div></div>
      <label class="trackFinder">${logo('search')}<input type="search" id="mixQuery" aria-label="Qoʻshiq qoʻshish" placeholder="Qoʻshiq yoki ijrochini qidiring…"></label>
      <div id="mixResults"></div>
      <div class="song-list" id="mixSongs">${list.map((t,i)=>songRowHtml(t,{num:i+1,removePlId:pl.id})).join('')}</div>`;
    $('.collectionBack',root).onclick=()=>this.go(null);
    $('#libRenPl').onclick=$('#plCoverDrop').onclick=()=>this.editMix(pl);
    $('#libDelPl').onclick=()=>openDeletePlaylistModal(pl);
    const query=$('#mixQuery'),results=$('#mixResults'),songs=$('#mixSongs');
    function draw(){
      const q=query.value.trim().toLowerCase();
      songs.hidden=!!q;
      if(!q&&list.length){results.replaceChildren();return}
      const found=[...tracks.values()].filter(t=>!(pl.tracks||pl.songs||[]).includes(t.id)&&(!q||(t.artist+' '+t.title).toLowerCase().includes(q))).slice(0,30);
      const first=cur?.track;
      if(!q&&first&&tracks.has(first.id)&&!found.includes(first)&&!(pl.tracks||pl.songs||[]).includes(first.id))found.unshift(first);
      results.innerHTML=`<h3>${q?'Qidiruv natijalari':'Qoʻshiq qoʻshish'}</h3>`+(found.map(t=>`<button data-pick="${esc(t.id)}">
        <img class="song-cov" src="${esc(safeMediaUrl(t.coverArt))}" alt="" loading="lazy">
        <span class="song-info"><b class="song-t">${esc(t.title)}</b><span class="song-a">${esc(t.artist)}</span></span>${logo('plus')}</button>`).join('')||'<div class="empty-msg">Qoʻshiq topilmadi</div>');
    }
    results.onclick=e=>{
      const b=e.target.closest('[data-pick]');if(!b)return;
      if(addTrackToPlaylist(pl.id,b.dataset.pick)){
        const savedQuery=query.value,top=root.scrollTop;
        renderLibrary();
        const input=$('#mixQuery');input.value=savedQuery;input.oninput();input.focus({preventScroll:true});root.scrollTop=top;
      }
    };
    query.oninput=draw;draw();
  }
});

