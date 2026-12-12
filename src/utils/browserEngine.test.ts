import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchInternalUrl,
  createTab,
  DEFAULT_BOOKMARKS,
  formatBrowserDateTime,
  formatBytes,
  formatHistoryTimestamp,
  formatOmniboxDisplay,
  goBackTab,
  goForwardTab,
  navigateTabHistory,
  parseOmniboxInput,
  parseSearchInternalUrl,
  VORTEX_PRIVATE_START_URL,
  VORTEX_START_URL,
} from './browserEngine';

test('parseOmniboxInput routes plain text to default search engine (Google or DuckDuckGo)', () => {
  const googleRes = parseOmniboxInput('quantum computing', 'google');
  assert.equal(googleRes.kind, 'search');
  assert.equal(googleRes.engine, 'google');
  assert.equal(googleRes.query, 'quantum computing');
  assert.equal(googleRes.url, buildSearchInternalUrl('quantum computing', 'google'));

  const ddgRes = parseOmniboxInput('privacy tools', 'duckduckgo');
  assert.equal(ddgRes.kind, 'search');
  assert.equal(ddgRes.engine, 'duckduckgo');
  assert.equal(ddgRes.query, 'privacy tools');
});

test('parseOmniboxInput supports !g and !ddg bang commands to override engine on the fly', () => {
  const forcedDdg = parseOmniboxInput('!ddg typescript generics', 'google');
  assert.equal(forcedDdg.kind, 'search');
  assert.equal(forcedDdg.engine, 'duckduckgo');
  assert.equal(forcedDdg.query, 'typescript generics');

  const forcedGoogle = parseOmniboxInput('!g react compiler', 'duckduckgo');
  assert.equal(forcedGoogle.kind, 'search');
  assert.equal(forcedGoogle.engine, 'google');
  assert.equal(forcedGoogle.query, 'react compiler');

  const wikiBang = parseOmniboxInput('!w Opera GX', 'google');
  assert.equal(wikiBang.kind, 'web');
  assert.match(wikiBang.url, /^https:\/\/en\.wikipedia\.org\/wiki\/Special:Search\?search=/);
});

test('parseOmniboxInput detects full URLs and bare domains', () => {
  const bare = parseOmniboxInput('example.com/docs', 'google');
  assert.equal(bare.kind, 'web');
  assert.equal(bare.url, 'https://example.com/docs');

  const explicit = parseOmniboxInput('https://news.ycombinator.com', 'duckduckgo');
  assert.equal(explicit.kind, 'web');
  assert.equal(explicit.url, 'https://news.ycombinator.com/');
});

test('parseOmniboxInput handles direct google.com and duckduckgo.com URLs smoothly', () => {
  const bareGoogle = parseOmniboxInput('google.com', 'duckduckgo');
  assert.equal(bareGoogle.kind, 'start');
  assert.equal(bareGoogle.engine, 'google');

  const bareDdg = parseOmniboxInput('https://duckduckgo.com/', 'google');
  assert.equal(bareDdg.kind, 'start');
  assert.equal(bareDdg.engine, 'duckduckgo');

  const googleQuery = parseOmniboxInput('https://www.google.com/search?q=web+standards', 'duckduckgo');
  assert.equal(googleQuery.kind, 'search');
  assert.equal(googleQuery.engine, 'google');
  assert.equal(googleQuery.query, 'web standards');

  const directPortal = parseOmniboxInput('https://www.google.com/search?q=web+standards', 'google', {
    preserveDirectPortal: true,
  });
  assert.equal(directPortal.kind, 'web');
  assert.equal(directPortal.url, 'https://www.google.com/search?q=web+standards');
});

test('tab history stack supports navigate, back, forward, and forward truncation', () => {
  let tab = createTab(VORTEX_START_URL, 'Speed Dial', 't1');
  tab = navigateTabHistory(tab, { url: 'https://example.com/', title: 'Example' });
  tab = navigateTabHistory(tab, { url: 'https://en.wikipedia.org/', title: 'Wikipedia' });

  assert.equal(tab.historyIndex, 2);
  assert.equal(tab.url, 'https://en.wikipedia.org/');

  tab = goBackTab(tab);
  assert.equal(tab.historyIndex, 1);
  assert.equal(tab.url, 'https://example.com/');

  tab = goForwardTab(tab);
  assert.equal(tab.historyIndex, 2);
  assert.equal(tab.url, 'https://en.wikipedia.org/');

  tab = goBackTab(tab);
  tab = navigateTabHistory(tab, { url: 'https://arxiv.org/', title: 'arXiv' });
  assert.equal(tab.history.length, 3);
  assert.equal(tab.historyIndex, 2);
  assert.equal(tab.url, 'https://arxiv.org/');
});

test('parseSearchInternalUrl and formatOmniboxDisplay round-trip search queries', () => {
  const url = buildSearchInternalUrl('opera gx vpn', 'duckduckgo');
  const parsed = parseSearchInternalUrl(url);
  assert.deepEqual(parsed, { query: 'opera gx vpn', engine: 'duckduckgo' });
  assert.equal(formatOmniboxDisplay(url), 'opera gx vpn');
  assert.equal(formatOmniboxDisplay(VORTEX_START_URL), '');
  assert.equal(formatOmniboxDisplay(VORTEX_PRIVATE_START_URL), '');
});

test('formatBytes formats transfer counters cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.0 MB');
});

test('date/time helpers format accurate current dates and bookmarks avoid stale 2025 timestamps', () => {
  const sampleDate = new Date(2026, 11, 10, 15, 30, 0);
  const formatted = formatBrowserDateTime(sampleDate);
  assert.match(formatted.dateLabel, /2026/);
  assert.ok(formatted.timeLabel.length > 0);

  const todayStr = formatHistoryTimestamp(sampleDate.getTime(), sampleDate.getTime());
  assert.match(todayStr, /^Today · /);

  const yesterdayStr = formatHistoryTimestamp(
    new Date(2026, 11, 9, 10, 0, 0).getTime(),
    sampleDate.getTime()
  );
  assert.match(yesterdayStr, /^Yesterday · /);

  const olderStr = formatHistoryTimestamp(
    new Date(2026, 9, 15, 10, 0, 0).getTime(),
    sampleDate.getTime()
  );
  assert.match(olderStr, /2026 · /);

  for (const bm of DEFAULT_BOOKMARKS) {
    assert.ok(bm.createdAt > new Date('2026-01-01T00:00:00Z').getTime());
  }
});
