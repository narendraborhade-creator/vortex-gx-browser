import dns from 'node:dns/promises';
import net from 'node:net';

export const TRACKER_HOST_PATTERNS: RegExp[] = [
  /doubleclick\.net/i,
  /googlesyndication\.com/i,
  /google-analytics\.com/i,
  /googletagmanager\.com/i,
  /adservice\.google\./i,
  /connect\.facebook\.net/i,
  /facebook\.com\/tr/i,
  /static\.hotjar\.com/i,
  /cdn\.taboola\.com/i,
  /widgets\.outbrain\.com/i,
  /scorecardresearch\.com/i,
  /quantserve\.com/i,
  /amazon-adsystem\.com/i,
  /criteo\.com/i,
  /cdn\.mxpnl\.com/i,
  /cdn\.segment\.com/i,
  /clarity\.ms/i,
  /adnxs\.com/i,
  /rubiconproject\.com/i,
  /pubmatic\.com/i,
];

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

export function isPrivateIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
    if (a >= 224) return true; // multicast & reserved
    return false;
  }
  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      const mappedV4 = normalized.slice('::ffff:'.length);
      return isPrivateIp(mappedV4);
    }
    const firstHextet = parseInt(normalized.split(':')[0] || '0', 16);
    if (!Number.isNaN(firstHextet)) {
      if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
      if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
      if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    }
    return false;
  }
  return true;
}

export function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new Error('URL hostname is required');
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Access to internal or local addresses is blocked');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Access to private or reserved IP ranges is blocked');
    }
  }

  return parsed;
}

export async function assertPublicDns(hostname: string): Promise<void> {
  const cleanHost = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost)) {
    if (isPrivateIp(cleanHost)) {
      throw new Error('Access to private or reserved IP ranges is blocked');
    }
    return;
  }
  const records = await dns.lookup(cleanHost, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve hostname');
  }
  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Hostname resolved to a private or reserved IP address');
    }
  }
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

export interface RewriteResult {
  html: string;
  blockedTrackers: number;
  title: string;
}

export interface BlockedPageCheck {
  blocked: boolean;
  reason: string;
}

export function detectBlockedOrChallengePage(status: number, html: string): BlockedPageCheck {
  const sample = html.slice(0, 64000);
  const hasCloudflareChallenge =
    /<title[^>]*>\s*(Just a moment\.\.\.|Attention Required!|Checking your browser)/i.test(sample) ||
    /cdn-cgi\/challenge-platform|cf-browser-verification|_cf_chl_opt|Enable JavaScript and cookies to continue/i.test(
      sample
    );

  if (hasCloudflareChallenge && (status === 403 || status === 429 || status === 503 || status === 200)) {
    return {
      blocked: true,
      reason: 'This website uses an anti-bot security challenge that requires a direct browser session.',
    };
  }

  if (status === 401 || status === 403 || status === 429 || status === 503) {
    const visibleText = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const looksLikeErrorWall =
      /Access Denied|Request blocked|blocked by network security|Whoa there, pardner|Bot Protection|Please verify (?:that )?you are a human|Please enable JS and disable any ad blocker|PerimeterX|datadome|captcha/i.test(
        sample
      ) ||
      sample.length < 4000 ||
      visibleText.length < 350;
    if (looksLikeErrorWall) {
      return {
        blocked: true,
        reason: `The destination server returned HTTP ${status} and restricted proxied access.`,
      };
    }
  }

  return { blocked: false, reason: '' };
}

export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const SAFE_EMBED_HOSTS = [
  /(?:^|\.)youtube\.com$/i,
  /(?:^|\.)youtube-nocookie\.com$/i,
  /(?:^|\.)youtu\.be$/i,
  /(?:^|\.)vimeo\.com$/i,
  /(?:^|\.)player\.vimeo\.com$/i,
  /(?:^|\.)codepen\.io$/i,
  /(?:^|\.)codesandbox\.io$/i,
  /(?:^|\.)openstreetmap\.org$/i,
  /(?:^|\.)open\.spotify\.com$/i,
  /(?:^|\.)w\.soundcloud\.com$/i,
];

function isSafeMediaEmbed(rawSrc: string, baseUrl: string): boolean {
  try {
    const resolved = new URL(rawSrc, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return false;
    return SAFE_EMBED_HOSTS.some((pattern) => pattern.test(resolved.hostname));
  } catch {
    return false;
  }
}

export function rewriteCssRelativeUrls(css: string, cssBaseUrl: string): string {
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (match, quote: string, rawPath: string) => {
    const trimmed = rawPath.trim();
    if (!trimmed || /^(?:data:|blob:|https?:|#|\/\/)/i.test(trimmed)) {
      return match;
    }
    try {
      const resolved = new URL(trimmed, cssBaseUrl).href;
      return `url(${quote}${resolved}${quote})`;
    } catch {
      return match;
    }
  });
}

export function stripTrackersAndRewriteHtml(
  rawHtml: string,
  baseUrl: string,
  options: { blockTrackers: boolean; proxyOrigin?: string; sessionId?: string }
): RewriteResult {
  let html = rawHtml;
  let blockedTrackers = 0;
  const assetProxyBase = options.proxyOrigin ? `${options.proxyOrigin}/api/proxy/asset` : '';
  const safeSessionParam =
    options.sessionId && /^[a-zA-Z0-9_-]{8,64}$/.test(options.sessionId)
      ? `&sessionId=${encodeURIComponent(options.sessionId)}`
      : '';

  // Extract page title
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim())
    : new URL(baseUrl).hostname;

  // Remove frame-blocking meta tags, meta-refresh redirects (handled via JS), and CORS-triggering preload hints
  html = html.replace(
    /<meta[^>]+http-equiv=["']?(Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi,
    ''
  );
  let metaRefreshTarget: string | null = null;
  html = html.replace(
    /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"';\s]+)[^"']*["'][^>]*>/gi,
    (_m, targetUrl: string) => {
      try {
        metaRefreshTarget = new URL(targetUrl.replace(/^['"]|['"]$/g, ''), baseUrl).href;
      } catch {
        // ignore invalid refresh target
      }
      return '';
    }
  );
  html = html.replace(
    /<link\b[^>]*\brel=["']?(?:modulepreload|preload)["']?[^>]*>/gi,
    ''
  );

  // Strip crossorigin, integrity, and nonce attributes on link/img/script tags so assets load cleanly
  html = html.replace(
    /<(?:link|img|script)\b[^>]*>/gi,
    (tag) =>
      tag.replace(/\s+(?:crossorigin|integrity|nonce)(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')
  );

  // Rewrite target="_blank" / "_top" / "_parent" on links & forms so NOTHING escapes to an external browser.
  // Preserve new-tab intent via data-vortex-newtab="1" so Vortex GX opens a new internal browser tab!
  html = html.replace(
    /<(a|area|form)\b[^>]*>/gi,
    (tag) =>
      tag.replace(
        /\btarget\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
        (_m, d1: string | undefined, d2: string | undefined, d3: string | undefined) => {
          const val = (d1 ?? d2 ?? d3 ?? '').trim().toLowerCase();
          if (val === '_blank' || (val && val !== '_self' && val !== '_parent' && val !== '_top')) {
            return 'target="_self" data-vortex-newtab="1"';
          }
          return 'target="_self"';
        }
      )
  );

  // Hydrate lazy-loaded images (data-src / data-lazy-src) that rely on scroll observers
  html = html.replace(
    /<img\b([^>]*?)\bdata-(?:lazy-)?src=["'](https?:\/\/[^"']+|\/\/[^"']+|\/[^"']+)["']([^>]*)>/gi,
    (match, before: string, dataSrc: string, after: string) => {
      const attrs = `${before} ${after}`;
      const hasRealSrc = /\bsrc=["'](?!data:|about:|javascript:)[^"']+["']/i.test(attrs);
      if (hasRealSrc) return match;
      const cleanedBefore = before.replace(/\bsrc=["'][^"']*["']/i, '');
      const cleanedAfter = after.replace(/\bsrc=["'][^"']*["']/i, '');
      return `<img${cleanedBefore} src="${escapeHtmlAttr(dataSrc)}"${cleanedAfter}>`;
    }
  );

  // Strip known tracker scripts when Ad/Tracker Shield is enabled
  if (options.blockTrackers) {
    html = html.replace(
      /<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>[\s\S]*?<\/script>/gi,
      (match, src: string) => {
        if (TRACKER_HOST_PATTERNS.some((pattern) => pattern.test(src))) {
          blockedTrackers += 1;
          return '<!-- blocked tracker -->';
        }
        return match;
      }
    );
  }

  // Allow safe media/interactive embeds (YouTube, Vimeo, CodePen, OpenStreetMap, Spotify) while blocking ad frames
  html = html.replace(
    /<iframe\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>[\s\S]*?<\/iframe>/gi,
    (match, _before: string, src: string) => {
      if (options.blockTrackers && TRACKER_HOST_PATTERNS.some((pattern) => pattern.test(src))) {
        blockedTrackers += 1;
        return '<!-- blocked ad frame -->';
      }
      if (isSafeMediaEmbed(src, baseUrl)) {
        return match;
      }
      return '<!-- nested frame filtered -->';
    }
  );

  // Route external ES module scripts through our CORS-enabled asset proxy so modern web apps execute cleanly!
  if (assetProxyBase) {
    html = html.replace(
      /<script\b([^>]*\btype=["']module["'][^>]*)\bsrc=["']([^"']+)["']([^>]*)>/gi,
      (match, before: string, src: string, after: string) => {
        try {
          const resolved = new URL(src, baseUrl).href;
          if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
            const proxied = `${assetProxyBase}?url=${encodeURIComponent(resolved)}${safeSessionParam}`;
            return `<script${before} src="${escapeHtmlAttr(proxied)}"${after}>`;
          }
        } catch {
          // keep original if invalid
        }
        return match;
      }
    );
    html = html.replace(
      /<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*\btype=["']module["'][^>]*)>/gi,
      (match, before: string, src: string, after: string) => {
        if (src.startsWith(assetProxyBase)) return match;
        try {
          const resolved = new URL(src, baseUrl).href;
          if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
            const proxied = `${assetProxyBase}?url=${encodeURIComponent(resolved)}${safeSessionParam}`;
            return `<script${before} src="${escapeHtmlAttr(proxied)}"${after}>`;
          }
        } catch {
          // keep original if invalid
        }
        return match;
      }
    );
  }

  // Remove existing <base> tags so ours takes precedence
  html = html.replace(/<base\b[^>]*>/gi, '');

  const safeBase = escapeHtmlAttr(baseUrl);
  const bridgeScript = `
<base href="${safeBase}" target="_self" />
<script>
(function() {
  var BASE = ${safeJsonForScript(baseUrl)};
  var ASSET_PROXY = ${safeJsonForScript(assetProxyBase)};
  var SESSION_PARAM = ${safeJsonForScript(safeSessionParam)};
  var REFRESH_TARGET = ${safeJsonForScript(metaRefreshTarget)};

  function postToVortex(payload) {
    try { window.parent.postMessage(payload, '*'); } catch (_) {}
  }

  function resolveHttpUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    var trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#') || /^javascript:|^mailto:|^tel:|^data:|^blob:/i.test(trimmed)) {
      return null;
    }
    try {
      var u = new URL(trimmed, BASE);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return u.href;
    } catch (_) {
      return null;
    }
  }

  function toAssetProxyUrl(rawUrl) {
    if (!ASSET_PROXY) return rawUrl;
    if (typeof rawUrl === 'string' && rawUrl.indexOf(ASSET_PROXY) === 0) return rawUrl;
    var resolved = resolveHttpUrl(rawUrl);
    if (!resolved) return rawUrl;
    return ASSET_PROXY + '?url=' + encodeURIComponent(resolved) + SESSION_PARAM;
  }

  if (REFRESH_TARGET) {
    postToVortex({ type: 'vortex:navigate', url: REFRESH_TARGET });
  }

  // Intercept window.open so JS popups and new-window links open natively as Vortex GX tabs
  window.open = function(url, target) {
    var resolved = resolveHttpUrl(url);
    if (resolved) {
      var sameTab = typeof target === 'string' && target.toLowerCase() === '_self';
      postToVortex({ type: sameTab ? 'vortex:navigate' : 'vortex:newtab', url: resolved });
    }
    return null;
  };

  // Intercept programmatic anchor.click() calls so dynamic SPA/JS links stay inside Vortex GX
  try {
    var origAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      var href = this.getAttribute && this.getAttribute('href');
      var resolved = resolveHttpUrl(href);
      if (resolved) {
        var newTab =
          this.getAttribute('data-vortex-newtab') === '1' ||
          (this.getAttribute('target') || '').toLowerCase() === '_blank';
        postToVortex({ type: newTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved });
        return;
      }
      return origAnchorClick.apply(this, arguments);
    };
  } catch (_) {}

  // Safe stubs for blocked analytics globals so page scripts don't throw when Tracker Shield is ON
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function() {};
  window.ga = window.ga || function() {};
  window.fbq = window.fbq || function() {};
  window.hj = window.hj || function() {};

  // Seamless in-memory storage & cookie compatibility layer so web apps never throw SecurityError
  try { void document.cookie; } catch (e) {
    var memCookie = '';
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function() { return memCookie; },
        set: function(v) { memCookie = String(v || ''); }
      });
    } catch (_) {}
  }

  function makeMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[k]; },
      clear: function() { store = Object.create(null); },
      key: function(i) { return Object.keys(store)[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }

  ['localStorage', 'sessionStorage'].forEach(function(prop) {
    try { void window[prop]; } catch (e) {
      try {
        Object.defineProperty(window, prop, { configurable: true, value: makeMemoryStorage() });
      } catch (_) {}
    }
  });

  try { void window.caches; } catch (e) {
    try {
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: {
          open: function() { return Promise.resolve({ match: function() { return Promise.resolve(undefined); }, put: function() { return Promise.resolve(); }, delete: function() { return Promise.resolve(false); } }); },
          match: function() { return Promise.resolve(undefined); },
          has: function() { return Promise.resolve(false); },
          delete: function() { return Promise.resolve(false); },
          keys: function() { return Promise.resolve([]); }
        }
      });
    } catch (_) {}
  }

  // Sync SPA client-side routing updates back to Vortex GX without throwing opaque-origin SecurityErrors
  try {
    var origPush = history.pushState;
    var origReplace = history.replaceState;
    history.pushState = function(_state, _title, nextUrl) {
      var resolved = resolveHttpUrl(nextUrl);
      if (resolved) postToVortex({ type: 'vortex:url-sync', url: resolved });
      try { return origPush.apply(history, arguments); } catch (_) {}
    };
    history.replaceState = function(_state, _title, nextUrl) {
      var resolved = resolveHttpUrl(nextUrl);
      if (resolved) postToVortex({ type: 'vortex:url-sync', url: resolved });
      try { return origReplace.apply(history, arguments); } catch (_) {}
    };
  } catch (_) {}

  // Route fetch() through Vortex's CORS-enabled asset proxy so modern SPAs and APIs actually work!
  if (typeof window.fetch === 'function' && ASSET_PROXY) {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        var reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
        if (reqUrl && !/^data:|^blob:/i.test(reqUrl)) {
          var proxiedUrl = toAssetProxyUrl(reqUrl);
          if (proxiedUrl !== reqUrl) {
            var nextInit = init ? Object.assign({}, init) : {};
            if (typeof input !== 'string' && input) {
              if (!nextInit.method && input.method) nextInit.method = input.method;
            }
            nextInit.credentials = 'omit';
            return origFetch(proxiedUrl, nextInit).catch(function() {
              return new Response('', { status: 204 });
            });
          }
        }
        return origFetch(input, init).catch(function() {
          return new Response('', { status: 204 });
        });
      } catch (_) {
        return Promise.resolve(new Response('', { status: 204 }));
      }
    };
  }

  // Route XMLHttpRequest through Vortex's CORS-enabled asset proxy
  try {
    if (ASSET_PROXY && typeof XMLHttpRequest !== 'undefined') {
      var origXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method, url) {
        var nextUrl = typeof url === 'string' ? toAssetProxyUrl(url) : url;
        var args = Array.prototype.slice.call(arguments);
        args[1] = nextUrl;
        return origXhrOpen.apply(this, args);
      };
    }
  } catch (_) {}

  window.addEventListener('error', function(ev) { ev.preventDefault(); }, true);
  window.addEventListener('unhandledrejection', function(ev) { ev.preventDefault(); }, true);

  function postMeta() {
    try {
      var textLen = document.body && document.body.innerText ? document.body.innerText.trim().length : 0;
      postToVortex({
        type: 'vortex:meta',
        title: document.title || '',
        url: BASE,
        textLength: textLen
      });
    } catch (e) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', postMeta);
  } else {
    postMeta();
  }
  window.addEventListener('load', postMeta);

  function findLinkElement(start) {
    var el = start;
    while (el && el.tagName !== 'A' && el.tagName !== 'AREA') {
      el = el.parentElement;
    }
    return el;
  }

  function handleLinkActivation(ev, forceNewTab) {
    var el = findLinkElement(ev.target);
    if (!el || !el.getAttribute) return;
    var href = el.getAttribute('href');
    var resolved = resolveHttpUrl(href);
    if (!resolved) return;
    ev.preventDefault();
    ev.stopPropagation();
    var openNewTab =
      forceNewTab ||
      el.getAttribute('data-vortex-newtab') === '1' ||
      (el.getAttribute('target') || '').toLowerCase() === '_blank' ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey;
    postToVortex({ type: openNewTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved });
  }

  document.addEventListener('click', function(ev) {
    if (ev.button !== 0) return;
    handleLinkActivation(ev, false);
  }, true);

  document.addEventListener('auxclick', function(ev) {
    if (ev.button === 1) {
      handleLinkActivation(ev, true);
    }
  }, true);

  document.addEventListener('submit', function(ev) {
    var form = ev.target;
    if (!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    var action = form.getAttribute('action') || BASE;
    var resolvedTarget = resolveHttpUrl(action) || BASE;
    var openNewTab =
      form.getAttribute('data-vortex-newtab') === '1' ||
      (form.getAttribute('target') || '').toLowerCase() === '_blank';

    ev.preventDefault();
    ev.stopPropagation();

    if (method === 'post') {
      try {
        var fdPost = new FormData(form);
        var fields = [];
        fdPost.forEach(function(val, key) {
          if (typeof val === 'string' && fields.length < 100) {
            fields.push([String(key), val]);
          }
        });
        postToVortex({
          type: 'vortex:submit-post',
          url: resolvedTarget,
          fields: fields
        });
      } catch (_) {}
      return;
    }

    try {
      var resolved = new URL(resolvedTarget);
      var fd = new FormData(form);
      fd.forEach(function(val, key) {
        if (typeof val === 'string') resolved.searchParams.set(key, val);
      });
      postToVortex({ type: openNewTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved.href });
    } catch (_) {}
  }, true);

  // Explicit user-triggered Password Manager autofill (strictly domain-matched)
  window.addEventListener('message', function(ev) {
    if (ev.source !== window.parent) return;
    var msg = ev.data;
    if (!msg || typeof msg !== 'object' || msg.type !== 'vortex:autofill') return;
    if (typeof msg.domain !== 'string' || typeof msg.password !== 'string') return;
    try {
      var currentHost = new URL(BASE).hostname.toLowerCase().replace(/^www\\./, '');
      var targetDomain = msg.domain.toLowerCase().replace(/^www\\./, '');
      if (currentHost !== targetDomain && !currentHost.endsWith('.' + targetDomain)) return;

      var setNativeValue = function(input, val) {
        var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (setter && setter.set) {
          setter.set.call(input, val);
        } else {
          input.value = val;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };

      var inputs = Array.prototype.slice.call(document.querySelectorAll('input'));
      var pwInput = inputs.find(function(el) {
        return el.type === 'password' && !el.disabled && !el.readOnly;
      });
      var userInput = null;
      if (pwInput) {
        var pwIndex = inputs.indexOf(pwInput);
        for (var i = pwIndex - 1; i >= 0; i -= 1) {
          var cand = inputs[i];
          var t = (cand.type || 'text').toLowerCase();
          if ((t === 'email' || t === 'text' || t === 'tel') && !cand.disabled && !cand.readOnly) {
            userInput = cand;
            break;
          }
        }
      } else {
        userInput = inputs.find(function(el) {
          var t = (el.type || 'text').toLowerCase();
          var nameHint = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.autocomplete || '')).toLowerCase();
          return (t === 'email' || /user|login|email|account/.test(nameHint)) && !el.disabled && !el.readOnly;
        }) || null;
      }

      var filled = false;
      if (userInput && typeof msg.username === 'string' && msg.username) {
        setNativeValue(userInput, msg.username);
        filled = true;
      }
      if (pwInput && msg.password) {
        setNativeValue(pwInput, msg.password);
        filled = true;
      }
      postToVortex({ type: 'vortex:autofill-result', filled: filled });
    } catch (_) {}
  });
})();
</script>`;

  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (match) => `${match}\n${bridgeScript}`);
  } else if (/<html\b[^>]*>/i.test(html)) {
    html = html.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${bridgeScript}</head>`);
  } else {
    html = `<head>${bridgeScript}</head>${html}`;
  }

  return { html, blockedTrackers, title };
}

export interface ReaderBlock {
  type: 'h1' | 'h2' | 'p' | 'li';
  text: string;
}

export interface ReaderArticle {
  title: string;
  byline: string;
  siteName: string;
  url: string;
  blocks: ReaderBlock[];
  wordCount: number;
}

export function extractReadableArticle(rawHtml: string, url: string): ReaderArticle {
  const parsedUrl = new URL(url);
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitleMatch = rawHtml.match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
  );
  const descMatch = rawHtml.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
  );

  // Strip non-content tags
  let cleaned = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');

  const articleMatch = cleaned.match(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i);
  if (articleMatch) {
    cleaned = articleMatch[2];
  }

  const blocks: ReaderBlock[] = [];
  const blockRegex = /<(h1|h2|h3|p|li)\b(?:[^"'>]+|"[^"]*"|'[^']*')*>([\s\S]*?)<\/\1>/gi;
  const stripTagRegex = /<(?:[^"'>]+|"[^"]*"|'[^']*')*>/g;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(cleaned)) !== null && blocks.length < 120) {
    const tag = match[1].toLowerCase();
    const text = decodeHtmlEntities(match[2].replace(stripTagRegex, ' ').replace(/\s+/g, ' ').trim());
    if (text.length < (tag === 'p' ? 28 : 4)) continue;
    const type: ReaderBlock['type'] =
      tag === 'h1' ? 'h1' : tag === 'h2' || tag === 'h3' ? 'h2' : tag === 'li' ? 'li' : 'p';
    blocks.push({ type, text });
  }

  const title = decodeHtmlEntities(
    (ogTitleMatch?.[1] || titleMatch?.[1] || parsedUrl.hostname).replace(/\s+/g, ' ').trim()
  );
  const byline = descMatch ? decodeHtmlEntities(descMatch[1].trim()) : '';
  const wordCount = blocks.reduce((acc, b) => acc + b.text.split(/\s+/).filter(Boolean).length, 0);

  return {
    title,
    byline,
    siteName: parsedUrl.hostname.replace(/^www\./, ''),
    url,
    blocks,
    wordCount,
  };
}
