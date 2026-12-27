// Run against a local server serving site/ with Playwright available to Node.
// PRISM_PREVIEW_URL defaults to http://127.0.0.1:8000/prism/.
const {before, after, test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const snapshot = require('./prism-fixture.json');
const archive = require('../site/prism/archive.json');

const entry = new URL(process.env.PRISM_PREVIEW_URL || 'http://127.0.0.1:8000/prism/');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(entry.hostname));
assert.equal(entry.pathname, '/prism/');
const feedURL = new URL('../data.json', entry).href;
const asOf = new Date(snapshot.checked.replace(' ', 'T').replace(' KST', ':00+09:00'));
let browser;
before(async () => {
  const channel = process.env.PRISM_BROWSER_CHANNEL || 'chrome';
  browser = await chromium.launch({channel});
});
after(async () => { await browser?.close(); });

async function session(t, options = {}) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, ...options});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/Content Security Policy/i.test(message.text())) errors.push(message.text());
  });
  t.after(async () => {
    await page.context().close();
    assert.deepEqual(errors, []);
  });
  await page.clock.setFixedTime(asOf);
  page.setDefaultTimeout(5000);
  return page;
}
async function homePage(page) {
  await page.goto(entry.href);
  await page.locator('.hero-title').waitFor();
}
async function fits(page) {
  const viewport = page.viewportSize();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= viewport.width);
  const source = await page.locator('.hero .official-link').boundingBox();
  assert.ok(source && source.x >= 0 && source.x + source.width <= viewport.width &&
    source.y >= 0 && source.y + source.height <= viewport.height);
}

test('desktop /prism/ loads the local feed and opens the official release', async t => {
  const page = await session(t);
  await homePage(page);
  await fits(page);
  assert.equal(await page.locator('.collection-summary strong').innerText(), '수집 정상');
  assert.equal(await page.locator('.hero-title').innerText(), 'Gemini 4 Neon');
  assert.equal(await page.locator('.company-rail .google .company-latest b').innerText(), 'Gemini 4 Neon');
  assert.equal(await page.locator('.hero .official-link').getAttribute('href'), archive.events.find(e => e.id === 'gemini-4-neon').url);
  assert.ok(await page.locator('.hero-art img').evaluate(img => img.complete && img.naturalWidth > 0));
  assert.equal(await page.locator('.features .model-row, .models .feature-row').count(), 0);
  await page.locator('[data-step="1"]').click();
  assert.equal(await page.locator('.hero-art.paired figure').count(), 2);
  await page.locator('.hero .primary').click();
  assert.equal(new URL(page.url()).searchParams.get('view'), 'companies/openai/news/gpt-6-2-astra-sol');
  assert.equal(await page.locator('.bench').count(), 2);
  await page.goBack();
  await page.locator('.company-card.google').click();
  await page.locator('.model-gallery gemini-element-prism canvas').first().waitFor();
});

test('combined filters, keyboard, back navigation and persisted read state', async t => {
  const page = await session(t);
  await homePage(page);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').textContent(), '본문으로 이동');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'main');
  await page.locator('.collection-summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'dismiss');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.collection-summary').evaluate(el => el === document.activeElement));
  await page.locator('#news-query').fill('6.2 astra');
  await page.keyboard.press('Tab');
  await page.keyboard.press('o');
  assert.equal(await page.locator('#company-filter').inputValue(), 'openai');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown');
  assert.ok(await page.getByRole('radio', {name:'모델 출시'}).isChecked());
  assert.equal(await page.locator('#result-count').innerText(), '검색 결과 1건 · 모델 출시 1건');
  await page.locator('[data-unread]').click();
  await page.locator('.model-row .news-link').press('Enter');
  await page.goBack();
  await page.locator('#feed-results .empty').waitFor();
  assert.equal(await page.locator('#news-query').inputValue(), '6.2 astra');
  await page.locator('[data-reset]').press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'news-query');
  await page.reload();
  await page.locator('#news-query').fill('6.2 astra');
  await page.locator('[data-unread]').click();
  assert.equal(await page.locator('.model-row').count(), 0);
});

test('mobile /prism/ keeps source visible and supports filters and status', async t => {
  const page = await session(t, {isMobile: true, hasTouch: true, viewport: {width: 390, height: 844}});
  await homePage(page);
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({width, height: 740});
    await fits(page);
  }
  await page.locator('#company-filter').selectOption('google');
  await page.locator('.kind-choices label').filter({hasText:'기능 소식'}).tap();
  await page.getByLabel('기능 소식 유형').selectOption('add');
  assert.ok(await page.locator('.feature-row').count());
  assert.equal(await page.locator('.model-row').count(), 0);
  assert.match(await page.locator('#result-count').innerText(), /모델 출시 0건/);
  await page.locator('.collection-summary').tap();
  assert.equal(await page.locator('dialog .status-entry').count(), 7);
  await page.locator('#dismiss').tap();
});

test('cold failure shows the archive, warm failure keeps the feed, retry recovers', async t => {
  const page = await session(t);
  let fail = true;
  await page.route(feedURL, route => fail ? route.fulfill({status: 503, body: ''}) : route.continue());
  await homePage(page);
  assert.equal(await page.locator('.collection-summary strong').innerText(), '피드 연결 실패');
  assert.match(await page.locator('[data-feed-note]').innerText(), /저장된 아카이브/);
  await page.locator('.hero .primary').click();
  assert.equal(await page.locator('.bench').count(), 2);
  await page.goBack();
  await page.locator('.collection-summary').click();
  fail = false;
  await page.locator('dialog [data-retry]').click();
  await page.waitForFunction(() => document.querySelector('.collection-summary strong').textContent === '수집 정상');
  await page.locator('#dismiss').click();
  const count = await page.locator('#result-count').innerText();
  fail = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('[data-feed-note]').filter({hasText:'마지막으로 불러온'}).waitFor();
  assert.equal(await page.locator('#result-count').innerText(), count);
  assert.match(await page.locator('[data-checked]').innerText(), /KST/);
});

test('monthly lists expand in order and the article returns to the selected feature', async t => {
  const page = await session(t);
  await homePage(page);
  const group = page.locator('.result-group.features');
  const firstBatch = await group.locator('li').count();
  await group.locator('[data-more]').click();
  assert.ok(await group.locator('li').count() > firstBatch);
  const months = await group.locator('h4 time').evaluateAll(nodes => nodes.map(node => node.dateTime));
  assert.deepEqual(months, [...new Set(months)].sort().reverse());
  assert.ok(await group.locator('.month-group').evaluateAll(groups => groups.every(block =>
    [...block.querySelectorAll('li time')].every(date => date.dateTime.startsWith(block.querySelector('h4 time').dateTime)))));
  await page.locator('.kind-choices label').filter({hasText:'기능 소식'}).click();
  await page.getByLabel('기능 소식 유형').selectOption('add');
  const item = page.locator('.feature-row a').first();
  const href = await item.getAttribute('href');
  await item.click();
  await page.getByRole('button', {name:'발표 목록으로 돌아가기'}).press('Enter');
  await page.locator('.feature-row').first().waitFor();
  assert.equal(await page.getByLabel('기능 소식 유형').inputValue(), 'add');
  assert.equal(await page.locator(':focus').getAttribute('href'), href);
});

test('partial source failure and a stale collection retain other releases and the archive', async t => {
  const page = await session(t);
  const data = structuredClone(snapshot);
  data.watch[0].ok = false;
  await page.route(feedURL, route => route.fulfill({json: data}));
  await homePage(page);
  assert.match(await page.locator('.collection-summary').innerText(), /일부 출처 실패/);
  await page.locator('.collection-summary').click();
  assert.equal(await page.locator('.status-entry').filter({hasText:'다음 확인 때 재시도'}).count(), 1);
  await page.locator('#dismiss').click();
  await page.locator('#company-filter').selectOption('openai');
  assert.ok(await page.locator('.model-row').count());
  await page.locator('#company-filter').selectOption('anthropic');
  assert.ok(await page.locator('.model-row').count());
  data.watch[0].ok = true;
  await page.clock.setFixedTime(new Date(asOf.getTime() + 16 * 3600000));
  await homePage(page);
  assert.match(await page.locator('.collection-summary').innerText(), /수집 지연/);
  await page.goto(entry.href + '?view=companies/google/news/gemini-3-8-flash');
  await page.locator('.bench').waitFor();
  assert.equal(await page.locator('.article-art figure').count(), 2);
});

test('event rules, text rendering, source validation and historical article IDs', async t => {
  const page = await session(t);
  const data = structuredClone(snapshot);
  const record = {vendor:'openai', model:'GPT-7 Sol', date:'2026-12-04', src:'ui-check'};
  data.sources[record.src] = {url:'https://example.org/announcement'};
  data.events.push(
    {...record, id:'ui-sol', type:'launch', title:'Sol <b>문자</b>', plain:'요약 <em>문자</em>'},
    {...record, id:'ui-end', type:'feature', change:'end', title:'확장 종료'},
    {...record, id:'ui-no-launch', model:'No release', type:'retire', title:'출시 기록 없음'}
  );
  await page.route(feedURL, route => route.fulfill({json:data}));
  await homePage(page);
  assert.equal(await page.locator('.hero-title').innerText(), 'Sol <b>문자</b>');
  assert.equal(await page.locator('.hero p').innerText(), '요약 <em>문자</em>');
  assert.equal(await page.locator('.hero-title b, .hero p em, .hero .official-link').count(), 0);
  await page.locator('#news-query').fill('출시 기록 없음');
  assert.equal(await page.locator('#feed-results li').count(), 0);
  await page.locator('#news-query').fill('GPT-6.2 Astra');
  await page.locator('.kind-choices label').filter({hasText:'모델 출시'}).click();
  assert.equal(await page.locator('.model-row .row-title strong').innerText(), 'GPT-6.2 Astra');
  await page.locator('[data-reset]').click();
  await page.locator('.kind-choices label').filter({hasText:'기능 소식'}).click();
  await page.getByLabel('기능 소식 유형').selectOption('end');
  assert.equal(await page.locator('.feature-type').first().innerText(), '기능 종료');
  assert.match(await page.locator('#result-count').innerText(), /모델 출시 0건/);
  // New versions hide both older siblings on the dashboard. Their original URL survives.
  data.events.push({...record,id:'ui-astra',model:'GPT-7 Astra',type:'launch',title:'New Astra'});
  await page.goto(entry.href + '?view=companies/openai/news/gpt-6-2-astra-sol');
  await page.locator('.bench').first().waitFor();
  assert.equal(await page.locator('.article h1').innerText(), 'GPT-6.2 Astra · Sol');
});

test('archive failure keeps live launches, filters and known article URLs', async t => {
  const page = await session(t);
  let archiveDown = true;
  const archiveURL = new URL('archive.json', entry).href;
  await page.route(archiveURL, route => archiveDown ? route.fulfill({status:503}) : route.continue());
  await page.goto(entry.href + '?view=updates');
  await page.locator('.feed-notice').filter({hasText:'최신 피드만'}).waitFor();
  await page.locator('#company-filter').selectOption('openai');
  await page.locator('#news-query').fill('6.2 astra');
  assert.equal(await page.locator('.model-row').count(), 1);
  await page.locator('.model-row .news-link').click();
  assert.equal(new URL(page.url()).searchParams.get('view'), 'companies/openai/news/gpt-6-2-astra-sol');
  archiveDown = false;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('.bench').first().waitFor();
  assert.equal(await page.locator('.bench').count(), 2);
});

test('during feed outage, a live-only deep link offers retry rather than not found', async t => {
  const page = await session(t);
  let feedDown = true;
  const data = structuredClone(snapshot);
  data.events.push({id:'review-live-only',vendor:'openai',model:'Prism Review Model',
    date:'2026-12-04',type:'launch',title:'Prism Review Model',src:'openai-news'});
  await page.route(feedURL, route => feedDown ? route.fulfill({status:503}) : route.fulfill({json:data}));
  await page.goto(entry.href + '?view=companies/openai/news/radar-review-live-only');
  await page.locator('main .page-title').filter({hasText:'아직 확인할 수 없습니다'}).waitFor();
  feedDown = false;
  await page.locator('main [data-retry]').click();
  await page.locator('article h1').filter({hasText:'Prism Review Model'}).waitFor();
  await page.goto(entry.href + '?view=companies/openai/news/radar-absent');
  await page.locator('main .page-title').filter({hasText:'소식을 찾을 수 없습니다'}).waitFor();
});

test('search and caret survive recovery from an archive-only list', async t => {
  const page = await session(t, {viewport:{width:390,height:844}});
  let feedDown = true;
  await page.route(feedURL, route => feedDown ? route.fulfill({status:503}) : route.continue());
  await page.goto(entry.href + '?view=updates');
  await page.locator('.feed-notice').filter({hasText:'저장된 아카이브'}).waitFor();
  const search = page.locator('#news-query');
  await page.locator('#company-filter').selectOption('google');
  await search.fill('Gemini');
  assert.ok(await page.locator('.model-row').count());
  await search.evaluate(el => el.setSelectionRange(3,3));
  feedDown = false;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('#tracker-button span').filter({hasText:'수집 정상'}).waitFor();
  assert.equal(await search.inputValue(), 'Gemini');
  assert.equal(await page.locator('#company-filter').inputValue(), 'google');
  assert.deepEqual(await search.evaluate(el => [document.activeElement === el,el.selectionStart]), [true,3]);
  assert.equal(await page.locator('.feed-notice').count(), 0);
});

test('when both datasets fail, the page offers retry and recovers', async t => {
  const page = await session(t);
  let fail = true;
  for(const url of [feedURL,new URL('archive.json',entry).href])
    await page.route(url, route => fail ? route.fulfill({status:503}) : route.continue());
  await page.goto(entry.href);
  await page.locator('main [role=alert]').waitFor();
  fail = false;
  await page.locator('main [data-retry]').click();
  await page.locator('.hero-title').waitFor();
  assert.equal(await page.locator('.collection-summary strong').innerText(), '수집 정상');
});
