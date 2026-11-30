'use strict';
/* Model emblems, generated from the model's name and painted as glass objects on a canvas.
   Every emblem is one cut-glass solid in the style of a faceted crystal: a thick back rim, a bevelled band,
   then either facets that meet at an apex, a flat polished table, or a hollow centre that holds a bead.
   The company's naming motif picks the solid:
   - Google Gemini models are named after elements: a four-point crystal (the Gemini sparkle) whose colour, waist,
     cut and extras follow the element's group and period (noble gas: hollow with a bead; halogen: twinned;
     alkali and alkaline earth: a metal collar), always in Gemini's blues so it never reads as Claude's warm tones.
   - OpenAI GPT models are named after sky bodies (Sol sun, Terra earth, Luna moon, Astra star): a yellow glass sun,
     teal-green globe, silver crescent, violet six-point star or planet, else the emerald rosette; the rosette is engraved on each.
   - Anthropic Claude models are named after literary forms: Haiku is a red seal engraved with three strokes (5-7-5),
     Sonnet a glass tablet of 14 lines (4-4-4-2), Opus a thick closed volume with a gold-stamped cover, Fable an open
     book with the Claude burst rising from it, Mythos a labyrinth disc. Anything else is the burst itself in glass.
   What a model specialises in (security, research, voice, video, speed...) adds a small glass badge, and the version
   sits on a glass chip. A model the tracker has never seen is drawn by the same rules from the tables below.
   The page asks for <fmr-emblem> elements; each is painted once per name and size, then copied. */
(() => {
const TAU = Math.PI * 2;
const f1 = n => (Math.round(n * 10) / 10).toString();
const escx = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function seedOf(s) { let h = 2166136261; for (const c of s.toLowerCase()) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngOf(seed) { let a = seed || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,system-ui,sans-serif";

/* ---------- lookup tables ---------- */
// symbol, English name, Korean name; index + 1 = atomic number
const EL = ('H Hydrogen 수소|He Helium 헬륨|Li Lithium 리튬|Be Beryllium 베릴륨|B Boron 붕소|C Carbon 탄소|N Nitrogen 질소|O Oxygen 산소|F Fluorine 플루오린|Ne Neon 네온|' +
  'Na Sodium 나트륨|Mg Magnesium 마그네슘|Al Aluminium 알루미늄|Si Silicon 규소|P Phosphorus 인|S Sulfur 황|Cl Chlorine 염소|Ar Argon 아르곤|K Potassium 칼륨|Ca Calcium 칼슘|' +
  'Sc Scandium 스칸듐|Ti Titanium 타이타늄|V Vanadium 바나듐|Cr Chromium 크로뮴|Mn Manganese 망가니즈|Fe Iron 철|Co Cobalt 코발트|Ni Nickel 니켈|Cu Copper 구리|Zn Zinc 아연|' +
  'Ga Gallium 갈륨|Ge Germanium 저마늄|As Arsenic 비소|Se Selenium 셀레늄|Br Bromine 브로민|Kr Krypton 크립톤|Rb Rubidium 루비듐|Sr Strontium 스트론튬|Y Yttrium 이트륨|Zr Zirconium 지르코늄|' +
  'Nb Niobium 나이오븀|Mo Molybdenum 몰리브데넘|Tc Technetium 테크네튬|Ru Ruthenium 루테늄|Rh Rhodium 로듐|Pd Palladium 팔라듐|Ag Silver 은|Cd Cadmium 카드뮴|In Indium 인듐|Sn Tin 주석|' +
  'Sb Antimony 안티모니|Te Tellurium 텔루륨|I Iodine 아이오딘|Xe Xenon 제논').split('|').map((s, i) => { const [sym, en, ko] = s.split(' '); return {z: i + 1, sym, en, ko}; });
// OpenAI sky words
const SKY = {sol:'sun', helios:'sun', terra:'earth', gaia:'earth', luna:'moon', selene:'moon', astra:'star', stella:'star', nova:'star', vega:'star', sirius:'star', polaris:'star', orion:'star',
  mars:'planet', venus:'planet', jupiter:'planet', saturn:'ringed', mercury:'planet', neptune:'planet', comet:'star', aurora:'mark'};
const SKY_KO = {sun:'태양', earth:'지구', moon:'달', star:'별', planet:'행성', ringed:'고리 행성', mark:'하늘'};
const SKY_NAME = {sol:'Sol · 태양', terra:'Terra · 지구', luna:'Luna · 달', astra:'Astra · 라틴어로 별', nova:'Nova · 새 별'};
const PLANET_HUE = {mars: 12, venus: 44, jupiter: 28, saturn: 40, mercury: 30, neptune: 212};
// Anthropic literary forms: Japanese verse, European verse, the work itself, the tale
const LIT = {haiku:'haiku', tanka:'haiku', senryu:'haiku', sonnet:'sonnet', ode:'sonnet', elegy:'sonnet', ballad:'sonnet', villanelle:'sonnet',
  opus:'opus', magnum:'opus', fable:'fable', parable:'fable', tale:'fable', saga:'fable', mythos:'mythos', myth:'mythos', legend:'mythos', epic:'mythos'};
const LIT_NAME = {haiku:'Haiku · 일본 17음 정형시', sonnet:'Sonnet · 유럽 14행 정형시', opus:'Opus · 대작', fable:'Fable · 우화', mythos:'Mythos · 신화'};
// what a model is for: from its name, or from its summary when one is given
// [badge, pattern on the model name, stricter pattern on its summary (null: name only)]
const SPEC_KO = {shield: '보안', helix: '생명과학', wave: '음성', play: '영상', globe: '월드', branch: '의사결정', frame: '이미지', bolt: '빠른·경량', bubble: '대화'};
const SPEC = [['shield', /\b(cyber|security|mythos)\b/i, /cyber|보안 특화/i], ['helix', /\b(rosalind|bio)\b/i, /생명과학|life science/i], ['wave', /\b(live|voice|audio|tts|speech|transcribe)\b/i, /음성 (대화|모델)/],
  ['play', /\b(omni|video|veo)\b/i, /영상 생성|video generation/i], ['globe', /\b(genie|world)\b/i, /월드 모델|world model/i], ['branch', /\bdecision\b/i, null], ['frame', /\b(image|imagen)\b/i, null],
  ['bolt', /\b(flash|mini|nano|lite|hydrogen|haiku|terra)\b/i, null], ['bubble', /\bchat\b/i, null]];
const HUE = {google: 226, openai: 150, anthropic: 18};

const words = m => m.split(/[\s/·()-]+/).filter(Boolean);
const versionOf = m => (m.match(/\b\d+(?:\.\d+)?\b/) || [''])[0];
function elementOf(model) { for (const w of words(model)) { const e = EL.find(x => x.en.toLowerCase() === w.toLowerCase()); if (e) return e; } return null; }
function skyOf(model) { for (const w of words(model)) if (SKY[w.toLowerCase()]) return {word: w.toLowerCase(), kind: SKY[w.toLowerCase()]}; return null; }
function litOf(model) { for (const w of words(model)) if (LIT[w.toLowerCase()]) return {word: w.toLowerCase(), kind: LIT[w.toLowerCase()]}; return null; }
function specOf(model, text) { const s = SPEC.find(([, re]) => re.test(model)) || (text ? SPEC.find(([, , re]) => re && re.test(text)) : null); return s ? s[0] : ''; }
// group and period of the light elements these names use (periods 1 to 5)
function placeOf(z) {
  const starts = [0, 2, 10, 18, 36, 54], period = starts.findIndex((s, i) => z > s && z <= (starts[i + 1] || 999)) + 1, k = z - starts[period - 1];
  if (period === 1) return {period, group: z === 1 ? 1 : 18};
  if (period <= 3) return {period, group: k <= 2 ? k : k + 10};
  return {period, group: k};
}

/* ---------- glass ---------- */
const hsl = (h, s, l, a = 1) => `hsla(${f1(h)},${f1(Math.max(0, Math.min(100, s)))}%,${f1(Math.max(0, Math.min(100, l)))}%,${a})`;
function poly(ctx, pts, fill, edge, w = .35) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = w; ctx.stroke(); }
}
function shadow(ctx, x, y, w, h, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(w, h);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
}
function rr(ctx, x, y, w, h, r) { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
// a line cut into the glass: the main stroke plus an offset one, light under dark for an incision, dark under light for a raised line
function engrave(ctx, trace, w, main, shade) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = w;
  ctx.save(); ctx.translate(.9, 1.1); ctx.beginPath(); trace(); ctx.strokeStyle = shade; ctx.stroke(); ctx.restore();
  ctx.beginPath(); trace(); ctx.strokeStyle = main; ctx.stroke(); ctx.restore();
}

// outlines, all around (0, 0); in superellipse() power 1 is an ellipse, above 1 the sides pinch in (a four-point star), below 1 they square off
function superellipse(n, rx, ry, power) {
  return Array.from({length: n}, (_, i) => {
    const a = TAU * i / n, x = Math.cos(a), y = Math.sin(a), r = (Math.abs(x) ** (2 / power) + Math.abs(y) ** (2 / power)) ** (-power / 2);
    return [rx * r * x, ry * r * y];
  });
}
function star(n, R, r, jitter = 0, seed = 1) {
  const rnd = rngOf(seed), pts = [];
  for (let i = 0; i < n; i++) { const a = i * TAU / n - Math.PI / 2, t = R * (1 - jitter * rnd()); pts.push([t * Math.cos(a), t * Math.sin(a)], [r * Math.cos(a + Math.PI / n), r * Math.sin(a + Math.PI / n)]); }
  return pts;
}
const flower = (n, lobes, R, dip) => Array.from({length: n}, (_, i) => { const a = TAU * i / n, r = R * (1 - dip * (.5 - .5 * Math.cos(lobes * a))); return [r * Math.cos(a), r * Math.sin(a)]; });

/* One cut-glass solid, after a faceted crystal: the back rim gives thickness, the bevel band catches the light by
   the direction it faces, and the centre is faceted to an apex, polished flat, or hollow around a bead.
   o: hue, sat (x), lit (+), cut (every cut-th edge is bright), bevel, depth [dx, dy], seed, apex,
      hueAt(i) for per-facet colour, rim {hue, sat, lit} to colour the thickness (a book's pages), flat, hollow, core(ctx, inner). */
function solid(ctx, front, o) {
  const n = front.length, hue = o.hue, sat = o.sat ?? 1, lit = o.lit ?? 0, seed = o.seed ?? 0, bevel = o.bevel ?? .45, cut = o.cut || 4;
  const [dx, dy] = o.depth || [7, 7], bright = o.bright || (i => i % cut === 0);
  const at = (k, ox, oy) => front.map(([x, y]) => [ox + k * x, oy + k * y]);
  const back = at(.96, dx, dy), inner = at(bevel, -2, -3), innerBack = at(bevel - .06, 1, 1);
  const col = (h, s, l, t) => hsl(h, s * (t ? t.sat : sat), l + (t ? t.lit : lit));
  function band(out, ins, surface, tone) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, mx = (out[i][0] + out[j][0]) / 2, my = (out[i][1] + out[j][1]) / 2;
      const light = (Math.cos(Math.atan2(my, mx) + 1.9) + 1) / 2, shift = Math.sin(i * 1.3 + seed) * (o.flat ? 6 : 17), h = tone ? tone.hue : o.hueAt ? o.hueAt(i) : hue;
      const g = ctx.createLinearGradient(mx, my, (ins[i][0] + ins[j][0]) / 2, (ins[i][1] + ins[j][1]) / 2);
      g.addColorStop(0, col(h + shift, 67, 31 + light * 47, tone));
      g.addColorStop(surface === 'rim' ? .18 : .38, col(h - 17, 78, 81 + 13 * light, tone));
      g.addColorStop(.63, col(h + shift, 76, 49 + light * 26, tone));
      g.addColorStop(1, col(h + 13, 85, 92, tone));
      poly(ctx, [out[i], out[j], ins[j], ins[i]], g, bright(i) ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.16)');
    }
  }
  band(back, front, 'rim', o.rim);
  band(front, inner, 'face');
  if (o.hollow) {
    band(inner, innerBack, 'rim');
    if (o.core) o.core(ctx, inner);
  } else if (o.flat) { // a polished table, with a soft reflection across its upper left
    const g = ctx.createLinearGradient(-70, -80, 70, 80);
    g.addColorStop(0, col(hue + 9, 75, 93)); g.addColorStop(.45, col(hue - 6, 72, 70)); g.addColorStop(1, col(hue - 12, 74, 50));
    poly(ctx, inner, g, 'rgba(255,255,255,.55)', .6);
    ctx.save(); poly(ctx, inner, 'rgba(0,0,0,0)'); ctx.clip();
    const s = ctx.createLinearGradient(-60, -70, 10, 10); s.addColorStop(0, 'rgba(255,255,255,.42)'); s.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = s; ctx.beginPath(); ctx.ellipse(-30, -40, 70, 34, -.7, 0, TAU); ctx.fill(); ctx.restore();
  } else {
    const c = o.apex || [-4, -6];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, h = o.hueAt ? o.hueAt(i) : hue, g = ctx.createLinearGradient(inner[i][0], inner[i][1], c[0], c[1]);
      g.addColorStop(0, col(h + 9, 75, 95)); g.addColorStop(1, col(h - 12, 72, 46 + 30 * (.5 + .5 * Math.sin(i + seed))));
      poly(ctx, [inner[i], inner[j], c], g, 'rgba(255,255,255,.45)');
    }
  }
  return inner;
}
function bead(r, hue) {
  return ctx => {
    const g = ctx.createRadialGradient(-2, -3, 0, 0, 0, r);
    g.addColorStop(0, '#fff'); g.addColorStop(.27, hsl(hue - 14, 86, 91)); g.addColorStop(.69, hsl(hue, 69, 57)); g.addColorStop(.91, hsl(hue + 12, 81, 84)); g.addColorStop(1, hsl(hue, 48, 43));
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
  };
}

/* ---------- company marks, as engraving ---------- */
// OpenAI: six rounded links laid around a hexagon
const rosette = (ctx, r) => () => { const bw = r * .46, bh = r * 1.02; for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate(i * TAU / 6); rr(ctx, r * .06, -bh * .82, bw, bh, bw / 2); ctx.restore(); } };
// Claude: rays of uneven length from one point
const rays = (ctx, r, seed, n = 12) => () => { const rnd = rngOf(seed); for (let i = 0; i < n; i++) { const a = i * TAU / n - Math.PI / 2, l = r * (.72 + rnd() * .28); ctx.moveTo(0, 0); ctx.lineTo(l * Math.cos(a), l * Math.sin(a)); } };

/* ---------- Gemini: the element's crystal ---------- */
function profileOf(z, group, period) { // after the element's place in the table; every hue stays in Gemini's blues (cyan to indigo, below OpenAI's violet star)
  const shift = ((z * 13) % 23 - 11) * .6, noble = [0, 240, 220, 236, 198, 228, 244];
  if (group === 18) return {hue: noble[period], hollow: true, waist: 2.9 + period * .16, cut: 4 + period};
  if (group === 17) return {hue: 190 + shift, twin: true, waist: 4.2, cut: 5};
  if (group <= 2) return {hue: 206 + shift, collar: true, waist: 3.6, cut: 6};
  if (group >= 3 && group <= 12) return {hue: 214 + shift, waist: 2.9, cut: 4 + period % 3};
  return {hue: 236 + shift, waist: 3.1 + (group - 13) * .15, cut: 5};
}
function crystal(ctx, z, period, p) {
  const n = 4 * p.cut, rx = 78 + (z * 7 % 14), ry = 84 + period, bevel = .39 + (z * 7 % 17) / 100;
  solid(ctx, superellipse(n, rx, ry, p.waist + period * .055), {hue: p.hue, cut: p.cut, bevel, depth: [6 + period * .5, 7], seed: z, apex: [-5 + z % 9, -6 - period],
    hollow: p.hollow, core: bead(3.8 + period * 1.05, p.hue)});
}
function gemini(ctx, name, seed) {
  const el = elementOf(name);
  let z, period, p;
  if (el) { const at = placeOf(el.z); z = el.z; period = at.period; p = profileOf(z, at.group, period); }
  else { z = 1 + seed % 40; period = 3; p = {hue: HUE.google, waist: 3.3, cut: 5}; } // not an element: the plain sparkle in Gemini blue
  shadow(ctx, 110, 198, 71, 7, 'rgba(60,73,117,.24)'); shadow(ctx, 127, 195, 36, 4, hsl(p.hue, 80, 65, .32));
  ctx.save(); ctx.translate(106, 100); ctx.rotate(((z * 5 % 15) - 7) * Math.PI / 180);
  if (p.twin) { ctx.save(); ctx.rotate(.18 + period * .02); ctx.scale(.81, .84); ctx.globalAlpha = .55; crystal(ctx, z, period, p); ctx.restore(); }
  crystal(ctx, z, period, p);
  if (p.collar) {
    const g = ctx.createLinearGradient(-55, 0, 55, 0); g.addColorStop(0, '#586d9a'); g.addColorStop(.28, '#d0efff'); g.addColorStop(.57, '#739de1'); g.addColorStop(1, '#e2eafb');
    ctx.beginPath(); ctx.ellipse(2, 3, 65, 15, -.37, 0, Math.PI); ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.restore();
  return p.hue;
}

/* ---------- OpenAI: the sky body in glass, the rosette engraved ---------- */
function ring(ctx, hue, front) {
  ctx.save(); ctx.rotate(-.32); ctx.beginPath(); ctx.rect(-140, front ? 0 : -70, 280, 70); ctx.clip();
  ctx.beginPath(); ctx.ellipse(0, 0, 104, 26, 0, 0, TAU); ctx.moveTo(80, 0); ctx.ellipse(0, 0, 80, 16, 0, 0, TAU);
  const g = ctx.createLinearGradient(-104, -20, 104, 20); g.addColorStop(0, hsl(hue, 70, 90, .92)); g.addColorStop(.5, hsl(hue - 10, 72, 62, .86)); g.addColorStop(1, hsl(hue + 10, 80, 93, .92));
  ctx.fillStyle = g; ctx.fill('evenodd'); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
}
function openai(ctx, name, seed, rnd) {
  const sky = skyOf(name), kind = sky ? sky.kind : 'mark';
  // each body its own colour, apart from Gemini's blues and Claude's oranges: emerald mark, yellow sun, teal-green earth, silver moon, violet star
  const hue = {sun: 50, earth: 172, moon: 250, star: 288, planet: PLANET_HUE[sky && sky.word] ?? 30, ringed: 40, mark: HUE.openai}[kind];
  const mark = (r, x = 0, y = 0, main = 'rgba(255,255,255,.85)', shade = 'rgba(10,50,60,.28)') => { ctx.save(); ctx.translate(x, y); engrave(ctx, rosette(ctx, r), Math.max(1.6, r * .11), main, shade); ctx.restore(); };
  shadow(ctx, 110, 198, 71, 7, 'rgba(60,73,117,.24)'); shadow(ctx, 127, 195, 36, 4, hsl(hue, 80, 65, .32));
  ctx.save(); ctx.translate(106, 100); ctx.rotate(((seed % 11) - 5) * Math.PI / 180);
  if (kind === 'sun') { // twelve rays around a hollow that holds the burning core
    solid(ctx, star(12, 90, 62), {hue, cut: 2, bevel: .62, seed, hollow: true, core: c => {
      const g = c.createRadialGradient(-6, -8, 2, 0, 0, 32); g.addColorStop(0, '#fffbe6'); g.addColorStop(.4, '#ffd65a'); g.addColorStop(.85, '#ff9a1f'); g.addColorStop(1, '#e86a10');
      c.beginPath(); c.arc(0, 0, 32, 0, TAU); c.fillStyle = g; c.fill(); }});
    mark(18, 0, 0, 'rgba(255,255,255,.9)', 'rgba(170,70,0,.35)');
  } else if (kind === 'earth') { // a cut globe, some facets land
    const ph = rnd() * TAU, land = Array.from({length: 32}, (_, i) => Math.sin(i * .55 + ph) + .6 * Math.sin(i * 1.7 + 2 * ph) > .55); // land in a few continents, not scattered
    solid(ctx, superellipse(32, 80, 80, 1), {hue, cut: 4, bevel: .44, seed, hueAt: i => land[i] ? 108 : hue, apex: [-6, -8]});
    mark(13, -6, -8);
  } else if (kind === 'moon') { // a glass disc cut to a crescent
    solid(ctx, superellipse(30, 80, 80, 1), {hue, sat: .22, lit: 4, cut: 3, bevel: .46, seed, apex: [-30, 4]});
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(34, -26, 70, 0, TAU); ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 80, 0, TAU); ctx.clip(); ctx.beginPath(); ctx.arc(34, -26, 70, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.2; ctx.stroke(); ctx.restore();
    mark(12, -46, 18);
  } else if (kind === 'star') {
    solid(ctx, star(6, 92, 40), {hue, cut: 2, bevel: .5, seed, apex: [-3, -5]});
    mark(14, -3, -5, 'rgba(255,255,255,.9)', 'rgba(60,0,80,.3)');
  } else if (kind === 'planet' || kind === 'ringed') {
    if (kind === 'ringed') ring(ctx, hue, false);
    solid(ctx, superellipse(28, 64, 64, 1), {hue, sat: .85, cut: 4, bevel: .48, seed, apex: [-5, -7]});
    if (kind === 'ringed') ring(ctx, hue, true);
    mark(11, -5, -7);
  } else { // no sky word: the rosette itself, as a six-lobed glass
    solid(ctx, flower(36, 6, 86, .4), {hue, cut: 6, bevel: .5, seed, apex: [-3, -4]});
    mark(24, -3, -4, 'rgba(255,255,255,.9)', 'rgba(10,60,50,.35)');
  }
  ctx.restore();
  return hue;
}

/* ---------- Anthropic: the literary form in glass, the burst engraved or set in ---------- */
function anthropic(ctx, name, seed, rnd) {
  const lit = litOf(name), kind = lit ? lit.kind : 'mark', hue = {haiku: 8, sonnet: 34, opus: 10, fable: 36, mythos: 350, mark: HUE.anthropic}[kind];
  const burstGem = (x, y, R, d = 3) => { ctx.save(); ctx.translate(x, y); solid(ctx, star(12, R, R * .3, .26, seed), {hue: HUE.anthropic, cut: 2, bevel: .5, seed, depth: [d, d], apex: [-1, -2]}); ctx.restore(); };
  const ink = (trace, w = 2.6) => engrave(ctx, trace, w, 'rgba(92,44,20,.66)', 'rgba(255,255,255,.7)');
  const gold = () => { const g = ctx.createLinearGradient(-40, -64, 46, 64); g.addColorStop(0, '#ffe9a8'); g.addColorStop(.5, '#e0aa45'); g.addColorStop(1, '#b37a22'); return g; };
  shadow(ctx, 110, 198, 71, 7, 'rgba(90,50,30,.22)'); shadow(ctx, 127, 195, 36, 4, hsl(hue, 80, 65, .3));
  ctx.save(); ctx.translate(106, 100);
  if (kind === 'haiku') { // a red seal: three strokes of 5, 7 and 5, read right to left, the burst as the signature
    ctx.rotate(-.05);
    solid(ctx, superellipse(32, 72, 72, .45), {hue, lit: -4, cut: 8, bevel: .8, flat: true, seed, depth: [7, 8]});
    [[26, 5], [0, 7], [-26, 5]].forEach(([x, k]) => engrave(ctx, () => { const y0 = -40, y1 = y0 + k * 10; ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + 5, (y0 + y1) / 2, x - 1, y1); }, 7, 'rgba(255,255,255,.9)', 'rgba(110,0,0,.4)'));
    ctx.save(); ctx.translate(-34, 40); engrave(ctx, rays(ctx, 11, seed), 2.6, 'rgba(255,255,255,.9)', 'rgba(110,0,0,.4)'); ctx.restore();
  } else if (kind === 'sonnet') { // a tablet of 14 lines in 4-4-4-2, the last couplet indented
    ctx.rotate(.04);
    solid(ctx, superellipse(40, 62, 86, .3), {hue, sat: .75, lit: 4, cut: 10, bevel: .86, flat: true, seed, depth: [7, 8]});
    let y = -52; [4, 4, 4, 2].forEach((k, g) => { for (let i = 0; i < k; i++) { const x0 = g === 3 ? -30 : -42, w = 48 + rnd() * 26, yy = y; ink(() => { ctx.moveTo(x0, yy); ctx.lineTo(x0 + w, yy); }); y += 6.6; } y += 4.6; });
    ctx.save(); ctx.translate(38, -62); engrave(ctx, rays(ctx, 13, seed), 2.8, hsl(HUE.anthropic, 80, 52), 'rgba(255,255,255,.75)'); ctx.restore();
  } else if (kind === 'opus') { // the magnum opus: a thick closed volume, cream page block, banded spine, gold-stamped cover
    ctx.rotate(-.05);
    solid(ctx, superellipse(40, 58, 82, .25), {hue, sat: .95, lit: -10, cut: 10, bevel: .88, flat: true, seed, depth: [16, 9], rim: {hue: 40, sat: .4, lit: 12}});
    [-46, -16, 14, 44].forEach(y => engrave(ctx, () => { ctx.moveTo(-50, y); ctx.lineTo(-38, y); }, 4.4, '#e9b955', 'rgba(60,10,0,.45)'));
    engrave(ctx, () => { rr(ctx, -30, -62, 74, 124, 5); }, 2.2, gold(), 'rgba(60,10,0,.4)');
    engrave(ctx, () => { rr(ctx, -25, -57, 64, 114, 3); }, 1, gold(), 'rgba(60,10,0,.3)');
    ctx.save(); ctx.translate(7, -8); engrave(ctx, rays(ctx, 24, seed), 4, gold(), 'rgba(60,10,0,.45)'); ctx.restore();
    engrave(ctx, () => { ctx.moveTo(-6, 36); ctx.lineTo(20, 36); }, 3, gold(), 'rgba(60,10,0,.4)');
    ctx.beginPath(); ctx.moveTo(18, 70); ctx.lineTo(18, 96); ctx.lineTo(23, 91); ctx.lineTo(28, 96); ctx.lineTo(28, 70); ctx.closePath(); ctx.fillStyle = '#c9302c'; ctx.fill();
  } else if (kind === 'fable') { // an open glass book, the burst rising from its spine like a spark
    ctx.translate(0, 16);
    for (const s of [-1, 1]) {
      const pts = [], q = (a, c, b, k) => { for (let t = 0; t < k; t++) { const u = t / k; pts.push([(1 - u) ** 2 * a[0] + 2 * (1 - u) * u * c[0] + u * u * b[0], (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * c[1] + u * u * b[1]]); } };
      q([0, -22], [s * 40, -42], [s * 88, -32], 6); q([s * 88, -32], [s * 88, 6], [s * 88, 42], 4); q([s * 88, 42], [s * 40, 30], [0, 52], 6); q([0, 52], [0, 15], [0, -22], 4);
      const cx = s * 44, cy = 8, own = pts.map(([x, y]) => [x - cx, y - cy]);
      ctx.save(); ctx.translate(cx, cy);
      solid(ctx, own, {hue, sat: .45, lit: 10, bevel: .84, flat: true, seed: seed + s, depth: [4, 6], bright: i => i % 5 === 0});
      ctx.restore();
      for (let i = 0; i < 4; i++) { const y = -6 + i * 11; ink(() => { ctx.moveTo(s * 16, y - 2); ctx.lineTo(s * 70, y + (s * 3 - 1)); }, 2.2); }
    }
    burstGem(0, -60, 30, 3);
  } else if (kind === 'mythos') { // a labyrinth disc with the burst at its heart
    ctx.rotate(((seed % 9) - 4) * Math.PI / 180);
    solid(ctx, superellipse(40, 82, 82, 1), {hue, sat: .85, lit: -6, cut: 5, bevel: .86, flat: true, seed});
    for (let i = 0; i < 4; i++) { const r = 24 + i * 13, gap = .5 + (i % 2) * Math.PI; engrave(ctx, () => { ctx.arc(0, 0, r, gap + .35, gap + TAU - .35); }, 4, 'rgba(255,255,255,.88)', 'rgba(70,0,20,.4)'); }
    burstGem(0, 0, 18, 2);
  } else { // no literary word: the burst itself, cut in glass
    ctx.rotate(((seed % 11) - 5) * Math.PI / 180);
    solid(ctx, star(12, 90, 26, .26, seed), {hue, cut: 2, bevel: .5, seed, apex: [-3, -5]});
  }
  ctx.restore();
  return hue;
}

/* ---------- badge and version chip ---------- */
const ICON = {shield: ['M0 -9 L8 -6 V0 C8 6 4 9 0 11 C-4 9 -8 6 -8 0 V-6 Z'], helix: ['M-6 -10 C6 -4 6 4 -6 10 M6 -10 C-6 -4 -6 4 6 10 M-4 -5 H4 M-4 5 H4'],
  wave: ['M-10 -1 V1 M-5 -6 V6 M0 -10 V10 M5 -6 V6 M10 -2 V2'], play: ['M-4 -7 L7 0 L-4 7 Z', 1], globe: ['M9 0 A9 9 0 1 1 -9 0 A9 9 0 1 1 9 0 M-9 0 H9 M0 -9 C5 -4 5 4 0 9 C-5 4 -5 -4 0 -9'],
  branch: ['M-8 8 V-2 C-8 -6 -4 -8 0 -8 H8 M-8 2 C-8 -2 -4 -2 0 -2 H8 M5 -11 L8 -8 L5 -5'], frame: ['M-7 -7 H7 Q9 -7 9 -5 V5 Q9 7 7 7 H-7 Q-9 7 -9 5 V-5 Q-9 -7 -7 -7 Z M-9 4 L-3 -1 L2 3 L5 0 L9 4'],
  bolt: ['M2 -11 L-6 2 H0 L-2 11 L6 -2 H0 Z', 1], bubble: ['M-9 -6 H9 V5 H-1 L-6 9 V5 H-9 Z']};
function badge(ctx, kind, hue) {
  const d = ICON[kind]; if (!d || typeof Path2D === 'undefined') return;
  ctx.save(); ctx.translate(182, 178);
  const g = ctx.createRadialGradient(-6, -7, 2, 0, 0, 21); g.addColorStop(0, '#fff'); g.addColorStop(.7, hsl(hue, 70, 94)); g.addColorStop(1, hsl(hue, 55, 80));
  ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.fillStyle = g; ctx.shadowColor = 'rgba(20,30,60,.25)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.5; ctx.stroke();
  const p = new Path2D(d[0]); ctx.strokeStyle = ctx.fillStyle = hsl(hue, 62, 40); ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (d[1]) ctx.fill(p); ctx.stroke(p); ctx.restore();
}
function chip(ctx, txt, hue) {
  if (!txt) return;
  ctx.save(); ctx.font = `800 22px ${FONT}`; const w = ctx.measureText(txt).width + 20;
  ctx.beginPath(); rr(ctx, 6, 168, w, 32, 16); ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.shadowColor = 'rgba(20,30,60,.2)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = hsl(hue, 45, 26); ctx.textBaseline = 'middle'; ctx.fillText(txt, 16, 185); ctx.restore();
}

/* ---------- painting and the element ---------- */
const short = m => String(m).split(' / ')[0];
function paint(ctx, name, vendor, spec, compact) { // in a 216-unit square; compact: icon size, the object alone and larger
  const seed = seedOf(name), rnd = rngOf(seed);
  if (compact) { ctx.translate(108, 104); ctx.scale(1.2, 1.2); ctx.translate(-108, -112); }
  const tone = vendor === 'google' ? gemini(ctx, name, seed) : vendor === 'openai' ? openai(ctx, name, seed, rnd) : anthropic(ctx, name, seed, rnd);
  if (compact) return;
  chip(ctx, versionOf(name), tone);
  if (spec) badge(ctx, spec, HUE[vendor] ?? HUE.anthropic);
}
const masters = new Map();
function master(name, vendor, spec, px, compact) {
  const key = `${vendor}|${name}|${spec}|${px}|${compact ? 1 : 0}`;
  if (masters.has(key)) return masters.get(key);
  const c = document.createElement('canvas'); c.width = c.height = px;
  const ctx = c.getContext('2d'); if (!ctx) return null;
  ctx.scale(px / 216, px / 216); paint(ctx, name, vendor, spec, compact);
  masters.set(key, c); return c;
}
class FmrEmblem extends HTMLElement {
  connectedCallback() {
    if (this.firstChild) return;
    // list icons and small cards (64px or less) are too small for the chip and badge to read
    const {m = '', v = '', t = ''} = this.dataset, compact = !!this.closest('.ic, .card-art, .cc-art'), px = this.classList.contains('big') ? 560 : compact ? 160 : 256;
    const src = master(m, v, t, px, compact);
    if (!src) { this.textContent = versionOf(m); return; }
    const c = document.createElement('canvas'); c.width = c.height = px; c.setAttribute('aria-hidden', 'true');
    c.getContext('2d').drawImage(src, 0, 0); this.appendChild(c);
  }
}
if (window.customElements && !customElements.get('fmr-emblem')) customElements.define('fmr-emblem', FmrEmblem);

function emblem(model, vendor, cls = '', text = '') {
  const name = short(model), spec = specOf(name, text);
  return `<fmr-emblem class="emb ${escx(cls)}" role="img" aria-label="${escx(name)} 상징" data-m="${escx(name)}" data-v="${escx(vendor)}" data-t="${spec}"></fmr-emblem>`;
}
// what the codename means, for the small chip under the spotlight emblem
function codeOf(model) {
  const name = short(model), el = elementOf(name); if (el) return `${el.z} ${el.sym} · ${el.ko}`;
  const sk = skyOf(name); if (sk) return SKY_NAME[sk.word] || `${sk.word[0].toUpperCase() + sk.word.slice(1)} · ${SKY_KO[sk.kind]}`;
  const lt = litOf(name); if (lt) return LIT_NAME[lt.word] || LIT_NAME[lt.kind];
  if (/genie/i.test(name)) return 'Genie · 램프의 요정';
  return '';
}
window.FMR_EMBLEM = {emblem, codeOf, elementOf, placeOf, specOf, SPEC_KO};
})();
