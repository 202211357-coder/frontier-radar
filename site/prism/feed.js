import {currentEvents, expandModels} from './model-versions.js';

const officialHosts = {
  google: new Set(['blog.google', 'deepmind.google', 'aistudio.google.com', 'ai.google.dev']),
  openai: new Set(['openai.com', 'help.openai.com', 'platform.openai.com']),
  anthropic: new Set(['www.anthropic.com', 'anthropic.com', 'claude.com', 'platform.claude.com', 'docs.anthropic.com'])
};

export const sourceLabels = {
  'gem-changelog': 'Gemini API 변경 기록',
  'google-ai': 'Google AI 뉴스',
  deepmind: 'Google DeepMind 뉴스',
  'openai-rn': 'OpenAI 모델 릴리스 노트',
  'openai-news': 'OpenAI 뉴스',
  'claude-rn': 'Claude Platform 릴리스 노트',
  'anthropic-news': 'Anthropic 뉴스'
};

// These historical Radar records already have a detailed Prism article.
const prismArticles = new Map([
  ['g-neon', 'gemini-4-neon'],
  ['g-hydrogen', 'gemini-4-hydrogen'],
  ['g-carbon', 'gemini-4-carbon-rollout'],
  ['o-62chat', 'chatgpt-6-2-chat'],
  ['o-62', 'gpt-6-2-astra-sol'],
  ['o-cyber', 'gpt-6-cyber'],
  ['o-terra61', 'gpt-6-1-terra'],
  ['o-6sol', 'gpt-6-sol-luna'],
  ['a-fable52', 'claude-fable-mythos-5-2'],
  ['a-haiku55', 'claude-haiku-5-5'],
  ['a-sonnet55', 'claude-sonnet-5-5'],
  ['a-opus55', 'claude-opus-5-5']
]);

export function sourceURL(company, raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && officialHosts[company]?.has(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

function parseChecked(value) {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) KST$/.exec(value);
  if (!match) return null;
  const checked = new Date(match[1] + 'T' + match[2] + ':00+09:00');
  return Number.isFinite(checked.getTime()) ? checked.toISOString() : null;
}

export function prismFeed(archive, radar) {
  if (radar && (!Array.isArray(radar.events) || !Array.isArray(radar.watch) || !parseChecked(radar.checked))) {
    throw new Error('Invalid Radar data');
  }
  const events = new Map(archive.events.map(event => [event.id, {...event, modelNames: expandModels(event.model)}]));
  const archiveIds = new Set(archive.radarArchiveIds);
  for (const item of radar?.events ?? []) {
    if (!item || !Object.hasOwn(officialHosts, item.vendor) || typeof item.id !== 'string'
      || !/^[a-z0-9-]{1,100}$/.test(item.id) || typeof item.model !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || typeof item.title !== 'string'
      || !['launch', 'feature', 'retire'].includes(item.type)) continue;
    const originalId = prismArticles.get(item.id);
    if (originalId && events.has(originalId)) continue;
    const url = sourceURL(item.vendor, radar.sources?.[item.src]?.url);
    const id = 'radar-' + item.id;
    events.set(id, {
      id,
      company: item.vendor,
      title: item.title,
      summary: item.plain || item.summary || '',
      date: item.date,
      kind: item.type === 'launch' ? 'release' : item.type,
      modelNames: expandModels(item.model),
      change: item.change === 'end' ? 'end' : 'add',
      url,
      archive: archiveIds.has(item.id),
      improvements: [],
      benchmarks: []
    });
  }
  const checked = parseChecked(radar?.checked);
  const status = Object.fromEntries((radar?.watch ?? [])
    .filter(source => Object.hasOwn(sourceLabels, source.id) && typeof source.ok === 'boolean')
    .map(source => [source.id, {ok: source.ok}]));
  return {
    events: currentEvents([...events.values()]).sort((a, b) => b.date.localeCompare(a.date)),
    status,
    checked
  };
}
