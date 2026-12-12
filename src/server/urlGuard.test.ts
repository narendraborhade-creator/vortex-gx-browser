import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBlockedOrChallengePage,
  extractReadableArticle,
  isPrivateIp,
  safeJsonForScript,
  stripTrackersAndRewriteHtml,
  validateExternalUrl,
} from './urlGuard';
import { tryEvaluateMath } from './searchService';

test('validateExternalUrl allows public http/https URLs and blocks SSRF targets', () => {
  assert.equal(validateExternalUrl('https://example.com/path').href, 'https://example.com/path');
  assert.throws(() => validateExternalUrl('javascript:alert(1)'), /Only http and https/);
  assert.throws(() => validateExternalUrl('file:///etc/passwd'), /Only http and https/);
  assert.throws(() => validateExternalUrl('http://localhost:3000/api'), /internal or local/);
  assert.throws(() => validateExternalUrl('http://127.0.0.1/admin'), /private or reserved/);
  assert.throws(() => validateExternalUrl('http://169.254.169.254/latest/meta-data'), /private or reserved/);
  assert.throws(() => validateExternalUrl('http://10.0.0.1/internal'), /private or reserved/);
  assert.throws(() => validateExternalUrl('http://user:pass@example.com'), /credentials/);
});

test('isPrivateIp blocks IPv4 and IPv6 private/loopback/metadata ranges', () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('10.20.30.40'), true);
  assert.equal(isPrivateIp('172.16.5.1'), true);
  assert.equal(isPrivateIp('192.168.1.10'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true);
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIp('fe80::1'), true);
  assert.equal(isPrivateIp('93.184.216.34'), false);
  assert.equal(isPrivateIp('1.1.1.1'), false);
});

test('stripTrackersAndRewriteHtml strips known ad/tracker scripts and injects base + bridge', () => {
  const sampleHtml = `<!doctype html>
  <html>
    <head>
      <title>Demo Article</title>
      <meta http-equiv="X-Frame-Options" content="DENY" />
      <script src="https://www.googletagmanager.com/gtag/js?id=G-123"></script>
      <script src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>
      <script src="https://example.com/app.js" integrity="sha384-abc" nonce="xyz" crossorigin="anonymous"></script>
    </head>
    <body>
      <h1>Hello</h1>
      <img data-src="https://example.com/hero.jpg" alt="Hero" />
      <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-lazy-src="/images/card.png" alt="Card" />
    </body>
  </html>`;

  const blocked = stripTrackersAndRewriteHtml(sampleHtml, 'https://example.com/article', {
    blockTrackers: true,
  });
  assert.equal(blocked.blockedTrackers, 2);
  assert.equal(blocked.title, 'Demo Article');
  assert.doesNotMatch(blocked.html, /googletagmanager\.com/);
  assert.doesNotMatch(blocked.html, /doubleclick\.net/);
  assert.match(blocked.html, /example\.com\/app\.js/);
  assert.doesNotMatch(blocked.html, /integrity=/i);
  assert.doesNotMatch(blocked.html, /nonce=/i);
  assert.match(blocked.html, /src="https:\/\/example\.com\/hero\.jpg"/);
  assert.match(blocked.html, /src="\/images\/card\.png"/);
  assert.match(blocked.html, /window\.gtag = window\.gtag/);
  assert.match(blocked.html, /<base href="https:\/\/example\.com\/article"/);
  assert.doesNotMatch(blocked.html, /X-Frame-Options/i);

  const unblocked = stripTrackersAndRewriteHtml(sampleHtml, 'https://example.com/article', {
    blockTrackers: false,
  });
  assert.equal(unblocked.blockedTrackers, 0);
});

test('stripTrackersAndRewriteHtml rewrites external targets to stay inside Vortex GX and injects popup/POST bridge', () => {
  const html = `<!doctype html>
  <html>
    <head><title>Links</title></head>
    <body>
      <a href="https://news.ycombinator.com" target="_blank">HN</a>
      <a href="/top" target="_top">Top</a>
      <a href="/custom" target="popupWin">Popup</a>
      <form action="/submit" method="POST" target="_blank"><input name="q" value="test" /></form>
      <area shape="rect" coords="0,0,10,10" href="/map" target="_blank" />
    </body>
  </html>`;

  const rewritten = stripTrackersAndRewriteHtml(html, 'https://example.com/page', {
    blockTrackers: true,
  });

  // External target attributes are rewritten to _self + data-vortex-newtab
  assert.match(rewritten.html, /href="https:\/\/news\.ycombinator\.com" target="_self" data-vortex-newtab="1"/);
  assert.match(rewritten.html, /href="\/top" target="_self"/);
  assert.match(rewritten.html, /href="\/custom" target="_self" data-vortex-newtab="1"/);
  assert.match(rewritten.html, /method="POST" target="_self" data-vortex-newtab="1"/);
  assert.match(rewritten.html, /href="\/map" target="_self" data-vortex-newtab="1"/);
  assert.doesNotMatch(rewritten.html, /<a\b[^>]*target="_blank"/i);
  assert.doesNotMatch(rewritten.html, /<form\b[^>]*target="_blank"/i);

  // Injected native bridge handles window.open, synthetic click, auxclick, and POST forms
  assert.match(rewritten.html, /window\.open = function/);
  assert.match(rewritten.html, /HTMLAnchorElement\.prototype\.click/);
  assert.match(rewritten.html, /'auxclick'/);
  assert.match(rewritten.html, /'vortex:submit-post'/);
});

test('stripTrackersAndRewriteHtml routes ES modules and fetch/XHR via asset proxy and preserves safe media embeds', () => {
  const html = `<!doctype html>
  <html>
    <head>
      <title>Modern SPA</title>
      <script type="module" src="/assets/app.js"></script>
    </head>
    <body>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
      <iframe src="https://securepubads.g.doubleclick.net/ad"></iframe>
    </body>
  </html>`;

  const rewritten = stripTrackersAndRewriteHtml(html, 'https://react.dev/learn', {
    blockTrackers: true,
    proxyOrigin: 'http://localhost:3000',
    sessionId: 'vx_norm_12345678',
  });

  // ES module script is preserved and proxied through /api/proxy/asset instead of stripped
  assert.match(
    rewritten.html,
    /http:\/\/localhost:3000\/api\/proxy\/asset\?url=https%3A%2F%2Freact\.dev%2Fassets%2Fapp\.js&amp;sessionId=vx_norm_12345678/
  );
  // Safe YouTube embed preserved, ad iframe blocked
  assert.match(rewritten.html, /youtube\.com\/embed\/dQw4w9WgXcQ/);
  assert.doesNotMatch(rewritten.html, /doubleclick\.net/);
  assert.equal(rewritten.blockedTrackers, 1);
  // Live fetch/XHR proxy bridge active
  assert.match(rewritten.html, /toAssetProxyUrl/);
  assert.match(rewritten.html, /XMLHttpRequest\.prototype\.open/);
});

test('safeJsonForScript prevents script breakout sequences', () => {
  const escaped = safeJsonForScript('https://example.com/</script><script>alert(1)&');
  assert.doesNotMatch(escaped, /<\/script>/i);
  assert.match(escaped, /\\u003c\/script\\u003e/);
  assert.match(escaped, /\\u0026/);
});

test('detectBlockedOrChallengePage identifies anti-bot walls while passing normal HTML', () => {
  const cfPage = '<html><head><title>Just a moment...</title></head><body>Enable JavaScript and cookies to continue</body></html>';
  const cfCheck = detectBlockedOrChallengePage(403, cfPage);
  assert.equal(cfCheck.blocked, true);
  assert.match(cfCheck.reason, /anti-bot/i);

  const deniedCheck = detectBlockedOrChallengePage(403, '<html><body><h1>Access Denied</h1></body></html>');
  assert.equal(deniedCheck.blocked, true);

  const redditBlock = `<html><head><style>${'a{color:red}'.repeat(2500)}</style></head><body><h1>Whoa there, pardner!</h1><p>You've been blocked by network security.</p></body></html>`;
  const redditCheck = detectBlockedOrChallengePage(403, redditBlock);
  assert.equal(redditCheck.blocked, true);

  const normalPage = '<html><head><title>Wikipedia</title></head><body><main>Welcome to Wikipedia</main></body></html>';
  assert.equal(detectBlockedOrChallengePage(200, normalPage).blocked, false);
});

test('stripTrackersAndRewriteHtml injects domain-verified password autofill listener', () => {
  const html = '<html><head><title>Login</title></head><body><form><input type="email"/><input type="password"/></form></body></html>';
  const rewritten = stripTrackersAndRewriteHtml(html, 'https://github.com/login', {
    blockTrackers: true,
  });
  assert.match(rewritten.html, /vortex:autofill/);
  assert.match(rewritten.html, /vortex:autofill-result/);
});

test('extractReadableArticle extracts plain-text article blocks cleanly', () => {
  const html = `<html><head><title>Web Security Guide</title></head><body>
    <nav><a href="/">Home</a></nav>
    <article>
      <h1>Web Security Guide</h1>
      <p>Modern browsers isolate tabs and block invasive tracking scripts by default to keep users safe online.</p>
      <script>alert('xss')</script>
    </article>
  </body></html>`;
  const article = extractReadableArticle(html, 'https://example.com/guide');
  assert.equal(article.title, 'Web Security Guide');
  assert.equal(article.siteName, 'example.com');
  assert.equal(article.blocks.length, 2);
  assert.equal(article.blocks[0].type, 'h1');
  assert.match(article.blocks[1].text, /Modern browsers isolate tabs/);
});

test('tryEvaluateMath safely evaluates arithmetic expressions without eval', () => {
  assert.deepEqual(tryEvaluateMath('24 * 365'), { expression: '24 * 365', result: '8,760' });
  assert.deepEqual(tryEvaluateMath('(100 + 50) / 3'), { expression: '(100 + 50) / 3', result: '50' });
  assert.deepEqual(tryEvaluateMath('2 ^ 10'), { expression: '2 ^ 10', result: '1,024' });
  assert.equal(tryEvaluateMath('process.exit(1)'), null);
  assert.equal(tryEvaluateMath('hello world'), null);
});
