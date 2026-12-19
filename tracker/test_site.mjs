import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {prismFeed, sourceURL} from '../site/prism/feed.js';

test('Claude changelog links reach Prism only for the allowed HTTPS host', () => {
  const url = 'https://claude.com/changelog/example';
  const item = {id:'a-example', vendor:'anthropic', title:'Example', model:'Example', type:'feature', date:'2026-12-18', src:'example'};
  const radar = {events:[item], sources:{example:{url}}, watch:[], checked:'2026-12-18 10:00 KST'};
  const feed = prismFeed({events:[], radarArchiveIds:[]}, radar);
  assert.equal(feed.events[0].url, url);
  for (const invalid of ['http://claude.com/', 'https://claude.com.example.org/', 'https://user@claude.com/']) {
    assert.equal(sourceURL('anthropic', invalid), '');
  }
  assert.equal(sourceURL('openai', url), '');
});

test('an expired notice cannot put a retired model back in comparison', () => {
  // Run the actual catalog functions without booting the DOM or fetching data.
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const functions = ['expand', 'dexOf', 'cmpModels'].map(name => {
    const start = app.indexOf('function ' + name + '(');
    assert.notEqual(start, -1);
    return app.slice(start, app.indexOf('\n}', start) + 2);
  });
  const D = {events:[{type:'launch', date:'2026-12-01', vendor:'openai', model:'GPT-6.2 Astra / Sol',
                      retiredModels:['GPT-6.2 Sol']}], upcoming:[], flagships:[]};
  const emblem = {familyOf:n => n.split(' ').at(-1), versionOf:() => '6.2', specOf:() => ''};
  const result = runInNewContext(functions.join('\n') + '\ncmpModels().map(x => x.m)', {
    D, VS:['openai'], FMR_EMBLEM:emblem, window:{FMR_EMBLEM:emblem}, vnum:Number, byDate:() => 0
  });
  assert.deepEqual([...result], ['GPT-6.2 Astra']);
});
