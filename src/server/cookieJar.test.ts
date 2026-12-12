import test from 'node:test';
import assert from 'node:assert/strict';
import { ScopedCookieJar, isValidSessionId, parseSetCookieHeader } from './cookieJar';

test('ScopedCookieJar isolates cookies by session, domain, path, and Secure flag', () => {
  const jar = new ScopedCookieJar();
  const siteA = new URL('https://app.example.com/dashboard/home');
  const siteB = new URL('https://other.org/');
  const httpSiteA = new URL('http://app.example.com/dashboard/home');

  jar.storeFromHeaders(
    'session_normal_1234',
    [
      'sid=abc123; Path=/; Secure; HttpOnly',
      'prefs=dark; Domain=example.com; Path=/dashboard',
    ],
    siteA
  );

  // Sent on matching HTTPS domain/path in same session
  assert.equal(
    jar.getCookieHeader('session_normal_1234', siteA),
    'sid=abc123; prefs=dark'
  );

  // Never sent to another domain
  assert.equal(jar.getCookieHeader('session_normal_1234', siteB), '');

  // Never leaked to a different session (e.g., Private Window)
  assert.equal(jar.getCookieHeader('session_private_9999', siteA), '');

  // Secure cookies withheld over plain HTTP
  assert.equal(jar.getCookieHeader('session_normal_1234', httpSiteA), 'prefs=dark');

  // Clearing session wipes cookies completely
  jar.clearSession('session_normal_1234');
  assert.equal(jar.getCookieHeader('session_normal_1234', siteA), '');
});

test('parseSetCookieHeader rejects cross-domain cookie planting and respects Max-Age=0 deletion', () => {
  const reqUrl = new URL('https://news.example.com/');
  const planted = parseSetCookieHeader('evil=1; Domain=google.com; Path=/', reqUrl);
  assert.equal(planted, null);

  const jar = new ScopedCookieJar();
  jar.storeFromHeaders('session_valid_001', ['token=hello; Path=/'], reqUrl);
  assert.equal(jar.getCookieHeader('session_valid_001', reqUrl), 'token=hello');

  jar.storeFromHeaders('session_valid_001', ['token=; Max-Age=0; Path=/'], reqUrl);
  assert.equal(jar.getCookieHeader('session_valid_001', reqUrl), '');
});

test('isValidSessionId validates safe opaque session identifiers', () => {
  assert.equal(isValidSessionId('vortex_sess_123456'), true);
  assert.equal(isValidSessionId('../bad'), false);
  assert.equal(isValidSessionId('short'), false);
});
