import {modelsFor, galleryEntries, featuredReleases} from './prisms.js';
import './element-prism.js';
import {prismFeed, sourceLabels, sourceURL} from './feed.js';

const home = new URL('./', import.meta.url);
const radarFeedURL = 'https://202211357-coder.github.io/frontier-radar/data.json';
const routeHref = path => path === '/' ? home.pathname : home.pathname + '?view=' + path.slice(1);
const routeParts = () => (new URLSearchParams(location.search).get('view') || '').split('/').filter(Boolean);

const main=document.querySelector('#main');
const panel=document.querySelector('#panel');
const companies={
  google:{name:'Google DeepMind',product:'Gemini'},
  openai:{name:'OpenAI',product:'ChatGPT'},
  anthropic:{name:'Anthropic',product:'Claude'}
};
const paths={
  chevron:'<path d="m9 5 7 7-7 7"/>',left:'<path d="m15 5-7 7 7 7"/>',
  book:'<path d="M3 4.5c3.8-1 6.5-.35 9 1.5 2.5-1.85 5.2-2.5 9-1.5v14c-3.4-.9-6.3-.4-9 1.5-2.7-1.9-5.6-2.4-9-1.5zM12 6v14"/>',
  sparkle:'<path d="m12 3 1.8 5.5L19 10.3l-5.2 1.8L12 18l-1.8-5.9L5 10.3l5.2-1.8zM19.5 15l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z"/>',
  external:'<path d="M14 3h7v7M21 3 10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>'
};
const icon=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[n]+'</svg>';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const google='<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="gem-gradient" x2="1" y2="1"><stop stop-color="#6491f0"/><stop offset=".55" stop-color="#587cde"/><stop offset="1" stop-color="#ac6eb8"/></linearGradient></defs><path fill="url(#gem-gradient)" d="M16 0c2.2 9.2 6.8 13.8 16 16-9.2 2.2-13.8 6.8-16 16C13.8 22.8 9.2 18.2 0 16 9.2 13.8 13.8 9.2 16 0Z"/></svg>';
const claude='<svg viewBox="0 0 32 32" aria-hidden="true"><g stroke="#c47755" stroke-linecap="square"><path stroke-width="3" d="m15.2 2.1 1.4 27.6M2 15.8l27.8.7M5.6 5.8l20.8 20.6M5 26.2 26.5 5.4"/><path stroke-width="2.3" d="m10 3.4 11.9 25.2M3.5 10l24.9 11.7M3.5 21.2 28.8 10M10.9 28.9 21 3.3"/></g></svg>';
function avatar(k){return '<span class="avatar '+k+'" aria-hidden="true">'+(k==='google'?google:k==='openai'?'<img src="./openai.svg" alt="">':claude)+'</span>';}
const shortDate=s=>s.replaceAll('-','.');
const displayTime=s=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s));
const toArticle=e=>routeHref('/companies/'+e.company+'/news/'+encodeURIComponent(e.id));
const kindText=e=>e.kind==='release'?'모델 출시':e.kind==='retire'?'모델 퇴역':e.change==='end'?'기능 종료':'기능 추가';
const kindTag=e=>'<span class="kind '+(e.kind==='release'?'release':'update')+'">'+kindText(e)+'</span>';
const readPrefix='prism.read.v1.';
const sessionRead=new Set();
function isRead(id){try{return sessionRead.has(id)||localStorage.getItem(readPrefix+id)==='1';}catch{return sessionRead.has(id);}}
function markRead(id){sessionRead.add(id);try{localStorage.setItem(readPrefix+id,'1');}catch{}}
let events=[],status={},slide=0,filter='all',onlyUnread=false,limit=12,loaded=false,lastRoute='',panelType='';
let checked=null,feedsUnavailable=false;
function feedOverdue(timestamp=checked){return !!timestamp && Date.now()-Date.parse(timestamp)>15*60*60*1000;}
function setTitle(s){document.title=s+' · Prism';}
function isUnread(event){return !event.archive && !isRead(event.id);}
function unread(){return events.filter(isUnread);}
function updateBadge(){
  const n=unread().length,b=document.querySelector('.bell-count');
  b.hidden=!n;b.textContent=String(n>99?'99+':n);
  document.querySelector('#bell').setAttribute('aria-label',n?'읽지 않은 알림 '+n+'개':'알림 열기, 읽지 않은 소식 없음');
  const checks=Object.values(status),warn=feedsUnavailable||feedOverdue()||checks.some(s=>s.ok===false);
  const good=!warn&&checks.length===Object.keys(sourceLabels).length&&checks.every(s=>s.ok===true);
  const dot=document.querySelector('.status-dot');dot.className='status-dot '+(good?'good':warn?'warn':'');
}
function elementLabel(element) {
  return `<span class="element-fact" aria-label="${element.korean}, 원자번호 ${element.number}, 기호 ${element.symbol}"><b><sup>${element.number}</sup>${element.symbol}</b> ${element.korean}</span>`;
}

function modelImage(model, size, priority = false) {
  const small = size === 'thumbnail';
  const alt = small ? '' : model.name + ' · ' + model.shape;
  if (model.generated) {
    const accessible = small ? 'aria-hidden="true"' : `role="img" aria-label="${alt}"`;
    return `<gemini-element-prism class="model-artwork" data-number="${model.element.number}" data-size="${size}" ${accessible}></gemini-element-prism>`;
  }
  const suffix = small ? '-sm' : '';
  return `<img class="model-artwork" src="./prism-${model.key}${suffix}.webp" width="${small ? 144 : 512}" height="${small ? 144 : 512}" alt="${alt}" decoding="async" ${priority ? 'fetchpriority="high"' : 'loading="lazy"'}>`;
}

function smallArtwork(event) {
  if (event.kind === 'feature') return avatar(event.company);
  const [model] = modelsFor(event);
  if (!model) return avatar(event.company);
  return `<span class="prism-thumb ${event.company}">${modelImage(model, 'thumbnail')}</span>`;
}

function artworkStage(event, className) {
  const models = modelsFor(event);
  const paired = models.length > 1;
  const items = models.map(model => {
    const label = model.element && className !== 'company-art' ? elementLabel(model.element) : '';
    const content = [paired ? model.name : '', label].filter(Boolean).join(' · ');
    const caption = content ? `<figcaption>${content}</figcaption>` : '';
    return `<figure>${modelImage(model, 'full', className === 'hero-art')}${caption}</figure>`;
  }).join('');
  return `<div class="${className} prism-stage ${event.company}${paired ? ' paired' : ''}">${items || avatar(event.company)}</div>`;
}

function hero() {
  const all = featuredReleases(events);
  if (!all.length) return '';
  slide = (slide + all.length) % all.length;
  const event = all[slide];
  const company = companies[event.company];
  return `<section class="hero ${event.company}" aria-label="주요 모델 출시">
    <div class="hero-copy"><span class="spotlight">${icon('sparkle')}Release spotlight</span>
    <h1 class="${event.title.length > 19 ? 'long' : ''}">${escape(event.title)}</h1>
    <div class="meta">${kindTag(event)}<span>${company.name}</span><i class="sep"></i><time datetime="${event.date}">${shortDate(event.date)}</time></div>
    <p>${escape(event.summary)}</p><a class="primary" href="${toArticle(event)}">${icon('book')}출시 내용 보기</a></div>
    ${artworkStage(event, 'hero-art')}<div class="hero-gloss"></div>
    <div class="slide-controls"><button class="step" data-step="-1" aria-label="이전 하이라이트">${icon('left')}</button>
    <span class="slide-count" aria-live="polite"><b>${String(slide + 1).padStart(2, '0')}</b> / ${String(all.length).padStart(2, '0')}</span>
    <button class="step" data-step="1" aria-label="다음 하이라이트">${icon('chevron')}</button></div></section>`;
}

function companyCards() {
  return '<div class="company-grid">' + Object.entries(companies).map(([key, company]) => {
    const latest = events.find(event => event.company === key && event.kind === 'release');
    const model = modelsFor(latest)[0];
    const artwork = model ? `<span class="company-object">${modelImage(model, 'thumbnail')}</span>` : '';
    return `<a class="company-card ${key}" href="${routeHref('/companies/'+key)}">${artwork}
      <div class="company-heading">${avatar(key)}<div><strong>${company.name}</strong><small>${company.product}</small></div></div>
      <div class="company-latest"><span>최근 출시</span><b>${escape(latest?.title ?? '기록 준비 중')}</b>${icon('chevron')}</div></a>`;
  }).join('') + '</div>';
}

function modelGallery(items) {
  const entries = galleryEntries(items.filter(event => event.kind === 'release'));
  if (!entries.length) return '';
  const cards = entries.map(({model, event}) =>
    `<a class="model-tile ${event.company}" href="${toArticle(event)}" aria-label="${model.name} · ${escape(event.title)} 발표 열기">
      ${modelImage(model, 'thumbnail')}<strong>${model.name}</strong><small>${model.element ? elementLabel(model.element) : model.shape}</small></a>`
  ).join('');
  return section('모델별 프리즘', '', `<div class="model-gallery">${cards}</div>`);
}
function newsRow(e){
  return '<li class="row"><a class="news-link" href="'+toArticle(e)+'">'+smallArtwork(e)+'<div class="news-copy"><div class="row-title"><strong>'+escape(e.title)+'</strong>'+kindTag(e)+'</div><div class="row-meta">'+companies[e.company].name+'<i class="sep"></i><time datetime="'+e.date+'">'+shortDate(e.date)+'</time></div></div><span class="row-end">'+(isUnread(e)?'<i class="unread-dot" aria-label="읽지 않음"></i>':'')+icon('chevron')+'</span></a></li>';
}
function list(listItems,home=false){
  const filtered=listItems.filter(e=>(filter==='all'||e.kind===filter)&&(!onlyUnread||isUnread(e))), qty=home?5:limit;
  return '<div class="list-outer"><div class="list-tools"><div class="filters" role="group" aria-label="소식 유형">'+[['all','전체'],['release','모델 출시'],['retire','모델 퇴역'],['feature','기능 소식']].map(([k,n])=>'<button data-filter="'+k+'" class="'+(filter===k?'selected':'')+'" aria-pressed="'+(filter===k)+'">'+n+'</button>').join('')+'</div><button class="unread-toggle" data-unread aria-pressed="'+onlyUnread+'"><i class="switch" aria-hidden="true"></i>안 읽은 소식</button></div>'+(filtered.length?'<ul class="rows">'+filtered.slice(0,qty).map(newsRow).join('')+'</ul>':'<div class="empty">'+(onlyUnread?'읽지 않은 소식이 없습니다.':'이 유형의 소식이 없습니다.')+'</div>')+'</div>'+(!home&&filtered.length>qty?'<div class="list-footer"><button data-more>더 보기</button></div>':'');
}
function section(title,aside,inner){return '<section class="block"><div class="section-head"><div class="section-title"><h2>'+title+'</h2></div>'+aside+'</div>'+inner+'</section>';}
function homePage(){
  setTitle('프론티어 모델 관측소');
  return hero()+section('회사별 모델','',companyCards())+section('최근 업데이트','<a class="more" href="'+routeHref('/updates')+'">전체 보기'+icon('chevron')+'</a>',list(events,true));
}
function back(href,label){return '<a class="back" href="'+routeHref(href)+'">'+icon('left')+label+'</a>';}
function detail(e){
  setTitle(e.title);const c=companies[e.company],url=sourceURL(e.company,e.url);
  const sourceLink=url?'<a class="primary source-link" target="_blank" rel="noopener noreferrer" href="'+escape(url)+'">공식 발표 읽기'+icon('external')+'</a>':'';
  if(e.kind==='feature')return '<article class="article">'+back('/companies/'+e.company,c.name+' 모델')+'<header class="page-intro">'+kindTag(e)+'<h1 class="page-title">'+escape(e.title)+'</h1></header>'+sourceLink+'</article>';
  const metrics=e.benchmarks.map(m=>'<div class="bench"><strong>'+escape(m.name)+'</strong><div class="values"><b>'+escape(m.value)+'</b>'+(m.previous?'<small>이전 모델 '+escape(m.previous)+'</small>':'')+'</div><p>'+escape(m.context)+'</p></div>').join('');
  return '<article class="article">'+back('/companies/'+e.company,c.name+' 모델')+'<header class="article-header illustrated"><div class="article-copy"><div class="meta">'+kindTag(e)+'<a href="'+routeHref('/companies/'+e.company)+'">'+c.name+'</a><i class="sep"></i><time datetime="'+e.date+'">'+shortDate(e.date)+'</time></div><h1>'+escape(e.title)+'</h1><p class="lede">'+escape(e.summary)+'</p></div>'+artworkStage(e,'article-art')+'</header>'+(e.improvements.length?'<section class="details-card"><h2>달라진 점</h2><ul>'+e.improvements.map(t=>'<li>'+escape(t)+'</li>').join('')+'</ul></section>':'')+'<section class="details-card"><h2>벤치마크</h2>'+(metrics||'<p class="note">이 발표에서 정리한 비교 수치는 아직 없습니다.</p>')+'</section>'+sourceLink+'</article>';
}
function companyPage(key) {
  const company = companies[key];
  const items = events.filter(event => event.company === key);
  const latest = items.find(event => event.kind === 'release');
  setTitle(company.name + ' 모델');
  return back('/companies', '회사별 모델') +
    `<header class="company-intro ${key}">${avatar(key)}<div><span class="overview">${company.product}</span>
    <h1>${company.name}</h1><span class="overview">모델 출시 및 변경 기록 ${items.length}건</span></div>
    ${latest ? artworkStage(latest, 'company-art') : ''}</header>` +
    modelGallery(items) + section('출시 및 업데이트', '', list(items));
}
function render(){
  if(!loaded)return;
  const parts=routeParts(),route=parts[0]||'home';
  let html;
  if(route==='home')html=homePage();
  else if(route==='updates'&&parts.length===1){setTitle('전체 업데이트');html='<header class="page-intro"><h1 class="page-title">전체 업데이트</h1><p>공식 발표에서 확인한 출시와 변경 기록 '+events.length+'건</p></header>'+list(events);}
  else if(route==='companies'&&parts.length===1){setTitle('회사별 모델');html='<div class="collection-list"><header class="page-intro"><h1 class="page-title">회사별 모델</h1><p>회사를 선택하면 모델의 출시 기록과 벤치마크를 확인할 수 있습니다.</p></header>'+companyCards()+'</div>';}
  else if(route==='companies'&&Object.hasOwn(companies,parts[1])&&parts.length===2)html=companyPage(parts[1]);
  else if(route==='companies'&&parts.length===4&&parts[2]==='news'){
    const e=events.find(e=>e.company===parts[1]&&e.id===parts[3]);if(e){if(!isRead(e.id)){markRead(e.id);document.querySelector('#announce').textContent='읽음 처리했습니다.';}html=detail(e);}
  }
  if(!html){setTitle('페이지를 찾을 수 없습니다');html='<h1 class="page-title">소식을 찾을 수 없습니다</h1>'+back('/','홈으로 돌아가기');}
  main.innerHTML=html;
  document.querySelectorAll('[data-nav]').forEach(a=>{const active=a.dataset.nav===route;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  updateBadge();if(panel.open)panelContent();
}
function panelContent(){
  const title=document.querySelector('#panel-title'),body=document.querySelector('#panel-body');
  if(panelType==='notifications'){
    const rows=unread();title.textContent='알림'+(rows.length?' · '+rows.length:'');
    body.innerHTML=rows.length?rows.map(e=>'<a class="note-link" href="'+toArticle(e)+'">'+smallArtwork(e)+'<div><strong>'+escape(e.title)+'</strong><small>'+companies[e.company].name+' · '+shortDate(e.date)+'</small></div><i class="unread-dot"></i></a>').join(''):'<div class="empty">새로운 알림이 없습니다.</div>';
  }else{
    title.textContent='공식 소스 수집 상태';
    const latest=checked?'최근 실행 '+escape(displayTime(checked))+' (한국 시간)':'최근 실행 기록 없음';
    const notice=feedsUnavailable?'<p>최신 수집 결과를 불러오지 못했습니다.</p>':feedOverdue()?'<p>최근 15시간 동안 새 수집 기록이 없습니다.</p>':'';
    body.innerHTML='<div class="panel-pad"><p>GitHub Actions에서 공식 발표를 확인합니다. '+latest+'</p>'+notice+Object.entries(sourceLabels).map(([k,v])=>{
      const s=status[k],state=s?.ok===false?'다음 확인 때 재시도':s?.ok?'확인 완료':'확인 기록 없음';
      return '<div class="status-entry"><b>'+v+'</b><small>'+state+'</small></div>';
    }).join('')+'</div>';
  }
}
function openPanel(type){panelType=type;panelContent();panel.setAttribute('aria-labelledby','panel-title');panel.showModal();document.querySelector('#dismiss').focus();}
document.querySelector('#bell').onclick=()=>openPanel('notifications');
document.querySelector('#tracker-button').onclick=document.querySelector('#foot-status').onclick=()=>openPanel('status');
document.querySelector('#dismiss').onclick=()=>panel.close();
panel.addEventListener('click',e=>{if(e.target!==panel)return;const b=panel.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)panel.close();});
function onRoute(){if(panel.open)panel.close();if(lastRoute!==location.search){limit=12;filter='all';onlyUnread=false;}lastRoute=location.search;render();}
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href]');if(a&&a.origin===location.origin&&a.pathname===home.pathname&&a.target!=='_blank'&&!a.hash&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){e.preventDefault();history.pushState(null,'',a.pathname+a.search);onRoute();window.scrollTo(0,0);main.focus({preventScroll:true});return;}
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-step')){slide+=Number(b.dataset.step);render();main.querySelector('[data-step="'+b.dataset.step+'"]')?.focus({preventScroll:true});}
  if(b.hasAttribute('data-filter')){filter=b.dataset.filter;limit=12;render();main.querySelector('[data-filter="'+filter+'"]')?.focus({preventScroll:true});}
  if(b.hasAttribute('data-unread')){onlyUnread=!onlyUnread;render();main.querySelector('[data-unread]')?.focus({preventScroll:true});}
  if(b.hasAttribute('data-more')){limit+=12;render();}
  if(b.hasAttribute('data-retry'))load();
});
window.addEventListener('popstate',onRoute);
window.addEventListener('storage',e=>{if(e.key===null||e.key.startsWith(readPrefix))render();});
let loading=false,lastPayload='',archive;
async function getJSON(url){
  const response=await fetch(url,{credentials:'omit',redirect:'error'});
  if(!response.ok)throw Error('load');
  return response.json();
}
async function load(){
  if(loading)return;loading=true;
  try{
    const [stored,current]=await Promise.allSettled([
      archive??getJSON(new URL('archive.json',home)),
      getJSON(radarFeedURL)
    ]);
    if(stored.status==='rejected')throw stored.reason;
    archive=stored.value;
    let data;
    try{
      if(current.status==='rejected')throw current.reason;
      data=prismFeed(archive,current.value);
      feedsUnavailable=false;
    }catch{
      feedsUnavailable=true;
      if(loaded){lastPayload='';updateBadge();if(panel.open)panelContent();return;}
      data=prismFeed(archive,null);
    }
    const payload=JSON.stringify([data,feedsUnavailable,feedOverdue(data.checked)]);
    if(payload===lastPayload)return;
    events=data.events;status=data.status;checked=data.checked;loaded=true;lastPayload=payload;lastRoute=location.search;render();
  }catch{if(!loaded)main.innerHTML='<div class="empty">소식을 불러오지 못했습니다. <button class="text-btn" data-retry>다시 시도</button></div>';}
  finally{loading=false;}
}
load();setInterval(()=>{if(!document.hidden)load();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
