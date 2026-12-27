import {currentEvents, expandModels} from './model-versions.js';

const maxBytes = 2 * 1024 * 1024;
export async function readJSON(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new Error('Invalid JSON response');
  }
  // Count decoded bytes too. Content-Length may be absent or describe compressed data.
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error('JSON size limit exceeded');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(await new Blob(chunks).text());
}

const officialHosts = {
  google: new Set(['blog.google', 'deepmind.google', 'aistudio.google.com', 'ai.google.dev']),
  openai: new Set(['openai.com', 'help.openai.com', 'platform.openai.com']),
  anthropic: new Set(['www.anthropic.com', 'anthropic.com', 'claude.com', 'platform.claude.com', 'docs.anthropic.com'])
};

const baseLabels = {
  'gem-changelog': 'Gemini API 변경 기록',
  'google-ai': 'Google AI 뉴스',
  deepmind: 'Google DeepMind 뉴스',
  'openai-rn': 'OpenAI 모델 릴리스 노트',
  'openai-news': 'OpenAI 뉴스',
  'claude-rn': 'Claude Platform 릴리스 노트',
  'anthropic-news': 'Anthropic 뉴스'
};

const additionalLabels = {
  'chatgpt-rn': 'ChatGPT 릴리스 노트',
  'claude-changelog': 'Claude 변경 기록',
  'openai-yt': 'OpenAI YouTube',
  'anthropic-yt': 'Anthropic YouTube',
  'deepmind-yt': 'Google DeepMind YouTube',
  'openai-api': 'OpenAI API 변경 기록',
  'openai-life': 'OpenAI 모델 지원 종료 표',
  'claude-life': 'Claude 모델 지원 종료 표',
  'gemini-life': 'Gemini 모델 지원 종료 표',
  'gemini-rn': 'Gemini 앱 릴리스 노트'
};
const allLabels = {...baseLabels, ...additionalLabels};

// Older snapshots predate the ten additional sources.
export function sourceLabels(status) {
  return Object.keys(status).some(id => Object.hasOwn(additionalLabels, id)) ? allLabels : baseLabels;
}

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
  if (typeof raw !== 'string' || typeof company !== 'string' || !Object.hasOwn(officialHosts, company)) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && officialHosts[company]?.has(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string';
const validId = value => isText(value) && /^[a-z0-9-]{1,100}$/.test(value);
function validDate(value) {
  if (!isText(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
function validArticle(item, company) {
  return isRecord(item) && isText(company) && Object.hasOwn(officialHosts, company)
    && validId(item.id) && validDate(item.date) && isText(item.model) && item.model.length <= 512
    && isText(item.title) && item.title.trim().length > 0
    && (item.change == null || ['add','end'].includes(item.change));
}

// Validate the complete local archive before caching it across feed refreshes.
export function validArchive(data) {
  if (!isRecord(data) || !Array.isArray(data.events) || !Array.isArray(data.radarArchiveIds)
    || !data.radarArchiveIds.every(validId)) return false;
  const ids = new Set();
  for (const e of data.events) {
    if (!validArticle(e, e?.company) || ids.has(e.id) || !['release','feature','retire'].includes(e.kind)
      || !isText(e.summary) || (e.url != null && !isText(e.url))
      || (e.archive != null && typeof e.archive !== 'boolean')
      || (e.prisms != null && !(Array.isArray(e.prisms) && e.prisms.every(isText)))
      || !Array.isArray(e.improvements) || !e.improvements.every(isText)
      || !Array.isArray(e.benchmarks) || !e.benchmarks.every(m => isRecord(m)
        && isText(m.name) && isText(m.value) && isText(m.context)
        && (m.previous == null || isText(m.previous)))) return false;
    ids.add(e.id);
  }
  return true;
}

function parseChecked(value) {
  if (!isText(value)) return null;
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) KST$/.exec(value);
  if (!match || !validDate(match[1]) || match[2] > '23:59') return null;
  const checked = new Date(match[1] + 'T' + match[2] + ':00+09:00');
  return Number.isFinite(checked.getTime()) ? checked.toISOString() : null;
}

export function prismFeed(archive, radar) {
  if (radar && (!Array.isArray(radar.events) || !Array.isArray(radar.watch) || !parseChecked(radar.checked)
    || (radar.sources != null && !isRecord(radar.sources)))) {
    throw new Error('Invalid Radar data');
  }
  const events = new Map(archive.events.map(event => [event.id, {...event, modelNames: expandModels(event.model)}]));
  const archiveIds = new Set(archive.radarArchiveIds);
  let validRows = 0;
  for (const item of radar?.events ?? []) {
    if (!validArticle(item, item?.vendor) || !isText(item.type)) continue;
    validRows++;
    if (!['launch', 'feature', 'retire'].includes(item.type)) continue;
    const originalId = prismArticles.get(item.id);
    if (originalId && events.has(originalId)) continue;
    const source = isText(item.src) ? radar.sources?.[item.src] : null;
    const url = sourceURL(item.vendor, source?.url);
    const id = originalId || 'radar-' + item.id;
    events.set(id, {
      id,
      company: item.vendor,
      title: item.title,
      summary: [item.plain, item.summary].find(value => isText(value) && value) || '',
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
  // A genuinely empty feed is valid. Do not replace a good snapshot with unreadable records.
  if (radar?.events.length && !validRows) throw new Error('Invalid Radar records');
  const checked = parseChecked(radar?.checked);
  const status = Object.fromEntries((radar?.watch ?? [])
    .filter(source => isRecord(source) && isText(source.id)
      && Object.hasOwn(allLabels, source.id) && typeof source.ok === 'boolean')
    .map(source => [source.id, {ok: source.ok}]));
  const merged = [...events.values()];
  const visible = currentEvents(merged).sort((a, b) => b.date.localeCompare(a.date));
  const visibleIds = new Set(visible.map(event => event.id));
  return {
    events: visible,
    // A superseded release can still have a bookmarked article and benchmark table.
    historicalArticles: merged.filter(event => event.kind === 'release' && !visibleIds.has(event.id)),
    status,
    checked
  };
}
