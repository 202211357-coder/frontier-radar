// Atomic number, symbol, English name: CIAAW (https://ciaaw.org/atomic-weights.htm).
// Rows follow atomic-number order. Keep all lookups local to the site.
const rows = `H Hydrogen 수소
He Helium 헬륨
Li Lithium 리튬
Be Beryllium 베릴륨
B Boron 붕소
C Carbon 탄소
N Nitrogen 질소
O Oxygen 산소
F Fluorine 플루오린
Ne Neon 네온
Na Sodium 소듐
Mg Magnesium 마그네슘
Al Aluminium 알루미늄
Si Silicon 규소
P Phosphorus 인
S Sulfur 황
Cl Chlorine 염소
Ar Argon 아르곤
K Potassium 포타슘
Ca Calcium 칼슘
Sc Scandium 스칸듐
Ti Titanium 타이타늄
V Vanadium 바나듐
Cr Chromium 크로뮴
Mn Manganese 망가니즈
Fe Iron 철
Co Cobalt 코발트
Ni Nickel 니켈
Cu Copper 구리
Zn Zinc 아연
Ga Gallium 갈륨
Ge Germanium 저마늄
As Arsenic 비소
Se Selenium 셀레늄
Br Bromine 브로민
Kr Krypton 크립톤
Rb Rubidium 루비듐
Sr Strontium 스트론튬
Y Yttrium 이트륨
Zr Zirconium 지르코늄
Nb Niobium 나이오븀
Mo Molybdenum 몰리브데넘
Tc Technetium 테크네튬
Ru Ruthenium 루테늄
Rh Rhodium 로듐
Pd Palladium 팔라듐
Ag Silver 은
Cd Cadmium 카드뮴
In Indium 인듐
Sn Tin 주석
Sb Antimony 안티모니
Te Tellurium 텔루륨
I Iodine 아이오딘
Xe Xenon 제논
Cs Caesium 세슘
Ba Barium 바륨
La Lanthanum 란타넘
Ce Cerium 세륨
Pr Praseodymium 프라세오디뮴
Nd Neodymium 네오디뮴
Pm Promethium 프로메튬
Sm Samarium 사마륨
Eu Europium 유로퓸
Gd Gadolinium 가돌리늄
Tb Terbium 터븀
Dy Dysprosium 디스프로슘
Ho Holmium 홀뮴
Er Erbium 어븀
Tm Thulium 툴륨
Yb Ytterbium 이터븀
Lu Lutetium 루테튬
Hf Hafnium 하프늄
Ta Tantalum 탄탈럼
W Tungsten 텅스텐
Re Rhenium 레늄
Os Osmium 오스뮴
Ir Iridium 이리듐
Pt Platinum 백금
Au Gold 금
Hg Mercury 수은
Tl Thallium 탈륨
Pb Lead 납
Bi Bismuth 비스무트
Po Polonium 폴로늄
At Astatine 아스타틴
Rn Radon 라돈
Fr Francium 프랑슘
Ra Radium 라듐
Ac Actinium 악티늄
Th Thorium 토륨
Pa Protactinium 프로트악티늄
U Uranium 우라늄
Np Neptunium 넵투늄
Pu Plutonium 플루토늄
Am Americium 아메리슘
Cm Curium 퀴륨
Bk Berkelium 버클륨
Cf Californium 캘리포늄
Es Einsteinium 아인슈타이늄
Fm Fermium 페르뮴
Md Mendelevium 멘델레븀
No Nobelium 노벨륨
Lr Lawrencium 로렌슘
Rf Rutherfordium 러더포듐
Db Dubnium 더브늄
Sg Seaborgium 시보귬
Bh Bohrium 보륨
Hs Hassium 하슘
Mt Meitnerium 마이트너륨
Ds Darmstadtium 다름슈타튬
Rg Roentgenium 뢴트게늄
Cn Copernicium 코페르니슘
Nh Nihonium 니호늄
Fl Flerovium 플레로븀
Mc Moscovium 모스코븀
Lv Livermorium 리버모륨
Ts Tennessine 테네신
Og Oganesson 오가네손`;

const periodEnds = [2, 10, 18, 36, 54, 86, 118];
export const elements = rows.split('\n').map((row, index) => {
  const [symbol, name, korean] = row.split(' ');
  const number = index + 1;
  const period = periodEnds.findIndex(end => number <= end) + 1;
  const column = number - (periodEnds[period - 2] ?? 0);
  let group = column;
  if (number === 2) group = 18;
  if ((period === 2 || period === 3) && column > 2) group += 10;
  // The inner transition series uses its own artwork profile.
  if (period >= 6 && column > 2) group = column <= 17 ? null : column - 14;
  return {number, symbol, name, korean, period, group, key: name.toLowerCase()};
});

const byName = new Map();
for (const element of elements) {
  byName.set(element.key, element);
  byName.set(element.korean, element);
}
const aliases = {
  aluminum: 'aluminium', cesium: 'caesium', sulphur: 'sulfur',
  나트륨: 'sodium', 칼륨: 'potassium', 티타늄: 'titanium', 크롬: 'chromium',
  망간: 'manganese', 요오드: 'iodine', 불소: 'fluorine', 브롬: 'bromine',
  게르마늄: 'germanium', 크세논: 'xenon'
};
for (const [alias, key] of Object.entries(aliases)) byName.set(alias, byName.get(key));

// Match the name slot of a Gemini model. Words in the rest of a headline, such
// as the "gold" in a benchmark medal, are not evidence of a model name.
const brand = '(?:\\bgemini\\b|제미나이|제미니)';
const version = '(?:v?\\d+(?:\\.\\d+)*)';
const gap = '[\\s\\-–—]*';
const quote = '[“"‘\'「『]?';
const word = '([A-Za-z]+|[가-힣]+)(?![\\p{L}\\p{N}_])';
const firstName = new RegExp(brand + gap + '(?:' + version + gap + ')?(?:모델\\s*)?' + quote + word, 'giu');
const nextName = new RegExp('^[”"’\'」』]?\\s*(?:[,/&·+]\\s*(?:and\\s+)?|\\band\\s+|및\\s+|와\\s+|과\\s+)(?:' + version + gap + ')?' + quote + word, 'iu');

function namedElement(token) {
  const lower = token.toLowerCase();
  return byName.get(lower) ?? byName.get(lower.replace(/(?:으로의|으로|에서|이|가|을|를|은|는|와|과)$/u, ''));
}

export function elementsInModelTitle(title) {
  const found = new Map();
  const headline = String(title ?? '').normalize('NFKC');
  const inverted = headline.match(/^(?:introducing|meet|announcing|unveiling)\s+([^,:]{1,85}),\s+(?:(?:our|the|a|new|latest|next|generation|of)\s+)*gemini\s+models?\b/i);
  const text = inverted ? 'Gemini ' + inverted[1] : headline;
  for (const match of text.matchAll(firstName)) {
    let token = match[1];
    let remaining = text.slice(match.index + match[0].length);
    while (token) {
      const element = namedElement(token);
      if (element) found.set(element.key, element);
      else if (/^(flash|pro|ultra|nano)$/i.test(token)) {
        const following = remaining.match(/^[\s-]+([A-Za-z]+|[가-힣]+)(?![\p{L}\p{N}_])/u);
        if (following && namedElement(following[1])) {
          token = following[1];
          remaining = remaining.slice(following[0].length);
          continue;
        }
      } else break;
      if (/[가-힣][와과]$/u.test(token)) remaining = token.at(-1) + remaining;
      const next = remaining.match(nextName);
      if (!next) break;
      token = next[1];
      remaining = remaining.slice(next[0].length);
    }
  }
  return [...found.values()];
}

export function explicitElement(key) {
  return typeof key === 'string' ? byName.get(key.toLowerCase()) : undefined;
}
