import {modelsFor, galleryEntries, featuredReleases} from './prisms.js';
import './element-prism.js';
import {prismFeed, sourceLabels, sourceURL, validArchive, readJSON} from './feed.js?v=20261227';

const home = new URL('./', import.meta.url);
const localPreview = ['localhost', '127.0.0.1', '[::1]'].includes(home.hostname);
const radarFeedURL = localPreview ? new URL('../data.json', home) : 'https://202211357-coder.github.io/frontier-radar/data.json';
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
const displayTime=s=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s));
const toArticle=e=>routeHref('/companies/'+e.company+'/news/'+encodeURIComponent(e.id));
const kindText=e=>e.kind==='release'?'모델 출시':e.kind==='retire'?'모델 퇴역':e.change==='end'?'기능 종료':'기능 추가';
const kindTag=e=>'<span class="kind '+(e.kind==='release'?'release':'update')+'">'+kindText(e)+'</span>';
const readPrefix='prism.read.v1.';
const sessionRead=new Set();
function isRead(id){try{return sessionRead.has(id)||localStorage.getItem(readPrefix+id)==='1';}catch{return sessionRead.has(id);}}
function markRead(id){sessionRead.add(id);try{localStorage.setItem(readPrefix+id,'1');}catch{}}
let events=[],status={},slide=0,loaded=false,lastRoute='',panelType='';
let articlesById = new Map();
let companyFilter = 'all', kindFilter = 'all', query = '', onlyUnread = false;
const limits = {models: 5, features: 5};
let checked=null,feedsUnavailable=false,archiveUnavailable=false;
const retryButton='<button class="text-btn" data-retry>다시 시도</button>';
const archiveNote='아카이브를 불러오지 못해 최신 피드만 표시합니다.';
function feedNotice(){
  if (feedsUnavailable) return checked ? '마지막으로 불러온 소식을 표시합니다.' : '저장된 아카이브를 표시합니다.';
  return archiveUnavailable ? archiveNote : '';
}
function feedOverdue(timestamp=checked){return !!timestamp && Date.now()-Date.parse(timestamp)>15*60*60*1000;}
function setTitle(s){document.title=s+' · Prism';}
function isUnread(event){return !event.archive && !isRead(event.id);}
function unread(){return events.filter(isUnread);}
function collectionState() {
  const checks = Object.values(status);
  if (feedsUnavailable) return ['피드 연결 실패', 'warn'];
  if (!loaded) return ['확인 중', ''];
  if (archiveUnavailable) return ['아카이브 연결 실패', 'warn'];
  if (checks.some(source => !source.ok)) return ['일부 출처 실패', 'warn'];
  if (feedOverdue()) return ['수집 지연', 'warn'];
  if (checks.length !== Object.keys(sourceLabels(status)).length) return ['수집 기록 미완료', 'warn'];
  return ['수집 정상', 'good'];
}
function updateBadge(){
  const n=unread().length,b=document.querySelector('.bell-count');
  b.hidden=!n;b.textContent=String(n>99?'99+':n);
  document.querySelector('#bell').setAttribute('aria-label',n?'읽지 않은 알림 '+n+'개':'알림 열기, 읽지 않은 소식 없음');
  const [label, tone] = collectionState();
  document.querySelector('#tracker-button .status-dot').className = 'status-dot ' + tone;
  document.querySelector('#tracker-button span').textContent = label;
  const strip = main.querySelector('.collection-summary');
  if (strip) {
    strip.dataset.tone = tone;
    strip.querySelector('strong').textContent = label;
    strip.querySelector('[data-checked]').textContent = checked ? '마지막 수집 ' + displayTime(checked) + ' KST' : '수집 시각 미확인';
    strip.querySelector('[data-feed-note]').textContent = feedNotice();
  }
}

// The HTML templates carry record IDs. Collected copy reaches the DOM only as text.
function eventText(event, field = 'title') {
  return '<span data-event-text="' + field + '" data-event-id="' + escape(event.id) + '"></span>';
}
function fillEventText(root) {
  for (const node of root.querySelectorAll('[data-event-text]')) {
    node.textContent = articlesById.get(node.dataset.eventId)?.[node.dataset.eventText] ?? '';
  }
}
function officialLink(event) {
  const url = sourceURL(event.company, event.url);
  if (!url) return '';
  return `<a class="official-link" target="_blank" rel="noopener noreferrer" href="${escape(url)}">
    <span>공식 출처 <b>${new URL(url).hostname}</b></span>${icon('external')}</a>`;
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
    <div class="hero-copy"><div class="meta">${kindTag(event)}<span>${company.name}</span><i class="sep"></i><time datetime="${event.date}">${shortDate(event.date)}</time></div>
    <h2 class="hero-title">${eventText(event)}</h2>
    <p>${eventText(event, 'summary')}</p><div class="hero-links"><a class="primary" href="${toArticle(event)}">출시 상세${icon('chevron')}</a>${officialLink(event)}</div></div>
    ${artworkStage(event, 'hero-art')}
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
      <div class="company-latest"><span>최근 출시</span><b>${latest ? eventText(latest) : '기록 준비 중'}</b>${icon('chevron')}</div></a>`;
  }).join('') + '</div>';
}

function modelGallery(items) {
  const entries = galleryEntries(items.filter(event => event.kind === 'release'));
  if (!entries.length) return '';
  const cards = entries.map(({model, event}) =>
    `<a class="model-tile ${event.company}" href="${toArticle(event)}">
      ${modelImage(model, 'thumbnail')}<strong>${model.name}</strong><small>${model.element ? elementLabel(model.element) : model.shape}</small></a>`
  ).join('');
  return section('모델별 프리즘', '', `<div class="model-gallery">${cards}</div>`);
}
function newsRow(event) {
  const meta = `<span>${companies[event.company].name}</span><i class="sep"></i><time datetime="${event.date}">${shortDate(event.date)}</time>`;
  const unreadMark = isUnread(event) ? '<i class="unread-dot"><span class="sr">읽지 않음</span></i>' : '';
  if (event.kind === 'feature') {
    return `<li class="feature-row"><a href="${toArticle(event)}">
      <span class="feature-type ${event.change === 'end' ? 'ended' : ''}">${kindText(event)}</span>
      <strong>${eventText(event)}</strong>${unreadMark}<small>${meta}</small></a></li>`;
  }
  return `<li class="row model-row"><a class="news-link" href="${toArticle(event)}">${smallArtwork(event)}
    <div class="news-copy"><div class="row-title"><strong>${eventText(event)}</strong>${unreadMark}</div>
    <div class="row-meta">${kindTag(event)}${meta}</div></div>${icon('chevron')}</a>${officialLink(event)}</li>`;
}

const eventKinds = [['all', '전체'], ['release', '모델 출시'], ['retire', '모델 퇴역'], ['feature', '기능 소식']];
const featureKinds = [['feature', '추가·종료 전체'], ['add', '기능 추가'], ['end', '기능 종료']];
function mainKind() {
  return kindFilter === 'add' || kindFilter === 'end' ? 'feature' : kindFilter;
}
function options(entries, value) {
  return entries.map(([key, label]) => `<option value="${key}" ${key === value ? 'selected' : ''}>${label}</option>`).join('');
}
function feedItems() {
  const [route, key] = routeParts();
  return route === 'companies' && key ? events.filter(event => event.company === key) : events;
}
function filteredItems() {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return feedItems().filter(event => {
    if (companyFilter !== 'all' && event.company !== companyFilter) return false;
    if (onlyUnread && !isUnread(event)) return false;
    if (kindFilter !== 'all' && event.kind !== kindFilter &&
        !(event.kind === 'feature' && kindFilter === (event.change === 'end' ? 'end' : 'add'))) return false;
    const company = companies[event.company];
    const text = [event.title, event.summary, ...event.modelNames, company.name, company.product, kindText(event)].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}
function resultGroup(key, title, rows) {
  const more = rows.length > limits[key]
    ? `<button class="more-results" data-more="${key}">${title} 더 보기 ${icon('chevron')}</button>` : '';
  const months = new Map();
  for (const event of rows.slice(0, limits[key])) {
    const month = event.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(event);
  }
  const timeline = [...months].map(([month, entries]) => {
    const [year, number] = month.split('-');
    return `<div class="month-group"><h4><time datetime="${month}">${year}년 ${Number(number)}월</time></h4>
      <ul class="rows">${entries.map(newsRow).join('')}</ul></div>`;
  }).join('');
  return `<section class="result-group ${key}"><h3>${title}<span>${rows.length}건</span></h3>
    ${timeline}${more}</section>`;
}
function refreshResults() {
  const results = main.querySelector('#feed-results');
  if (!results) return;
  const items = filteredItems();
  const models = items.filter(event => event.kind !== 'feature');
  const features = items.filter(event => event.kind === 'feature');
  results.innerHTML = items.length
    ? (models.length ? resultGroup('models', '모델 출시·퇴역', models) : '') +
      (features.length ? resultGroup('features', '기능 소식', features) : '')
    : '<p class="empty">조건에 맞는 소식이 없습니다.</p>';
  fillEventText(results);
  const filtered = Boolean(query || companyFilter !== 'all' || kindFilter !== 'all' || onlyUnread);
  main.querySelector('#result-count').textContent = `${filtered ? '검색 결과' : '전체 발표'} ${items.length}건 · 모델 출시 ${models.filter(event => event.kind === 'release').length}건`;
  main.querySelector('[data-reset]').hidden = !filtered;
  main.querySelector('.feature-choice').hidden = mainKind() !== 'feature';
}
function list(showCompanies = true) {
  const companyOptions = [['all', '전체 회사'], ...Object.entries(companies).map(([key, company]) => [key, company.name])];
  const kinds = eventKinds.map(([key, label]) =>
    `<label><input class="sr" id="kind-${key}" type="radio" name="event-kind" value="${key}" ${key === mainKind() ? 'checked' : ''}><span>${label}</span></label>`).join('');
  return `<div class="feed-tools" role="search" aria-label="소식 검색과 필터">
    <div class="query-tools"><label class="search-field"><span class="sr">발표 검색</span><span class="input-wrap"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>
    <input id="news-query" type="search" autocomplete="off" placeholder="모델명 또는 키워드 검색" value="${escape(query)}"></span></label>
    ${showCompanies ? `<label><span class="sr">회사</span><select id="company-filter">${options(companyOptions, companyFilter)}</select></label>` : ''}
    </div><fieldset class="kind-choices"><legend class="sr">이벤트 유형</legend>${kinds}</fieldset>
    <label class="feature-choice" ${mainKind() !== 'feature' ? 'hidden' : ''}><span class="sr">기능 소식 유형</span><select id="feature-filter">${options(featureKinds, kindFilter)}</select></label></div>
    ${feedNotice() ? `<p class="feed-notice" role="status">${feedNotice()} ${retryButton}</p>` : ''}
    <div class="result-info"><span id="result-count" role="status"></span><button data-reset hidden>조건 초기화</button>
    <button class="unread-toggle" data-unread aria-pressed="${onlyUnread}"><i class="switch" aria-hidden="true"></i>안 읽은 소식</button></div>
    <div id="feed-results"></div>`;
}
function section(title,aside,inner){return '<section class="block"><div class="section-head"><div class="section-title"><h2>'+title+'</h2></div>'+aside+'</div>'+inner+'</section>';}
function homePage(){
  setTitle('프론티어 모델 관측소');
  return `<header class="dashboard-head"><h1>최신 모델 출시</h1>
    <button class="collection-summary" data-status aria-haspopup="dialog">
      <strong></strong><span data-checked></span><span data-feed-note></span>${icon('chevron')}</button></header>
    <div class="dashboard"><div class="lead-release">${hero() || '<p class="empty">아직 출시 기록이 없습니다.</p>'}</div>
    <section class="dashboard-feed"><h2>발표 피드</h2>${list()}</section>
    <aside class="company-rail"><h2><a href="${routeHref('/companies')}">회사별 모델${icon('chevron')}</a></h2>${companyCards()}</aside></div>`;
}
function back(href,label){return '<a class="back" href="'+routeHref(href)+'">'+icon('left')+label+'</a>';}
function detail(e){
  setTitle(e.title);const c=companies[e.company];
  const returnControl = history.state?.fromResults
    ? '<button type="button" class="back" data-back-results>'+icon('left')+'발표 목록으로 돌아가기</button>'
    : back('/companies/'+e.company,c.name+' 모델');
  const sourceLink = officialLink(e);
  if(e.kind==='feature' && !e.benchmarks.length && !e.improvements.length)return '<article class="article">'+returnControl+'<header class="page-intro"><div class="meta">'+kindTag(e)+'<a href="'+routeHref('/companies/'+e.company)+'">'+c.name+'</a><time datetime="'+e.date+'">'+shortDate(e.date)+'</time></div><h1 class="page-title">'+eventText(e)+'</h1><p class="lede">'+eventText(e,'summary')+'</p></header>'+sourceLink+'</article>';
  const metrics=e.benchmarks.map(m=>'<div class="bench"><strong>'+escape(m.name)+'</strong><div class="values"><b>'+escape(m.value)+'</b>'+(m.previous?'<small>이전 모델 '+escape(m.previous)+'</small>':'')+'</div><p>'+escape(m.context)+'</p></div>').join('');
  return '<article class="article">'+returnControl+'<header class="article-header illustrated"><div class="article-copy"><div class="meta">'+kindTag(e)+'<a href="'+routeHref('/companies/'+e.company)+'">'+c.name+'</a><i class="sep"></i><time datetime="'+e.date+'">'+shortDate(e.date)+'</time></div><h1>'+eventText(e)+'</h1><p class="lede">'+eventText(e,'summary')+'</p>'+sourceLink+'</div>'+artworkStage(e,'article-art')+'</header>'+(e.improvements.length?'<section class="details-card"><h2>달라진 점</h2><ul>'+e.improvements.map(t=>'<li>'+escape(t)+'</li>').join('')+'</ul></section>':'')+'<section class="details-card"><h2>벤치마크</h2>'+(metrics||'<p class="note">이 발표에서 정리한 비교 수치는 아직 없습니다.</p>')+'</section></article>';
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
    modelGallery(items) + section('출시 및 업데이트', '', list(false));
}
function render(){
  if(!loaded)return;
  const parts=routeParts(),route=parts[0]||'home';
  let html;
  if(route==='home')html=homePage();
  else if(route==='updates'&&parts.length===1){setTitle('전체 업데이트');html='<header class="page-intro"><h1 class="page-title">전체 업데이트</h1></header>'+list();}
  else if(route==='companies'&&parts.length===1){setTitle('회사별 모델');html='<div class="collection-list"><header class="page-intro"><h1 class="page-title">회사별 모델</h1><p>회사를 선택하면 모델의 출시 기록과 벤치마크를 확인할 수 있습니다.</p></header>'+companyCards()+'</div>';}
  else if(route==='companies'&&Object.hasOwn(companies,parts[1])&&parts.length===2)html=companyPage(parts[1]);
  else if(route==='companies'&&parts.length===4&&parts[2]==='news'){
    const e=articlesById.get(parts[3]);if(e && e.company===parts[1]){if(!isRead(e.id)){markRead(e.id);document.querySelector('#announce').textContent='읽음 처리했습니다.';}html=detail(e);}
  }
  if(!html && route==='companies' && Object.hasOwn(companies,parts[1]) && parts.length===4 && parts[2]==='news' && (feedsUnavailable || archiveUnavailable)) {
    setTitle('소식을 아직 확인할 수 없습니다');
    html='<h1 class="page-title">소식을 아직 확인할 수 없습니다</h1><p class="feed-notice" role="status">일부 데이터를 불러오지 못해 이 소식이 있는지 확인할 수 없습니다. '+retryButton+'</p>'+back('/','홈으로 돌아가기');
  }
  if(!html){setTitle('페이지를 찾을 수 없습니다');html='<h1 class="page-title">소식을 찾을 수 없습니다</h1>'+back('/','홈으로 돌아가기');}
  main.innerHTML=html;
  fillEventText(main);
  refreshResults();
  document.querySelectorAll('[data-nav]').forEach(a=>{const active=a.dataset.nav===route;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  updateBadge();if(panel.open)panelContent();
}
function panelContent(){
  const title=document.querySelector('#panel-title'),body=document.querySelector('#panel-body');
  if(panelType==='notifications'){
    const rows=unread();title.textContent='알림'+(rows.length?' · '+rows.length:'');
    body.innerHTML=rows.length?rows.map(e=>'<a class="note-link" href="'+toArticle(e)+'">'+smallArtwork(e)+'<div><strong>'+eventText(e)+'</strong><small>'+companies[e.company].name+' · '+shortDate(e.date)+'</small></div><i class="unread-dot"></i></a>').join(''):'<div class="empty">새로운 알림이 없습니다.</div>';
    fillEventText(body);
  }else{
    title.textContent='공식 소스 수집 상태';
    const latest=checked?'최근 실행 '+escape(displayTime(checked))+' (한국 시간)':'최근 실행 기록 없음';
    const notice=(feedsUnavailable?'<p>최신 수집 결과를 불러오지 못했습니다. '+retryButton+'</p>':'')+(archiveUnavailable?'<p>'+archiveNote+' '+(feedsUnavailable?'':retryButton)+'</p>':'')+(feedOverdue()?'<p>최근 15시간 동안 새 수집 기록이 없습니다.</p>':'');
    body.innerHTML='<div class="panel-pad"><p>'+(localPreview?'로컬 테스트 피드':'공식 발표 피드')+' · '+latest+'</p>'+notice+Object.entries(sourceLabels(status)).map(([k,v])=>{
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
function resetLimit() {
  limits.models = limits.features = routeParts().length ? 12 : 5;
}
function resetFilters() {
  companyFilter = kindFilter = 'all';
  query = '';
  onlyUnread = false;
  resetLimit();
}
function onRoute(){
  if(panel.open) panel.close();
  if(lastRoute !== location.search) {
    resetFilters();
    const saved = history.state?.prismFilters;
    if (saved) {
      ({companyFilter, kindFilter, query, onlyUnread} = saved);
      Object.assign(limits, saved.limits);
    }
  }
  lastRoute=location.search;
  render();
}
main.addEventListener('input', e => {
  if (e.target.id !== 'news-query') return;
  query = e.target.value;
  resetLimit();
  refreshResults();
});
main.addEventListener('change', e => {
  if (e.target.id === 'company-filter') companyFilter = e.target.value;
  else if (e.target.name === 'event-kind') {
    kindFilter = e.target.value;
    main.querySelector('#feature-filter').value = 'feature';
  } else if (e.target.id === 'feature-filter') kindFilter = e.target.value;
  else return;
  resetLimit();
  refreshResults();
});
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href]');if(a&&a.origin===location.origin&&a.pathname===home.pathname&&a.target!=='_blank'&&!a.hash&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){
    e.preventDefault();
    const fromResults = Boolean(a.closest('#feed-results'));
    history.replaceState({...history.state, prismFilters:{companyFilter,kindFilter,query,onlyUnread,limits},
      returnArticle: fromResults ? a.getAttribute('href') : null}, '');
    history.pushState({fromResults},'',a.pathname+a.search);onRoute();window.scrollTo(0,0);main.focus({preventScroll:true});return;
  }
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-back-results')) history.back();
  if(b.hasAttribute('data-status')) openPanel('status');
  if(b.hasAttribute('data-step')){
    slide+=Number(b.dataset.step);
    const lead = main.querySelector('.lead-release');
    lead.innerHTML = hero();
    fillEventText(lead);
    lead.querySelector('[data-step="'+b.dataset.step+'"]').focus({preventScroll:true});
  }
  if(b.hasAttribute('data-unread')){
    onlyUnread=!onlyUnread;
    b.setAttribute('aria-pressed', String(onlyUnread));
    resetLimit();refreshResults();
  }
  if(b.hasAttribute('data-reset')){
    resetFilters();
    main.querySelector('#news-query').value = '';
    const company = main.querySelector('#company-filter');
    if (company) company.value = 'all';
    main.querySelector('#kind-all').checked = true;
    main.querySelector('#feature-filter').value = 'feature';
    main.querySelector('[data-unread]').setAttribute('aria-pressed','false');
    refreshResults();main.querySelector('#news-query').focus();
  }
  if(b.hasAttribute('data-more')){
    const key = b.dataset.more, previous = limits[key];
    limits[key] += 12;
    refreshResults();
    main.querySelectorAll('.result-group.' + key + ' li')[previous]?.querySelector('a')?.focus();
  }
  if(b.hasAttribute('data-retry'))load();
});
window.addEventListener('popstate', () => {
  onRoute();
  const href = history.state?.returnArticle;
  if (!href) return;
  const link = [...main.querySelectorAll('#feed-results a')].find(a => a.getAttribute('href') === href);
  (link || main.querySelector('#news-query'))?.focus({preventScroll:true});
});
window.addEventListener('storage',e=>{if(e.key===null||e.key.startsWith(readPrefix))render();});
let loading=false,lastPayload='',archive,lastRadar=null;
const emptyArchive={events:[],radarArchiveIds:[]};
function renderFeedUpdate(){
  const active=document.activeElement;
  const id=main.contains(active) && active.matches('.feed-tools input, .feed-tools select') ? active.id : '';
  const caret=id==='news-query' ? [active.selectionStart,active.selectionEnd,active.selectionDirection] : null;
  render();
  if (!id) return;
  const replacement=document.getElementById(id);
  replacement?.focus({preventScroll:true});
  if (caret && caret[0]!==null) replacement?.setSelectionRange(...caret);
}
async function getJSON(url){
  const response=await fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
  return readJSON(response);
}
async function load(){
  if(loading)return;loading=true;
  try{
    const [stored,current]=await Promise.allSettled([
      archive??getJSON(new URL('archive.json',home)),
      getJSON(radarFeedURL)
    ]);
    if (!archive && stored.status==='fulfilled' && validArchive(stored.value)) archive=stored.value;
    archiveUnavailable=!archive;
    let data;
    try{
      if(current.status==='rejected' || !current.value)throw Error('Feed unavailable');
      data=prismFeed(archive??emptyArchive,current.value);
      lastRadar=current.value;
      feedsUnavailable=false;
    }catch{
      feedsUnavailable=true;
      if (!archive && !lastRadar) throw Error('No feed or archive');
      data=prismFeed(archive??emptyArchive,lastRadar);
    }
    const payload=JSON.stringify([data,feedsUnavailable,archiveUnavailable,feedOverdue(data.checked)]);
    if(payload===lastPayload)return;
    events=data.events;status=data.status;checked=data.checked;
    articlesById = new Map([...events, ...data.historicalArticles].map(event => [event.id, event]));
    if (!loaded) resetLimit();
    loaded=true;lastPayload=payload;lastRoute=location.search;renderFeedUpdate();
  }catch{
    feedsUnavailable=true;
    if(!loaded)main.innerHTML='<div class="empty" role="alert">소식을 불러오지 못했습니다. '+retryButton+'</div>';
    updateBadge();if(panel.open)panelContent();
  }
  finally{loading=false;}
}
load();setInterval(()=>{if(!document.hidden)load();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
