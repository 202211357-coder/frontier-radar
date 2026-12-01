import {elementsInModelTitle} from './elements.js';

const celestial = /\b(?:sol|helios|terra|gaia|luna|selene|astra|stella|nova|vega|sirius|polaris|orion|mars|venus|jupiter|saturn|mercury|neptune|comet|aurora)\b/;
const literary = Object.fromEntries(Object.entries({
  haiku: ['haiku', 'tanka', 'senryu'],
  sonnet: ['sonnet', 'ode', 'elegy', 'ballad', 'villanelle'],
  opus: ['opus', 'magnum'],
  fable: ['fable', 'parable', 'tale', 'saga'],
  mythos: ['mythos', 'myth', 'legend', 'epic']
}).flatMap(([key, names]) => names.map(name => [name, key])));

export function expandModels(label) {
  const parts = label.replace(/[()]/g, ' ').split(/\s*[/·]\s*/).map(name => name.trim()).filter(Boolean);
  if (parts.length < 2) return parts;
  const first = parts[0];
  const brand = first.match(/^(GPT|Gemini|Claude)\b/i)?.[0];
  if (!brand) return parts;
  const version = first.match(/\d+(?:\.\d+)*/)?.[0];
  return parts.map((name, index) => {
    if (index === 0 || /^(GPT|Gemini|Claude)\b/i.test(name)) return name;
    if (/\d/.test(name) || !version) return brand + ' ' + name;
    if (brand.toLowerCase() === 'claude') return brand + ' ' + name + ' ' + version;
    return brand + (brand.toLowerCase() === 'gpt' ? '-' : ' ') + version + ' ' + name;
  });
}

function modelIdentity(company, name) {
  const normalized = name.toLowerCase()
    .replace(/[-\s]+\d{8}$/, '')
    .replace(/(?<=\d)-(?=\d)/g, '.')
    .replace(/[-\s]+/g, ' ').trim();
  const version = normalized.match(/\b\d+(?:\.\d+)*\b/)?.[0];
  let family;
  if (company === 'google') {
    family = elementsInModelTitle(normalized)[0]?.key;
  } else if (company === 'openai') {
    family = normalized.match(celestial)?.[0];
  } else {
    family = normalized.match(/[a-z]+/g)?.map(word => Object.hasOwn(literary, word) ? literary[word] : null).find(Boolean);
  }
  return {
    name,
    key: company + ':' + normalized,
    familyKey: family ? company + ':' + family : null,
    version: version?.split('.').map(Number)
  };
}

function compareVersion(a, b) {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const delta = (a[i] ?? 0) - (b[i] ?? 0);
    if (delta) return delta;
  }
  return 0;
}

export function currentEvents(events) {
  const latest = new Map();
  const launched = new Set();
  const records = events.map(event => ({
    event,
    models: event.modelNames.map(name => modelIdentity(event.company, name))
  }));
  for (const {event, models} of records) {
    if (event.kind !== 'release') continue;
    for (const model of models) {
      launched.add(model.key);
      if (!model.familyKey || !model.version) continue;
      const newest = latest.get(model.familyKey);
      if (!newest || compareVersion(model.version, newest) > 0) latest.set(model.familyKey, model.version);
    }
  }
  return records.flatMap(({event, models}) => {
    if (event.kind === 'feature') return [event];
    const current = models.filter(model => {
      if (event.kind === 'retire' && !launched.has(model.key)) return false;
      const newest = latest.get(model.familyKey);
      return !newest || !model.version || compareVersion(model.version, newest) >= 0;
    });
    if (!current.length) return [];
    if (current.length === models.length) return [event];
    const modelNames = current.map(model => model.name);
    const title = modelNames.join(' · ') + (event.kind === 'retire' ? ' 퇴역' : '');
    return [{...event, modelNames, title, prisms: undefined}];
  });
}
