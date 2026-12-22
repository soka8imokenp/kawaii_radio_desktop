/* Artist artwork and navigation are driven by the catalog. */
const ArtistPage = (() => {
  const paths={
    play:'<path fill="currentColor" d="M7 4v16l13-8z"/>',
    shuffle:'<path d="M3 6h2c5 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3M15 8q2-2 3-2h3m-3-3 3 3-3 3"/>',
    next:'<path d="m9 6 6 6-6 6"/>',
    back:'<path d="m15 6-6 6 6 6"/>',
    find:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    pin:'<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z"/>',
    add:'<path d="M12 4v16M4 12h16"/>',
    tick:'<path d="m4 13 5 5L20 6"/>'
  };
  const ico=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[k]+'</svg>';
  let pins;
  const saved=()=>pins??=new Set(store.get('artistPins',[]));
  const togglePin=id=>{
    if(saved().has(id))saved().delete(id);else saved().add(id);
    store.set('artistPins',[...saved()]);
  };
  const savedArtists=()=>[...saved()].map(id=>artistsById.get(id)).filter(Boolean);
  let state=null,back=null;
  function remember(from,p){
    if(!p?.startsWith('ar:'))return;
    const area=$('#libraryRoot');
    if(!area.dataset.page?.startsWith('al:')&&area.dataset.page!==p)state=null;
    if(from!=='library')back={view:from};
    else if(!area.dataset.page?.startsWith('al:') && area.dataset.page!==p)
      back={view:'library',page:area.dataset.page||null,scroll:area.scrollTop};
  }
  function render(root, ar){
    const id=ar.id, name=ar.name, list=artistTracks(ar);
    if(state?.id!==id)state={id,section:list.length?'songs':'about',filter:'',sort:'popular',release:'all',vinyl:0,scroll:0};
    const ui=state;
    let releases=null,plays={},ranked=list;
    const photo=safeMediaUrl(ar.picture||ar.photo||ar.image||ar.thumb);
    const altArt=safeMediaUrl(list.find(t=>t.coverArt)?.coverArt);
    const art=photo||altArt;
    const year=String(ar.since||'').replace(/^(\d{4})$/, '$1-yildan');
    const desc=[ar.genre,ar.origin,year].filter(Boolean).map(esc).join('  ·  ');
    const bio=Array.isArray(ar.bio)?ar.bio.filter(Boolean):ar.bio?[ar.bio]:[];
    const known=Array.isArray(ar.known)?ar.known.filter(Boolean):[];
    const tabs=[['songs','Qoʻshiqlar'],['albums','Diskografiya'],['about','Ijrochi haqida']];
    const resizeName=name.length>32?'long':name.length>18?'mid':name.length>9?'medium':'';
    const stats=list.length?[list.length+' ta qoʻshiq',fmtDurLong(list.reduce((a,t)=>a+Number(t.duration||0),0))].join('  ·  '):'';
    root.innerHTML=`<div class="artistCover">
      <div class="inkWash" style="${cssBg(art)}"></div>
      ${art?`<img class="artistPhoto" alt="" src="${esc(art)}">`:''}
      <button class="artistBack" id="arBack">${ico('back')}<span>${back?.view==='search'?'Qidiruv':back?.view==='profile'?'Profil':back?.view==='efir'?'Efir':back?.view==='settings'?'Sozlamalar':back?.page==='artists'?'Ijrochilar':'Kutubxona'}</span></button>
      <div class="artistSignature">
        <div class="artistPlace">${desc}</div>
        <h1 class="${resizeName}">${esc(name)}</h1>
        <div class="artistStats">${esc(stats)}<span id="monthly"></span></div>
        <div class="artistBtns">
        ${list.length?`<button id="playArtist">${ico('play')}Tinglash</button><button id="mixArtist" title="Aralash ijro" aria-label="Aralash ijro">${ico('shuffle')}</button>`:''}
        <button id="artistPin"></button>
        </div>
      </div>
    </div>
    <div class="artistContent"><nav class="musicTabs">${tabs.map(([key,label])=>`<button data-act="${key}" ${key==='albums'&&!ar.deezer?'hidden':''}>${label}</button>`).join('')}</nav>
    <section class="artistBody"></section></div>`;
    const cover=$('.artistCover',root), body=$('.artistBody',root), pin=$('#artistPin',root);
    const alive=()=>cover.isConnected;
    const portrait=$('.artistPhoto',cover);
    if(portrait)portrait.onerror=()=>{if(altArt&&portrait.src!==altArt)portrait.src=altArt;else portrait.hidden=true};
    const labelPin=()=>{
      const on=saved().has(id);
      pin.setAttribute('aria-pressed',String(on));
      pin.innerHTML=ico(on?'tick':'pin')+(on?'Saqlangan':'Saqlash');
      pin.title=on?'Kutubxonadan olib tashlash':'Kutubxonaga saqlash';
    };
    labelPin();
    pin.onclick=()=>{togglePin(id);labelPin()};
    $('#arBack',root).onclick=()=>{
      const to=back||{view:'library'};back=null;state=null;S.libPage=to.page||null;
      switchView(to.view);if(to.view==='library')root.scrollTop=to.scroll||0;
    };
    const currentSongs=()=>ranked.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(ui.filter.toLowerCase().trim()));
    if(list.length){
      $('#playArtist',root).onclick=()=>playPick(ranked[0],ranked,name);
      $('#mixArtist',root).onclick=()=>{
        const mix=list.slice();
        for(let i=mix.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[mix[i],mix[j]]=[mix[j],mix[i]]}
        playPick(mix[0],mix,name);
      };
    }
    const openAlbum=rel=>{
      ui.scroll=root.scrollTop;
      S.libPage='al:'+id+':'+rel.id;renderLibrary();
    };
    function drawSide(){
      const panel=$('.artistRecord',body);
      if(!panel)return;
      const available=(releases||[]).filter(r=>r.cover||r.thumb).sort((a,b)=>Number(!!b.count)-Number(!!a.count));
      if(!available.length){
        panel.innerHTML=ar.tagline?'<p class="artistQuote">'+esc(ar.tagline)+'</p>':'';
        if(!ar.tagline&&releases)panel.hidden=true;
        return;
      }
      ui.vinyl=ui.vinyl%available.length;
      const rel=available[ui.vinyl], url=safeMediaUrl(rel.cover||rel.thumb);
      panel.innerHTML=`<div class="sleeveTop"><h3>Relizlar</h3>${available.length>1?`<button aria-label="Oldingi reliz">${ico('back')}</button><button aria-label="Keyingi reliz">${ico('next')}</button>`:''}</div>
        <button class="sleeve"><span class="sleeveArt"><i style="${cssBg(url)}"></i><img src="${esc(url)}" alt=""></span>
        <b>${esc(rel.title)}</b><small>${[rel.year,rel.type==='album'?'Albom':rel.type==='ep'?'EP':'Singl'].filter(Boolean).map(esc).join(' · ')}</small></button>`;
      $$('.sleeveTop button',panel).forEach((b,i)=>b.onclick=()=>{ui.vinyl=(ui.vinyl+(i?1:-1)+available.length)%available.length;drawSide();$('.sleeveTop button:nth-of-type('+(i+1)+')',panel)?.focus({preventScroll:true})});
      $('.sleeve',panel).onclick=()=>openAlbum(rel);
    }
    function drawSongs(){
      ranked=list.slice();
      if(ui.sort==='popular')ranked.sort((a,b)=>(plays[b.id]||0)-(plays[a.id]||0));
      if(ui.sort==='name')ranked.sort((a,b)=>a.title.localeCompare(b.title));
      if(ui.sort==='time')ranked.sort((a,b)=>a.duration-b.duration);
      const box=$('#artistSongs',body);if(!box)return;
      const songs=currentSongs();
      box.innerHTML=songs.map((t,i)=>songRowHtml(t,{num:i+1,plays:plays[t.id]||0})).join('')||'<div class="noSongs">Qoʻshiq topilmadi</div>';
      for(const image of $$('.song-cov',box))image.onerror=()=>{
        image.onerror=null;image.src=art||'assets/scene-night.webp';
      };
      bindSongRows(box,songs,name);
      $$('.song-row',box).forEach(row=>{
        row.tabIndex=0;row.onkeydown=e=>{if(e.key==='Enter'&&e.target===row)row.click()};
      });
    }
    function drawAlbums(){
      if(releases===null){body.innerHTML='<div class="noSongs">Yuklanmoqda…</div>';return}
      if(!releases.length){body.innerHTML='<div class="noSongs">Relizlar topilmadi</div>';return}
      const sets=[['all','Barchasi',releases],['lp','Albomlar',releases.filter(r=>r.type==='album')],['sp','Singllar va EP',releases.filter(r=>r.type==='single'||r.type==='ep')],['radio','Radioda',releases.filter(r=>r.count)]].filter(x=>x[2].length);
      const [key,,items]=sets.find(x=>x[0]===ui.release)||sets[0];
      body.innerHTML='<div class="discOptions">'+sets.map(([k,t])=>`<button aria-pressed="${k===key}" data-kind="${k}">${t}</button>`).join('')+'</div>'+renderReleaseCards(items,id);
      $$('[data-kind]',body).forEach(b=>b.onclick=()=>{ui.release=b.dataset.kind;drawAlbums()});
      $$('.rel-card',body).forEach((b,i)=>{b.tabIndex=0;b.setAttribute('role','button');b.onclick=()=>openAlbum(items[i]);b.onkeydown=e=>{if(e.key==='Enter')b.click()}});
    }
    function section(k){
      ui.section=k;
      $$('[data-act]',root).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.act===k)));
      if(k==='songs'){
        body.innerHTML=`<div class="artistColumns"><div class="songColumn">
         <div class="artistTools"><label>${ico('find')}<input type="search" id="artistQuery" value="${esc(ui.filter)}" placeholder="Qoʻshiqni topish" aria-label="Qoʻshiqni topish"></label>
         <select aria-label="Saralash" id="artistSort"><option value="popular">Mashhur</option><option value="name">A–Z</option><option value="time">Davomiyligi</option></select></div>
         <div id="artistSongs"></div></div><aside class="artistRecord"></aside></div>`;
        $('#artistQuery',body).oninput=e=>{ui.filter=e.target.value;drawSongs()};
        const sort=$('#artistSort',body);sort.value=ui.sort;
        sort.onchange=()=>{ui.sort=sort.value;drawSongs()};
        drawSongs();drawSide();
      }else if(k==='albums')drawAlbums();
      else{
        body.innerHTML=`<article class="artistBio"><div>${ar.tagline?`<h2>${esc(ar.tagline)}</h2>`:''}
        ${bio.map(x=>'<p>'+esc(x)+'</p>').join('')||(!ar.tagline?'<p>'+esc(desc||name)+'</p>':'')}
        ${ar.pictureSource?'<small>Rasm manbasi · '+esc(ar.pictureSource)+'</small>':''}</div>
        ${known.length?'<aside><h3>Mashhur qoʻshiqlar</h3>'+known.map(k=>'<button>'+esc(k)+ico('find')+'</button>').join('')+'</aside>':''}</article>`;
        $$('aside button',body).forEach((b,i)=>b.onclick=()=>{
          const query=known[i];
          if(list.some(t=>t.title.toLowerCase().includes(query.toLowerCase()))){ui.filter=query;section('songs')}
          else{Fifth.clearFilters();S.searchQ=query;$('#searchRoot').replaceChildren();switchView('search')}
        });
      }
    }
    $$('[data-act]',root).forEach(b=>b.onclick=()=>{
      const pos=Math.min(root.scrollTop,$('.artistContent',root).offsetTop);
      section(b.dataset.act);root.scrollTop=pos;
    });
    section(ui.section);
    if(ui.scroll&&ui.section!=='albums'){root.scrollTop=ui.scroll;ui.scroll=0}
    getRadioMonthly(id,list.map(t=>t.id)).then(n=>{
      if(alive()&&n>0)$('#monthly',root).textContent='  ·  '+n.toLocaleString()+' oylik tinglovchi';
    });
    getRadioPlays().then(data=>{if(alive()){plays=data;drawSongs()}});
    getRadioDisco(ar.deezer).then(data=>{
      if(!alive())return;
      releases=(data?.releases||[]).map(r=>({...r,count:(r.tracks||[]).filter(t=>tracks.has(t.track)).length})).sort((a,b)=>(b.year||0)-(a.year||0));
      if(!releases.length){
        $('[data-act=albums]',root).hidden=true;
        if(ui.section==='albums')section(list.length?'songs':'about');
      }
      if(ui.section==='albums'){drawAlbums();if(ui.scroll){root.scrollTop=ui.scroll;ui.scroll=0}}
      else drawSide();
    });
  }
  return {render,savedArtists,remember,togglePin};
})();
