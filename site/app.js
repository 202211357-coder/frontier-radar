'use strict';
(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
// Everything that comes from data.json is text: escape before it joins markup.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Only plain https links reach an href; anything else (javascript:, data:, relative tricks) is dropped.
const safeUrl = u => (typeof u === 'string' && /^https:\/\/[A-Za-z0-9.-]+(\/[^\s"'<>]*)?$/.test(u)) ? u : null;
const extLink = (u, label, cls = '') => { const s = safeUrl(u); return s ? `<a class="${cls}" href="${esc(s)}" target="_blank" rel="noopener noreferrer">${label}</a>` : ''; };

const VC = {google:'vg', openai:'vo', anthropic:'va'}, VS = ['google','openai','anthropic'];
const TYPE = {launch:'출시', retire:'지원 중단·퇴역', update:'기타 변경', preview:'프리뷰', feature:'기능 추가·변경'};
// specialised variants and product features (decision, research, image, voice...) are reported briefly, not as models
// automatically added records are written in Korean from the official text; the English original is kept and shown on opening
// a feature's display name: the release note's own name ("Gemini Live Duplex 1") over its API id
const featName = e => { const m = e.orig && /^(.+?) \(([\w.-]+)\)$/.exec(e.orig.title || ''); return m && m[2] === e.model ? m[1] : short(e.model); };
const origLine = e => {
  if (!e.orig) return '';
  const en = `${esc(e.orig.title)}${e.orig.summary && e.orig.summary !== e.orig.title ? ` — ${esc(e.orig.summary)}` : ''}`;
  const k = e.ko && e.ko.body;
  return k ? `<p class="kob"><span class="tg auto" title="공식 원문을 Google 번역으로 옮겼어요. 정확한 표현은 원문을 확인하세요.">번역</span> ${esc(k)}</p><details class="orig"><summary>공식 원문 보기(영어)</summary><p lang="en">${en}</p></details>`
    : `<p class="orig"><span class="tg auto" title="공식 문서의 사실을 규칙으로 한국어로 옮겼어요.">자동 요약</span> 공식 원문(영어) · <span lang="en">${en}</span></p>`;
};
const typeLabel = e => e.type === 'feature' ? (e.change === 'end' ? '기능 종료' : '기능 추가') : (TYPE[e.type] || e.type);
const KIND = {dated:'changelog', rss:'RSS 피드', links:'뉴스 목록'};
const day = s => new Date(s + 'T00:00:00+09:00');
const today = new Date(new Date().toLocaleDateString('en-CA', {timeZone:'Asia/Seoul'}) + 'T00:00:00+09:00');
const diff = s => Math.round((day(s) - today) / 864e5);
const md = s => s.slice(5).replace('-', '.');
const ago = s => { const d = -diff(s); return d <= 0 ? '오늘' : d + '일 전'; };
const dday = s => { const d = diff(s); return d === 0 ? 'D-day' : 'D-' + d; };
const short = m => m.split(' / ')[0];
const nm = m => short(m).replace(/^Claude (?=\D)/, '');
const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

let D, seen = null, firstVisit = false;
const prefs = Object.assign({theme:'light', calm:false, vendors:VS.slice()}, ls.get('fmr-prefs', {}));
let spotFx = null, coFx = null, dexFx = null; // particle fields of the spotlight, the company header and the collection's detail card, made once the page is set up
if (!Array.isArray(prefs.vendors)) prefs.vendors = VS.slice();
prefs.vendors = prefs.vendors.filter(v => VS.includes(v));
let marks = ls.get('fmr-marks', []); if (!Array.isArray(marks)) marks = [];
let view = 'dash', co = '', gIdx = 0, bIdx = 0, bAll = false, tAll = false, nAll = false, spot = 0, spotTimer = 0;
const nf = {r:'all', v:'', t:'', q:''};
const cmp = {a:'', b:''};

const isNew = e => !seen.includes(e.id);
// news older than two weeks stays in the data (a month) but leaves the page; the collection and comparison still use it
const SHOW_DAYS = 14;
const wantCo = e => prefs.vendors.includes(e.vendor);
const want = e => wantCo(e) && diff(e.date) >= -SHOW_DAYS;
const src = k => (k && D.sources[k]) ? D.sources[k] : null;
const unread = () => D.events.filter(e => want(e) && isNew(e));
const stTag = e => e.status === 'verified' ? '<span class="tg ok">공식 확인</span>' : e.status === 'auto' ? '<span class="tg auto">자동 수집</span>' : '<span class="tg rec">점검 기록</span>';
const badge = e => `<span class="bd${isNew(e) ? ' new' : ''}" data-b="${esc(e.id)}">${isNew(e) ? '신규' : '확인됨'}</span>`;
const flagOf = e => { const m = short(e.model).toLowerCase(); return D.flagships.find(f => f.vendor === e.vendor && (f.model.toLowerCase() === m || m.startsWith(f.model.toLowerCase())) && Math.abs(diff(f.date) - diff(e.date)) <= 3); };
const grow = sel => requestAnimationFrame(() => requestAnimationFrame(() => $$(sel).forEach(f => { f.style.width = f.dataset.w + '%'; })));
function keyMetric(e) { // the one number that best sums up a release, from the vendor's own figures
  const f = flagOf(e); if (!f) return null;
  if (f.pairs) { const p = f.pairs.slice().sort((a, b) => (b[3] - b[2]) - (a[3] - a[2]))[0]; return {label:p[0], value:`${p[2]}→${p[3]}%`, note:`vs ${nm(f.prev)}`}; }
  if (f.deltas) { const d = f.deltas[0]; return {label:d[0], value:d[1], note:d[2]}; }
  return null;
}

/* ---------- emblems (emblem.js): drawn from each company's naming motif, generated for new models too ---------- */
const emblem = (model, vendor, cls = '', text = '') => window.FMR_EMBLEM ? window.FMR_EMBLEM.emblem(model, vendor, cls, text) : '';
const logoOf = v => window.FMR_EMBLEM ? window.FMR_EMBLEM.logoOf(v, D.vendors[v].name) : '';
if (window.FMR_EMBLEM) $$('.nv.sub[data-nav]').forEach(a => a.insertAdjacentHTML('afterbegin', window.FMR_EMBLEM.markOf(a.dataset.nav))); // sidebar: each company's mark
const codeOf = m => window.FMR_EMBLEM ? window.FMR_EMBLEM.codeOf(m) : '';

/* ---------- preferences ---------- */
function applyPrefs() {
  const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.ui = dark ? 'dark' : 'light';
  document.documentElement.toggleAttribute('data-calm', !!prefs.calm);
  if (spotFx) { spotFx.set(slideEmb($('#spot-track').children[spot])); spotFx.run(); }
  if (coFx) { coFx.set($('#ch .ch-art fmr-emblem')); coFx.run(); }
  if (dexFx) { dexFx.set($('#dexd .art fmr-emblem')); dexFx.run(); }
}
function savePrefs() { ls.set('fmr-prefs', prefs); applyPrefs(); }
applyPrefs();

/* ---------- reading and bookmarks ---------- */
function markRead(id) {
  if (!id || seen.includes(id)) return;
  seen.push(id); ls.set('fmr-seen', seen);
  $$(`[data-b="${CSS.escape(id)}"]`).forEach(b => { b.classList.remove('new'); b.textContent = '확인됨'; });
  $$(`.node[data-n="${CSS.escape(id)}"]`).forEach(n => n.classList.remove('unread'));
  renderBadge();
}
function toggleMark(id) {
  marks = marks.includes(id) ? marks.filter(x => x !== id) : [...marks, id]; ls.set('fmr-marks', marks);
  $$(`[data-star="${CSS.escape(id)}"]`).forEach(b => { const on = marks.includes(id); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? '북마크 해제' : '북마크'); });
  if ($('#nf-mk')) $('#nf-mk').textContent = marks.length;
  if (view === 'news' && nf.r === 'mark') renderNews();
}
function renderBadge() {
  const n = unread().length, b = $('#badge');
  b.textContent = n; b.dataset.n = n;
  $('#navn').textContent = n || ''; $('#tabn').textContent = n || '';
  $('#bell').setAttribute('aria-label', `읽지 않은 소식 ${n}건`);
  $('#nf-un').textContent = n; $('#nf-mk').textContent = marks.length;
  $('#readall').disabled = !n;
  return n;
}

/* ---------- one expandable item, used everywhere ---------- */
const FX_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.4 2.4M15.3 15.3l2.4 2.4M6.3 17.7l2.4-2.4M15.3 8.7l2.4-2.4"/></svg>';
const STAR = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.5 5.3 5.8.7-4.3 4 1.1 5.8L12 16.6l-5.1 2.8 1.1-5.8-4.3-4 5.8-.7z"/></svg>';
const vtag = v => `<span class="vt">${window.FMR_EMBLEM ? window.FMR_EMBLEM.markOf(v, 15) : ''}${esc(D.vendors[v].short)}</span>`; // the company's mark and name
function item(e, o = {}) {
  const so = src(e.src), on = marks.includes(e.id);
  if (e.type === 'feature') return `<details class="it fx ${VC[e.vendor]}${o.icon ? ' has-ic' : ''}" data-id="${esc(e.id)}"><summary>${o.icon ? `<span class="ic fxi" aria-hidden="true">${FX_ICON}</span>` : ''}<span class="tx">
    <span class="meta">${o.noVendor ? '' : vtag(e.vendor)}${o.noDate ? '' : `<span class="num">${esc(md(e.date))}</span>`}<span class="tg t-feature">${esc(typeLabel(e))}</span></span>
    <b class="t">${esc(e.app ? e.title : featName(e))}<span class="chev" aria-hidden="true">›</span></b><p class="s">${esc(e.plain || e.summary)}</p></span>
    <span class="side2">${badge(e)}<button type="button" class="star" data-star="${esc(e.id)}" aria-pressed="${on}" aria-label="${on ? '북마크 해제' : '북마크'}">${STAR}</button></span></summary>
    <div class="ex">${e.app || (e.type === 'feature' && e.ko) ? '' : `<p class="s2">${esc(e.title)}${e.summary && e.summary !== (e.plain || e.summary) ? ` · ${esc(e.summary)}` : ''}</p>`}${origLine(e)}<div class="acts">${so ? extLink(so.url, '공식 출처 ↗', 'lnk') : ''}${o.coLink ? `<a class="lnk" href="#${e.vendor}">${esc(D.vendors[e.vendor].short)} 페이지 →</a>` : ''}</div></div></details>`;
  const km = keyMetric(e);
  const rows = [['가격', e.price], ['컨텍스트', e.context], ['제공', e.availability]].filter(r => r[1]);
  return `<details class="it ${VC[e.vendor]}${o.icon ? ' has-ic' : ''}" data-id="${esc(e.id)}"><summary>${o.icon ? `<span class="ic${e.type === 'retire' ? ' gone' : ''}">${emblem(e.model, e.vendor, '', e.summary)}</span>` : ''}<span class="tx">
    <span class="meta">${o.noVendor ? '' : vtag(e.vendor)}${o.noDate ? '' : `<span class="num">${esc(md(e.date))}</span>`}<span class="tg t-${esc(e.type)}">${esc(typeLabel(e))}</span></span>
    <b class="t">${esc(e.title)}<span class="chev" aria-hidden="true">›</span></b><p class="s">${esc(e.summary)}</p>${km ? `<span class="km">${esc(km.label)} <b class="num">${esc(km.value)}</b></span>` : ''}</span>
    <span class="side2">${badge(e)}<button type="button" class="star" data-star="${esc(e.id)}" aria-pressed="${on}" aria-label="${on ? '북마크 해제' : '북마크'}">${STAR}</button></span></summary>
    <div class="ex">${e.plain ? `<p class="plain">${esc(e.plain)}${e.plainAuto && !e.orig ? ' <span class="tg auto" title="공식 문서의 내용으로 자동 작성">자동 작성</span>' : ''}</p>` : ''}${origLine(e)}<div>${stTag(e)} <span class="num" style="color:var(--mute);font-size:13px">${esc(e.date)} · ${esc(ago(e.date))}</span>${km && km.note ? ` <span class="note" style="display:inline">${esc(km.label)}: ${esc(km.note)}</span>` : ''}</div>
    ${rows.length ? `<dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>` : ''}
    <div class="acts">${so ? extLink(so.url, '공식 출처 ↗', 'lnk') : '<span class="note" style="margin:0">이전 점검 기록 (원문 링크 없음)</span>'}${o.coLink ? `<a class="lnk" href="#${e.vendor}">${esc(D.vendors[e.vendor].short)} 페이지 →</a>` : ''}</div></div></details>`;
}
const upRow = u => `<li class="${VC[u.vendor]}"><div class="dd num">${dday(u.date)}<small>${md(u.date)}</small></div><div><b>${esc(u.title)}</b><span>${esc(D.vendors[u.vendor].short)} · ${esc(u.detail)}</span></div></li>`;

/* ---------- glass lens that glides to the selected item ---------- */
function lens(box, el) {
  const l = box && box.querySelector(':scope>.lens'); if (!l) return;
  if (!el || !el.offsetParent) { l.style.opacity = 0; return; }
  const first = !l.dataset.on; l.dataset.on = 1; l.style.opacity = 1;
  if (first) l.style.transition = 'none';
  l.style.width = el.offsetWidth + 'px'; l.style.height = el.offsetHeight + 'px';
  l.style.transform = `translate(${el.offsetLeft}px,${el.offsetTop}px)`;
  if (first) { void l.offsetWidth; l.style.transition = ''; } else { l.classList.remove('squish'); void l.offsetWidth; l.classList.add('squish'); }
}
function syncNav() {
  const key = co || view;
  $$('[data-nav]').forEach(a => {
    const on = a.dataset.nav === key || (co && a.classList.contains('tb') && a.dataset.nav === 'watch');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  lens($('#side'), $('#side [aria-current]')); lens($('#tabbar'), $('#tabbar [aria-current]'));
}
function countUp(el, to) {
  if (prefs.calm || typeof to !== 'number') { el.textContent = to; return; }
  const t0 = performance.now(), dur = 500;
  const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function checkedAgo() {
  const m = /^(\d{4}-\d\d-\d\d) (\d\d):(\d\d)/.exec(D.checked || '');
  if (!m) return D.updated;
  const t = new Date(`${m[1]}T${m[2]}:${m[3]}:00+09:00`), h = Math.round((Date.now() - t) / 36e5);
  return h < 1 ? '방금 확인' : h < 48 ? `${h}시간 전 확인` : `${Math.round(h / 24)}일 전 확인`;
}

/* ---------- dashboard: release spotlight, status tiles, recent news ---------- */
function spotItems() {
  const evs = D.events.filter(e => wantCo(e) && e.type === 'launch').sort(byDate);
  const recent = evs.filter(e => diff(e.date) >= -SHOW_DAYS);
  // newest first, so a model the tracker just added leads; on the same day a flagship goes first
  return (recent.length >= 3 ? recent : evs).slice().sort((a, b) => byDate(a, b) || (!!b.flagship - !!a.flagship)).slice(0, 6);
}
function renderSpot() {
  const items = spotItems(), box = $('#spot');
  if (!items.length) { box.innerHTML = '<div class="empty">설정에서 관심 회사를 켜 주세요.</div>'; return; }
  spot = Math.min(spot, items.length - 1);
  $('#spot-track').innerHTML = items.map((e, i) => {
    const km = keyMetric(e), f = flagOf(e), cd = codeOf(e.model);
    return `<article class="slide ${VC[e.vendor]}" data-i="${i}" data-m="${esc(short(e.model))}" data-v="${esc(e.vendor)}" aria-roledescription="슬라이드" aria-label="${i + 1} / ${items.length}: ${esc(short(e.model))}">
      <div class="sl-text"><span class="eyebrow"><span class="vt">${esc(D.vendors[e.vendor].name)}</span><span class="num">${esc(md(e.date))}</span><span>${esc(ago(e.date))}</span>${badge(e)}</span>
      <h2>${esc(e.model)}</h2><p>${esc(e.plain || e.summary)}</p>
      ${f && f.in != null ? `<div class="px"><span>입력<b class="num">$${esc(f.in)}</b></span><span>출력<b class="num">$${esc(f.out)}</b></span><span>컨텍스트<b class="num sm">${esc(f.ctx)}</b></span></div>` : e.price ? `<div class="px"><span>가격<b class="num sm">${esc(e.price)}</b></span></div>` : ''}
      ${km ? `<div class="hl">${esc(km.label)} <b class="num">${esc(km.value)}</b> · ${esc(km.note)}</div>` : ''}
      <a class="btn pri press" href="#${e.vendor}" data-open="${esc(e.id)}">자세히 보기</a></div>
      <div class="sl-art"><div class="float">${emblem(e.model, e.vendor, 'big', e.summary)}</div>${cd ? `<span class="code">${esc(cd)}</span>` : ''}</div></article>`;
  }).join('');
  $('#spot-dots').innerHTML = items.map((e, i) => `<button type="button" data-dot="${i}" aria-label="${i + 1}번째: ${esc(short(e.model))}"></button>`).join('');
  requestAnimationFrame(() => goSpot(spot, true));
}
function goSpot(i, instant) {
  const t = $('#spot-track'), n = t.children.length; if (!n) return;
  spot = (i + n) % n;
  t.scrollTo({left: t.children[spot].offsetLeft, behavior: instant || prefs.calm ? 'auto' : 'smooth'});
  $('#spot-n').textContent = `${String(spot + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  $$('#spot-dots button').forEach((b, k) => b.setAttribute('aria-current', k === spot));
  if (spotFx) spotFx.set(slideEmb(t.children[spot]));
}
function spotAuto(on) { clearInterval(spotTimer); if (on && !prefs.calm && view === 'dash') spotTimer = setInterval(() => goSpot(spot + 1), 9000); }
function renderDash() {
  const evs = D.events.filter(want), un = evs.filter(isNew);
  const l30 = evs.filter(e => e.type === 'launch');
  const ups = D.upcoming.filter(u => diff(u.date) >= 0 && prefs.vendors.includes(u.vendor)).sort((a, b) => a.date < b.date ? -1 : 1);
  const up30 = ups.filter(u => diff(u.date) <= 30);
  const w = D.watch || [], bad = w.filter(s => !s.ok).length;
  renderSpot(); spotAuto(true);
  const cards = [
    ['읽지 않은 소식', un.length, un.length ? '열어 보지 않은 새 출시·변경' : '모두 확인했습니다', un.length ? 'accent' : '', '#news', 'unread'],
    ['최근 2주 출시', l30.length, l30.length ? `가장 최근: ${short(l30.slice().sort(byDate)[0].model)}` : '새 모델 없음', '', '#news', 'launch'],
    ['30일 안 예정 변경', up30.length, ups[0] ? `${dday(ups[0].date)} · ${ups[0].title}` : '예정된 퇴역·가격 변경 없음', '', '#upbox', ''],
    ['추적 상태', bad ? `오류 ${bad}` : '정상', `공식 출처 ${w.length}곳 · ${checkedAgo()}`, bad ? 'warn' : 'good', '#watch', '']
  ];
  $('#stats').innerHTML = cards.map(c => `<a class="stat glass press ${c[3]}" href="${c[4]}" data-pre="${c[5]}"><span>${c[0]}</span><b class="num">${typeof c[1] === 'number' ? 0 : esc(c[1])}</b><small>${esc(c[2])}</small></a>`).join('');
  $$('#stats b').forEach((b, i) => { if (typeof cards[i][1] === 'number') countUp(b, cards[i][1]); });
  const sp = new Set(spotItems().map(e => e.id));
  $('#recent').innerHTML = evs.filter(e => !sp.has(e.id)).sort(byDate).slice(0, 6).map(e => item(e, {coLink:true, icon:true})).join('') || '<div class="empty">최근 소식이 없습니다.</div>';
  $('#upd').innerHTML = ups.slice(0, 6).map(upRow).join('') || '<li class="empty">예정된 변경이 없습니다.</li>';
}

/* ---------- watch ---------- */
function renderWatch() {
  $('#tiles').innerHTML = VS.map(v => {
    const evs = D.events.filter(e => e.vendor === v), fl = evs.filter(e => e.flagship).sort(byDate)[0];
    const nx = D.upcoming.filter(u => u.vendor === v && diff(u.date) >= 0).sort((a, b) => a.date < b.date ? -1 : 1)[0];
    const n30 = evs.filter(e => e.type === 'launch' && diff(e.date) >= -SHOW_DAYS).length;
    const dex = dexOf(v);
    return `<a class="tile glass press ${VC[v]}" href="#${v}"><span class="tile-art">${logoOf(v)}</span><h3>${esc(D.vendors[v].name)}</h3><p>${esc(D.vendors[v].intro || '')}</p>
      <dl><dt>최신 플래그십</dt><dd>${esc(fl ? short(fl.model) : '—')}<small>${fl ? `<span class="nw">${esc(md(fl.date))} 출시</span> · <span class="nw">${esc(ago(fl.date))}</span>` : ''}</small></dd>
      <dt>최근 2주</dt><dd>출시 ${n30}건</dd>
      <dt>모델 도감</dt><dd>현재 라인업 ${dex.length}종<small>${esc(dex.map(x => x.name.replace(/^(Gemini|Claude) (\d[\d.]* )?/, '').replace(/^GPT-[\d.]+ /, '')).join(' · '))}${dex.some(x => x.state !== 'live') ? ` · 퇴역 예정 ${dex.filter(x => x.state !== 'live').length}` : ''}</small></dd>
      <dt>다음 예정 변경</dt><dd>${nx ? `${esc(nx.title)}<small><span class="nw">${esc(md(nx.date))}</span> · <span class="nw">${dday(nx.date)} 남음</span></small>` : '없음'}</dd></dl>
      <span class="go">도감·타임라인·벤치마크 보기 →</span></a>`;
  }).join('');
  const w = D.watch || [];
  $('#w-ok').textContent = `정상 ${w.filter(s => s.ok).length} / ${w.length}`;
  $('#srcs').innerHTML = w.map(s => `<div class="src ${VC[s.vendor]}"><span><b>${esc(s.name)}</b><span class="k"><span class="vt">${esc(D.vendors[s.vendor].short)}</span> · ${esc(KIND[s.kind] || s.kind)}${s.ok ? ` · 항목 ${esc(s.items)}개 읽음` : ''}${s.error ? ` · ${esc(s.error)}` : ''}</span></span>${s.ok ? '<span class="bd new">정상</span>' : '<span class="bd bad">오류</span>'}${extLink(s.url, '열기 ↗')}</div>`).join('') || '<div class="empty">출처 상태는 추적기가 처음 실행된 뒤 표시됩니다.</div>';
}

/* ---------- news (findings + notifications + bookmarks in one place) ---------- */
function renderNews() {
  $$('#nf-r button').forEach(b => b.setAttribute('aria-pressed', b.dataset.nr === nf.r));
  $$('#nf-v button').forEach(b => b.setAttribute('aria-pressed', b.dataset.nv === nf.v));
  typeDrop.set(nf.t);
  if ($('#nf-q').value !== nf.q) $('#nf-q').value = nf.q;
  const q = nf.q.trim().toLowerCase();
  const list = D.events.filter(e => want(e) && (nf.r === 'all' || (nf.r === 'unread' ? isNew(e) : marks.includes(e.id))) && (!nf.v || e.vendor === nf.v) && (!nf.t || e.type === nf.t) && (!q || (e.model + ' ' + e.title + ' ' + e.summary + ' ' + (e.plain || '')).toLowerCase().includes(q))).sort(byDate);
  const shown = nAll ? list : list.slice(0, 15); let h = '', m = '';
  shown.forEach(e => { const k = e.date.slice(0, 7); if (k !== m) { m = k; h += `<div class="mh">${+k.slice(0, 4)}년 ${+k.slice(5)}월</div>`; } h += item(e, {coLink:true, icon:true}); });
  const empty = nf.r === 'mark' && !q && !nf.t ? '북마크한 소식이 없습니다. 소식 오른쪽의 별을 눌러 모아 두세요.' : nf.r === 'unread' && !q && !nf.t ? '읽지 않은 소식이 없습니다. 다음 점검을 기다리는 중이에요.' : '조건에 맞는 소식이 없습니다. 검색어나 필터를 바꿔 보세요.';
  $('#newslist').innerHTML = list.length ? h + (list.length > 15 ? `<button class="more glass press" data-more="news">${nAll ? '접기' : `${list.length}건 모두 보기`}</button>` : '') : `<div class="empty">${empty}</div>`;
  renderBadge();
  requestAnimationFrame(() => { lens($('#nf-r'), $('#nf-r [aria-pressed=true]')); lens($('#nf-v'), $('#nf-v [aria-pressed=true]')); });
}

/* ---------- compare: two models, only on tables where the same source measured both ---------- */
// the models to compare: every company's current lineup (a new model joins as soon as it is tracked), leaving out a
// model whose retirement has been announced or has taken effect
function cmpModels() {
  return VS.flatMap(v => dexOf(v).filter(x => x.state === 'live').map(x => ({m: x.name, v, x})));
}
function cmpInfo(o) { // what is known of a model: the curated tables first, then what the tracker read in its announcement
  const x = o.x, f = (x.launch && x.launch.facts) || {}, pr = x.price;
  return {date: x.launch ? x.launch.date : '', pin: pr ? +pr[2] : f.in, pout: pr ? +pr[3] : f.out, ctx: (x.flag && x.flag.ctx) || f.ctx || '',
    code: window.FMR_EMBLEM ? FMR_EMBLEM.codeOf(x.name) : '', spec: x.spec && SPEC_KO[x.spec] ? SPEC_KO[x.spec] : ''};
}
// every score a model has in the companies' own announcements, one per benchmark (its own company's table first)
const BENCH_KIND = [['코딩', /code|swe|terminal-bench(?!-science)|cursor|cwe|aider|livecode/i], ['에이전트·도구', /automation|osworld|agent|remote labor|gdpval|briefcase|robodojo|browse|τ|tau/i], ['추론·지식', /.*/]];
function scoresOf(o) {
  const out = new Map();
  D.benchTables.forEach((t, ti) => {
    const i = t.models.findIndex(x => x[0] === o.m); if (i < 0) return;
    const own = (t.vendor || t.models[0][1]) === o.v;
    t.rows.forEach(r => { const v = r[2][i]; if (v == null) return; const k = r[0].trim(), cur = out.get(k);
      if (!cur || (own && !cur.own)) out.set(k, {v: +v, unit: r[1], t: ti, own, label: t.label}); });
  });
  const f = (o.x.launch && o.x.launch.facts && o.x.launch.facts.bench) || {}; // read by the tracker from the launch announcement
  Object.entries(f).forEach(([k, v]) => { if (!out.has(k)) out.set(k, {v: +v, unit: '%', t: 'ann', own: true, label: '출시 발표'}); });
  return out;
}
function benchPanel(A, B) {
  const sa = scoresOf(A), sb = scoresOf(B), na = esc(nm(A.m)), nb = esc(nm(B.m));
  // where one table measured both, its two numbers win over each model's own figures
  D.benchTables.forEach((t, ti) => {
    const ia = t.models.findIndex(x => x[0] === A.m), ib = t.models.findIndex(x => x[0] === B.m); if (ia < 0 || ib < 0) return;
    t.rows.forEach(r => { const va = r[2][ia], vb = r[2][ib]; if (va == null || vb == null) return; const k = r[0].trim();
      const ca = sa.get(k), cb = sb.get(k); if (ca && cb && ca.t === cb.t) return;
      sa.set(k, {v: +va, unit: r[1], t: ti, own: true, label: t.label}); sb.set(k, {v: +vb, unit: r[1], t: ti, own: true, label: t.label}); });
  });
  const common = [...sa.keys()].filter(k => sb.has(k) && sa.get(k).unit === sb.get(k).unit);
  if (!common.length) {
    const has = (s, n) => s.size ? `${n}: ${[...s.keys()].slice(0, 6).map(esc).join(', ')}${s.size > 6 ? ' 외' : ''}` : `${n}: 아직 기록된 회사 발표 점수가 없어요`;
    return `<div class="panel glass gap"><div class="ph"><h2>주요 벤치마크</h2><span class="pill">회사 발표 기준</span></div><p class="empty" style="margin:0">두 모델이 함께 가진 벤치마크 점수가 아직 없어요. 같은 이름·같은 버전의 벤치마크만 나란히 놓아요.</p><p class="note">${has(sa, na)}<br>${has(sb, nb)}</p></div>`;
  }
  let wins = [0, 0], mixed = 0;
  const kindOf = k => BENCH_KIND.find(([, re]) => re.test(k))[0];
  const groups = BENCH_KIND.map(([g]) => [g, common.filter(k => kindOf(k) === g)]).filter(([, ks]) => ks.length);
  const rowsOf = ks => ks.map(k => {
    const a = sa.get(k), b = sb.get(k), same = a.t === b.t && a.t !== 'ann', mx = Math.max(a.v, b.v), lo = a.unit === 'Elo' || a.unit === '점' ? Math.min(a.v, b.v) * .9 : 0, sc = v => ((v - lo) / ((mx - lo) || 1)) * 100;
    if (a.v > b.v) wins[0]++; else if (b.v > a.v) wins[1]++;
    if (!same) mixed++;
    const u = a.unit === '%' ? '%' : '';
    return `<div class="cr"><span class="cn">${esc(k)}${same ? '' : ' <span class="tg mix" title="두 점수가 서로 다른 회사 발표에서 왔어요. 측정 조건이 다를 수 있어요.">발표 다름</span>'}</span>`
      + `<div class="cb ${VC[A.v]}${a.v >= b.v ? ' win' : ''}" data-n="${na}" title="${esc(a.label)}"><span class="t"><span class="f" data-w="${sc(a.v)}"></span></span><b class="num">${esc(a.v)}${u}</b></div>`
      + `<div class="cb ${VC[B.v]}${b.v >= a.v ? ' win' : ''}" data-n="${nb}" title="${esc(b.label)}"><span class="t"><span class="f" data-w="${sc(b.v)}"></span></span><b class="num">${esc(b.v)}${u}</b></div>`
      + `<span class="cd num">${a.v === b.v ? '같음' : (a.v > b.v ? na : nb) + ' +' + Math.abs(a.v - b.v).toFixed(1) + (u ? 'pt' : '')}</span></div>`;
  }).join('');
  const body = groups.map(([g, ks]) => `<h3 class="bk">${g}</h3>${rowsOf(ks)}`).join('');
  return `<p class="cmp-sum">함께 가진 벤치마크 ${wins[0] + wins[1]}개 중 <b>${na} ${wins[0]}개</b>, <b>${nb} ${wins[1]}개</b>에서 앞섰어요.${mixed ? ` 이 가운데 ${mixed}개는 서로 다른 발표의 숫자라 조건이 다를 수 있어요.` : ' 모두 같은 발표 표에서 함께 측정된 숫자예요.'}</p>`
    + `<div class="panel glass gap"><div class="ph"><h2>주요 벤치마크</h2><span class="pill">회사 발표 기준</span></div><div class="crh"><span></span><span class="vt ${VC[A.v]}">${na}</span><span class="vt ${VC[B.v]}">${nb}</span><span></span></div>${body}`
    + `<p class="note">점수는 각 회사가 직접 발표한 숫자예요. 같은 이름·같은 버전의 벤치마크만 나란히 놓고, <span class="tg mix">발표 다름</span>은 두 숫자가 서로 다른 발표에서 와 effort·하니스 조건이 다를 수 있다는 뜻이에요. 막대에 마우스를 올리면 출처 발표가 보여요.</p></div>`;
}
function renderCompare() {
  const all = cmpModels();
  if (all.length < 2) { $('#cmp-cards').innerHTML = ''; $('#cmp-body').innerHTML = '<div class="panel glass empty">비교할 현역 모델이 부족합니다.</div>'; return; }
  const newest = all.slice().sort((p, q) => ((q.x.launch || {}).date || '').localeCompare((p.x.launch || {}).date || ''));
  const scored = newest.filter(o => scoresOf(o).size);
  if (!all.some(o => o.m === cmp.a)) cmp.a = (scored[0] || newest[0]).m; // start with the newest model that has published scores, against another company's
  const A = all.find(o => o.m === cmp.a);
  if (!all.some(o => o.m === cmp.b) || cmp.b === cmp.a) { const sa = scoresOf(A); cmp.b = (scored.find(o => o.v !== A.v && [...scoresOf(o).keys()].some(k => sa.has(k))) || newest.find(o => o.v !== A.v) || newest.find(o => o.m !== cmp.a)).m; }
  const B = all.find(o => o.m === cmp.b);
  const opt = o => ({val: o.m, label: nm(o.m), vendor: o.v});
  dropA.options(all.map(opt)); dropB.options(all.map(opt)); dropA.set(cmp.a); dropB.set(cmp.b);
  const card = o => { const i = cmpInfo(o); return `<div class="cc glass ${VC[o.v]}"><span class="cc-art">${emblem(o.m, o.v, '', o.x.text)}</span><div><span class="vt">${esc(D.vendors[o.v].short)}</span><h3>${esc(o.m)}</h3><p>${i.date ? `${esc(md(i.date))} 출시` : '출시 기록 없음'}${i.pin != null ? ` · <span class="nw">$${esc(i.pin)} / $${esc(i.pout)}</span>` : ''}</p></div></div>`; };
  $('#cmp-cards').innerHTML = card(A) + '<span class="vs" aria-hidden="true">vs</span>' + card(B);

  // what both announcements state, side by side; lower price and the newer release are marked
  const a = cmpInfo(A), b = cmpInfo(B), na = esc(nm(A.m)), nb = esc(nm(B.m));
  const row = (label, va, vb, win) => `<div class="kr"><span class="cn">${label}</span><b class="${win === 'a' ? 'win ' + VC[A.v] : ''}">${va}</b><b class="${win === 'b' ? 'win ' + VC[B.v] : ''}">${vb}</b></div>`;
  const low = (p, q) => p == null || q == null || p === q ? '' : p < q ? 'a' : 'b';
  const money = v => v == null ? '—' : '$' + esc(v);
  const facts = `<div class="panel glass"><div class="ph"><h2>기본 정보</h2><span class="pill">회사 발표 기준</span></div>
    <div class="kr kh"><span></span><span class="vt ${VC[A.v]}">${na}</span><span class="vt ${VC[B.v]}">${nb}</span></div>
    ${row('출시일', a.date ? esc(a.date.replace(/-/g, '.')) : '—', b.date ? esc(b.date.replace(/-/g, '.')) : '—', a.date && b.date && a.date !== b.date ? (a.date > b.date ? 'a' : 'b') : '')}
    ${row('입력 가격 <small>1M 토큰</small>', money(a.pin), money(b.pin), low(a.pin, b.pin))}
    ${row('출력 가격 <small>1M 토큰</small>', money(a.pout), money(b.pout), low(a.pout, b.pout))}
    ${row('컨텍스트', esc(a.ctx || '—'), esc(b.ctx || '—'), '')}
    ${row('특화', esc(a.spec || '범용'), esc(b.spec || '범용'), '')}
    <p class="note">표시된 칸은 더 최근에 나왔거나 더 저렴한 쪽이에요. 가격·컨텍스트는 회사 발표에 적힌 경우에만 보여요.</p></div>`;

  $('#cmp-body').innerHTML = facts + benchPanel(A, B);
  grow('#cmp-body .f');
}

/* ---------- settings ---------- */
function renderPrefs() {
  $$('#p-theme button').forEach(b => b.setAttribute('aria-pressed', b.dataset.th === prefs.theme));
  requestAnimationFrame(() => lens($('#p-theme'), $('#p-theme [aria-pressed=true]')));
  $('#p-calm').checked = !!prefs.calm;
  $$('[data-pv]').forEach(c => { c.checked = prefs.vendors.includes(c.dataset.pv); });
  const rows = [['마지막 확인', D.checked || D.updated], ['데이터 갱신', D.updated], ['기록', `${D.events.length}건 · 예정 ${D.upcoming.length}건`], ['공식 출처', `${(D.watch || []).length}곳`], ['북마크', `${marks.length}건`]];
  $('#p-data').innerHTML = rows.map(r => `<dt>${r[0]}</dt><dd class="num">${esc(r[1])}</dd>`).join('');
}

/* ---------- company page ---------- */
function renderTimeline() {
  const v = co, evs = D.events.filter(e => e.vendor === v && diff(e.date) >= -SHOW_DAYS).sort(byDate);
  const fut = D.upcoming.filter(u => u.vendor === v && diff(u.date) >= 0).sort((a, b) => a.date < b.date ? 1 : -1);
  const shown = tAll ? evs : evs.slice(0, 10);
  let h = fut.length ? '<li class="mon">예정</li>' : '';
  h += fut.map(u => `<li class="fu"><div class="when num">${esc(md(u.date))}<small>${dday(u.date)}</small></div><span class="node fut"></span><div class="body fut"><b>${esc(u.title)}</b><span>${esc(u.detail)}</span></div></li>`).join('');
  h += `<li class="today"><span class="num">오늘 ${esc(md(today.toLocaleDateString('en-CA', {timeZone:'Asia/Seoul'})))}</span></li>`;
  let m = '';
  shown.forEach(e => {
    const k = e.date.slice(0, 7);
    if (k !== m) { m = k; h += `<li class="mon">${+k.slice(5)}월</li>`; }
    const cls = e.type === 'retire' ? 'ret' : e.type === 'feature' ? 'fx' : e.flagship ? 'flag' : '';
    h += `<li><div class="when num">${esc(md(e.date))}<small>${esc(ago(e.date))}</small></div><span class="node ${cls}${isNew(e) ? ' unread' : ''}" data-n="${esc(e.id)}"></span>${item(e, {noVendor:true, noDate:true})}</li>`;
  });
  if (evs.length > 10) h += `<li class="mon"><button class="more glass press" data-more="tl">${tAll ? '접기' : `${evs.length}건 모두 보기`}</button></li>`;
  $('#vtl').innerHTML = h;
}
function renderCo(v) {
  const evs = D.events.filter(e => e.vendor === v), fl = evs.filter(e => e.flagship).sort(byDate)[0];
  const ups = D.upcoming.filter(u => u.vendor === v && diff(u.date) >= 0).sort((a, b) => a.date < b.date ? -1 : 1);
  $('#v-co').className = 'view ' + VC[v];
  $('#ch').innerHTML = `<div class="ch-t"><span class="ch-art float">${logoOf(v)}</span><div><h1>${esc(D.vendors[v].name)}</h1><p>${esc(D.vendors[v].intro || '')}. 최신 플래그십은 <b>${esc(fl ? short(fl.model) : '—')}</b>${fl ? ` (${esc(md(fl.date))}, ${esc(ago(fl.date))})` : ''}입니다.</p></div></div>
    <div class="mini"><div class="glass">2주 출시<b class="num">${evs.filter(e => e.type === 'launch' && diff(e.date) >= -SHOW_DAYS).length}건</b></div><div class="glass">2주 기능·변경<b class="num">${evs.filter(e => e.type !== 'launch' && diff(e.date) >= -SHOW_DAYS).length}건</b></div><div class="glass">다음 예정 변경<b class="num">${ups[0] ? dday(ups[0].date) : '—'}</b></div></div>`;
  if (coFx) coFx.set($('#ch .ch-art fmr-emblem'));
  tAll = false; renderTimeline();
  const fls = D.flagships.filter(f => f.vendor === v);
  $('#cards').innerHTML = fls.map(f => { const so = src(f.src); return `<article class="card glass"><div class="card-h"><span class="card-art">${emblem(f.model, v)}</span><div><h3>${esc(f.model)}</h3><span class="ago">${esc(md(f.date))} · ${esc(ago(f.date))}</span></div></div><div class="px"><span>입력<b class="num">${f.in != null ? '$' + esc(f.in) : '—'}</b></span><span>출력<b class="num">${f.out != null ? '$' + esc(f.out) : '—'}</b></span><span>컨텍스트<b class="num sm">${esc(f.ctx)}</b></span></div><div style="font-size:13px;color:var(--mute)">이전 모델: ${esc(f.prev)}</div><ul>${(f.notes || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>${so ? extLink(so.url, '공식 발표 ↗') : ''}</article>`; }).join('') || '<div class="card glass empty">등록된 플래그십 정보가 없습니다.</div>';
  const ps = (D.prices || []).filter(p => p[1] === v), mx = Math.max(...ps.map(p => +p[3] || 0), 1);
  $('#price').innerHTML = ps.map(p => `<div class="pr"><span>${esc(nm(p[0]))}</span><div class="t"><span class="o" data-w="${(+p[3] || 0) / mx * 100}"></span><span class="i" data-w="${(+p[2] || 0) / mx * 100}"></span></div><span class="v num">$${esc(p[2])} / $${esc(p[3])}</span></div>`).join('') || '<div class="empty">가격 정보 없음</div>';
  grow('#price [data-w]');
  gIdx = 0; renderGains(fls); bIdx = 0; bAll = false; renderBench();
  if (dexCo !== v) { dexCo = v; dexSel = ''; dexF = 'all'; } renderDex();
}
/* ---------- model collection (도감): every model the tracker has a record of, numbered in order of appearance ---------- */
const SPEC_KO = (window.FMR_EMBLEM && FMR_EMBLEM.SPEC_KO) || {};
// one record can name several models: "GPT-6.2 Astra / Sol", "Claude Fable 5.2 / Mythos 5.2", "gemini-2.5-pro / flash"
function expand(model) {
  const parts = model.replace(/\s*\(([^)]+)\)/, ' $1').split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean), first = parts[0] || model;
  return parts.map((p, i) => {
    if (!i || /^(claude|gpt|gemini|genie)\b/i.test(p)) return p;
    if (/\d/.test(p)) return first.split(' ')[0] + ' ' + p;
    if (!first.includes(' ') && first.includes('-')) return first.slice(0, first.lastIndexOf('-') + 1) + p;
    return first.split(' ').slice(0, -1).join(' ') + ' ' + p;
  });
}
function dexOf(v) {
  const map = new Map();
  D.events.filter(e => e.vendor === v && (e.type === 'launch' || e.type === 'retire')).forEach(e => expand(e.model).forEach(n => {
    const k = n.toLowerCase(); if (!map.has(k)) map.set(k, {name: n, v, evs: []}); map.get(k).evs.push(e);
  }));
  const list = [...map.values()].map(x => {
    const k = x.name.toLowerCase();
    x.evs.sort(byDate);
    x.launch = x.evs.filter(e => e.type === 'launch').slice(-1)[0];
    x.retire = x.evs.find(e => e.type === 'retire');
    // a retiring model's scheduled date: its own name in the schedule, or its generation ("GPT-5.6" for GPT-5.6 Sol) when the schedule names only that
    const base = k.split(' ').length > 1 && /\d/.test(k.split(' ').slice(0, -1).join(' ')) ? k.split(' ').slice(0, -1).join(' ') : '';
    const hit = t => { t = t.toLowerCase(); return t.includes(k) || (x.evs.some(e => e.type === 'retire') && base && new RegExp('(^|[^\\w.])' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w.])').test(t)); };
    const ups = D.upcoming.filter(u => u.vendor === v && hit(u.title)).sort((a, b) => a.date < b.date ? -1 : 1);
    x.up = ups.find(u => diff(u.date) >= 0) || ups[ups.length - 1];
    x.retired = x.launch?.retiredModels?.includes(x.name);
    x.state = x.retire ? (x.up && diff(x.up.date) >= 0 ? 'soon' : 'gone') : x.retired ? 'gone' : 'live';
    x.price = (D.prices || []).find(p => p[0].toLowerCase() === k);
    x.flag = D.flagships.find(f => f.model.toLowerCase() === k);
    const lead = x.launch || x.retire;
    x.text = lead ? lead.summary || '' : '';
    x.spec = window.FMR_EMBLEM ? FMR_EMBLEM.specOf(x.name, x.text) : '';
    return x;
  });
  // the current lineup: names that follow the company's naming idea (element, sky body, literary form), newest version
  // of each; earlier versions and earlier generations drop out, and a lineup model's retirement still shows
  const F = window.FMR_EMBLEM, ver = x => vnum(F ? F.versionOf(x.name) : ''), best = new Map();
  list.forEach(x => { const fam = F ? F.familyOf(x.name, v) : ''; if (!fam) return; const b = best.get(fam); if (!b || ver(x) > ver(b) || (ver(x) === ver(b) && x.launch && !b.launch)) best.set(fam, x); });
  // a model a newer launch succeeds (Hydrogen, once Helium is out) stays in the lineup until a retirement is announced,
  // marked with its successor
  const succ = new Map(D.events.filter(e => e.vendor === v && e.type === 'launch' && Array.isArray(e.replaces)).flatMap(e => e.replaces.map(n => [n.toLowerCase(), short(e.model)])));
  list.length = 0; list.push(...best.values());
  list.forEach(x => { x.succ = succ.get(x.name.toLowerCase()) || ''; });
  list.sort((a, b) => (a.launch ? 1 : 0) - (b.launch ? 1 : 0) || (a.launch ? a.launch.date.localeCompare(b.launch.date) : a.name.localeCompare(b.name)));
  list.forEach((x, i) => { x.no = 'No.' + String(i + 1).padStart(3, '0'); });
  return list;
}
const stateLabel = x => x.state === 'live' ? '현역' : x.state === 'soon' ? `퇴역 ${dday(x.up.date)}` : x.retired || x.retire?.due ? '퇴역' : '퇴역 공지';
let dexSel = '', dexF = 'all', dexCo = '';
function renderDex() {
  const all = dexOf(co), live = all.filter(x => x.state === 'live').length;
  const shown = all.filter(x => dexF === 'all' || (dexF === 'live' ? x.state === 'live' : x.state !== 'live'));
  $('#dtabs').innerHTML = [['all', `전체 ${all.length}`], ['live', `현역 ${live}`], ['gone', `퇴역·예정 ${all.length - live}`]].map(([k, l]) => `<button type="button" aria-pressed="${dexF === k}" data-df="${k}">${l}</button>`).join('');
  $('#dex-lead').textContent = `지금 ${D.vendors[co].short} 라인업 ${all.length}종이에요. ${{google:'원소', openai:'하늘', anthropic:'문학 형식'}[co]} 이름을 쓰는 최신 모델만 담고, 이전 세대와 특화 모델은 뺐어요. 퇴역이 공지되면 카드에 표시돼요.`;
  $('#dtabs').hidden = all.every(x => x.state === 'live');
  if (!shown.some(x => x.name === dexSel)) { const top = D.events.filter(e => e.vendor === co && e.flagship).sort(byDate)[0], pick = (top && shown.find(x => x.name === short(top.model))) || shown.filter(x => x.state === 'live' && x.flag).slice(-1)[0] || shown.filter(x => x.state === 'live' && x.launch).slice(-1)[0] || shown[shown.length - 1]; dexSel = pick ? pick.name : ''; }
  $('#dex').innerHTML = shown.map(x => `<button type="button" class="dx${x.state !== 'live' ? ' gone' : ''}" data-dx="${esc(x.name)}" aria-pressed="${x.name === dexSel}" aria-controls="dexd">
    <span class="no num">${x.no}</span>${emblem(x.name, co, '', x.text)}<b>${esc(nm(x.name))}</b><small>${esc((window.FMR_EMBLEM && FMR_EMBLEM.codeOf(x.name)) || (x.launch ? md(x.launch.date) + ' 출시' : '출시 기록 없음'))}</small>
    <span class="tg ${x.state === 'live' ? 'ok' : 't-retire'}">${esc(stateLabel(x))}</span></button>`).join('') || '<div class="empty">이 조건의 모델이 없습니다.</div>';
  const x = shown.find(y => y.name === dexSel);
  if (!x) { $('#dexd').hidden = true; $('#dexd-in').innerHTML = ''; return; }
  $('#dexd').hidden = false; $('#dexd').className = 'dexd' + (x.state !== 'live' ? ' gone' : '');
  const code = window.FMR_EMBLEM ? FMR_EMBLEM.codeOf(x.name) : '', lead = x.launch || x.retire, desc = lead ? lead.plain || lead.summary || '' : '';
  const fact = (k, val) => val ? `<div>${k}<b>${val}</b></div>` : '';
  $('#dexd-in').innerHTML = `<div class="art"><span class="float">${emblem(x.name, co, 'big', x.text)}</span></div><div>
    <span class="no num">${x.no}</span><h3>${esc(x.name)}</h3>
    <div class="chips2">${code ? `<span class="pill">${esc(code)}</span>` : ''}${x.spec && SPEC_KO[x.spec] ? `<span class="pill">특화 · ${esc(SPEC_KO[x.spec])}</span>` : ''}<span class="tg ${x.state === 'live' ? 'ok' : 't-retire'}">${esc(stateLabel(x))}</span></div>
    ${desc ? `<p class="dsc">${esc(desc)}</p>` : ''}
    <div class="facts">${fact('첫 출시', x.launch ? `${esc(md(x.launch.date))} <small>${esc(ago(x.launch.date))}</small>` : '추적 이전')}${fact('가격 · 입력 / 출력', x.price ? `$${esc(x.price[2])} / $${esc(x.price[3])}` : '—')}${fact('컨텍스트', esc((x.flag && x.flag.ctx) || (x.launch && x.launch.facts && x.launch.facts.ctx) || ''))}${fact('이전 모델', esc((x.flag && x.flag.prev) || (x.launch && Array.isArray(x.launch.replaces) ? x.launch.replaces.join(', ') : '')))}${fact('후속 모델', esc(x.succ ? x.succ + ' 출시됨 · 종료일 미정' : ''))}${x.up ? fact('예정 변경', `${esc(md(x.up.date))} <small>${esc(x.up.title)}</small>`) : ''}</div>
    <h4>기록</h4><ol>${x.evs.map(e => { const so = src(e.src); return `<li><span class="num d">${esc(e.date.replace(/-/g, '.'))}</span><span class="tg t-${e.type}">${esc(typeLabel(e))}</span><span class="t">${esc(e.title)}</span>${so ? extLink(so.url, '출처 ↗', 'lnk2') : ''}</li>`; }).join('')}</ol></div>`;
  if (dexFx) dexFx.set($('#dexd .art fmr-emblem'));
}
function renderGains(fls) {
  $('#gtabs').innerHTML = fls.length > 1 ? fls.map((f, i) => `<button aria-pressed="${i === gIdx}" data-g="${i}">${esc(nm(f.prev))} → ${esc(nm(f.model))}</button>`).join('') : '';
  const f = fls[gIdx]; if (!f) { $('#gains').innerHTML = '<div class="empty">비교 데이터가 없습니다.</div>'; return; }
  let h = fls.length === 1 ? `<p class="note" style="margin:0 0 8px">${esc(f.prev)} → ${esc(f.model)}</p>` : '';
  if (f.pairs) h += f.pairs.map(p => { const a = +p[2], b = +p[3]; return `<div class="db"><div>${esc(p[0])}<small>${esc(p[1])}</small></div><div class="tr"><span class="bar" style="left:${a}%;width:0"></span><span class="p" style="left:${a}%"></span><span class="n" data-to="${b}" style="left:${a}%"></span></div><div class="d num">${esc(a)} → ${esc(b)}<br><b>${b >= a ? '+' : ''}${(b - a).toFixed(1)}pt</b></div></div>`; }).join('');
  if (f.deltas) h += `<div class="chips">${f.deltas.map(d => `<div class="dchip"><b class="num">${esc(d[1])}</b>${esc(d[0])}<br><span style="color:var(--mute)">${esc(d[2])}</span></div>`).join('')}</div><p class="note">공식 페이지에 절댓값이 텍스트로 없어 발표된 변화량만 표시합니다.</p>`;
  if (!f.pairs && !f.deltas) h = '<div class="empty">발표된 비교 수치가 없습니다.</div>';
  $('#gains').innerHTML = h;
  requestAnimationFrame(() => requestAnimationFrame(() => $$('#gains .db').forEach(r => { const n = r.querySelector('.n'), bar = r.querySelector('.bar'), a = parseFloat(r.querySelector('.p').style.left), to = +n.dataset.to; n.style.left = to + '%'; bar.style.left = Math.min(a, to) + '%'; bar.style.width = Math.abs(to - a) + '%'; })));
}
function renderBench() {
  const tbs = D.benchTables.filter(t => (t.vendor || t.models[0][1]) === co);
  $('#btabs').innerHTML = tbs.length > 1 ? tbs.map((t, i) => `<button aria-pressed="${i === bIdx}" data-bt="${i}">${esc(t.label)}</button>`).join('') : '';
  const t = tbs[bIdx]; if (!t) { $('#bench').innerHTML = '<div class="empty">이 회사가 발표한 벤치마크 표가 아직 없습니다.</div>'; return; }
  const so = src(t.src), rows = bAll ? t.rows : t.rows.slice(0, 6);
  $('#bench').innerHTML = (tbs.length === 1 ? `<p class="note" style="margin:0 0 10px">${esc(t.label)}</p>` : '') + '<div class="bgrid">' + rows.map(r => {
    const vals = r[2].filter(v => v != null).map(Number), mx = Math.max(...vals), mn = Math.min(...vals);
    const pct = v => r[1] === 'Elo' ? 40 + 60 * (v - mn) / ((mx - mn) || 1) : v;
    return `<div class="bt"><h4>${esc(r[0])}<span>${esc(r[1])}</span></h4>${t.models.map((m, i) => { const v = r[2][i]; return `<div class="br ${VC[m[1]] || ''} ${v === mx ? 'lead1' : ''}"><span>${esc(nm(m[0]))}</span>${v == null ? '<span class="na">표에 없음</span>' : `<div class="t"><div class="f num" data-w="${Math.min(100, pct(+v))}">${esc(v)}${r[1] === '%' ? '%' : ''}</div></div>`}</div>`; }).join('')}</div>`;
  }).join('') + '</div>' + (t.rows.length > 6 ? `<button class="more glass press" data-more="bench">${bAll ? '접기' : `벤치마크 ${t.rows.length}개 모두 보기`}</button>` : '') + `<p class="note">${esc(t.note)} ${so ? '출처: ' + extLink(so.url, esc(so.title)) : ''} · <a href="#compare" class="lnk-inline">다른 모델과 1:1 비교 →</a></p>`;
  grow('#bench .f');
}

/* ---------- router ---------- */
const TITLES = {watch:'감시 항목', news:'소식', compare:'모델 비교', prefs:'설정'};
function route() {
  const h = location.hash.slice(1);
  co = VS.includes(h) ? h : '';
  view = co ? 'co' : Object.keys(TITLES).includes(h) ? h : 'dash';
  $$('main>.view').forEach(s => { s.hidden = s.id !== 'v-' + view; });
  const t = co ? D.vendors[co].short : TITLES[view];
  document.title = t ? `${t} · 프런티어 모델 레이더` : '프런티어 모델 레이더';
  if (view !== 'dash') spotAuto(false);
  ({dash:renderDash, watch:renderWatch, news:renderNews, compare:renderCompare, prefs:renderPrefs, co:() => renderCo(co)})[view]();
  syncNav();
}
function toast(msg, delay) {
  setTimeout(() => { const t = document.createElement('div'); t.className = 'toast glass hi'; t.innerHTML = '<i></i><span></span>'; t.lastChild.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 4200); }, delay);
}

/* ---------- glass dropdown (listbox), reusable ---------- */
const drops = [];
function makeDrop(root, onPick) {
  const btn = root.querySelector('.dbtn'), menu = root.querySelector('.menu'); let opts = [...menu.querySelectorAll('[role=option]')];
  const api = {
    options(list) { // [{val,label,vendor}]
      menu.querySelectorAll('[role=option]').forEach(o => o.remove());
      list.forEach(x => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.dataset.val = x.val; if (x.vendor) b.className = VC[x.vendor]; b.innerHTML = (x.vendor ? '<span class="vt"></span>' : '') + '<span></span>'; b.lastChild.textContent = x.label; menu.appendChild(b); });
      opts = [...menu.querySelectorAll('[role=option]')];
    },
    set(val) { opts.forEach(o => o.setAttribute('aria-selected', o.dataset.val === val)); const cur = opts.find(o => o.dataset.val === val) || opts[0]; if (cur) root.querySelector('.dlabel').textContent = cur.textContent; },
    open(focusSel) { drops.forEach(d => d !== api && d.close(false)); menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); const cur = menu.querySelector('[aria-selected=true]') || opts[0]; lens(menu, cur); liquify(); if (focusSel && cur) cur.focus(); },
    close(refocus) { if (menu.hidden) return; menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); },
    root
  };
  btn.addEventListener('click', () => menu.hidden ? api.open(false) : api.close(false));
  btn.addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); api.open(true); } });
  menu.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) { api.close(true); onPick(o.dataset.val); } });
  menu.addEventListener('keydown', e => {
    const i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opts[Math.min(opts.length - 1, i + 1)].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opts[Math.max(0, i - 1)].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opts[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opts[opts.length - 1].focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') api.close(e.key === 'Escape');
  });
  menu.addEventListener('focusin', e => { const o = e.target.closest('[role=option]'); if (o) lens(menu, o); });
  drops.push(api);
  return api;
}
const typeDrop = makeDrop($('#nf-t'), v => { nf.t = v; nAll = false; renderNews(); });
const dropA = makeDrop($('#cmp-a'), v => { cmp.a = v; renderCompare(); });
const dropB = makeDrop($('#cmp-b'), v => { cmp.b = v; renderCompare(); });
document.addEventListener('pointerdown', e => drops.forEach(d => { if (!d.root.contains(e.target)) d.close(false); }));

/* ---------- events ---------- */
document.addEventListener('toggle', ev => { const d = ev.target; if (d.matches && d.matches('details.it') && d.open) markRead(d.dataset.id); }, true);
document.addEventListener('click', ev => {
  const star = ev.target.closest('[data-star]');
  if (star) { ev.preventDefault(); ev.stopPropagation(); toggleMark(star.dataset.star); return; }
  const t = ev.target.closest('[data-more],[data-nr],[data-nv],[data-th],[data-g],[data-bt],[data-pre],[data-open],[data-dot],[data-spot],[data-pickb],[data-dx],[data-df],#refresh'); if (!t) return;
  if (t.id === 'refresh') { reload(true); return; }
  if (t.dataset.pre !== undefined) { // dashboard tiles preset the news filter
    if (t.dataset.pre === 'unread') { nf.r = 'unread'; nf.t = ''; } else if (t.dataset.pre === 'launch') { nf.r = 'all'; nf.t = 'launch'; }
    if (t.getAttribute('href') === '#upbox') { ev.preventDefault(); $('#upbox').scrollIntoView({block:'center', behavior:prefs.calm ? 'auto' : 'smooth'}); }
    return;
  }
  if (t.dataset.open) { markRead(t.dataset.open); return; }
  if (t.dataset.dot !== undefined) { goSpot(+t.dataset.dot); spotAuto(false); return; }
  if (t.dataset.spot) { goSpot(spot + (+t.dataset.spot)); spotAuto(false); return; }
  if (t.dataset.pickb) { cmp.b = t.dataset.pickb; renderCompare(); return; }
  if (t.dataset.df) { dexF = t.dataset.df; renderDex(); return; }
  if (t.dataset.dx) { dexSel = t.dataset.dx; renderDex(); if (innerWidth < 1100) $('#dexd').scrollIntoView({block:'nearest', behavior:prefs.calm ? 'auto' : 'smooth'}); return; }
  if (t.dataset.more === 'bench') { bAll = !bAll; renderBench(); }
  else if (t.dataset.more === 'news') { nAll = !nAll; renderNews(); }
  else if (t.dataset.more === 'tl') { tAll = !tAll; renderTimeline(); }
  else if (t.dataset.nr) { nf.r = t.dataset.nr; nAll = false; renderNews(); }
  else if (t.dataset.nv !== undefined) { nf.v = t.dataset.nv; nAll = false; renderNews(); }
  else if (t.dataset.th) { prefs.theme = t.dataset.th; savePrefs(); renderPrefs(); }
  else if (t.dataset.g !== undefined) { gIdx = +t.dataset.g; renderGains(D.flagships.filter(f => f.vendor === co)); }
  else if (t.dataset.bt !== undefined) { bIdx = +t.dataset.bt; bAll = false; renderBench(); }
});
/* ---------- particle field round an emblem ----------
   Used by the dashboard spotlight and the company page header. The model's colours orbit its emblem across the whole
   card, after the emblems' own method: each particle follows a moving target on its own tilted orbit (springy, with a
   little drift), glows, and leaves a short trail. A new model scatters them outward and they settle back in its
   colours; the pointer pushes them aside. A field runs only while its card is on screen, and stands still with the
   calm setting or reduced motion.
   anchor(emblem, cardRect) gives the emblem's centre within the card; count(width) the number of particles. */
function makeOrbitFx(box, cv, {anchor, count = w => w < 640 ? 150 : 300, alpha = 1} = {}) {
  const cx = box && cv && cv.getContext('2d');
  if (!cx) return {set() {}, run() {}};
  const TAU = Math.PI * 2, RM = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, DPR = 1, N = 0, on = false, vis = false, last = 0, t = 0, ctr = [0, 0], Rmax = 300, sq = .58, key = '', spr = [], dark = false, tx = 0, ty = 0, emb = null;
  let P, V, R, TH, SP, C, S, PH;
  const ptr = {x: 0, y: 0, on: false};
  const lum = h => { const n = parseInt(h.slice(1), 16); return (.2126 * (n >> 16) + .7152 * (n >> 8 & 255) + .0722 * (n & 255)) / 255; };
  function sprite(hex) { // bright core, soft halo; on a light card the core keeps its colour instead of going white
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), n = parseInt(hex.slice(1), 16), r = n >> 16, gg = n >> 8 & 255, b = n & 255, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, dark ? `rgba(${(r + 255) >> 1},${(gg + 255) >> 1},${(b + 255) >> 1},1)` : `rgba(${r},${gg},${b},1)`);
    gr.addColorStop(.22, `rgba(${r},${gg},${b},.9)`); gr.addColorStop(.5, `rgba(${r},${gg},${b},.22)`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return c;
  }
  function place() { // where the emblem sits in the card, and how far the orbits reach
    const br = box.getBoundingClientRect();
    const a = emb && emb.isConnected && W ? anchor(emb, br) : null;
    ctr = a || [W * .78, H * .45];
    Rmax = Math.max(W - ctr[0], ctr[0] * .8, H * .9);
    sq = Math.max(.3, Math.min(.58, (Math.max(ctr[1], H - ctr[1]) + 20) / Rmax)); // flatter orbits in a short card
  }
  function target(i) { // a tilted orbit round the emblem, breathing a little, with a slow drift off it
    const r = R[i] * Rmax * (1 + .05 * Math.sin(t * .7 + PH[i]));
    tx = ctr[0] + Math.cos(TH[i]) * r + Math.sin(t * .4 + PH[i] * 3) * 14;
    ty = ctr[1] + Math.sin(TH[i]) * r * sq + Math.cos(t * .5 + PH[i] * 2) * 10;
  }
  function snap() { for (let i = 0; i < N; i++) { target(i); P[i * 2] = tx; P[i * 2 + 1] = ty; V[i * 2] = V[i * 2 + 1] = 0; } } // a still frame sits on the orbits
  function size() {
    const r = box.getBoundingClientRect(); if (!r.width) return;
    W = r.width; H = r.height; DPR = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    place();
    const n = count(W);
    if (n !== N) {
      N = n; P = new Float32Array(N * 2); V = new Float32Array(N * 2); R = new Float32Array(N); TH = new Float32Array(N); SP = new Float32Array(N); C = new Uint8Array(N); S = new Float32Array(N); PH = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        R[i] = .1 + .9 * Math.random() ** .75; TH[i] = Math.random() * TAU; SP[i] = .5 / Math.sqrt(R[i] + .05); S[i] = .7 + 1.6 * Math.random() ** 2; PH[i] = Math.random() * TAU; C[i] = (Math.random() * 4) | 0;
        target(i); P[i * 2] = tx; P[i * 2 + 1] = ty;
      }
    }
    if (!on) snap();
    draw(false);
  }
  function step(dt) {
    const f = Math.min(2.5, dt * 60);
    for (let i = 0; i < N; i++) {
      TH[i] += SP[i] * .24 * dt; target(i);
      const j = i * 2; let ax = (tx - P[j]) * .012, ay = (ty - P[j + 1]) * .012;
      if (ptr.on) { const dx = P[j] - ptr.x, dy = P[j + 1] - ptr.y, d2 = dx * dx + dy * dy; if (d2 < 12100 && d2 > 1) { const d = Math.sqrt(d2), k = (1 - d / 110) * 1.6; ax += dx / d * k; ay += dy / d * k; } }
      V[j] = V[j] * (1 - .085 * f) + ax * f; V[j + 1] = V[j + 1] * (1 - .085 * f) + ay * f;
      P[j] += V[j] * f; P[j + 1] += V[j + 1] * f;
    }
  }
  function draw(trail) {
    if (!N || !spr.length) return;
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (trail) { cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = 'rgba(0,0,0,.36)'; cx.fillRect(0, 0, W, H); } else cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    const base = (dark ? .42 : .3) * alpha, k = spr.length;
    for (let i = 0; i < N; i++) {
      const x = P[i * 2], y = P[i * 2 + 1], d = Math.hypot(x - ctr[0], (y - ctr[1]) / sq) / Rmax, s = S[i] * (dark ? 3.2 : 2.6) * (R[i] < .25 ? 1.25 : 1);
      cx.globalAlpha = base * (d < .55 ? 1 : Math.max(.12, 1 - (d - .55) * 1.6));
      cx.drawImage(spr[C[i] % k], x - s, y - s, 2 * s, 2 * s);
    }
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
  }
  function frame(now) {
    if (!on) return;
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; t += dt;
    step(dt); draw(true); requestAnimationFrame(frame);
  }
  function run() {
    const want = vis && !prefs.calm && !RM.matches;
    if (want && !on) { on = true; last = performance.now(); requestAnimationFrame(frame); }
    else if (!want) { on = false; snap(); draw(false); }
  }
  function set(el) { // a model's emblem: its colours, and a scatter outward that settles back into orbit
    emb = el || null;
    const m = (el && el.dataset.m) || '', v = el && el.dataset.v, nd = document.documentElement.dataset.ui === 'dark', k = v + '|' + m + '|' + nd;
    if (k === key) { place(); return; }
    const fresh = key.split('|').slice(0, 2).join('|') !== v + '|' + m;
    key = k; dark = nd;
    const p = window.FMR_EMBLEM && m ? FMR_EMBLEM.paletteOf(m, v) : ['#7f9bff'];
    let pal = dark ? p : p.filter(h => lum(h) < .8); if (!pal.length) pal = [p[0]];
    spr = pal.map(sprite); place();
    if (fresh && N && on) for (let i = 0; i < N; i++) { const j = i * 2, dx = P[j] - ctr[0], dy = P[j + 1] - ctr[1], d = Math.hypot(dx, dy) || 1, s = 4 + Math.random() * 6; V[j] += dx / d * s; V[j + 1] += dy / d * s; }
    if (!on) { snap(); draw(false); }
  }
  box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.on = true; }, {passive: true});
  box.addEventListener('pointerleave', () => { ptr.on = false; });
  new ResizeObserver(() => size()).observe(box);
  if (typeof IntersectionObserver === 'function') new IntersectionObserver(es => { vis = es[es.length - 1].isIntersecting; run(); }, {threshold: .05}).observe(box);
  if (RM.addEventListener) RM.addEventListener('change', run);
  return {set, run};
}
const slideEmb = s => s && s.querySelector('.sl-art fmr-emblem');
// the spotlight slides scroll sideways, so its emblem is placed by where it sits within its slide
spotFx = makeOrbitFx($('#spot'), $('#spot-fx'), {anchor: (e, br) => { const s = e.closest('.slide'), sr = s.getBoundingClientRect(), er = e.getBoundingClientRect(); return [er.left - sr.left + er.width / 2, er.top - br.top + er.height / 2]; }});
const inCard = (e, br) => { const er = e.getBoundingClientRect(); return [er.left - br.left + er.width / 2, er.top - br.top + er.height / 2]; };
coFx = makeOrbitFx($('#chbox'), $('#ch-fx'), {anchor: inCard, count: w => w < 640 ? 90 : 180});
dexFx = makeOrbitFx($('#dexd'), $('#dexd-fx'), {anchor: inCard, count: w => w < 640 ? 110 : 220});
// the spotlight follows swipes too: whichever slide sits in view becomes current
let spotScroll = 0;
$('#spot-track').addEventListener('scroll', () => { clearTimeout(spotScroll); spotScroll = setTimeout(() => { const t = $('#spot-track'), i = Math.round(t.scrollLeft / (t.clientWidth || 1)); if (i !== spot && t.children[i]) { spot = i; $('#spot-n').textContent = `${String(i + 1).padStart(2, '0')} / ${String(t.children.length).padStart(2, '0')}`; $$('#spot-dots button').forEach((b, k) => b.setAttribute('aria-current', k === i)); if (spotFx) spotFx.set(slideEmb(t.children[i])); } }, 120); }, {passive:true});
$('#spot').addEventListener('pointerenter', () => spotAuto(false));
$('#spot').addEventListener('pointerleave', () => spotAuto(true));
$('#spot').addEventListener('focusin', () => spotAuto(false));
$('#spot').addEventListener('keydown', e => { if (e.key === 'ArrowRight') { goSpot(spot + 1); spotAuto(false); } else if (e.key === 'ArrowLeft') { goSpot(spot - 1); spotAuto(false); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') drops.forEach(d => d.close(true));
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
  if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (location.hash !== '#news') location.hash = 'news'; setTimeout(() => $('#nf-q').focus(), 50); }
});

/* ---------- liquid glass: real refraction (Chrome, Edge and other Chromium browsers) ----------
   Chromium can run an SVG filter through backdrop-filter. Each glass gets a displacement map drawn
   for its own size: neutral in the middle, and along the rim it pulls the backdrop from nearer the
   centre, so whatever passes behind the glass bends at the edge like thick glass. The backdrop is
   also lightly blurred and saturated inside the same filter. Other engines keep the CSS frosted glass. */
const LIQUID = !!(navigator.userAgentData && navigator.userAgentData.brands && navigator.userAgentData.brands.some(b => /Chromium/.test(b.brand)))
  && !matchMedia('(prefers-reduced-transparency: reduce)').matches;
const SVGNS = 'http://www.w3.org/2000/svg';
const filters = new Map(), watched = new WeakSet();
let defs = null, lqQueued = 0;
function edgeMap(w, h, r, band) {
  const k = .5, W = Math.max(4, Math.round(w * k)), H = Math.max(4, Math.round(h * k)), R = Math.min(r * k, W / 2, H / 2), B = band * k;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + .5 - W / 2, py = y + .5 - H / 2, qx = Math.abs(px) - (W / 2 - R), qy = Math.abs(py) - (H / 2 - R);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
    const depth = R - out - Math.min(Math.max(qx, qy), 0); // distance in from the rounded rim
    let dx = 0, dy = 0;
    if (depth >= 0 && depth < B) {
      let nx, ny; // outward normal of the rim
      if (qx > 0 && qy > 0) { nx = ox / out * Math.sign(px); ny = oy / out * Math.sign(py); }
      else if (qx > qy) { nx = Math.sign(px); ny = 0; } else { nx = 0; ny = Math.sign(py); }
      const t = 1 - depth / B, m = t * t * (3 - 2 * t); // smooth, strongest right at the rim
      dx = -nx * m; dy = -ny * m;
    }
    // the whole pane also acts as a weak convex lens: sample slightly toward the centre (magnify)
    if (depth >= 0) { dx = Math.max(-1, Math.min(1, dx - px / (W / 2) * .14)); dy = Math.max(-1, Math.min(1, dy - py / (H / 2) * .14)); }
    const i = (y * W + x) * 4; d[i] = 128 + dx * 127; d[i + 1] = 128 + dy * 127; d[i + 2] = 128; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
function el(name, attrs) { const n = document.createElementNS(SVGNS, name); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; }
function filterFor(w, h, r, soft) {
  const key = `${w}x${h}r${r}b${soft}`;
  if (filters.has(key)) return filters.get(key);
  if (!defs || filters.size > 160) { // start a fresh set if sizes have piled up
    if (defs) defs.parentNode.remove();
    filters.clear();
    const svg = el('svg', {width:0, height:0, 'aria-hidden':'true', focusable:'false'}); svg.style.position = 'absolute';
    defs = el('defs', {}); svg.appendChild(defs); document.body.appendChild(svg);
  }
  const id = 'lg' + Math.random().toString(36).slice(2, 8), band = Math.min(46, Math.min(w, h) * .42), scale = Math.round(Math.min(90, band * 2));
  const f = el('filter', {id, x:0, y:0, width:w, height:h, filterUnits:'userSpaceOnUse', primitiveUnits:'userSpaceOnUse', 'color-interpolation-filters':'sRGB'});
  f.append(
    el('feGaussianBlur', {in:'SourceGraphic', stdDeviation:soft, result:'soft'}),
    el('feImage', {href:edgeMap(w, h, r, band), x:0, y:0, width:w, height:h, preserveAspectRatio:'none', result:'map'}),
    el('feDisplacementMap', {in:'soft', in2:'map', scale, xChannelSelector:'R', yChannelSelector:'G', result:'bent'}),
    el('feColorMatrix', {in:'bent', type:'saturate', values:1.1})
  );
  defs.appendChild(f); filters.set(key, id);
  return id;
}
const gro = new ResizeObserver(() => queueLiquid());
function liquify() {
  if (!LIQUID) return;
  for (const g of $$('.glass')) {
    if (!watched.has(g)) { watched.add(g); gro.observe(g); }
    if (!g.getClientRects().length) continue;
    const w = Math.round(g.offsetWidth), h = Math.round(g.offsetHeight);
    if (!w || !h || w * h > 520000) { // very large panels keep the plain frosted glass
      if (g.dataset.lg) { g.style.removeProperty('backdrop-filter'); g.style.removeProperty('-webkit-backdrop-filter'); delete g.dataset.lg; }
      continue;
    }
    const r = Math.round(Math.min(parseFloat(getComputedStyle(g).borderTopLeftRadius) || 0, w / 2, h / 2));
    const soft = g.matches('.menu,.toast') ? 10 : 3; // menus and toasts sit over text: keep them more frosted
    const key = `${w}x${h}r${r}b${soft}`;
    if (g.dataset.lg === key) continue;
    const id = filterFor(w, h, r, soft);
    g.style.setProperty('backdrop-filter', `url(#${id})`); g.style.setProperty('-webkit-backdrop-filter', `url(#${id})`);
    g.dataset.lg = key;
  }
}
function queueLiquid() { if (!lqQueued) lqQueued = requestAnimationFrame(() => { lqQueued = 0; liquify(); }); }
if (LIQUID) {
  document.documentElement.classList.add('liquid');
  new MutationObserver(queueLiquid).observe(document.querySelector('main'), {childList:true, subtree:true});
  new MutationObserver(queueLiquid).observe($('#toasts'), {childList:true});
}
$('#nf-q').addEventListener('input', e => { nf.q = e.target.value.slice(0, 60); nAll = false; renderNews(); });
$('#p-calm').addEventListener('change', e => { prefs.calm = e.target.checked; savePrefs(); spotAuto(!prefs.calm); });
$$('[data-pv]').forEach(c => c.addEventListener('change', () => { const v = c.dataset.pv; prefs.vendors = c.checked ? [...new Set([...prefs.vendors, v])] : prefs.vendors.filter(x => x !== v); savePrefs(); renderBadge(); }));
$('#p-reset').addEventListener('click', () => { seen = D.events.filter(e => diff(e.date) < -10).map(e => e.id); ls.set('fmr-seen', seen); renderBadge(); toast('읽음 기록을 초기화했습니다', 0); });
$('#readall').addEventListener('click', () => { seen = [...new Set([...seen, ...D.events.filter(want).map(e => e.id)])]; ls.set('fmr-seen', seen); renderNews(); toast('모두 읽음으로 표시했습니다', 0); });
const mq = matchMedia('(prefers-color-scheme: dark)');
if (mq.addEventListener) mq.addEventListener('change', () => { if (prefs.theme === 'auto') applyPrefs(); });
window.addEventListener('hashchange', () => { drops.forEach(d => d.close(false)); route(); window.scrollTo(0, 0); });
let raf = 0;
document.addEventListener('pointermove', ev => {
  if (raf || prefs.calm) return;
  raf = requestAnimationFrame(() => { raf = 0; const g = ev.target.closest && ev.target.closest('.glass'); if (!g) return; const r = g.getBoundingClientRect(); g.style.setProperty('--mx', (ev.clientX - r.left) + 'px'); g.style.setProperty('--my', (ev.clientY - r.top) + 'px'); });
}, {passive:true});
const ro = new ResizeObserver(() => { syncNav(); if (view === 'dash') goSpot(spot, true); });

// a version as a number that orders per part: 5.10 is newer than 5.9
const vnum = v => { const [a, b] = String(v || '').split('.'); return (parseInt(a, 10) || 0) * 1000 + (parseInt(b, 10) || 0); };
/* ---------- boot / refresh ---------- */
// only the current generation stays on the page: when a newer version of the same family (an element, sky body or
// literary form) has launched, the older one's records are history and leave the news and timelines, and so does a
// retirement notice for a model that never launched here. A model announced as a successor's predecessor (Hydrogen,
// once Helium is out) stays until its own retirement is announced
function pruneOld(d) {
  const F = window.FMR_EMBLEM; if (!F) return d;
  const ver = n => vnum(F.versionOf(n)), newest = new Map(), launched = new Set();
  d.events.forEach(e => { if (e.type === 'launch') expand(e.model).forEach(n => { launched.add(n.toLowerCase()); const f = F.familyOf(n, e.vendor); if (f) newest.set(e.vendor + f, Math.max(newest.get(e.vendor + f) || 0, ver(n))); }); });
  const current = (n, e) => { const f = F.familyOf(n, e.vendor); return f ? ver(n) >= (newest.get(e.vendor + f) || 0) : e.type === 'launch' || launched.has(n.toLowerCase()); };
  const gone = new Set(d.events.filter(e => e.type !== 'feature' && !expand(e.model).some(n => current(n, e))).map(e => e.id));
  d.events = d.events.filter(e => !gone.has(e.id)); d.upcoming = (d.upcoming || []).filter(u => !gone.has(u.src));
  return d;
}
function setData(d) {
  if (!d || !Array.isArray(d.events)) throw new Error('형식 오류');
  D = pruneOld(d);
  $('#chk').textContent = checkedAgo();
  $('#sidestat').textContent = `${D.schedule || '자동 점검'} · ${checkedAgo()}`;
}
function load() { return fetch('data.json', {cache:'no-store', credentials:'same-origin'}).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }); }
function reload(manual) {
  const btn = $('#refresh'); btn.classList.add('spin'); const before = D ? D.events.length : 0;
  load().then(d => { setData(d); renderBadge(); route(); const n = D.events.length - before; if (manual) toast(n > 0 ? `새 소식 ${n}건을 불러왔습니다` : '이미 최신 데이터예요', 0); })
    .catch(() => { if (manual) toast('데이터를 다시 불러오지 못했습니다', 0); })
    .finally(() => setTimeout(() => btn.classList.remove('spin'), 500));
}
load().then(d => {
  setData(d);
  seen = ls.get('fmr-seen', null);
  if (!Array.isArray(seen)) { firstVisit = true; seen = D.events.filter(e => diff(e.date) < -10).map(e => e.id); ls.set('fmr-seen', seen); }
  seen = seen.filter(x => typeof x === 'string');
  marks = marks.filter(x => typeof x === 'string' && D.events.some(e => e.id === x));
  const n = renderBadge();
  route(); ro.observe(document.body); liquify();
  if (n) toast(`${firstVisit ? '최근 10일' : '읽지 않은'} 소식 ${n}건`, 700);
}).catch(err => { $('#d-lead').textContent = '데이터를 불러오지 못했습니다 (' + String(err.message).slice(0, 40) + '). 잠시 후 새로고침해 주세요.'; });
})();
