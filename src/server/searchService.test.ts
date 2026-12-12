import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeBingRedirectUrl,
  extractBingNewsRealUrl,
  isItemRelevantToQuery,
  isResultSetRelevant,
  tryEvaluateMath,
} from './searchService';

test('decodeBingRedirectUrl decodes base64 a1 destination links and strips BOM', () => {
  const b64 = Buffer.from('\uFEFFhttps://www.tesla.com/inventory', 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const wrapped = `https://www.bing.com/ck/a?!&&p=abc&u=a1${b64}&ntb=1`;
  assert.equal(decodeBingRedirectUrl(wrapped), 'https://www.tesla.com/inventory');
  assert.equal(decodeBingRedirectUrl('https://react.dev/learn'), 'https://react.dev/learn');
});

test('extractBingNewsRealUrl extracts direct publisher article URLs', () => {
  const wrapped =
    'http://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&url=https%3a%2f%2fwww.theverge.com%2f2026%2f12%2f10%2flinux-laptop';
  assert.equal(
    extractBingNewsRealUrl(wrapped),
    'https://www.theverge.com/2026/12/10/linux-laptop'
  );
});

test('isResultSetRelevant accepts relevant web results and rejects anti-bot honeypot SERPs', () => {
  const goodResults = [
    {
      id: '1',
      title: 'React – The library for web and native user interfaces',
      url: 'https://react.dev/',
      displayUrl: 'react.dev',
      snippet: 'Official React documentation and interactive tutorials.',
      source: 'react.dev',
    },
    {
      id: '2',
      title: 'Quick Start – React Documentation',
      url: 'https://react.dev/learn',
      displayUrl: 'react.dev/learn',
      snippet: 'Learn React components, hooks, and state.',
      source: 'react.dev',
    },
  ];
  assert.equal(isResultSetRelevant('react documentation', goodResults), true);

  const poisonedResults = [
    {
      id: 'p1',
      title: 'SERIOUS Definition & Meaning - Merriam-Webster',
      url: 'https://www.merriam-webster.com/dictionary/serious',
      displayUrl: 'merriam-webster.com/dictionary/serious',
      snippet: 'The meaning of SERIOUS is thoughtful or subdued in appearance.',
      source: 'merriam-webster.com',
    },
    {
      id: 'p2',
      title: 'SERIOUS | English meaning - Cambridge Dictionary',
      url: 'https://dictionary.cambridge.org/dictionary/english/serious',
      displayUrl: 'dictionary.cambridge.org/dictionary/english/serious',
      snippet: 'Serious definition: severe in effect; bad.',
      source: 'dictionary.cambridge.org',
    },
  ];
  assert.equal(isResultSetRelevant('react documentation', poisonedResults), false);
  assert.equal(isItemRelevantToQuery('netflix', { title: 'Netflix Official Site', url: 'https://netflix.com', snippet: '' }), true);
});

test('tryEvaluateMath evaluates math safely without eval', () => {
  assert.deepEqual(tryEvaluateMath('15 * 4 + 2'), { expression: '15 * 4 + 2', result: '62' });
  assert.equal(tryEvaluateMath('alert(1)'), null);
});
