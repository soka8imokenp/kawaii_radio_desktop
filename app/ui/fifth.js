
'use strict';
const Fifth={
  icon(k){
    const shapes={
      filter:'<path d="M3 6h4m4 0h10M3 18h10m4 0h4M3 12h11m4 0h3"/><circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="15" cy="18" r="2"/>',
      profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 6 0 0 1 16 0v1"/>',
      phones:'<path d="M3 16v-4a9 9 0 0 1 18 0v4"/><rect x="3" y="13" width="5" height="8" rx="2"/><rect x="16" y="13" width="5" height="8" rx="2"/>',
      stack:'<path d="M3 6h18M3 12h11M3 18h7M17 15v7l5-3.5Z"/>',
      shuffle:'<path d="M3 6c9 0 8 12 16 12h2m-3-3 3 3-3 3M3 18q4 0 6-3m5-6q2-3 7-3l-3-3m3 3-3 3"/>',
      badge:'<path d="m4 5 5 4 3-6 3 6 5-4-2 12H6zM7 21h10"/>',
      star:'<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>'
    };
    return shapes[k]?`<svg viewBox="0 0 24 24" aria-hidden="true">${shapes[k]}</svg>`:Collection.icon(k);
  },
  initMenu(button,links){
    const buttons=[...links.children];
    document.body.append(links);
    links.innerHTML=`<section class="recordMenu" role="dialog" aria-modal="true" aria-label="Menyu">
      <div class="deckSide">
        <div class="nightView" aria-hidden="true">${Array.from({length:28},(_,i)=>`<i style="left:${(i*47)%100}%;animation-delay:-${i*1.17}s;animation-duration:${5+i%7}s"></i>`).join('')}</div>
        <div class="deckBrand">KAWAII RADIO</div>
        <div class="deckCaption"><img data-player-img alt="" hidden><div><strong data-player-title></strong><span data-player-artist></span></div><i class="signal" aria-hidden="true"><b></b><b></b><b></b><b></b></i></div>
      </div>
      <div class="menuContents"><header>Menyu<button aria-label="Yopish" class="vClose">${this.icon('cross')}</button></header>
        <div id="menuRows"><button id="menuLoved">${this.icon('heart')}Sevimlilar</button><button id="menuMe">${this.icon('profile')}Profil</button></div>
      </div></section>`;
    $('.deckBrand',links).prepend($('#btnHomeBrand .tb-logo').cloneNode(true));
    const rows=$('#menuRows');
    rows.prepend(buttons[0],buttons[1]);
    rows.append(buttons[2],buttons[3]);
    $('#menuLoved').onclick=()=>{S.libPage='liked';switchView('library')};
    $('#menuMe').onclick=()=>switchView('profile');
    button.setAttribute('aria-haspopup','dialog');
    button.onclick=()=>{
      this.syncPlayer(cur?.track);
      links.hidden=false;
      button.setAttribute('aria-expanded','true');
      $('#app').inert=true;
      buttons[0].focus({preventScroll:true});
    };
    links.addEventListener('click',e=>{
      if(e.target===links||e.target.closest('button'))Collection.hideMenu();
    });
  },
  menuKeys(e,links){
    if(e.metaKey||e.ctrlKey)return;
    e.stopImmediatePropagation();
    if(!e.repeat&&e.code==='KeyZ'){$('#btnZen').click();return}
    if(e.key==='Escape'){e.preventDefault();Collection.hideMenu();return}
    if(!['Tab','ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();
    const all=$$('button',links), i=all.indexOf(document.activeElement);
    const back=e.key==='ArrowUp'||(e.key==='Tab'&&e.shiftKey);
    all[(i+all.length+(back?-1:1))%all.length].focus();
  },
  syncPlayer(t){
    const src=safeMediaUrl(t?.coverArt);
    const now=$('#heartNow');if(now)now.hidden=!t;
    $$('[data-player-title]').forEach(el=>el.textContent=t?.title||'Kawaii Radio');
    $$('[data-player-artist]').forEach(el=>el.textContent=t?.artist||'Efir');
    $$('[data-player-img]').forEach(el=>{
      el.hidden=!src;
      el.onerror=()=>el.hidden=true;
      if(src&&el.getAttribute('src')!==src)el.src=src;
    });
  },
  defaults:{searchStation:'all',searchSort:'default',lengthFilter:'any',libraryFilter:'any'},
  groups:{
    searchStation:['Stansiya',{all:'Barchasi',jpop:'J-POP',ost:'OST',riot:'RIOT'}],
    lengthFilter:['Davomiyligi',{any:'Barchasi',short:'3 daqiqagacha',medium:'3–5 daq',long:'5 daqiqadan koʻp'}],
    libraryFilter:['Kutubxona',{any:'Barchasi',liked:'Sevimlilar',playlist:'Pleylistlarda',saved:'Saqlangan ijrochilar',played:'Tinglangan',unheard:'Tinglanmagan'}],
    searchSort:['Saralash',{default:'Standart',az:'A → Z',za:'Z → A',dur:'Qisqadan',longest:'Uzundan',popular:'Eng koʻp tinglangan'}]
  },
  clearFilters(){Object.assign(S,this.defaults);S.searchLimit=50},
  restricted(){return S.searchStation!=='all'||(S.libraryFilter||'any')!=='any'||(S.lengthFilter||'any')!=='any'},
  selectTracks(source){
    const q=S.searchQ.trim().toLowerCase();
    const {searchStation:station,libraryFilter:lib,lengthFilter:len,searchSort:sort}={...this.defaults,...source};
    const stats=['played','unheard'].includes(lib)||sort==='popular'?store.get('listeningStats',{}):{};
    const plays=t=>stats[t.id]?.plays||0;
    const ids=lib==='playlist'?new Set(S.playlists.flatMap(p=>p.tracks||p.songs||[])):
      lib==='saved'?new Set(ArtistPage.savedArtists().flatMap(a=>artistTracks(a).map(t=>t.id))):lib==='liked'?S.liked:null;
    const result=[...tracks.values()].filter(t=>{
      if(station!=='all'&&stationOf(t)!==station)return false;
      if(ids&&!ids.has(t.id))return false;
      if(lib==='unheard'&&plays(t)||lib==='played'&&!plays(t))return false;
      if(len!=='any'&&(!(t.duration>0)||(len==='short'&&t.duration>=180)||(len==='medium'&&(t.duration<180||t.duration>300))||(len==='long'&&t.duration<=300)))return false;
      return !q||[t.title,t.artist,t.category].some(v=>v?.toLowerCase().includes(q));
    });
    const compare={
      az:(a,b)=>a.title.localeCompare(b.title),za:(a,b)=>b.title.localeCompare(a.title),
      dur:(a,b)=>(a.duration||Infinity)-(b.duration||Infinity),longest:(a,b)=>(b.duration||0)-(a.duration||0),
      popular:(a,b)=>plays(b)-plays(a)
    }[sort];
    return compare?result.sort(compare):result;
  },
  showFilters(){
    const active=Object.keys(this.groups).filter(k=>S[k]&&S[k]!==this.defaults[k]);
    const count=$('#searchFilters b'),box=$('#appliedFilters');
    count.hidden=!active.length;count.textContent=active.length;
    $('#srchClear').hidden=!S.searchQ;
    $$('#searchRoot [data-st]').forEach(b=>b.classList.toggle('is-on',b.dataset.st===S.searchStation));
    box.innerHTML=active.filter(k=>k!=='searchStation').map(k=>`<button data-remove="${k}">${this.groups[k][1][S[k]]}${this.icon('cross')}</button>`).join('')+
      (active.length>1?'<button data-remove="all">Tozalash</button>':'');
    box.onclick=e=>{
      const k=e.target.closest('button')?.dataset.remove;
      if(!k)return;
      if(k==='all')this.clearFilters();else S[k]=this.defaults[k];
      S.searchLimit=50;updateSearchResults();
    };
  },

  filterPanel(){
    const draft={};
    const glyphs={
      searchStation:'<circle cx="12" cy="12" r="2"/><path d="M8 7a7 7 0 0 0 0 10m8-10a7 7 0 0 1 0 10M5 4a11 11 0 0 0 0 16M19 4a11 11 0 0 1 0 16"/>',
      lengthFilter:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      libraryFilter:'<path d="M4 4v16M9 4v16m5-15 6 14"/>',
      searchSort:'<path d="M4 6h16M4 12h11M4 18h6"/>'
    };
    const keys=Object.keys(this.groups);
    for(const k of keys)draft[k]=S[k]||this.defaults[k];
    let current=keys.find(k=>draft[k]!==this.defaults[k])||keys[0];
    openModal(`<section class="filterDialog" role="dialog" aria-modal="true" aria-labelledby="filterTitle">
      <header><h2 id="filterTitle">Filtrlar</h2><button class="vClose" aria-label="Yopish">${this.icon('cross')}</button></header>
      <div class="filterBody"><div class="filterIndex">${keys.map(k=>`<button data-section="${k}" aria-controls="filterChoices"><svg viewBox="0 0 24 24" aria-hidden="true">${glyphs[k]}</svg><span>${this.groups[k][0]}<small></small></span></button>`).join('')}</div>
      <div id="filterChoices" role="group"></div></div>
      <footer><button id="undoFilters">Tozalash</button><button id="applyFilters" aria-live="polite"></button></footer></section>`);
    const panel=$('#modalBox'), area=$('#filterChoices'),reset=$('#undoFilters'),apply=$('#applyFilters');
    panel.classList.add('filterModal');
    const update=()=>{
      for(const b of $$('[data-section]',panel)){
        const key=b.dataset.section;
        b.setAttribute('aria-expanded',key===current);
        $('small',b).textContent=this.groups[key][1][draft[key]];
      }
      $$('[data-choice]',area).forEach(b=>b.setAttribute('aria-pressed',b.dataset.choice===draft[current]));
      reset.disabled=keys.every(k=>draft[k]===this.defaults[k]);
      apply.textContent=`Koʻrsatish · ${this.selectTracks(draft).length} ta`;
    };
    const render=k=>{
      current=k;
      const [name,items]=this.groups[k];
      area.setAttribute('aria-label',name);
      area.innerHTML=Object.entries(items).map(([v,label])=>{
        const count=k==='searchSort'?'':`<small>${this.selectTracks({...draft,[k]:v,searchSort:'default'}).length}</small>`;
        return `<button data-choice="${v}">${this.icon('check')}<span>${label}</span>${count}</button>`;
      }).join('');
      update();
    };
    $('.vClose',panel).onclick=closeModal;
    for(const b of $$('[data-section]',panel))b.onclick=()=>render(b.dataset.section);
    area.onclick=e=>{
      const option=e.target.closest('button[data-choice]');
      if(option){draft[current]=option.dataset.choice;update()}
    };
    reset.onclick=()=>{Object.assign(draft,this.defaults);render(current)};
    apply.onclick=()=>{Object.assign(S,draft);S.searchLimit=50;closeModal();updateSearchResults()};
    render(current);
    $('[aria-expanded=true]',panel).focus({preventScroll:true});
  }


};


Object.assign(Fifth,{
  heartSleeve(){
    return `<svg viewBox="0 0 32 32" aria-hidden="true" shape-rendering="crispEdges">
      <path fill="#a33149" d="M6 11h2V9h6v2h4V9h6v2h2v8h-2v2h-2v2h-2v2h-2v2h-4v-2h-2v-2h-2v-2H8v-2H6z"/>
      <path fill="#ffedda" d="M6 9h2V7h6v2h4V7h6v2h2v8h-2v2h-2v2h-2v2h-2v2h-4v-2h-2v-2h-2v-2H8v-2H6z"/>
      <path fill="#ffc4ac" d="M24 11h2v6h-2v2h-2v2h-2v2h-2v2h-4v-2h-2v-2h6v-2h2v-2h2v-2h2Z"/>
      <path fill="white" d="M8 11h2V9h3v2h-2v3H8zM25 3h1v2h2v1h-2v2h-1V6h-2V5h2zM4 19h1v2h2v1H5v2H4v-2H2v-1h2zM24 24h2v2h-2zM4 5h1v1H4z"/>
    </svg>`;
  },
  heartSortLabels:{recent:'Yangi qoʻshilganlar',az:'A → Z',dur:'Qisqadan'},
  heartToolbar(previous,order){
    return `<div class="loveTools">
      <div class="heartFindBar" role="search">
        <label for="heartQuery">${this.icon('search')}</label>
        <input type="text" id="heartQuery" placeholder="Sevimlilardan qidirish…" aria-label="Sevimlilardan qidirish" value="${esc(previous)}" autocomplete="off">
        <span id="heartMatch" aria-live="polite"></span>
        <button id="heartClear" aria-label="Tozalash" hidden>${this.icon('cross')}</button>
      </div>
      <div class="heartSort">
        <button id="heartOrder" value="${esc(order)}" aria-haspopup="menu" aria-controls="heartOptions" aria-expanded="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h10M3 12h7M3 18h4M18 5v14m-4-4 4 4 4-4"/></svg>
          <span>${this.heartSortLabels[order]}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div id="heartOptions" role="menu" aria-label="Saralash" hidden>
          ${Object.entries(this.heartSortLabels).map(([value,label])=>`<button value="${value}" role="menuitemradio" aria-checked="${order===value}" tabindex="-1">${label}${this.icon('check')}</button>`).join('')}
        </div>
      </div>
    </div>`;
  },
  bindHeartTools(draw){
    const inp=$('#heartQuery'), sel=$('#heartOrder'), menu=$('#heartOptions');
    const options=$$('button',menu);
    const close=(restore=false)=>{
      if(menu.hidden)return;
      sel.setAttribute('aria-expanded','false');
      menu.hidden=true;
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',onKey,true);
      window.removeEventListener('blur',outside);
      this.dismissHeartSort=null;
      if(restore)sel.focus({preventScroll:true});
    };
    const outside=e=>{if(e.type==='blur'||!sel.parentElement.contains(e.target))close()};
    const onKey=e=>{
      if(e.key==='Tab'){close(true);return}
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close(true);return}
      if(e.metaKey||e.ctrlKey){close();return}
      e.stopImmediatePropagation();
      const i=options.indexOf(document.activeElement);
      const idx={ArrowUp:(i+options.length-1)%options.length,ArrowDown:(i+1)%options.length,Home:0,End:options.length-1}[e.key];
      if(idx!=null){e.preventDefault();options[idx].focus({preventScroll:true})}
    };
    const open=()=>{
      if(!menu.hidden)return;
      this.dismissHeartSort=close;
      menu.hidden=false;
      sel.setAttribute('aria-expanded','true');
      const room=$('#libraryRoot').getBoundingClientRect().bottom-sel.getBoundingClientRect().bottom;
      menu.classList.toggle('above',room<menu.offsetHeight+12);
      $('[aria-checked=true]',menu).focus({preventScroll:true});
      document.addEventListener('pointerdown',outside,true);
      document.addEventListener('keydown',onKey,true);
      window.addEventListener('blur',outside);
    };
    sel.onclick=()=>menu.hidden?open():close(true);
    sel.onkeydown=e=>{
      if(['ArrowUp','ArrowDown',' '].includes(e.key)){
        e.preventDefault();e.stopPropagation();open();
      }
    };
    for(const b of options)b.onclick=()=>{
      sel.value=b.value;
      $('span',sel).textContent=this.heartSortLabels[b.value];
      for(const el of options)el.setAttribute('aria-checked',el===b);
      close(true);
      draw();
    };
    $('#heartClear').onclick=()=>{inp.value='';draw();inp.focus({preventScroll:true})};
    inp.oninput=draw;
    inp.onkeydown=e=>{
      if(e.key==='Escape'&&inp.value&&!e.isComposing){e.preventDefault();e.stopPropagation();$('#heartClear').click()}
    };
  },
  liked(root){
    const previous=$('#heartQuery',root)?.value||'',order=$('#heartOrder',root)?.value||'recent';
    const times=store.get('likesAt',{});
    const list=[...S.liked].reverse().map(id=>tracks.get(id)).filter(Boolean).sort((a,b)=>(times[b.id]||0)-(times[a.id]||0));
    const images=[...new Set(list.map(t=>safeMediaUrl(t.coverArt)).filter(Boolean))].slice(0,2);
    const length=fmtDurLong(list.reduce((s,t)=>s+(Number(t.duration)||0),0));
    root.innerHTML=`<button class="collectionBack">${this.icon('back')}Kutubxona</button>
      <div class="loveHeader">
        <div class="sleeves" aria-hidden="true">${images.map(src=>`<img src="${esc(src)}" alt="">`).join('')}<i>${this.heartSleeve()}</i></div>
        <div class="loveInfo"><h2>Sevimlilar</h2>
          <p>${list.length?`${list.length} ta qoʻshiq &nbsp;·&nbsp; ${length}`:'Yoqtirgan qoʻshiqlaringiz shu yerda saqlanadi.'}</p>
          ${list.length?`<button id="heartPlay">${this.icon('play')}Tinglash</button><button id="heartShuffle" title="Aralashtirish" aria-label="Aralashtirish">${this.icon('shuffle')}</button>`:`<button id="heartFind">${this.icon('search')}Qidiruv</button>`}
        </div>
      </div>
      ${list.length?`${this.heartToolbar(previous,order)}
      <div class="song-list" id="loveSongs"></div>`:`<button class="playerPreview" id="heartNow" ${cur?.track?'':'hidden'}><img data-player-img hidden alt=""><span><b data-player-title></b><small data-player-artist></small></span>${this.icon('heart')}Sevimlilarga qoʻshish</button>`}`;
    $('.collectionBack',root).onclick=()=>Collection.go(null);
    if(!list.length){
      this.syncPlayer(cur?.track);
      $('#heartFind').onclick=()=>switchView('search');
      $('#heartNow').onclick=()=>{if(cur?.track&&!S.liked.has(cur.track.id))toggleLike(cur.track.id)};
      return;
    }
    const inp=$('#heartQuery'),sel=$('#heartOrder'),box=$('#loveSongs');
    sel.value=order;
    const draw=()=>{
      const q=inp.value.trim().toLowerCase();
      const visible=list.filter(t=>[t.title,t.artist].some(v=>v?.toLowerCase().includes(q)));
      $('#heartClear').hidden=!inp.value;
      $('#heartMatch').textContent=q?visible.length+' ta':'';
      if(sel.value==='az')visible.sort((a,b)=>a.title.localeCompare(b.title));
      if(sel.value==='dur')visible.sort((a,b)=>a.duration-b.duration);
      box.innerHTML=visible.map((t,i)=>songRowHtml(t,{num:i+1})).join('')||'<div class="empty-msg">Hech narsa topilmadi</div>';
      bindSongRows(box,visible,'Sevimlilar');
      $('#heartPlay').disabled=!visible.length;
      $('#heartShuffle').disabled=visible.length<2;
      $('#heartPlay').onclick=()=>playPick(visible[0],visible,'Sevimlilar');
      $('#heartShuffle').onclick=()=>{
        const queue=visible.slice();
        for(let i=queue.length-1;i>0;i--){
          const j=Math.floor(Math.random()*(i+1));
          [queue[j],queue[i]]=[queue[i],queue[j]];
        }
        playPick(queue[0],queue,'Sevimlilar');
      };
    };
    this.bindHeartTools(draw);
    draw();
  },
  stationMix(counts,total){
    if(!total)return `<button id="profNowCard" class="playerPreview"><img data-player-img hidden alt=""><span><b data-player-title></b><small data-player-artist></small></span>Efir ${this.icon('next')}</button>`;
    const parts=[['jpop','J-POP','var(--p)'],['ost','OST','#a79af5'],['riot','RIOT','#74d8ca']];
    let sum=0;
    const stops=parts.map(([key,,color])=>{
      const start=sum;
      sum+=counts[key]/total*100;
      return `${color} ${start}% ${sum}%`;
    });
    return `<div class="profileMix"><i style="background:conic-gradient(${stops.join(',')})"><span class="recordFace"></span></i>
      <div>${parts.map(([key,label,color])=>`<div class="mixLegend"><i style="background:${color}"></i>${label}<span>${counts[key]}×</span><b>${Math.round(counts[key]/total*100)}%</b></div>`).join('')}</div></div>`;
  },
  profile(root){
    $$('.pr-kpi',root).forEach((el,i)=>el.insertAdjacentHTML('afterbegin',this.icon(['phones','song','heart','stack'][i])));
    $$('.pr-big-val',root).forEach(el=>el.insertAdjacentHTML('afterbegin',this.icon(el.classList.contains('is-white')?'badge':'star')));
    const tag=$('.pr-rank-tag',root);
    if(tag&&tag.textContent===tag.previousElementSibling.textContent)tag.remove();
    this.syncPlayer(cur?.track);
  }
});

