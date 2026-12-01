import {elementsInModelTitle, explicitElement} from './elements.js';

// Each provider keeps its own vocabulary. Only known keys resolve to asset paths.
const families = {
  google: [
    ['flash', 'Flash', '겹쳐 흐르는 별'],
    ['flash-cyber', 'Flash Cyber', '방패에 담긴 별']
  ],
  openai: [
    ['astra', 'Astra', '별처럼 뻗은 매듭'],
    ['sol', 'Sol', '태양을 두른 매듭'],
    ['terra', 'Terra', '지구를 감싼 매듭'],
    ['cyber', 'Cyber', '방패 위의 매듭'],
    ['luna', 'Luna', '초승달을 품은 매듭']
  ],
  anthropic: [
    ['fable', 'Fable', '책에서 피어난 별'],
    ['mythos', 'Mythos', '월계관 속의 별'],
    ['haiku', 'Haiku', '세 겹으로 접은 별'],
    ['sonnet', 'Sonnet', '깃펜으로 펼친 별'],
    ['opus', 'Opus', '여러 겹의 방사별']
  ]
};

const originalGlass = {
  neon: '네온관으로 빚은 별',
  hydrogen: '원자 궤도를 두른 별',
  carbon: '결정면으로 깎은 별'
};

export function modelsFor(event) {
  if (!event || !Object.hasOwn(families, event.company)) return [];
  const modelNames = event.modelNames?.join(' / ') || event.title;
  const title = String(modelNames).toLowerCase().replace(/\bflash[\s-]+cyber\b/g, ' flashcyber ');
  const words = new Set(Array.isArray(event.prisms) ? event.prisms : title.match(/[a-z]+/g));
  if (words.delete('flashcyber')) words.add('flash-cyber');
  const models = families[event.company]
    .filter(([key]) => words.has(key))
    .map(([key, name, shape]) => ({key, name, shape}));
  if (event.company !== 'google') return models;
  const named = Array.isArray(event.prisms)
    ? [...new Set(event.prisms.map(explicitElement).filter(Boolean))]
    : elementsInModelTitle(modelNames);
  const glass = named.map(element => ({
    key: element.key,
    name: element.name,
    shape: originalGlass[element.key] ?? element.korean + ' 원소 프리즘',
    generated: !Object.hasOwn(originalGlass, element.key),
    element
  }));
  return [...glass, ...models];
}

// Prefer the release article to a later rollout when opening a model from the gallery.
export function galleryEntries(events) {
  const entries = new Map();
  for (const event of events) {
    for (const model of modelsFor(event)) {
      const previous = entries.get(model.key);
      if (!previous || (previous.event.kind !== 'release' && event.kind === 'release')) {
        entries.set(model.key, {model, event});
      }
    }
  }
  return [...entries.values()];
}

export function featuredReleases(events) {
  const groups = Object.keys(families).map(company =>
    events.filter(event => event.company === company && event.kind === 'release').slice(0, 2)
  );
  const byDate = (a, b) => b.date.localeCompare(a.date);
  return [0, 1].flatMap(round => groups.map(group => group[round]).filter(Boolean).sort(byDate));
}
