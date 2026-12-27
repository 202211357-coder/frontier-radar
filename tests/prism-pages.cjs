// Read-only smoke test. Use the JSON responses from this page load, never fixture counts.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const entry = 'https://202211357-coder.github.io/frontier-radar/prism/';

test('published Prism renders the current feed with the expected browser protections', async t => {
  const {prismFeed, validArchive, sourceURL} = await import('../site/prism/feed.js');
  const browser = await chromium.launch({channel:'chrome'});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.name));
  page.on('console', msg => {
    if (/Content Security Policy/i.test(msg.text())) errors.push('CSP');
  });
  const [live, stored, html] = await Promise.all([
    page.waitForResponse(new URL('../data.json',entry).href),
    page.waitForResponse(new URL('archive.json',entry).href),
    page.goto(entry)
  ]);
  for (const response of [html,live,stored]) {
    assert.equal(response.status(),200);
    assert.equal(response.request().method(),'GET');
  }
  for (const response of [live,stored]) {
    const headers = await response.request().allHeaders();
    assert.ok(!headers.cookie && !headers.referer);
  }
  const $ = selector => page.locator(selector);
  assert.ok(html.headers()['strict-transport-security']);
  assert.equal(await $('meta[name=referrer]').getAttribute('content'),'no-referrer');
  const csp = await $('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  const directives = csp.split(';').map(value => value.trim());
  for (const rule of ["default-src 'none'", "script-src 'self'", "base-uri 'none'", "form-action 'none'"]) {
    assert.ok(directives.includes(rule), rule);
  }
  const radar = await live.json(), archive = await stored.json();
  assert.ok(validArchive(archive));
  const {events,status} = prismFeed(archive,radar);
  await $('.hero-title').waitFor();
  assert.equal(Number((await $('#result-count').innerText()).match(/\d+/)?.[0]),events.length);
  await $('.collection-summary').click();
  assert.equal(await $('.status-entry').count(),Object.keys(status).length);
  await page.keyboard.press('Escape');
  const link = $('.hero .primary');
  const view = new URL(await link.getAttribute('href'),entry).searchParams.get('view');
  const item = events.find(e => view === 'companies/' + e.company + '/news/' + e.id);
  assert.ok(item);
  await link.press('Enter');
  assert.equal(await $('article h1').textContent(),item.title);
  const official = $('article .official-link');
  const expected = sourceURL(item.company,item.url);
  assert.equal(await official.count(),expected ? 1 : 0);
  if (expected) {
    assert.equal(await official.getAttribute('href'),expected);
    assert.ok(await official.evaluate(a => a.relList.contains('noopener') && a.relList.contains('noreferrer')));
  }
  assert.deepEqual(errors,[]);
  t.diagnostic(events.length + ' announcements, ' + Object.keys(status).length + ' collection sources');
});
