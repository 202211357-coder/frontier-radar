// Run with Node 24, Playwright and Chrome: node --test tests/prism-security.cjs
// All page requests are fulfilled from local fixtures or blocked. No server required.
const {before, after, test} = require('node:test');
const assert = require('node:assert/strict');
const {readdirSync} = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const radar = require('./prism-fixture.json');
const archive = require('../site/prism/archive.json');
const root = path.join(__dirname, '../site/prism');
const assets = new Set(readdirSync(root).filter(name => /\.(js|css|webp|svg)$/.test(name)));
const local = 'http://127.0.0.1:8000/prism/';
const publishedFeed = 'https://202211357-coder.github.io/frontier-radar/data.json';
const hosts = {
  google: ['blog.google','deepmind.google','aistudio.google.com','ai.google.dev'],
  openai: ['openai.com','help.openai.com','platform.openai.com'],
  anthropic: ['www.anthropic.com','anthropic.com','claude.com','platform.claude.com','docs.anthropic.com']
};
let browser, feed;
before(async () => {
  feed = await import('../site/prism/feed.js');
  browser = await chromium.launch({channel:'chrome'});
});
after(async () => browser?.close());

async function session(t, {entry = local, data = radar, stored = archive, redirect = false, mobile = false} = {}) {
  const page = await browser.newPage({
    serviceWorkers:'block', isMobile:mobile, hasTouch:mobile,
    viewport:mobile ? {width:390,height:844} : {width:1440,height:900}
  });
  const jsonURL = entry === local ? new URL('../data.json', entry).href : publishedFeed;
  const unexpected = [], requests = [];
  t.after(async () => {
    await page.context().close();
    assert.deepEqual(unexpected, []);
  });
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => unexpected.push(error.name));
  page.on('request', request => {
    if (request.redirectedFrom()) unexpected.push('followed redirect');
  });
  page.on('console', msg => {
    if (/Content Security Policy/i.test(msg.text())) unexpected.push('CSP violation');
  });
  await page.context().route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const file = url.pathname.slice(new URL(entry).pathname.length);
    if (request.method() === 'GET') {
      if (url.href === jsonURL || url.href === entry + 'archive.json') {
        const headers = await request.allHeaders();
        requests.push({url:url.href, cookie:'cookie' in headers, referrer:'referer' in headers});
        if (url.href === entry + 'archive.json') return route.fulfill({json:stored});
        if (redirect) return route.fulfill({status:302, headers:{location:entry + 'redirected.json'}});
        return route.fulfill({json:data, headers:{'access-control-allow-origin':new URL(entry).origin}});
      }
      if (url.origin + url.pathname === entry) return route.fulfill({path:path.join(root,'index.html')});
      if (url.origin + url.pathname === entry + file && assets.has(file)) return route.fulfill({path:path.join(root,file)});
    }
    unexpected.push([request.method(),request.resourceType(),url.origin]);
    return route.abort();
  });
  return {page, requests, jsonURL};
}

test('2 MiB limit applies with and without a reliable Content-Length', async () => {
  const limit = 2 * 1024 * 1024;
  const exact = '{}'.padEnd(limit);
  assert.deepEqual(await feed.readJSON(new Response(exact)), {});
  await assert.rejects(feed.readJSON(new Response('{}', {headers:{'content-length':limit+1}})), /Invalid JSON/);
  for (const headers of [{}, {'content-length':'20'}]) {
    const body = new ReadableStream({start(controller) {
      controller.enqueue(new TextEncoder().encode(exact));
      controller.enqueue(new Uint8Array([32]));
      controller.close();
    }});
    await assert.rejects(feed.readJSON(new Response(body,{headers})), /size limit/);
  }
});

test('archive schema covers nested metrics, dates, IDs and company names', () => {
  assert.ok(feed.validArchive(archive));
  for (const patch of [{company:'unknown'}, {date:'2026-02-29'}, {id:archive.events[1].id},
    {benchmarks:[null]}, {prisms:[1]}, {improvements:[{}]}, {title:[]}, {model:null}]) {
    const stored = structuredClone(archive);
    Object.assign(stored.events[0], patch);
    assert.equal(feed.validArchive(stored), false);
  }
});

test('one bad feed row does not hide healthy articles or source status', () => {
  const data = structuredClone(radar);
  data.events.push(null, {...data.events[0], id:'invalid-date',date:'2026-02-30'});
  data.watch.push(null, {id:[], ok:true});
  assert.deepEqual(feed.prismFeed(archive,data), feed.prismFeed(archive,radar));
  data.checked = '2026-02-29 12:00 KST';
  assert.throws(() => feed.prismFeed(archive,data), /Invalid Radar/);
});

test('an unreadable batch keeps the last good feed, while an empty list is permitted', async t => {
  const data = structuredClone(radar);
  const {page} = await session(t,{data});
  await page.goto(local);
  const count = await page.locator('#result-count').innerText();
  data.events = [null, {date:'missing'}];
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('[data-feed-note]').filter({hasText:'마지막으로 불러온'}).waitFor();
  assert.equal(await page.locator('#result-count').innerText(),count);
  data.events = [];
  assert.doesNotThrow(() => feed.prismFeed(archive,data));
});

test('an invalid archive is not cached and a corrected copy restores benchmarks', async t => {
  const stored = structuredClone(archive);
  stored.events[0].benchmarks = [null];
  const {page} = await session(t,{stored});
  await page.goto(local + '?view=companies/openai/news/gpt-6-2-astra-sol');
  await page.locator('article h1').waitFor();
  assert.equal(await page.locator('#tracker-button span').innerText(), '아카이브 연결 실패');
  assert.equal(await page.locator('.bench').count(),0);
  stored.events[0] = archive.events[0];
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('.bench').first().waitFor();
  assert.equal(await page.locator('.bench').count(),2);
});

test('oversize feed falls back to the archive and a smaller response recovers', async t => {
  const data = {...radar, padding:'가'.repeat(720000)};
  const {page} = await session(t,{data});
  await page.goto(local);
  await page.locator('.hero-title').waitFor();
  assert.equal(await page.locator('.collection-summary strong').innerText(), '피드 연결 실패');
  delete data.padding;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('[data-checked]').filter({hasText:'KST'}).waitFor();
  assert.notEqual(await page.locator('.collection-summary strong').innerText(), '피드 연결 실패');
});

test('expanded collection status includes failures from the ten newer sources', async t => {
  const data = structuredClone(radar);
  const keys = Object.keys(feed.sourceLabels({'chatgpt-rn':{ok:true}}));
  assert.equal(keys.length,17);
  data.watch = keys.map(id => ({id,ok:id !== 'claude-life'}));
  const {page} = await session(t,{data});
  await page.goto(local);
  await page.locator('.collection-summary').click();
  assert.equal(await page.locator('.status-entry').count(),17);
  assert.match(await page.locator('.status-entry').filter({hasText:'Claude 모델 지원 종료 표'}).innerText(), /재시도/);
  assert.equal(await page.locator('.collection-summary strong').innerText(),'일부 출처 실패');
});

test('official sources require the matching company, HTTPS and the standard port', () => {
  for (const [company, names] of Object.entries(hosts)) {
    for (const name of names) {
      const url = 'https://' + name + '/news/?lang=ko&view=full#release';
      assert.equal(feed.sourceURL(company, url), url);
      for (const other of Object.keys(hosts).filter(key => key !== company)) {
        assert.equal(feed.sourceURL(other, url), '');
      }
      assert.equal(feed.sourceURL(company, 'http://' + name), '');
      assert.equal(feed.sourceURL(company, 'https://' + name + ':8443/'), '');
      assert.equal(feed.sourceURL(company, 'https://reader@' + name), '');
    }
    for (const raw of [null, '', '/news/', 'https://example.org/']) {
      assert.equal(feed.sourceURL(company, raw), '');
    }
  }
});

for (const entry of [local, 'https://prism.test/frontier-radar/prism/']) {
  test('CSP, referrer policy and read-only JSON requests on ' + new URL(entry).hostname, async t => {
    const {page, requests, jsonURL} = await session(t, {entry});
    // A synthetic cookie in a new context makes omission observable even on same-origin requests.
    await page.context().addCookies([{name:'prism_test',value:'1',url:new URL(entry).origin + '/'}]);
    await page.goto(entry);
    await page.locator('.hero-title').waitFor();
    const meta = page.locator('meta[http-equiv="Content-Security-Policy"]');
    assert.ok(await meta.evaluate(node =>
      node.parentElement === document.head &&
      [...document.querySelectorAll('script,link[rel=stylesheet]')].every(resource =>
        node.compareDocumentPosition(resource) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const policy = (await meta.getAttribute('content')).split(';').map(s => s.trim()).filter(Boolean);
    assert.deepEqual(policy.sort(), [
      "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'",
      "connect-src 'self' https://202211357-coder.github.io", "font-src 'self'",
      "object-src 'none'", "base-uri 'none'", "form-action 'none'"
    ].sort());
    assert.equal(await page.locator('meta[name=referrer]').getAttribute('content'), 'no-referrer');
    assert.deepEqual(requests.map(r => r.url).sort(), [entry + 'archive.json',jsonURL].sort());
    assert.ok(requests.every(r => !r.cookie && !r.referrer));
    assert.equal(await page.locator('script:not([src])').count(), 0);
  });
}

test('a redirected JSON response leaves the archive available without following the redirect', async t => {
  const {page} = await session(t, {redirect:true});
  await page.goto(local);
  await page.locator('.hero-title').waitFor();
  assert.equal(await page.locator('.collection-summary strong').innerText(), '피드 연결 실패');
  await page.locator('.hero .primary').press('Enter');
  await page.locator('.bench').first().waitFor();
});

test('each current and historical article has the expected official link or no external link', async t => {
  const {page} = await session(t);
  const {events,historicalArticles} = feed.prismFeed(archive,radar);
  const articles = [...events,...historicalArticles];
  assert.ok(articles.length);
  const rawSources = new Map([
    ...radar.events.map(item => ['radar-' + item.id, radar.sources[item.src]?.url]),
    ...archive.events.map(item => [item.id, item.url])
  ]);
  const ids = new Set(articles.map(item => item.id));
  assert.equal(ids.size, articles.length);
  for (const item of archive.events) assert.ok(ids.has(item.id));
  let linked = 0;
  for (const item of articles) {
    assert.ok(rawSources.has(item.id));
    const source = rawSources.get(item.id);
    assert.equal(item.url, source ? new URL(source).href : '');
    const view = 'companies/' + item.company + '/news/' + encodeURIComponent(item.id);
    await page.goto(local + '?view=' + view);
    assert.equal(await page.locator('article h1').textContent(), item.title);
    const links = await page.locator('article a').evaluateAll(nodes => nodes
      .filter(a => a.origin !== location.origin)
      .map(a => ({href:a.href,target:a.target,rel:[...a.relList].sort()})));
    if (!item.url) {
      assert.deepEqual(links, []);
      assert.equal(await page.locator('article .official-link').count(), 0);
      continue;
    }
    const url = new URL(item.url);
    assert.equal(url.protocol, 'https:');
    assert.ok(hosts[item.company].includes(url.host));
    assert.deepEqual(links, [{href:url.href,target:'_blank',rel:['noopener','noreferrer']}]);
    linked++;
  }
  t.diagnostic(articles.length + ' articles, ' + linked + ' linked, ' + (articles.length-linked) + ' unlinked');
});

test('mobile list, notifications and detail show literal text and persist only read IDs', async t => {
  const data = structuredClone(radar);
  const title = 'Prism <b>표시</b> & "공지"';
  const summary = '내용 <em>확인</em>';
  data.events.unshift({vendor:'openai',id:'text-review',type:'feature',model:'Prism',
    date:data.checked.slice(0,10),title,plain:summary,src:'text-review'});
  data.sources['text-review'] = {url:'https://example.org/news/'};
  const {page} = await session(t, {data,mobile:true});
  await page.goto(local);
  await page.locator('#news-query').fill('Prism');
  const id = 'radar-text-review';
  const text = '[data-event-id="' + id + '"]';
  async function literal(selector, expected) {
    const node = page.locator(selector);
    assert.equal(await node.textContent(), expected);
    assert.equal(await node.locator('*').count(), 0);
  }
  await literal('.feature-row ' + text, title);
  await page.locator('#bell').tap();
  await literal('dialog ' + text, title);
  await page.locator('dialog a').filter({hasText:title}).tap();
  await literal('article h1 ' + text, title);
  await literal('article .lede ' + text, summary);
  assert.equal(await page.locator('article .official-link').count(), 0);
  assert.deepEqual(await page.evaluate(() => Object.entries(localStorage)), [['prism.read.v1.' + id,'1']]);
  assert.equal(await page.evaluate(() => sessionStorage.length), 0);
  assert.equal(new URL(page.url()).search, '?view=companies/openai/news/' + id);
});

test('when browser storage is unavailable, read state lasts only until reload', async t => {
  const {page} = await session(t);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage disabled for test', 'SecurityError'); }
    });
  });
  await page.goto(local);
  await page.locator('.hero-title').waitFor();
  await page.locator('#bell').press('Enter');
  const first = page.locator('dialog .note-link').first();
  const href = await first.getAttribute('href');
  await first.press('Enter');
  await page.locator('article h1').waitFor();
  await page.goBack();
  await page.locator('#bell').press('Enter');
  await page.locator('dialog[open]').waitFor();
  const links = page.locator('dialog .note-link');
  const unread = await links.evaluateAll(nodes => nodes.map(a => a.getAttribute('href')));
  assert.ok(!unread.includes(href));
  await page.reload();
  await page.locator('.hero-title').waitFor();
  await page.locator('#bell').press('Enter');
  assert.equal(await first.getAttribute('href'), href);
});

test('an incomplete feed keeps the archive visible and retry restores live articles', async t => {
  const data = structuredClone(radar);
  delete data.checked;
  const {page} = await session(t, {data});
  await page.goto(local);
  await page.locator('.hero-title').waitFor();
  assert.equal(await page.locator('.collection-summary strong').innerText(), '피드 연결 실패');
  const liveArticle = feed.prismFeed(archive,radar).events.find(item => item.id.startsWith('radar-'));
  const articleURL = local + '?view=companies/' + liveArticle.company + '/news/' + liveArticle.id;
  await page.goto(articleURL);
  await page.locator('main [data-retry]').waitFor();
  data.checked = radar.checked;
  await page.locator('main [data-retry]').press('Enter');
  assert.equal(await page.locator('article h1').textContent(), liveArticle.title);
});
