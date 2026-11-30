'use strict';
/* Model emblems, generated from the model's name.
   Each company's naming motif drives the picture, and the company mark sits on every tile:
   - Google Gemini 4 models are named after elements: a periodic-table tile with that element's Bohr shells,
     the Gemini sparkle as the nucleus, electrons in the gas's emission colour.
   - OpenAI GPT-6 models are named after sky bodies (Astra star, Sol sun, Terra earth, Luna moon): a night tile.
   - Anthropic Claude models are named after literary forms (Haiku, Sonnet, Opus, Fable, Mythos): a paper tile.
     Opus is read as the magnum opus of that ladder (short poem, 14-line poem, the great work): a closed thick volume.
   What a model specialises in (security, research, voice, video, speed...) adds a small badge.
   A model the tracker has never seen gets a tile by the same rules: a new element, sky word or literary form
   is looked up in the tables below; anything else falls back to the company mark with its version number. */
(() => {
const f1 = n => (Math.round(n * 10) / 10).toString();
const escx = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function seedOf(s) { let h = 2166136261; for (const c of s.toLowerCase()) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngOf(seed) { let a = seed || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let uid = 0;

/* ---------- lookup tables ---------- */
// symbol, English name, Korean name; index + 1 = atomic number
const EL = ('H Hydrogen 수소|He Helium 헬륨|Li Lithium 리튬|Be Beryllium 베릴륨|B Boron 붕소|C Carbon 탄소|N Nitrogen 질소|O Oxygen 산소|F Fluorine 플루오린|Ne Neon 네온|' +
  'Na Sodium 나트륨|Mg Magnesium 마그네슘|Al Aluminium 알루미늄|Si Silicon 규소|P Phosphorus 인|S Sulfur 황|Cl Chlorine 염소|Ar Argon 아르곤|K Potassium 칼륨|Ca Calcium 칼슘|' +
  'Sc Scandium 스칸듐|Ti Titanium 타이타늄|V Vanadium 바나듐|Cr Chromium 크로뮴|Mn Manganese 망가니즈|Fe Iron 철|Co Cobalt 코발트|Ni Nickel 니켈|Cu Copper 구리|Zn Zinc 아연|' +
  'Ga Gallium 갈륨|Ge Germanium 저마늄|As Arsenic 비소|Se Selenium 셀레늄|Br Bromine 브로민|Kr Krypton 크립톤|Rb Rubidium 루비듐|Sr Strontium 스트론튬|Y Yttrium 이트륨|Zr Zirconium 지르코늄|' +
  'Nb Niobium 나이오븀|Mo Molybdenum 몰리브데넘|Tc Technetium 테크네튬|Ru Ruthenium 루테늄|Rh Rhodium 로듐|Pd Palladium 팔라듐|Ag Silver 은|Cd Cadmium 카드뮴|In Indium 인듐|Sn Tin 주석|' +
  'Sb Antimony 안티모니|Te Tellurium 텔루륨|I Iodine 아이오딘|Xe Xenon 제논').split('|').map((s, i) => { const [sym, en, ko] = s.split(' '); return {z: i + 1, sym, en, ko}; });
// glow of the gas or the look of the solid
const GLOW = {H:'#ff4fa8', He:'#ffb07a', Ne:'#ff5b2e', Ar:'#a98bff', Kr:'#dfe8ff', Xe:'#6aa6ff', N:'#a07bff', O:'#6fd0ff', C:'#3d4450', Si:'#7d8796', Fe:'#b86b45', Cu:'#d9773f', Ag:'#d7dde6', Na:'#ffcb3d', Li:'#ff4060'};
// OpenAI sky words
const SKY = {sol:'sun', helios:'sun', terra:'earth', gaia:'earth', luna:'moon', selene:'moon', astra:'star', stella:'star', nova:'star', vega:'star', sirius:'star', polaris:'star', orion:'star',
  mars:'planet', venus:'planet', jupiter:'planet', saturn:'ringed', mercury:'planet', neptune:'planet', comet:'comet', aurora:'aurora'};
const SKY_KO = {sun:'태양', earth:'지구', moon:'달', star:'별', planet:'행성', ringed:'고리 행성', comet:'혜성', aurora:'오로라'};
const SKY_NAME = {sol:'Sol · 태양', terra:'Terra · 지구', luna:'Luna · 달', astra:'Astra · 라틴어로 별', nova:'Nova · 새 별'};
// Anthropic literary forms: Japanese verse, European verse, the work itself, the tale
const LIT = {haiku:'haiku', tanka:'haiku', senryu:'haiku', sonnet:'sonnet', ode:'sonnet', elegy:'sonnet', ballad:'sonnet', villanelle:'sonnet',
  opus:'opus', magnum:'opus', fable:'fable', parable:'fable', tale:'fable', saga:'fable', mythos:'mythos', myth:'mythos', legend:'mythos', epic:'mythos'};
const LIT_NAME = {haiku:'Haiku · 일본 17음 정형시', sonnet:'Sonnet · 유럽 14행 정형시', opus:'Opus · 작품', fable:'Fable · 우화', mythos:'Mythos · 신화'};
// what a model is for: from its name, or from its summary when one is given
// [badge, pattern on the model name, stricter pattern on its summary (null: name only)]
const SPEC = [['shield', /\b(cyber|security|mythos)\b/i, /cyber|보안 특화/i], ['helix', /\b(rosalind|bio)\b/i, /생명과학|life science/i], ['wave', /\b(live|voice|audio|tts|speech|transcribe)\b/i, /음성 (대화|모델)/],
  ['play', /\b(omni|video|veo)\b/i, /영상 생성|video generation/i], ['globe', /\b(genie|world)\b/i, /월드 모델|world model/i], ['branch', /\bdecision\b/i, null], ['frame', /\b(image|imagen)\b/i, null],
  ['bolt', /\b(flash|mini|nano|lite|hydrogen|haiku|terra)\b/i, null], ['bubble', /\bchat\b/i, null]];

const words = m => m.split(/[\s/·()-]+/).filter(Boolean);
const versionOf = m => (m.match(/\b\d+(?:\.\d+)?\b/) || [''])[0];
function elementOf(model) { for (const w of words(model)) { const e = EL.find(x => x.en.toLowerCase() === w.toLowerCase()); if (e) return e; } return null; }
function skyOf(model) { for (const w of words(model)) if (SKY[w.toLowerCase()]) return {word: w.toLowerCase(), kind: SKY[w.toLowerCase()]}; return null; }
function litOf(model) { for (const w of words(model)) if (LIT[w.toLowerCase()]) return {word: w.toLowerCase(), kind: LIT[w.toLowerCase()]}; return null; }
function specOf(model, text) { const s = SPEC.find(([, re]) => re.test(model)) || (text ? SPEC.find(([, , re]) => re && re.test(text)) : null); return s ? s[0] : ''; }

// shells by the Madelung order: right for the light elements these names use
function shells(z) {
  const order = [[1, 2], [2, 2], [2, 6], [3, 2], [3, 6], [4, 2], [3, 10], [4, 6], [5, 2], [4, 10], [5, 6]];
  const n = {}; let left = z;
  for (const [sh, cap] of order) { if (left <= 0) break; const k = Math.min(cap, left); n[sh] = (n[sh] || 0) + k; left -= k; }
  return Object.keys(n).sort().map(k => n[k]);
}

/* ---------- shared pieces ---------- */
const sparkle = (cx, cy, r, fill, inner = .26) => { let d = ''; for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + i * Math.PI / 2, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); if (!i) { d += `M${f1(x)} ${f1(y)}`; continue; } const m = a - Math.PI / 4; d += `Q${f1(cx + r * inner * Math.cos(m))} ${f1(cy + r * inner * Math.sin(m))} ${f1(x)} ${f1(y)}`; } return `<path d="${d}Z" fill="${fill}"/>`; };
// the OpenAI mark, simplified: six rounded links laid around a hexagon, each overlapping the next
const rosette = (cx, cy, r, stroke, w) => { let s = ''; const bw = r * .46, bh = r * 1.02; for (let i = 0; i < 6; i++) s += `<rect x="${f1(cx + r * .06)}" y="${f1(cy - bh * .82)}" width="${f1(bw)}" height="${f1(bh)}" rx="${f1(bw / 2)}" fill="none" stroke="${stroke}" stroke-width="${f1(w)}" transform="rotate(${i * 60} ${f1(cx)} ${f1(cy)})"/>`; return s; };
const burst = (cx, cy, r, fill, n = 12, seed = 1) => { const rnd = rngOf(seed); let s = ''; for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n - Math.PI / 2, l = r * (.72 + rnd() * .28), w = r * .16; const x1 = cx + l * Math.cos(a), y1 = cy + l * Math.sin(a); s += `<line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(x1)}" y2="${f1(y1)}" stroke="${fill}" stroke-width="${f1(w)}" stroke-linecap="round"/>`; } return s; };
function badge(kind, x, y, col) {
  const g = (inner) => `<g transform="translate(${x} ${y})"><circle r="17" fill="#fff" fill-opacity=".92"/><circle r="17" fill="none" stroke="${col}" stroke-opacity=".35" stroke-width="1.5"/><g fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${inner}</g></g>`;
  switch (kind) {
    case 'shield': return g('<path d="M0 -9 L8 -6 V0 C8 6 4 9 0 11 C-4 9 -8 6 -8 0 V-6 Z"/>');
    case 'helix': return g('<path d="M-6 -10 C6 -4 6 4 -6 10 M6 -10 C-6 -4 -6 4 6 10 M-4 -5 H4 M-4 5 H4"/>');
    case 'wave': return g('<path d="M-10 0 V0 M-5 -6 V6 M0 -10 V10 M5 -6 V6 M10 -2 V2"/>');
    case 'play': return g('<path d="M-4 -7 L7 0 L-4 7 Z" fill="' + col + '"/>');
    case 'globe': return g('<circle r="9"/><path d="M-9 0 H9 M0 -9 C5 -4 5 4 0 9 C-5 4 -5 -4 0 -9"/>');
    case 'branch': return g('<path d="M-8 8 V-2 C-8 -6 -4 -8 0 -8 H8 M-8 2 C-8 -2 -4 -2 0 -2 H8 M5 -11 L8 -8 L5 -5"/>');
    case 'frame': return g('<rect x="-9" y="-7" width="18" height="14" rx="2"/><path d="M-9 4 L-3 -1 L2 3 L5 0 L9 4"/>');
    case 'bolt': return g('<path d="M2 -11 L-6 2 H0 L-2 11 L6 -2 H0 Z" fill="' + col + '"/>');
    case 'bubble': return g('<path d="M-9 -6 H9 V5 H-1 L-6 9 V5 H-9 Z"/>');
    default: return '';
  }
}
function tile(id, top, bottom, rim) {
  return `<defs><linearGradient id="${id}t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <rect x="4" y="4" width="192" height="192" rx="46" fill="url(#${id}t)"/>
    <path d="M8 50 Q8 8 50 8 H150 Q192 8 192 50 V70 Q100 100 8 70 Z" fill="url(#${id}g)"/>
    <rect x="4.75" y="4.75" width="190.5" height="190.5" rx="45.3" fill="none" stroke="${rim}" stroke-width="1.5"/>`;
}
const label = (x, y, txt, size, fill, anchor = 'start', weight = 800) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,system-ui,sans-serif" letter-spacing="-.5">${escx(txt)}</text>`;

/* ---------- Gemini: periodic-table tile + Bohr atom with the sparkle as nucleus ---------- */
function gemini(model, id, rnd, spec) {
  const el = elementOf(model), v = versionOf(model);
  let s = tile(id, '#f4f8ff', '#dbe7ff', 'rgba(80,120,220,.35)');
  s += `<defs><linearGradient id="${id}n" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f8bff"/><stop offset=".55" stop-color="#7a5cff"/><stop offset="1" stop-color="#c25cff"/></linearGradient></defs>`;
  if (el) {
    const sh = shells(el.z), glow = GLOW[el.sym] || '#5b8cff', n = sh.length, rMax = 58, rMin = 24, cx = 100, cy = 96;
    sh.forEach((cnt, i) => {
      const r = n === 1 ? 40 : rMin + (rMax - rMin) * i / (n - 1);
      s += `<circle cx="${cx}" cy="${cy}" r="${f1(r)}" fill="none" stroke="#5170c8" stroke-opacity=".34" stroke-width="1.6"/>`;
      const shown = Math.min(cnt, 18), off = rnd() * Math.PI * 2;
      for (let k = 0; k < shown; k++) { const a = off + k * 2 * Math.PI / shown, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="6.4" fill="${glow}" fill-opacity=".28"/><circle cx="${f1(x)}" cy="${f1(y)}" r="3.6" fill="${glow}"/>`; }
    });
    s += sparkle(cx, cy, 19, `url(#${id}n)`);
    s += label(22, 40, String(el.z), 24, '#2a3a6a', 'start', 700);
    s += label(100, 182, el.sym, 30, '#1b2850', 'middle');
    if (v) s += label(178, 40, v, 18, '#5170c8', 'end', 700);
  } else { // not an element: the sparkle carries the tile, with the model's kind as a badge
    s += sparkle(100, 96, 62, `url(#${id}n)`, .22);
    s += sparkle(100, 96, 30, '#fff', .2).replace('fill="#fff"', 'fill="#fff" fill-opacity=".35"');
    if (v) s += label(100, 182, v, 26, '#1b2850', 'middle');
  }
  if (spec) s += badge(spec, 166, 164, '#4a63d8');
  return s;
}

/* ---------- OpenAI: night tile + sky body, the rosette as the company mark ---------- */
function openai(model, id, rnd, spec) {
  const sky = skyOf(model), v = versionOf(model);
  let s = tile(id, '#0d2a33', '#07151d', 'rgba(140,255,220,.35)');
  for (let i = 0; i < 26; i++) s += `<circle cx="${f1(14 + rnd() * 172)}" cy="${f1(14 + rnd() * 172)}" r="${f1(.6 + rnd() * 1.3)}" fill="#e8fff8" fill-opacity="${f1(.35 + rnd() * .55)}"/>`;
  const kind = sky ? sky.kind : 'mark', cx = 100, cy = 94;
  s += `<defs><radialGradient id="${id}b" cx=".38" cy=".34" r=".75">`;
  if (kind === 'sun') s += `<stop offset="0" stop-color="#fff6c8"/><stop offset=".45" stop-color="#ffc23d"/><stop offset="1" stop-color="#ff7a1a"/>`;
  else if (kind === 'earth') s += `<stop offset="0" stop-color="#8fe6ff"/><stop offset=".55" stop-color="#2b8fd8"/><stop offset="1" stop-color="#0d3f7a"/>`;
  else if (kind === 'moon') s += `<stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#d9e2ea"/><stop offset="1" stop-color="#8e9aa8"/>`;
  else if (kind === 'planet' || kind === 'ringed') s += `<stop offset="0" stop-color="#ffe7b8"/><stop offset=".55" stop-color="#e0a35e"/><stop offset="1" stop-color="#8a5330"/>`;
  else s += `<stop offset="0" stop-color="#ffffff"/><stop offset=".4" stop-color="#b8fff0"/><stop offset="1" stop-color="#19c7a0"/>`;
  s += '</radialGradient></defs>';
  if (kind === 'sun') {
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r1 = 46, r2 = i % 2 ? 62 : 72; s += `<line x1="${f1(cx + r1 * Math.cos(a))}" y1="${f1(cy + r1 * Math.sin(a))}" x2="${f1(cx + r2 * Math.cos(a))}" y2="${f1(cy + r2 * Math.sin(a))}" stroke="#ffb02e" stroke-width="5" stroke-linecap="round" stroke-opacity=".85"/>`; }
    s += `<circle cx="${cx}" cy="${cy}" r="42" fill="url(#${id}b)"/>` + rosette(cx, cy, 30, 'rgba(255,255,255,.75)', 3);
  } else if (kind === 'earth') {
    s += `<circle cx="${cx}" cy="${cy}" r="56" fill="#52d6ff" fill-opacity=".18"/><circle cx="${cx}" cy="${cy}" r="48" fill="url(#${id}b)"/>`;
    for (let i = 0; i < 4; i++) { const x = 70 + rnd() * 50, y = 66 + rnd() * 50; s += `<path d="M${f1(x)} ${f1(y)} q${f1(8 + rnd() * 10)} ${f1(-6 - rnd() * 6)} ${f1(18 + rnd() * 10)} ${f1(2 + rnd() * 6)} q${f1(-4)} ${f1(10 + rnd() * 6)} ${f1(-16 - rnd() * 6)} ${f1(8)} z" fill="#3fc27a" fill-opacity=".85"/>`; }
    s += `<ellipse cx="${cx}" cy="${cy}" rx="72" ry="18" fill="none" stroke="#9ffff0" stroke-opacity=".55" stroke-width="2.2" transform="rotate(-18 ${cx} ${cy})"/>` + `<g transform="translate(150 54)">${rosette(0, 0, 11, '#bfffee', 2)}</g>`;
  } else if (kind === 'moon') {
    s += `<mask id="${id}m"><rect width="200" height="200" fill="#fff"/><circle cx="${cx + 24}" cy="${cy - 14}" r="44" fill="#000"/></mask>`;
    s += `<circle cx="${cx}" cy="${cy}" r="50" fill="url(#${id}b)" mask="url(#${id}m)"/>`;
    for (let i = 0; i < 3; i++) s += `<circle cx="${f1(70 + rnd() * 12)}" cy="${f1(80 + i * 18)}" r="${f1(3 + rnd() * 4)}" fill="#9aa6b4" fill-opacity=".6" mask="url(#${id}m)"/>`;
    s += `<g transform="translate(132 86)">${rosette(0, 0, 18, '#e6fff9', 2.4)}</g>`;
  } else if (kind === 'star') {
    s += `<circle cx="${cx}" cy="${cy}" r="58" fill="#5dffd8" fill-opacity=".1"/>`;
    s += `<line x1="${cx}" y1="18" x2="${cx}" y2="170" stroke="#d9fff6" stroke-width="2.2" stroke-opacity=".8"/><line x1="24" y1="${cy}" x2="176" y2="${cy}" stroke="#d9fff6" stroke-width="2.2" stroke-opacity=".8"/>`;
    s += sparkle(cx, cy, 50, `url(#${id}b)`, .18) + rosette(cx, cy, 18, 'rgba(10,60,50,.55)', 2);
  } else if (kind === 'planet' || kind === 'ringed') {
    if (kind === 'ringed') s += `<ellipse cx="${cx}" cy="${cy}" rx="74" ry="20" fill="none" stroke="#f3d6a4" stroke-opacity=".5" stroke-width="7" transform="rotate(-16 ${cx} ${cy})"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="42" fill="url(#${id}b)"/>`;
    for (let i = 0; i < 3; i++) s += `<path d="M${cx - 40} ${cy - 16 + i * 15} q40 ${f1(6 + rnd() * 4)} 80 0" fill="none" stroke="#7a4426" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>`;
    if (kind === 'ringed') s += `<path d="M${f1(cx - 71)} ${f1(cy + 20)} A74 20 0 0 0 ${f1(cx + 71)} ${f1(cy - 20)}" fill="none" stroke="#fbe6c2" stroke-opacity=".85" stroke-width="7" transform="rotate(-16 ${cx} ${cy})"/>`;
    s += `<g transform="translate(150 50)">${rosette(0, 0, 13, '#bfffee', 2)}</g>`;
  } else {
    s += rosette(cx, cy, 52, `url(#${id}b)`, 8);
  }
  if (v) s += label(22, 182, v, 22, '#c9fff1', 'start', 800);
  if (spec) s += badge(spec, 166, 164, '#0f9d74');
  return s;
}

/* ---------- Anthropic: paper tile + literary form, the burst as a seal ---------- */
function anthropic(model, id, rnd, spec, seed) {
  const lit = litOf(model), v = versionOf(model), ink = '#3a2418', orange = '#d9622b';
  let s = tile(id, '#fff7ec', '#f6dcc4', 'rgba(200,110,60,.35)');
  const kind = lit ? lit.kind : 'mark';
  if (kind === 'haiku') { // three brush strokes, 5-7-5, read right to left, with a red seal
    [[134, 5], [100, 7], [66, 5]].forEach(([x, n], i) => { const len = n * 14; s += `<path d="M${x} ${38} C${x + 4} ${38 + len * .4} ${x - 4} ${38 + len * .7} ${x} ${38 + len}" fill="none" stroke="${ink}" stroke-width="${9 - i}" stroke-linecap="round"/>`; });
    s += `<g transform="translate(56 152)"><rect x="-17" y="-17" width="34" height="34" rx="6" fill="${orange}"/>${burst(0, 0, 13, '#fff', 10, seed)}</g>`;
  } else if (kind === 'sonnet') { // a page of 14 lines grouped 4-4-4-2, the last couplet indented
    s += `<rect x="44" y="30" width="112" height="146" rx="8" fill="#fffdf8" stroke="#e2c4a6" stroke-width="1.5"/>`;
    let y = 46; [4, 4, 4, 2].forEach((n, g) => { for (let i = 0; i < n; i++) { const w = 64 + rnd() * 22; s += `<line x1="${g === 3 ? 66 : 56}" y1="${f1(y)}" x2="${f1((g === 3 ? 66 : 56) + w)}" y2="${f1(y)}" stroke="${ink}" stroke-opacity=".62" stroke-width="3" stroke-linecap="round"/>`; y += 7.6; } y += 5.5; });
    s += `<g transform="translate(152 40)">${burst(0, 0, 20, orange, 12, seed)}</g>`;
  } else if (kind === 'opus') { // the magnum opus: a thick leather-bound volume, closed, the burst stamped in gold on the cover
    s += `<defs><linearGradient id="${id}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4502d"/><stop offset="1" stop-color="#6e2614"/></linearGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5a1d0f"/><stop offset=".5" stop-color="#8a3519"/><stop offset="1" stop-color="#4c180c"/></linearGradient>
      <linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe7a3"/><stop offset=".5" stop-color="#e0aa45"/><stop offset="1" stop-color="#b37a22"/></linearGradient></defs>`;
    s += '<g transform="translate(12 -8)">';
    s += `<ellipse cx="104" cy="172" rx="62" ry="7" fill="rgba(90,40,20,.18)"/>`;
    s += `<path d="M148 42 L160 50 V172 L148 166 Z" fill="#f3e3c8"/>`; // page block seen from the fore-edge
    for (let i = 0; i < 9; i++) s += `<line x1="${150 + i * 1.1}" y1="${f1(44 + i * .9)}" x2="${150 + i * 1.1}" y2="${f1(166 + i * .6)}" stroke="#d4b896" stroke-width=".8"/>`;
    s += `<path d="M148 42 L160 50 L58 50 L46 42 Z" fill="#e9d4b2"/>`; // top edge of the pages
    s += `<rect x="46" y="42" width="102" height="124" rx="5" fill="url(#${id}c)"/>`;
    s += `<rect x="46" y="42" width="20" height="124" rx="4" fill="url(#${id}s)"/>`; // spine with raised bands
    [62, 86, 110, 134].forEach(y => { s += `<rect x="46" y="${y}" width="20" height="5" rx="2" fill="#a8461f"/><rect x="46" y="${y}" width="20" height="1.6" fill="#d77a4a" fill-opacity=".7"/>`; });
    s += `<rect x="74" y="52" width="66" height="104" rx="4" fill="none" stroke="url(#${id}a)" stroke-width="2.2"/><rect x="79" y="57" width="56" height="94" rx="3" fill="none" stroke="url(#${id}a)" stroke-opacity=".6" stroke-width="1"/>`;
    s += `<g transform="translate(107 98)">${burst(0, 0, 21, `url(#${id}a)`, 12, seed)}</g>`;
    s += `<rect x="92" y="130" width="30" height="3" rx="1.5" fill="url(#${id}a)" fill-opacity=".8"/>`;
    s += `<path d="M118 166 V186 L123 181 L128 186 V166 Z" fill="#c9302c"/>`; // ribbon bookmark
    s += `<path d="M50 46 H144" stroke="#fff" stroke-opacity=".25" stroke-width="2" stroke-linecap="round"/>`;
    s += '</g>';
  } else if (kind === 'fable') { // an open book, the burst rising from the spine like a spark
    s += `<path d="M100 150 C78 138 52 138 30 146 V82 C52 74 78 74 100 86 Z" fill="#fffdf8" stroke="#c99a74" stroke-width="2"/><path d="M100 150 C122 138 148 138 170 146 V82 C148 74 122 74 100 86 Z" fill="#fffaf1" stroke="#c99a74" stroke-width="2"/>`;
    for (let i = 0; i < 4; i++) { s += `<line x1="44" y1="${98 + i * 11}" x2="88" y2="${94 + i * 11}" stroke="${ink}" stroke-opacity=".35" stroke-width="2.4" stroke-linecap="round"/><line x1="112" y1="${94 + i * 11}" x2="156" y2="${98 + i * 11}" stroke="${ink}" stroke-opacity=".35" stroke-width="2.4" stroke-linecap="round"/>`; }
    s += `<g transform="translate(100 56)">${burst(0, 0, 30, orange, 14, seed)}</g>`;
  } else if (kind === 'mythos') { // a labyrinth with the burst at its heart
    for (let i = 0; i < 4; i++) { const r = 20 + i * 15, gap = .5 + (i % 2) * Math.PI, a0 = gap + .35, a1 = gap + 2 * Math.PI - .35; s += `<path d="M${f1(100 + r * Math.cos(a0))} ${f1(98 + r * Math.sin(a0))} A${r} ${r} 0 1 1 ${f1(100 + r * Math.cos(a1))} ${f1(98 + r * Math.sin(a1))}" fill="none" stroke="${ink}" stroke-opacity=".7" stroke-width="5" stroke-linecap="round"/>`; }
    s += `<g transform="translate(100 98)">${burst(0, 0, 13, orange, 12, seed)}</g>`;
  } else {
    s += `<g transform="translate(100 92)">${burst(0, 0, 58, orange, 14, seed)}</g>`;
  }
  if (v) s += label(22, 182, v, 22, '#8a4a24', 'start', 800);
  if (spec) s += badge(spec, 166, 164, orange);
  return s;
}

const short = m => String(m).split(' / ')[0];
function emblem(model, vendor, cls = '', text = '') {
  const name = short(model), seed = seedOf(name), rnd = rngOf(seed), id = 'emb' + (++uid), spec = specOf(name, text);
  const body = vendor === 'google' ? gemini(name, id, rnd, spec) : vendor === 'openai' ? openai(name, id, rnd, spec) : anthropic(name, id, rnd, spec, seed);
  return `<svg class="emb ${cls}" viewBox="0 0 200 200" role="img" aria-label="${escx(name)} 상징" focusable="false">${body}</svg>`;
}
// what the codename means, for the small chip under the spotlight emblem
function codeOf(model) {
  const name = short(model), el = elementOf(name); if (el) return `${el.z} ${el.sym} · ${el.ko}`;
  const sk = skyOf(name); if (sk) return SKY_NAME[sk.word] || `${sk.word[0].toUpperCase() + sk.word.slice(1)} · ${SKY_KO[sk.kind]}`;
  const lt = litOf(name); if (lt) return LIT_NAME[lt.word] || LIT_NAME[lt.kind];
  if (/genie/i.test(name)) return 'Genie · 램프의 요정';
  return '';
}
window.FMR_EMBLEM = {emblem, codeOf, shells, elementOf};
})();
