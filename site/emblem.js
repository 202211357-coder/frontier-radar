'use strict';
/* Model emblems: a liquid-glass tile holding a particle formation.
   The particles follow the portfolio piece's method: each one is pulled toward a moving target with a spring,
   kept lively by a small flow-field drift, and drawn as an additive glow (bright core, soft halo) that leaves a short
   trail. The glass is a tinted squircle with a bright rim, a sheen across the top and the formation's colour pooling
   at its lower edge.
   The formation keeps each company's naming idea and each model's character:
   - Gemini (elements): Hydrogen is one electron racing round a soft 1s cloud (the light, fast model); Helium two
     paired electrons on one 1s orbital round an alpha nucleus, with motes rising lighter than air (its successor); Carbon a
     honeycomb lattice with a pulse spreading through its bonds (the backbone); Neon a neon tube bent into the Gemini
     sparkle with current running through it (the flagship); Argon three full shells, 2-8-8, turning slowly (argos,
     "idle"). Other elements get their own Bohr shells.
   - OpenAI (sky): Sol a sun with granulation, corona and prominences; Terra a turning globe with continents, clouds
     and air; Luna a cratered moon whose lit side waxes and wanes; Astra (Latin "stars") a spiral galaxy. Planets
     and the plain OpenAI rosette, a six-looped line, cover the rest.
   - Claude (literary forms): Haiku seventeen beads in 5-7-5 read by a passing light; Sonnet fourteen lines, eight and
     six, rhyming lines sharing a colour; Opus one unbroken line, a (2,5) torus knot; Fable an open book with a plume
     rising from the spine; Mythos constellations on a celestial sphere. Anything else is the Claude burst.
   The company tiles and headers show the company's own logo instead: the Gemini sparkle in its rainbow, the OpenAI
   blossom and the Claude burst, each in the company's colour.
   Large emblems animate while on screen and assemble from scattered particles when they appear; tiles and cards
   animate under the pointer; list icons are still. Reduced motion and the calm setting keep every emblem still. */
(() => {
const TAU = Math.PI * 2;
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

// Anthropic literary forms: Japanese verse, European verse, the work itself, the tale
const LIT = {haiku:'haiku', tanka:'haiku', senryu:'haiku', sonnet:'sonnet', ode:'sonnet', elegy:'sonnet', ballad:'sonnet', villanelle:'sonnet',
  opus:'opus', magnum:'opus', fable:'fable', parable:'fable', tale:'fable', saga:'fable', mythos:'mythos', myth:'mythos', legend:'mythos', epic:'mythos'};
const LIT_NAME = {haiku:'Haiku · 일본 17음 정형시', sonnet:'Sonnet · 유럽 14행 정형시', opus:'Opus · 대작', fable:'Fable · 우화', mythos:'Mythos · 신화'};
// what a model is for: from its name, or from its summary when one is given
// [badge, pattern on the model name, stricter pattern on its summary (null: name only)]
const SPEC_KO = {shield: '보안', helix: '생명과학', wave: '음성', play: '영상', globe: '월드', branch: '의사결정', frame: '이미지', bolt: '빠른·경량', bubble: '대화'};
const SPEC = [['shield', /\b(cyber|security|mythos)\b/i, /cyber|보안 특화/i], ['helix', /\b(rosalind|bio)\b/i, /생명과학|life science/i], ['wave', /\b(live|voice|audio|tts|speech|transcribe)\b/i, /음성 (대화|모델)/],
  ['play', /\b(omni|video|veo)\b/i, /영상 생성|video generation/i], ['globe', /\b(genie|world)\b/i, /월드 모델|world model/i], ['branch', /\bdecision\b/i, null], ['frame', /\b(image|imagen)\b/i, null],
  ['bolt', /\b(flash|mini|nano|lite|hydrogen|helium|haiku|terra)\b/i, null], ['bubble', /\bchat\b/i, null]];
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

// shells by the Madelung order, right for the light elements these names use
function shells(z) {
  const order = [[1, 2], [2, 2], [2, 6], [3, 2], [3, 6], [4, 2], [3, 10], [4, 6], [5, 2], [4, 10], [5, 6]];
  const n = {}; let left = z;
  for (const [sh, cap] of order) { if (left <= 0) break; const k = Math.min(cap, left); n[sh] = (n[sh] || 0) + k; left -= k; }
  return Object.keys(n).sort().map(k => n[k]);
}
// the word a model is named after, which decides its formation; '' when the name follows no naming idea
function familyOf(name, vendor) {
  if (vendor === 'google') { const e = elementOf(name); return e ? e.sym : ''; }
  if (vendor === 'openai') { const s = skyOf(name); return s ? s.word : ''; }
  const l = litOf(name); return l ? l.kind : '';
}

/* ---------- small maths ---------- */
const frac = x => x - Math.floor(x);
function gauss(rnd) { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rnd()); }
function unit(rnd) { const y = 1 - 2 * rnd(), r = Math.sqrt(1 - y * y), a = rnd() * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }
const fib = (i, n) => { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/* ---------- formations ----------
   Each returns {N, C (palette index per particle, frame may change it), pal, bg [centre, edge], view, frame}.
   frame(t, X, Y, Z, A) writes every particle's target (unit space, about -1..1, y down) and brightness at time t.
   view: spin (turns per second about the vertical, in radians), tilt (about the horizontal), yaw, sway, ox/oy (offset). */
const make = (N, pal, bg, view, C, frame, solid = 0) => ({N, pal, bg, view, C, frame, solid}); // solid: the body's radius squared, its far side hidden

// Gemini ------------------------------------------------------------------------------------------------
function hydrogen(N, rnd) { // one electron racing round a soft 1s cloud, a bright proton at the centre
  const K = new Uint8Array(N), C = new Uint8Array(N), D = new Float32Array(N * 3), R = new Float32Array(N), S = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3;
    if (q < .66) { K[i] = 0; D.set(unit(rnd), j); R[i] = Math.min(1, -Math.log(rnd() * rnd() * rnd() + 1e-9) * .17); C[i] = rnd() < .25 ? 2 : 0; }
    else if (q < .93) { K[i] = 1; S[i] = rnd(); C[i] = S[i] < .14 ? 1 : 0; D[j] = gauss(rnd) * .014; D[j + 1] = gauss(rnd) * .014; D[j + 2] = gauss(rnd) * .014; }
    else { K[i] = 2; C[i] = 1; D[j] = gauss(rnd) * .04; D[j + 1] = gauss(rnd) * .04; D[j + 2] = gauss(rnd) * .04; }
  }
  const ci = Math.cos(.55), si = Math.sin(.55);
  return make(N, ['#7fd8ff', '#f2fbff', '#3f86ff'], ['#123a7a', '#040b1f'], {spin: .22, tilt: .25}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (K[i] === 0) { const b = R[i] * (1 + .05 * Math.sin(t * 1.7 + R[i] * 9)) * .9; X[i] = D[j] * b; Y[i] = D[j + 1] * b; Z[i] = D[j + 2] * b; A[i] = .26 + .3 * (1 - R[i]); }
      else if (K[i] === 1) { const a = t * 2.6 - S[i] * 2.1, x = Math.cos(a) * .86, y = Math.sin(a) * .86; X[i] = x + D[j]; Y[i] = y * ci + D[j + 1]; Z[i] = y * si + D[j + 2]; A[i] = .12 + 1.8 * (1 - S[i]) ** 3; }
      else { X[i] = D[j]; Y[i] = D[j + 1]; Z[i] = D[j + 2]; A[i] = 1.4; }
    }
  });
}
function helium(N, rnd) { // two electrons paired on one 1s orbital (spins up and down, opposite phases) round an alpha
  // nucleus of two protons and two neutrons; a few motes rise, lighter than air, in the gold of the solar line it was found by
  const K = new Uint8Array(N), C = new Uint8Array(N), D = new Float32Array(N * 3), R = new Float32Array(N), S = new Float32Array(N), E = new Uint8Array(N);
  const tet = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]].map(v => v.map(x => x * .045));
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3;
    if (q < .52) { K[i] = 0; D.set(unit(rnd), j); R[i] = Math.min(1, -Math.log(rnd() * rnd() * rnd() + 1e-9) * .14); C[i] = rnd() < .22 ? 2 : 0; }
    else if (q < .84) { K[i] = 1; E[i] = rnd() < .5 ? 0 : 1; S[i] = rnd(); C[i] = S[i] < .14 ? 1 : 0; D[j] = gauss(rnd) * .013; D[j + 1] = gauss(rnd) * .013; D[j + 2] = gauss(rnd) * .013; }
    else if (q < .93) { K[i] = 2; E[i] = (rnd() * 4) | 0; C[i] = E[i] < 2 ? 1 : 2; D[j] = gauss(rnd) * .018; D[j + 1] = gauss(rnd) * .018; D[j + 2] = gauss(rnd) * .018; }
    else { K[i] = 3; S[i] = rnd(); C[i] = 3; D[j] = (rnd() * 2 - 1) * .8; D[j + 2] = (rnd() * 2 - 1) * .4; R[i] = .6 + rnd() * .8; }
  }
  const pl = [.5, -.5].map(a => [Math.cos(a), Math.sin(a)]);
  return make(N, ['#8ad8ff', '#f4fbff', '#4a8cff', '#ffe08a'], ['#12387a', '#040b1f'], {spin: .2, tilt: .22}, C, (t, X, Y, Z, A) => {
    const nc = Math.cos(t * .9), ns = Math.sin(t * .9);
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (K[i] === 0) { const b = R[i] * (1 + .05 * Math.sin(t * 1.9 + R[i] * 9)) * .78; X[i] = D[j] * b; Y[i] = D[j + 1] * b; Z[i] = D[j + 2] * b; A[i] = .24 + .3 * (1 - R[i]); }
      else if (K[i] === 1) {
        const [ci, si] = pl[E[i]], a = t * 2.9 + E[i] * Math.PI - S[i] * 2, x = Math.cos(a) * .74, y = Math.sin(a) * .74;
        X[i] = x + D[j]; Y[i] = y * ci + D[j + 1]; Z[i] = y * si + D[j + 2]; A[i] = .12 + 1.8 * (1 - S[i]) ** 3;
      } else if (K[i] === 2) { const v = tet[E[i]], x = v[0] * nc - v[2] * ns, z = v[0] * ns + v[2] * nc; X[i] = x + D[j]; Y[i] = v[1] + D[j + 1]; Z[i] = z + D[j + 2]; A[i] = E[i] < 2 ? 1.5 : .9; }
      else { const f = frac(S[i] + t * .07 * R[i]); X[i] = D[j] + .04 * Math.sin(t * 1.3 + S[i] * 20); Y[i] = .95 - f * 1.9; Z[i] = D[j + 2]; A[i] = .7 * Math.sin(Math.PI * f); }
    }
  });
}
function carbon(N, rnd) { // a honeycomb sheet; a pulse spreads out through the bonds, the sheet ripples
  const d = .16, atoms = [], bonds = [];
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
    const ax = (i + j / 2) * Math.sqrt(3) * d, ay = j * 1.5 * d - d / 2;
    for (const y of [ay, ay + d]) if (Math.hypot(ax, y) < .9) atoms.push([ax, y]);
  }
  for (let a = 0; a < atoms.length; a++) for (let b = a + 1; b < atoms.length; b++) if (Math.abs(Math.hypot(atoms[a][0] - atoms[b][0], atoms[a][1] - atoms[b][1]) - d) < .01) bonds.push([a, b]);
  const C = new Uint8Array(N), P = new Float32Array(N * 3), Q = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const j = i * 3;
    if (rnd() < .3) { const p = atoms[(rnd() * atoms.length) | 0]; P[j] = p[0] + gauss(rnd) * .016; P[j + 1] = p[1] + gauss(rnd) * .016; P[j + 2] = gauss(rnd) * .016; C[i] = 1; Q[i] = 1; }
    else { const [a, b] = bonds[(rnd() * bonds.length) | 0], u = rnd(), A0 = atoms[a], B0 = atoms[b]; P[j] = A0[0] + (B0[0] - A0[0]) * u + gauss(rnd) * .005; P[j + 1] = A0[1] + (B0[1] - A0[1]) * u + gauss(rnd) * .005; P[j + 2] = 0; C[i] = rnd() < .2 ? 2 : 0; Q[i] = 0; }
  }
  return make(N, ['#6f8dff', '#e4eaff', '#4bb4ff'], ['#16226a', '#05081c'], {spin: 0, yaw: .2, sway: .14, tilt: .95}, C, (t, X, Y, Z, A) => {
    const c = Math.cos(t * .12), s = Math.sin(t * .12);
    for (let i = 0; i < N; i++) {
      const j = i * 3, x = P[j] * c - P[j + 1] * s, y = P[j] * s + P[j + 1] * c, r = Math.hypot(x, y), w = frac(r * 1.1 - t * .32);
      X[i] = x; Y[i] = y; Z[i] = P[j + 2] + .09 * Math.sin(r * 6 - t * 1.5);
      A[i] = (Q[i] ? 1.05 : .42) + (w < .09 ? 1.3 * (1 - w / .09) : 0);
    }
  });
}
function sparklePath(M, rx, ry, power) { // the Gemini sparkle as a closed line, resampled to equal steps
  const raw = [];
  for (let k = 0; k <= 2000; k++) { const a = TAU * k / 2000, x = Math.cos(a), y = Math.sin(a), r = (Math.abs(x) ** (2 / power) + Math.abs(y) ** (2 / power)) ** (-power / 2); raw.push([rx * r * x, ry * r * y]); }
  const len = [0]; for (let k = 1; k < raw.length; k++) len.push(len[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]));
  const out = []; let k = 0;
  for (let m = 0; m < M; m++) { const L = len[len.length - 1] * m / M; while (len[k + 1] < L) k++; const f = (L - len[k]) / ((len[k + 1] - len[k]) || 1); out.push([raw[k][0] + (raw[k + 1][0] - raw[k][0]) * f, raw[k][1] + (raw[k + 1][1] - raw[k][1]) * f]); }
  return out;
}
function neon(N, rnd) { // a neon tube bent into the sparkle, current running round it; the full 2-8 shells inside
  const path = sparklePath(720, .92, .98, 3.1), K = new Uint8Array(N), C = new Uint8Array(N), U = new Float32Array(N), O = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3;
    U[i] = rnd();
    if (q < .66) { K[i] = 0; C[i] = 0; O[j] = gauss(rnd) * .028; O[j + 1] = gauss(rnd) * .028; O[j + 2] = gauss(rnd) * .028; }
    else if (q < .8) { K[i] = 1; C[i] = 1; O[j] = gauss(rnd) * .006; O[j + 1] = gauss(rnd) * .006; O[j + 2] = gauss(rnd) * .006; }
    else { K[i] = 2; const sh = rnd() < .3 ? 0 : 1, e = rnd() < .45; C[i] = e ? 3 : 2; O[j] = sh; O[j + 1] = e ? ((rnd() * (sh ? 8 : 2)) | 0) : -1; O[j + 2] = gauss(rnd) * .012; }
  }
  return make(N, ['#4fb2ff', '#ffffff', '#3a63ff', '#a8e6ff'], ['#0d2c6e', '#030817'], {spin: 0, sway: .3, tilt: .12}, C, (t, X, Y, Z, A) => {
    const glow = .92 + .08 * Math.sin(t * 2.3);
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (K[i] < 2) {
        const p = path[(U[i] * 720) | 0], e1 = frac(U[i] - t * .3), e2 = frac(U[i] + .5 - t * .3), e = Math.min(e1, 1 - e1, e2, 1 - e2);
        X[i] = p[0] + O[j]; Y[i] = p[1] + O[j + 1]; Z[i] = O[j + 2];
        A[i] = (K[i] ? 1.25 : .62) * glow + 1.7 * Math.exp(-e * e * 700);
      } else {
        const sh = O[j], r = sh ? .4 : .19, el = O[j + 1], tl = sh ? .9 : -.7, a = el >= 0 ? el * TAU / (sh ? 8 : 2) + t * (sh ? .5 : .9) : U[i] * TAU;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        X[i] = x; Y[i] = y * Math.cos(tl); Z[i] = y * Math.sin(tl) + O[j + 2];
        A[i] = el >= 0 ? 1.3 : .2;
      }
    }
  });
}
// full shells as rings, electrons as beads on them; Argon (argos, "idle") turns slowly
function bohr(N, rnd, z, pal, bg, speed) {
  const sh = shells(z), n = sh.length, K = new Uint8Array(N), C = new Uint8Array(N), S = new Uint8Array(N), E = new Int16Array(N), U = new Float32Array(N), G = new Float32Array(N * 3);
  const rad = sh.map((_, k) => n === 1 ? .6 : .3 + .62 * k / (n - 1)), inc = sh.map((_, k) => 1.05 + .08 * k), node = sh.map((_, k) => k * Math.PI / n + .35);
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3; G[j] = gauss(rnd); G[j + 1] = gauss(rnd); G[j + 2] = gauss(rnd);
    if (q < .1) { K[i] = 2; C[i] = 1; continue; }
    const k = (rnd() * n) | 0; S[i] = k; U[i] = rnd();
    if (q < .58) { K[i] = 0; C[i] = rnd() < .3 ? 2 : 0; E[i] = -1; } else { K[i] = 1; C[i] = 1; E[i] = (rnd() * sh[k]) | 0; }
  }
  return make(N, pal, bg, {spin: 0, sway: .25, tilt: .2}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (K[i] === 2) { X[i] = G[j] * .055; Y[i] = G[j + 1] * .055; Z[i] = G[j + 2] * .055; A[i] = 1.3; continue; }
      const k = S[i], r = rad[k], a = K[i] ? E[i] * TAU / sh[k] + t * speed * (.5 / (k + 1)) + G[j] * .03 : U[i] * TAU, w = K[i] ? .012 : .008;
      const x = Math.cos(a) * r + G[j] * w, y = Math.sin(a) * r + G[j + 1] * w, ci = Math.cos(inc[k]), si = Math.sin(inc[k]), cn = Math.cos(node[k]), sn = Math.sin(node[k]);
      const y1 = y * ci, z1 = y * si + G[j + 2] * w;
      X[i] = x * cn - y1 * sn; Y[i] = x * sn + y1 * cn; Z[i] = z1;
      A[i] = K[i] ? 1.35 : .34;
    }
  });
}
function sparkleCloud(N, rnd) { // a Gemini model without an element name: the sparkle filled with light
  const C = new Uint8Array(N), P = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    let x, y; do { x = rnd() * 2 - 1; y = rnd() * 2 - 1; } while (Math.abs(x) ** (2 / 3) + Math.abs(y) ** (2 / 3) > 1);
    P[i * 3] = x * .92; P[i * 3 + 1] = y; P[i * 3 + 2] = gauss(rnd) * .05; C[i] = rnd() < .2 ? 1 : 0;
  }
  return make(N, ['#5b8cff', '#e8f0ff'], ['#122a72', '#040a20'], {spin: 0, sway: .3, tilt: .1}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) { const j = i * 3, r = Math.hypot(P[j], P[j + 1]); X[i] = P[j]; Y[i] = P[j + 1]; Z[i] = P[j + 2]; A[i] = .5 + .7 * Math.exp(-((frac(r * .9 - t * .3) - .5) ** 2) * 60); }
  });
}
function geminiOf(name, N, rnd) {
  const el = elementOf(name);
  if (!el) return sparkleCloud(N, rnd);
  if (el.sym === 'H') return hydrogen(N, rnd);
  if (el.sym === 'He') return helium(N, rnd);
  if (el.sym === 'C') return carbon(N, rnd);
  if (el.sym === 'Ne') return neon(N, rnd);
  if (el.sym === 'Ar') return bohr(N, rnd, 18, ['#a9a6ff', '#ffffff', '#7486ff'], ['#1d1a5c', '#07061b'], .55);
  const g = placeOf(el.z).group;
  const pal = g === 18 ? ['#a9a6ff', '#ffffff', '#7486ff'] : g === 17 ? ['#5fe0ff', '#effcff', '#3a9cff'] : g <= 2 ? ['#7fd0ff', '#ffffff', '#4a8cff'] : ['#7c9bff', '#eef2ff', '#4f6dff'];
  return bohr(N, rnd, el.z, pal, ['#132a6a', '#050a1e'], 1);
}

// OpenAI -------------------------------------------------------------------------------------------------
function sol(N, rnd) { // granulated surface, corona streamers flowing out, two prominence loops
  const K = new Uint8Array(N), C = new Uint8Array(N), D = new Float32Array(N * 3), S = new Float32Array(N), streams = Array.from({length: 16}, () => unit(rnd));
  const loops = [0, 1].map(() => { const a = unit(rnd), b = norm3(a.map(v => v + gauss(rnd) * .5)); return [a, b]; });
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3; S[i] = rnd();
    if (q < .56) { K[i] = 0; D.set(fib(i, N), j); C[i] = rnd() < .35 ? 1 : 0; }
    else if (q < .9) { K[i] = 1; const s = streams[(rnd() * 16) | 0]; D.set(norm3([s[0] + gauss(rnd) * .1, s[1] + gauss(rnd) * .1, s[2] + gauss(rnd) * .1]), j); C[i] = 2; }
    else { K[i] = 2; D[j] = rnd() < .5 ? 0 : 1; C[i] = 3; }
  }
  const R0 = .6;
  return make(N, ['#ffd84a', '#fff7d6', '#ff9a2a', '#ff5a1f'], ['#4a2a06', '#140802'], {spin: .1, tilt: .2}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (K[i] === 0) { const x = D[j], y = D[j + 1], z = D[j + 2], g = Math.sin(9 * x + t * 1.6) * Math.cos(8 * y - t * 1.2) * Math.sin(7 * z + t), r = R0 * (1 + .025 * g); X[i] = x * r; Y[i] = y * r; Z[i] = z * r; A[i] = .55 + .45 * (g > .2 ? 1 : 0); }
      else if (K[i] === 1) { const s = frac(S[i] + t * .16), r = R0 + s * .5; X[i] = D[j] * r; Y[i] = D[j + 1] * r; Z[i] = D[j + 2] * r; A[i] = (1 - s) ** 1.6 * .9; }
      else { const [a, b] = loops[D[j]], u = S[i], h = Math.sin(Math.PI * u) * .3, r = R0 + h; let v = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; v = norm3(v); X[i] = v[0] * r; Y[i] = v[1] * r; Z[i] = v[2] * r; const e = frac(u - t * .4); A[i] = .7 + 1.2 * Math.exp(-(Math.min(e, 1 - e) ** 2) * 300); }
    }
  }, .36);
}
function terra(N, rnd) { // a turning globe: continents, oceans, drifting clouds, a thin shell of air
  const lands = Array.from({length: 7}, () => [unit(rnd), .25 + rnd() * .35]), K = new Uint8Array(N), C = new Uint8Array(N), D = new Float32Array(N * 3), L = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3;
    if (q < .8) { K[i] = 0; const v = fib(i, N); D.set(v, j); L[i] = lands.some(([c, r]) => v[0] * c[0] + v[1] * c[1] + v[2] * c[2] > Math.cos(r)) ? 1 : 0; C[i] = L[i] ? 1 : 0; }
    else if (q < .9) { K[i] = 1; D.set(unit(rnd), j); C[i] = 2; }
    else { K[i] = 2; D.set(unit(rnd), j); C[i] = 3; }
  }
  return make(N, ['#22c7c0', '#9be86a', '#ffffff', '#7af0ff'], ['#07383a', '#020e0f'], {spin: .32, tilt: .4}, C, (t, X, Y, Z, A) => {
    const cc = Math.cos(t * .05), sc = Math.sin(t * .05);
    for (let i = 0; i < N; i++) {
      const j = i * 3; let x = D[j], y = D[j + 1], z = D[j + 2], r = .7;
      if (K[i] === 1) { const x1 = x * cc + z * sc; z = -x * sc + z * cc; x = x1; r = .74; }
      if (K[i] === 2) r = .79;
      X[i] = x * r; Y[i] = y * r; Z[i] = z * r;
      A[i] = K[i] === 0 ? (L[i] ? .85 : .42) : K[i] === 1 ? .32 : .16;
    }
  }, .49);
}
function luna(N, rnd) { // a cratered moon; the light moves round it, so its phase waxes and wanes
  const craters = Array.from({length: 10}, () => [unit(rnd), .08 + rnd() * .2]), C = new Uint8Array(N), D = new Float32Array(N * 3), M = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const v = fib(i, N); D.set(v, i * 3); let m = 1;
    for (const [c, r] of craters) { const d = Math.acos(Math.max(-1, Math.min(1, v[0] * c[0] + v[1] * c[1] + v[2] * c[2]))); if (d < r) m = Math.min(m, d > r * .78 ? 1.5 : .45); else if (d < r * 1.12) m = Math.max(m, 1.25); }
    M[i] = m; C[i] = m > 1.2 ? 1 : m < .6 ? 2 : 0;
  }
  return make(N, ['#e6ebf5', '#ffffff', '#8f9bb5'], ['#1c2336', '#06080e'], {spin: 0, yaw: .3, sway: .1, tilt: .15}, C, (t, X, Y, Z, A) => {
    const la = 1.2 + .9 * Math.sin(t * .18), lx = Math.sin(la), lz = Math.cos(la);
    for (let i = 0; i < N; i++) {
      const j = i * 3, x = D[j], y = D[j + 1], z = D[j + 2], d = x * lx + z * lz, lit = d < -.05 ? 0 : d > .25 ? 1 : (d + .05) / .3;
      X[i] = x * .74; Y[i] = y * .74; Z[i] = z * .74; A[i] = .03 + lit * .82 * M[i];
    }
  }, .55);
}
function astra(N, rnd) { // Latin "stars": a two-armed spiral galaxy, the inner part turning faster
  const K = new Uint8Array(N), C = new Uint8Array(N), R = new Float32Array(N), T0 = new Float32Array(N), H = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const q = rnd(), j = i * 3; H[j] = gauss(rnd); H[j + 1] = gauss(rnd); H[j + 2] = gauss(rnd);
    if (q < .16) { K[i] = 0; C[i] = 3; }
    else if (q < .84) { K[i] = 1; const r = .1 + .85 * rnd() ** .85; R[i] = r; T0[i] = ((rnd() * 2) | 0) * Math.PI + Math.log(r / .1) * 2.1 + gauss(rnd) * .28 * (1 - r * .4); C[i] = rnd() < .14 ? 1 : rnd() < .5 ? 0 : 2; }
    else { K[i] = 2; C[i] = 1; const u = unit(rnd), r = .4 + rnd() * .6; H[j] = u[0] * r; H[j + 1] = u[1] * r; H[j + 2] = u[2] * r; }
  }
  return make(N, ['#c08bff', '#ffffff', '#7d6dff', '#ffd08a'], ['#2a0f55', '#0a0418'], {spin: 0, yaw: .2, sway: .15, tilt: 1.05}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (K[i] === 0) { X[i] = H[j] * .12; Y[i] = H[j + 1] * .07; Z[i] = H[j + 2] * .12; A[i] = 1.1; }
      else if (K[i] === 1) { const r = R[i], a = T0[i] + t * .35 / (r + .35); X[i] = Math.cos(a) * r; Z[i] = Math.sin(a) * r; Y[i] = H[j + 1] * .025; A[i] = C[i] === 1 ? 1.4 : .5 + .3 * (1 - r); }
      else { X[i] = H[j]; Y[i] = H[j + 1]; Z[i] = H[j + 2]; A[i] = .16; }
    }
  });
}
function planet(N, rnd, word, ringed) { // banded sphere, Saturn with its ring
  const pal = {mars: ['#ff7a4a', '#ffd0b0', '#c8401a'], venus: ['#ffe09a', '#fff6dc', '#e0a640'], jupiter: ['#e8b48a', '#fff0dc', '#b0703f'], saturn: ['#f3d49a', '#fff6e0', '#c9a060'],
    mercury: ['#c9c3bb', '#f4f1ec', '#8f8880'], neptune: ['#5aa8ff', '#e8f4ff', '#2f6bd8']}[word] || ['#f3d49a', '#fff6e0', '#c9a060'];
  const K = new Uint8Array(N), C = new Uint8Array(N), D = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const j = i * 3;
    if (ringed && rnd() < .38) { K[i] = 1; const a = rnd() * TAU, r = .82 + rnd() * .3; D[j] = Math.cos(a) * r; D[j + 1] = gauss(rnd) * .006; D[j + 2] = Math.sin(a) * r; C[i] = rnd() < .3 ? 1 : 0; }
    else { K[i] = 0; const v = fib(i, N); D.set(v, j); const b = Math.sin(v[1] * 13 + Math.sin(v[0] * 3) * .6); C[i] = b > .45 ? 2 : b < -.6 ? 1 : 0; }
  }
  return make(N, pal, ['#2f2410', '#0c0904'], {spin: .2, tilt: ringed ? .42 : .25}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) { const j = i * 3, r = K[i] ? 1 : .56; X[i] = D[j] * r; Y[i] = D[j + 1] * r; Z[i] = D[j + 2] * r; A[i] = K[i] ? .35 : .62; }
  }, .31);
}
function rosette(N, rnd) { // the OpenAI mark as one six-looped line, light running along it
  const C = new Uint8Array(N), U = new Float32Array(N), O = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { U[i] = rnd(); const w = rnd() < .2 ? .006 : .024; O[i * 3] = gauss(rnd) * w; O[i * 3 + 1] = gauss(rnd) * w; O[i * 3 + 2] = gauss(rnd) * w; C[i] = w < .01 ? 1 : 0; }
  return make(N, ['#2fe6a0', '#ecfff7', '#13a37a'], ['#07402f', '#02100c'], {spin: 0, sway: .3, tilt: .35}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3, a = U[i] * TAU + t * .06, e = frac(U[i] * 3 - t * .22);
      X[i] = .56 * Math.cos(a) + .34 * Math.cos(-5 * a) + O[j]; Y[i] = .56 * Math.sin(a) + .34 * Math.sin(-5 * a) + O[j + 1]; Z[i] = .16 * Math.sin(6 * a) + O[j + 2];
      A[i] = (C[i] ? 1.1 : .55) + 1.3 * Math.exp(-(Math.min(e, 1 - e) ** 2) * 400);
    }
  });
}
function openaiOf(name, N, rnd) {
  const s = skyOf(name);
  if (!s) return rosette(N, rnd);
  return {sun: sol, earth: terra, moon: luna, star: astra}[s.kind]?.(N, rnd) || planet(N, rnd, s.word, s.kind === 'ringed');
}

// Claude --------------------------------------------------------------------------------------------------
function haiku(N, rnd) { // 5-7-5: seventeen beads on three threads, a light reading them in turn
  const rows = [5, 7, 5], d = .28, rg = .38, beads = [];
  rows.forEach((c, r) => { for (let q = 0; q < c; q++) beads.push([(q - (c - 1) / 2) * d, (r - 1) * rg]); });
  const B = new Int8Array(N), C = new Uint8Array(N), P = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const j = i * 3;
    if (rnd() < .12) { const r = (rnd() * 3) | 0, half = ((rows[r] - 1) / 2 + .6) * d; B[i] = -1; P[j] = (rnd() * 2 - 1) * half; P[j + 1] = (r - 1) * rg; P[j + 2] = gauss(rnd) * .01; C[i] = 2; }
    else { const q = (rnd() * 17) | 0, v = unit(rnd), rr = (rnd() < .7 ? 1 : Math.cbrt(rnd())) * .075; B[i] = q; P[j] = beads[q][0] + v[0] * rr; P[j + 1] = beads[q][1] + v[1] * rr; P[j + 2] = v[2] * rr; C[i] = 0; }
  }
  return make(N, ['#ff8aa6', '#fff2f5', '#ff5d7c'], ['#45101f', '#140409'], {spin: 0, sway: .25, tilt: .2}, C, (t, X, Y, Z, A) => {
    const head = (t * 5.5) % 23;
    for (let i = 0; i < N; i++) {
      const j = i * 3, b = B[i]; let a = .3, sc = 1;
      if (b >= 0) { const dq = b - head, e = dq * dq < 9 ? Math.exp(-dq * dq * 1.1) : 0; a = .62 + 1.5 * e; sc = 1 + .5 * e; C[i] = e > .5 ? 1 : 0; const bx = beads[b][0], by = beads[b][1]; X[i] = bx + (P[j] - bx) * sc; Y[i] = by + (P[j + 1] - by) * sc; Z[i] = P[j + 2] * sc; }
      else { X[i] = P[j]; Y[i] = P[j + 1]; Z[i] = P[j + 2]; }
      A[i] = a;
    }
  });
}
function sonnet(N, rnd) { // fourteen lines split eight and six; rhyming lines share a colour and move together
  const RHYME = [0, 1, 1, 0, 0, 1, 1, 0, 2, 3, 4, 2, 3, 4], lens = Array.from({length: 14}, () => .74 + .26 * rnd());
  const I = new Uint8Array(N), Q = new Float32Array(N), J = new Float32Array(N * 2), C = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const l = (rnd() * 14) | 0; I[i] = l; Q[i] = -1 + 2 * lens[l] * rnd(); J[i * 2] = gauss(rnd) * .05; J[i * 2 + 1] = gauss(rnd) * .05; C[i] = RHYME[l]; }
  const Wd = .82, Lh = .108;
  return make(N, ['#ffcf6a', '#ff9a4a', '#ff7b8a', '#fff0d0', '#ffb56b'], ['#41300a', '#140e03'], {spin: 0, sway: .22, tilt: .22}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const l = I[i], rh = RHYME[l], a = Q[i], arg = a * (2.6 + rh * .7) - t * (1 + rh * .22) + rh * 1.3, m = Math.sin(a * 2.2 - t * 1.4 + l * .45);
      X[i] = a * Wd; Y[i] = ((l - 6.5) + (l > 7 ? .45 : -.45) + Math.sin(arg) * .42 + J[i * 2]) * Lh; Z[i] = (Math.cos(arg * .8) * 1.5 + J[i * 2 + 1]) * Lh;
      A[i] = .62 + (m > 0 ? m ** 4 * 1.1 : 0);
    }
  });
}
function opus(N, rnd) { // one unbroken line: a (2,5) torus knot, three lights running along it
  const U = new Float32Array(N), O = new Float32Array(N * 3), C = new Uint8Array(N);
  for (let i = 0; i < N; i++) { U[i] = rnd() * TAU; const g = rnd() < .12 ? .07 : .022; O[i * 3] = gauss(rnd) * g; O[i * 3 + 1] = gauss(rnd) * g; O[i * 3 + 2] = gauss(rnd) * g; }
  return make(N, ['#ff7a3c', '#ffe0c0', '#ff4f1f'], ['#4a1708', '#160602'], {spin: 0, sway: .3, tilt: .62}, C, (t, X, Y, Z, A) => {
    const Rk = .6, rk = .27, spin = t * .16;
    for (let i = 0; i < N; i++) {
      const j = i * 3, th = U[i] + t * .03, r = Rk + rk * Math.cos(5 * th);
      X[i] = r * Math.cos(2 * th + spin) + O[j]; Y[i] = r * Math.sin(2 * th + spin) + O[j + 1]; Z[i] = rk * Math.sin(5 * th) + O[j + 2];
      const e = frac(U[i] * .4774648 - t * .2) - .5, hot = e * e < .02 ? 1.5 * Math.exp(-e * e * 260) : 0;
      A[i] = .62 + hot; C[i] = hot > .6 ? 1 : 0;
    }
  });
}
function fable(N, rnd) { // an open book: lines of text on two pages, a plume rising from the spine
  const Wp = .6, Hp = .82, lens = Array.from({length: 26}, () => .55 + .45 * rnd()), S = new Float32Array(N), Ph = new Float32Array(N), Sp = new Float32Array(N), Am = new Float32Array(N), P = new Float32Array(N * 3), C = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const j = i * 3, r = rnd();
    if (r < .28) { S[i] = rnd(); Ph[i] = rnd() * TAU; Sp[i] = rnd(); Am[i] = 1; continue; }
    const side = rnd() < .5 ? -1 : 1; let a, b;
    if (r < .74) { const li = (rnd() * 13) | 0; b = (li + 1.2) / 15 + gauss(rnd) * .004; a = .1 + .82 * lens[(side > 0 ? 13 : 0) + li] * rnd(); Am[i] = .9; C[i] = 0; }
    else if (r < .88) { a = rnd(); b = rnd(); Am[i] = .28; C[i] = 0; }
    else { const e = rnd(); Am[i] = .75; C[i] = 3; if (e < .4) { a = 1; b = rnd(); } else if (e < .68) { a = rnd(); b = 0; } else if (e < .96) { a = rnd(); b = 1; } else { a = 0; b = rnd(); } }
    S[i] = -1; P[j] = side * a * Wp; P[j + 1] = (b - .5) * Hp; P[j + 2] = .16 * Math.sin(Math.PI * Math.min(1, a * 1.1)) * (1 - .3 * a);
  }
  return make(N, ['#ffe9c8', '#ffc061', '#fff8ee', '#ffb08a'], ['#3e2812', '#130b04'], {spin: 0, sway: .2, tilt: 1.0, oy: .34}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (S[i] >= 0) {
        const s = frac(S[i] + t * (.05 + .05 * Sp[i])), rho = .05 + .38 * s * Math.sqrt(s), ph = Ph[i] + s * 5 + t * .3;
        X[i] = rho * Math.cos(ph); Y[i] = rho * Math.sin(ph) * .7; Z[i] = s * 1.3; A[i] = Math.sin(Math.PI * s) * 1.2; C[i] = s < .45 ? 1 : 2;
      } else { X[i] = P[j]; Y[i] = P[j + 1]; Z[i] = P[j + 2]; A[i] = Am[i]; }
    }
  });
}
function mythos(N, rnd) { // constellations drawn on a celestial sphere, over a band of stardust
  const stars = [], edges = [], pole = unit(rnd);
  for (let c = 0; c < 9; c++) {
    const first = stars.length, count = 4 + ((rnd() * 3) | 0); let from = first;
    stars.push(unit(rnd));
    for (let q = 1; q < count; q++) { const p = stars[from], st = .2 + .16 * rnd(), w = unit(rnd); stars.push(norm3([p[0] + w[0] * st, p[1] + w[1] * st, p[2] + w[2] * st])); edges.push([from, stars.length - 1]); from = rnd() < .25 ? first + ((rnd() * (stars.length - first)) | 0) : stars.length - 1; }
  }
  const P = new Float32Array(N * 3), Am = new Float32Array(N), C = new Uint8Array(N), Rd = .88;
  for (let i = 0; i < N; i++) {
    const j = i * 3, r = rnd(); let v, rad = Rd;
    if (r < .2) { const p = stars[(rnd() * stars.length) | 0]; v = norm3([p[0] + gauss(rnd) * .012, p[1] + gauss(rnd) * .012, p[2] + gauss(rnd) * .012]); Am[i] = 1.5; C[i] = 1; }
    else if (r < .5) { const e = edges[(rnd() * edges.length) | 0], p = stars[e[0]], q = stars[e[1]], u = rnd(); v = norm3([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]); Am[i] = .65; C[i] = 2; }
    else { v = unit(rnd); if (rnd() < .6) { const d = v[0] * pole[0] + v[1] * pole[1] + v[2] * pole[2], g = gauss(rnd) * .16 - d; v = norm3([v[0] + pole[0] * g, v[1] + pole[1] * g, v[2] + pole[2] * g]); } Am[i] = .2 + .4 * rnd() * rnd(); C[i] = 0; rad = Rd * (.96 + .08 * rnd()); }
    P[j] = v[0] * rad; P[j + 1] = v[1] * rad; P[j + 2] = v[2] * rad;
  }
  return make(N, ['#ff5f86', '#ffffff', '#ffb2a0'], ['#3c0a1e', '#120208'], {spin: .08, tilt: .35}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) { const j = i * 3; X[i] = P[j]; Y[i] = P[j + 1]; Z[i] = P[j + 2]; A[i] = Am[i] * (C[i] === 1 ? .85 + .25 * Math.sin(t * 2 + i) : 1); }
  });
}
function burst(N, rnd) { // the Claude burst: twelve rays of uneven length
  const n = 12, len = Array.from({length: n}, () => .62 + rnd() * .3), K = new Uint8Array(N), U = new Float32Array(N), O = new Float32Array(N * 2), C = new Uint8Array(N);
  for (let i = 0; i < N; i++) { K[i] = (rnd() * n) | 0; U[i] = rnd() ** .8; O[i * 2] = gauss(rnd) * .022; O[i * 2 + 1] = gauss(rnd) * .022; C[i] = U[i] < .15 ? 1 : 0; }
  return make(N, ['#ff7a3c', '#ffe3c8'], ['#4a1708', '#160602'], {spin: 0, sway: .3, tilt: .15}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) { const k = K[i], a = k * TAU / n - Math.PI / 2 + t * .05, r = U[i] * len[k] * (1 + .04 * Math.sin(t * 2 + k)); X[i] = Math.cos(a) * r + O[i * 2]; Y[i] = Math.sin(a) * r + O[i * 2 + 1]; Z[i] = 0; A[i] = .5 + .7 * Math.exp(-((frac(U[i] - t * .4) - .5) ** 2) * 40); }
  });
}
function anthropicOf(name, N, rnd) {
  const l = litOf(name);
  return ({haiku, sonnet, opus, fable, mythos}[l && l.kind] || burst)(N, rnd);
}

// Company logos ------------------------------------------------------------------------------------------
// the mark itself is drawn crisp (24-unit paths from Simple Icons; Gemini keeps this site's own sparkle, in its rainbow),
// with light running along its outline and a little dust round it
const LOGO = '@logo';
const LOGOS = {
  google: {pal: ['#5aa2ff', '#ff6b62', '#ffd24a', '#4fdc8c', '#ffffff'], bg: ['#132a5e', '#040817']},
  openai: {pal: ['#2fd6a0', '#e9fff6', '#0f9d74'], bg: ['#07402f', '#02100c'], k: 6.1,
    d: 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z'},
  anthropic: {pal: ['#ff8a5e', '#ffe6d8', '#e0663f'], bg: ['#4a1d0d', '#150703'], k: 6.1,
    d: 'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z'}};
const starLine = () => sparklePath(720, .92, .98, 3.1);
function logo(vendor, N, rnd) {
  const L = LOGOS[vendor] || LOGOS.anthropic, M = 1440, C = new Uint8Array(N), U = new Float32Array(N), O = new Float32Array(N * 3), K = new Uint8Array(N);
  if (!L.line) {
    if (!L.d) L.line = starLine();
    else {
      const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', L.d);
      const T = e.getTotalLength(); L.line = Array.from({length: M}, (_, i) => { const q = e.getPointAtLength(T * i / M); return [(q.x - 12) * L.k / RAD, (q.y - 12) * L.k / RAD]; });
    }
  }
  const P = L.line, n = P.length;
  for (let i = 0; i < N; i++) {
    const j = i * 3; U[i] = rnd(); K[i] = rnd() < .8 ? 0 : 1;
    if (K[i]) { const a = rnd() * TAU, r = 1.02 + rnd() * .34; O[j] = Math.cos(a) * r; O[j + 1] = Math.sin(a) * r; O[j + 2] = rnd() * TAU; }
    else { O[j] = gauss(rnd) * .005; O[j + 1] = gauss(rnd) * .005; }
    const q = K[i] ? [O[j], O[j + 1]] : P[(U[i] * n) | 0];
    C[i] = vendor === 'google' ? (rnd() < .12 ? 4 : hueAt(q[0], q[1])) : rnd() < .25 ? 1 : 0;
  }
  const f = make(N, L.pal, L.bg, {spin: 0, sway: 0}, C, (t, X, Y, Z, A) => {
    for (let i = 0; i < N; i++) {
      const j = i * 3; Z[i] = 0;
      if (K[i]) { const w = O[j + 2]; X[i] = O[j] + .03 * Math.sin(t * .5 + w); Y[i] = O[j + 1] + .03 * Math.cos(t * .4 + w); A[i] = .22 + .2 * Math.sin(t * 1.1 + w); continue; }
      const p = P[(U[i] * n) | 0], e = frac(U[i] - t * .12), m = Math.min(e, 1 - e);
      X[i] = p[0] + O[j]; Y[i] = p[1] + O[j + 1]; A[i] = .07 + .95 * Math.exp(-m * m * 420);
    }
  });
  f.mark = vendor; return f;
}
// where each of the Gemini star's colours sits: red on top, yellow left, green below, blue right and in the middle
const hueAt = (x, y) => Math.abs(y) > Math.abs(x) ? (y < 0 ? 1 : 3) : x < 0 ? 2 : 0;
function drawMark(ctx, vendor) {
  const L = LOGOS[vendor] || LOGOS.anthropic, p = new Path2D();
  ctx.save(); ctx.translate(CX, CY);
  if (L.d) {
    p.addPath(new Path2D(L.d), new DOMMatrix([L.k, 0, 0, L.k, -12 * L.k, -12 * L.k]));
    const g = ctx.createLinearGradient(-50, -70, 50, 70); g.addColorStop(0, '#fff'); g.addColorStop(.28, L.pal[0]); g.addColorStop(1, L.pal[2]); ctx.fillStyle = g;
  } else {
    starLine().forEach((q, i) => i ? p.lineTo(q[0] * RAD, q[1] * RAD) : p.moveTo(q[0] * RAD, q[1] * RAD)); p.closePath();
    ctx.fillStyle = L.pal[0];
  }
  ctx.shadowColor = L.pal[0]; ctx.shadowBlur = 14; ctx.fill(p); ctx.shadowColor = 'transparent';
  if (!L.d) { // the rainbow, one soft pool of colour per point of the star
    ctx.clip(p);
    for (const [x, y, c] of [[0, -58, 1], [-54, 0, 2], [0, 58, 3]]) { const [r, g, b] = rgb(L.pal[c]), q = ctx.createRadialGradient(x, y, 2, x, y, 58); q.addColorStop(0, `rgba(${r},${g},${b},1)`); q.addColorStop(.45, `rgba(${r},${g},${b},.9)`); q.addColorStop(1, `rgba(${r},${g},${b},0)`); ctx.fillStyle = q; ctx.fillRect(-70, -70, 140, 140); }
  }
  ctx.restore();
}
function formationOf(name, vendor, N) {
  const rnd = rngOf(seedOf(vendor + '|' + name));
  if (name === LOGO) return logo(vendor, N, rnd);
  return vendor === 'google' ? geminiOf(name, N, rnd) : vendor === 'openai' ? openaiOf(name, N, rnd) : anthropicOf(name, N, rnd);
}

/* ---------- drawing ---------- */
const SPR = new Map();
function sprite(hex) { // bright core, soft halo
  if (SPR.has(hex)) return SPR.get(hex);
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'), [r, gg, b] = rgb(hex), gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  gr.addColorStop(0, `rgba(${(r + 255) >> 1},${(gg + 255) >> 1},${(b + 255) >> 1},1)`); gr.addColorStop(.16, `rgba(${r},${gg},${b},.95)`);
  gr.addColorStop(.4, `rgba(${r},${gg},${b},.26)`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 48, 48); SPR.set(hex, c); return c;
}
const CX = 108, CY = 106, RAD = 64, FOC = 3.4, T0 = 3;
const TX = 10, TY = 8, TW = 196, TH = 196;
function squircle(ctx, x = TX, y = TY, w = TW, h = TH) {
  ctx.beginPath();
  for (let k = 0; k <= 72; k++) {
    const a = k / 72 * TAU, c = Math.cos(a), s = Math.sin(a), px = x + w / 2 + w / 2 * Math.sign(c) * Math.abs(c) ** .4, py = y + h / 2 + h / 2 * Math.sign(s) * Math.abs(s) ** .4;
    k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}
// project and draw every particle, in the 216-unit square
function particles(ctx, f, t, PX, PY, PZ, A, sizeK, gain) {
  const v = f.view, yaw = (v.yaw || 0) + (v.spin || 0) * t + (v.sway ?? .18) * Math.sin(t * .45), tilt = v.tilt || 0;
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(tilt), sb = Math.sin(tilt), ox = (v.ox || 0) * RAD, oy = (v.oy || 0) * RAD, sp = f.pal.map(sprite), C = f.C;
  ctx.save(); squircle(ctx); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < f.N; i++) {
    const x = PX[i], y = PY[i], z = PZ[i], x1 = x * ca + z * sa, z1 = -x * sa + z * ca, y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb, p = FOC / (FOC - z2);
    if (p <= 0 || (z2 < 0 && x1 * x1 + y2 * y2 < f.solid)) continue; // the far side of a solid body is hidden behind it
    let a = A[i] * gain * (.5 + .5 * Math.min(1.4, p)); if (a < .01) continue;
    let s = 2.1 * sizeK * p; if (a > 1) { s *= 1 + (a - 1) * .45; a = 1; }
    ctx.globalAlpha = a; ctx.drawImage(sp[C[i]], CX + x1 * p * RAD + ox - s, CY + y2 * p * RAD + oy - s, 2 * s, 2 * s);
  }
  ctx.restore();
}
function back(ctx, f) { // the tinted glass body, with its shadow
  ctx.save(); squircle(ctx); ctx.shadowColor = 'rgba(8,14,30,.3)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
  const g = ctx.createRadialGradient(CX, CY - 18, 8, CX, CY, 150); g.addColorStop(0, f.bg[0]); g.addColorStop(1, f.bg[1]);
  ctx.fillStyle = g; ctx.fill(); ctx.restore();
}
function front(ctx, f) { // sheen, the formation's light pooling at the lower edge, and the rim
  const [r, g, b] = rgb(f.pal[0]);
  ctx.save(); squircle(ctx); ctx.clip();
  const c = ctx.createRadialGradient(CX, 222, 6, CX, 222, 118); c.addColorStop(0, `rgba(${r},${g},${b},.34)`); c.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = c; ctx.fillRect(0, 0, 216, 216); ctx.globalCompositeOperation = 'source-over';
  const s = ctx.createLinearGradient(0, TY, 0, 92); s.addColorStop(0, 'rgba(255,255,255,.24)'); s.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = s; ctx.beginPath(); ctx.ellipse(CX, 14, 122, 72, 0, 0, TAU); ctx.fill(); ctx.restore();
  ctx.save(); squircle(ctx);
  const e = ctx.createLinearGradient(TX, TY, TX + TW, TY + TH); e.addColorStop(0, 'rgba(255,255,255,.85)'); e.addColorStop(.45, 'rgba(255,255,255,.12)'); e.addColorStop(1, 'rgba(255,255,255,.42)');
  ctx.strokeStyle = e; ctx.lineWidth = 2; ctx.stroke();
  squircle(ctx, TX + 4, TY + 4, TW - 8, TH - 8); ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
}
function rr(ctx, x, y, w, h, r) { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
const ICON = {shield: ['M0 -9 L8 -6 V0 C8 6 4 9 0 11 C-4 9 -8 6 -8 0 V-6 Z'], helix: ['M-6 -10 C6 -4 6 4 -6 10 M6 -10 C-6 -4 -6 4 6 10 M-4 -5 H4 M-4 5 H4'],
  wave: ['M-10 -1 V1 M-5 -6 V6 M0 -10 V10 M5 -6 V6 M10 -2 V2'], play: ['M-4 -7 L7 0 L-4 7 Z', 1], globe: ['M9 0 A9 9 0 1 1 -9 0 A9 9 0 1 1 9 0 M-9 0 H9 M0 -9 C5 -4 5 4 0 9 C-5 4 -5 -4 0 -9'],
  branch: ['M-8 8 V-2 C-8 -6 -4 -8 0 -8 H8 M-8 2 C-8 -2 -4 -2 0 -2 H8 M5 -11 L8 -8 L5 -5'], frame: ['M-7 -7 H7 Q9 -7 9 -5 V5 Q9 7 7 7 H-7 Q-9 7 -9 5 V-5 Q-9 -7 -7 -7 Z M-9 4 L-3 -1 L2 3 L5 0 L9 4'],
  bolt: ['M2 -11 L-6 2 H0 L-2 11 L6 -2 H0 Z', 1], bubble: ['M-9 -6 H9 V5 H-1 L-6 9 V5 H-9 Z']};
function badge(ctx, kind, hue) {
  const d = ICON[kind]; if (!d || typeof Path2D === 'undefined') return;
  ctx.save(); ctx.translate(182, 180);
  const g = ctx.createRadialGradient(-5, -6, 2, 0, 0, 19); g.addColorStop(0, '#fff'); g.addColorStop(.7, `hsl(${hue},70%,94%)`); g.addColorStop(1, `hsl(${hue},55%,80%)`);
  ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fillStyle = g; ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.5; ctx.stroke();
  const p = new Path2D(d[0]); ctx.strokeStyle = ctx.fillStyle = `hsl(${hue},62%,38%)`; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (d[1]) ctx.fill(p); ctx.stroke(p); ctx.restore();
}
function chip(ctx, txt) { // the version on a clear glass chip
  if (!txt) return;
  ctx.save(); ctx.font = `800 19px ${FONT}`; const w = ctx.measureText(txt).width + 18;
  ctx.beginPath(); rr(ctx, 20, 168, w, 28, 14); ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 29, 183); ctx.restore();
}

/* ---------- emblem element ---------- */
const SIZE = {big: [560, 1200, 1.05, .66], mid: [256, 700, 1.3, .74], icon: [160, 340, 1.8, .95]}; // canvas px, particles, particle size, brightness
const layersCache = new Map();
function layers(name, vendor, spec, size) { // glass body and glass front, kept per model and size
  const key = `${vendor}|${name}|${spec}|${size}`;
  if (layersCache.has(key)) return layersCache.get(key);
  const [px, N] = SIZE[size], f = formationOf(name, vendor, N), mk = () => { const c = document.createElement('canvas'); c.width = c.height = px; const x = c.getContext('2d'); x.scale(px / 216, px / 216); return [c, x]; };
  const [bc, bx] = mk(), [fc, fx] = mk();
  back(bx, f); if (f.mark) drawMark(bx, f.mark); front(fx, f);
  if (size !== 'icon') { chip(fx, versionOf(name)); if (spec) badge(fx, spec, HUE[vendor] ?? HUE.anthropic); }
  const L = {f, back: bc, front: fc, px}; layersCache.set(key, L); return L;
}
const stills = new Map();
function still(name, vendor, spec, size) { // the whole emblem at rest
  const key = `${vendor}|${name}|${spec}|${size}`;
  if (stills.has(key)) return stills.get(key);
  const L = layers(name, vendor, spec, size), f = L.f, [px, N, sk, gn] = SIZE[size], c = document.createElement('canvas'); c.width = c.height = px;
  const x = c.getContext('2d'); if (!x) return null;
  const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), A = new Float32Array(N);
  f.frame(T0, X, Y, Z, A);
  x.drawImage(L.back, 0, 0); x.save(); x.scale(px / 216, px / 216); particles(x, f, T0, X, Y, Z, A, sk, gn); x.restore(); x.drawImage(L.front, 0, 0);
  stills.set(key, c); return c;
}
const motionOK = () => !(matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-calm'));
const live = new Set(); let raf = 0;
function loop(now) { raf = 0; const t = now / 1000; for (const el of live) el.tick(t); if (live.size) raf = requestAnimationFrame(loop); }
const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play(true) : e.target.pause()), {threshold: .35}) : null;

class FmrEmblem extends HTMLElement {
  connectedCallback() {
    if (!this._c) {
      const {m = '', v = '', t = ''} = this.dataset;
      this._size = this.classList.contains('big') ? 'big' : this.closest('.ic, .card-art, .cc-art') ? 'icon' : 'mid';
      const src = still(m, v, t, this._size);
      if (!src) { this.textContent = versionOf(m); return; }
      const c = document.createElement('canvas'); c.width = c.height = src.width; c.setAttribute('aria-hidden', 'true');
      this._x = c.getContext('2d'); this._x.drawImage(src, 0, 0); this._c = c; this.appendChild(c);
    }
    // big emblems and the company header play while on screen; tiles and cards play under the pointer
    if (this._size === 'big' || this.closest('.ch-art')) { if (io) io.observe(this); }
    else if (this._size === 'mid') {
      this._host = this.closest('.dx, .tile, .cc, .card, a, button');
      if (this._host) { this._on = () => this.play(false); this._off = () => this.pause(); this._host.addEventListener('pointerenter', this._on); this._host.addEventListener('pointerleave', this._off); }
    }
  }
  disconnectedCallback() {
    this.pause(); if (io) io.unobserve(this);
    if (this._host) { this._host.removeEventListener('pointerenter', this._on); this._host.removeEventListener('pointerleave', this._off); this._host = null; }
  }
  play(intro) {
    if (!this._c || !motionOK()) return;
    const {m = '', v = '', t = ''} = this.dataset, L = layers(m, v, t, this._size), N = L.f.N;
    if (!this._s) {
      const tr = document.createElement('canvas'); tr.width = tr.height = L.px;
      this._s = {L, X: new Float32Array(N), Y: new Float32Array(N), Z: new Float32Array(N), A: new Float32Array(N), PX: new Float32Array(N), PY: new Float32Array(N), PZ: new Float32Array(N),
        VX: new Float32Array(N), VY: new Float32Array(N), VZ: new Float32Array(N), tr, tx: tr.getContext('2d'), t0: null, lt: T0};
      L.f.frame(T0, this._s.PX, this._s.PY, this._s.PZ, this._s.A);
    }
    const s = this._s;
    if (intro) { // gather from scattered dust each time it comes into view
      const r = rngOf(seedOf(m) + (Date.now() & 1023));
      for (let i = 0; i < N; i++) { const u = unit(r), d = 1.1 + r() * .9; s.PX[i] = u[0] * d; s.PY[i] = u[1] * d; s.PZ[i] = u[2] * d; s.VX[i] = s.VY[i] = s.VZ[i] = 0; }
      s.tx.clearRect(0, 0, L.px, L.px);
    }
    s.t0 = null; live.add(this); if (!raf) raf = requestAnimationFrame(loop);
  }
  pause() { live.delete(this); }
  tick(now) {
    const s = this._s; if (!s) { this.pause(); return; }
    if (!motionOK()) { this.pause(); this._x.clearRect(0, 0, this._c.width, this._c.height); this._x.drawImage(still(this.dataset.m || '', this.dataset.v || '', this.dataset.t || '', this._size), 0, 0); return; }
    if (s.t0 === null) s.t0 = now - (s.lt - T0); // resume the formation's clock where it stopped
    const L = s.L, f = L.f, N = f.N, lt = T0 + (now - s.t0), [px, , sk, gn] = SIZE[this._size];
    s.lt = lt; f.frame(lt, s.X, s.Y, s.Z, s.A);
    for (let i = 0; i < N; i++) { // spring toward the target, with a little drift so nothing sits dead still
      const n = .0016 * Math.sin(s.PY[i] * 5.3 + lt * 1.3 + i * .7), m2 = .0016 * Math.cos(s.PX[i] * 4.7 - lt * 1.1 + i * .3);
      s.VX[i] = s.VX[i] * .8 + (s.X[i] - s.PX[i]) * .085 + n; s.VY[i] = s.VY[i] * .8 + (s.Y[i] - s.PY[i]) * .085 + m2; s.VZ[i] = s.VZ[i] * .8 + (s.Z[i] - s.PZ[i]) * .085;
      s.PX[i] += s.VX[i]; s.PY[i] += s.VY[i]; s.PZ[i] += s.VZ[i];
    }
    const tx = s.tx; // trails: fade what is there, add this frame
    tx.setTransform(1, 0, 0, 1, 0, 0); tx.globalCompositeOperation = 'destination-out'; tx.fillStyle = 'rgba(0,0,0,.42)'; tx.fillRect(0, 0, px, px);
    tx.globalCompositeOperation = 'source-over'; tx.setTransform(px / 216, 0, 0, px / 216, 0, 0);
    particles(tx, f, lt, s.PX, s.PY, s.PZ, s.A, sk, gn);
    const x = this._x; x.clearRect(0, 0, px, px); x.drawImage(L.back, 0, 0);
    x.globalCompositeOperation = 'lighter'; x.drawImage(s.tr, 0, 0); x.globalCompositeOperation = 'source-over'; x.drawImage(L.front, 0, 0);
  }
}
if (window.customElements && !customElements.get('fmr-emblem')) customElements.define('fmr-emblem', FmrEmblem);

const short = m => String(m).split(' / ')[0];
function emblem(model, vendor, cls = '', text = '') {
  const name = short(model), spec = specOf(name, text);
  return `<fmr-emblem class="emb ${escx(cls)}" role="img" aria-label="${escx(name)} 상징" data-m="${escx(name)}" data-v="${escx(vendor)}" data-t="${spec}"></fmr-emblem>`;
}
// the company's own logo, for places that stand for the company rather than one model
function logoOf(vendor, label) { return `<fmr-emblem class="emb" role="img" aria-label="${escx(label)} 로고" data-m="${LOGO}" data-v="${escx(vendor)}" data-t=""></fmr-emblem>`; }
// the bare mark as a small inline icon, in the company's text colour (the Gemini star in its rainbow)
let markN = 0, starD = '';
function markOf(vendor, px = 18) {
  const L = LOGOS[vendor], id = 'mk' + markN++; if (!L) return ''; // ids are per icon: a gradient inside a hidden icon would not paint
  if (L.d) return `<svg class="mk" width="${px}" height="${px}" viewBox="0 0 24 24" fill="var(--v)" aria-hidden="true"><path d="${L.d}"/></svg>`;
  const d = starD ||= 'M' + starLine().filter((_, i) => i % 12 === 0).map(q => `${(12 + q[0] * 12.2).toFixed(2)} ${(12 + q[1] * 12.2).toFixed(2)}`).join('L') + 'Z';
  const pools = [['r', 12, 1.5, '#f2453a'], ['y', 1.5, 12, '#f9b916'], ['g', 12, 22.5, '#1fa855']];
  return `<svg class="mk" width="${px}" height="${px}" viewBox="0 0 24 24" aria-hidden="true"><defs>${pools.map(([k, x, y, c]) => `<radialGradient id="${id}${k}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="10.5"><stop offset=".35" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}</defs><path d="${d}" fill="var(--v)"/>${pools.map(([k]) => `<path d="${d}" fill="url(#${id}${k})"/>`).join('')}</svg>`;
}
// what the codename means, for the chip under the spotlight emblem
function codeOf(model) {
  const name = short(model), el = elementOf(name); if (el) return `${el.z} ${el.sym} · ${el.ko}`;
  const sk = skyOf(name); if (sk) return SKY_NAME[sk.word] || `${sk.word[0].toUpperCase() + sk.word.slice(1)} · ${SKY_KO[sk.kind]}`;
  const lt = litOf(name); if (lt) return LIT_NAME[lt.word] || LIT_NAME[lt.kind];
  if (/genie/i.test(name)) return 'Genie · 램프의 요정';
  return '';
}
// a model's colours, for effects around its emblem
const palCache = new Map();
function paletteOf(model, vendor) { const n = short(model), k = vendor + '|' + n; if (!palCache.has(k)) palCache.set(k, formationOf(n, vendor, 8).pal); return palCache.get(k); }
window.FMR_EMBLEM = {emblem, logoOf, markOf, codeOf, elementOf, placeOf, specOf, familyOf, versionOf, paletteOf, SPEC_KO};
})();
