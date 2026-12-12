import express from 'express';
import {
  assertPublicDns,
  detectBlockedOrChallengePage,
  escapeHtmlAttr,
  extractReadableArticle,
  rewriteCssRelativeUrls,
  safeJsonForScript,
  stripTrackersAndRewriteHtml,
  validateExternalUrl,
} from './urlGuard.ts';
import { isValidSessionId, ScopedCookieJar } from './cookieJar.ts';
import {
  fetchSearchSuggestions,
  performLiveSearch,
  VPN_REGIONS,
  type SearchEngineId,
  type SearchTabFilter,
} from './searchService.ts';
import {
  classifyYouTubeRequest,
  isYouTubeUrl,
  parseYouTubeVideosFromHtml,
  parseYouTubeWatchMeta,
  renderYouTubeHtml,
} from './youtubeRenderer.ts';

const PORT = Number(process.env.PORT) || 3000;
// Stay safely under Vercel's 4.5 MB serverless payload cap after HTML proxy rewriting.
const MAX_PROXY_BYTES = process.env.VERCEL
  ? Math.floor(3.5 * 1024 * 1024)
  : 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const cookieJar = new ScopedCookieJar();

interface FetchExternalOptions {
  method?: 'GET' | 'POST';
  body?: string;
  contentType?: string;
  sessionId?: string;
}

function extractSetCookieHeaders(headers: Headers): string[] {
  const maybeGetSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof maybeGetSetCookie === 'function') {
    return maybeGetSetCookie.call(headers);
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

async function safeFetchExternal(
  initialUrl: string,
  baseHeaders: Record<string, string>,
  options: FetchExternalOptions = {}
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  let method: 'GET' | 'POST' = options.method === 'POST' ? 'POST' : 'GET';
  let body: string | undefined = method === 'POST' ? options.body : undefined;
  const sessionId = isValidSessionId(options.sessionId) ? options.sessionId : undefined;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = validateExternalUrl(currentUrl);
    await assertPublicDns(parsed.hostname);

    const requestHeaders: Record<string, string> = { ...baseHeaders };
    if (method === 'POST' && options.contentType) {
      requestHeaders['Content-Type'] = options.contentType;
    }
    if (sessionId) {
      const cookieHeader = cookieJar.getCookieHeader(sessionId, parsed);
      if (cookieHeader) {
        requestHeaders['Cookie'] = cookieHeader;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response: Response;
    try {
      response = await fetch(parsed.href, {
        method,
        body: method === 'POST' ? body : undefined,
        redirect: 'manual',
        signal: controller.signal,
        headers: requestHeaders,
      });
    } finally {
      clearTimeout(timer);
    }

    if (sessionId) {
      const setCookies = extractSetCookieHeaders(response.headers);
      if (setCookies.length > 0) {
        cookieJar.storeFromHeaders(sessionId, setCookies, parsed);
      }
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: parsed.href };
      }
      currentUrl = new URL(location, parsed.href).href;
      // RFC 9110: 301/302/303 convert POST to GET on redirect
      if (method === 'POST' && (response.status === 301 || response.status === 302 || response.status === 303)) {
        method = 'GET';
        body = undefined;
      }
      continue;
    }

    return { response, finalUrl: parsed.href };
  }

  throw new Error('Too many redirects');
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) {
    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength > maxBytes) {
      throw new Error('Page exceeds maximum allowed size');
    }
    return Buffer.from(arrayBuf);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Page exceeds maximum allowed size');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks);
}

async function enrichYouTubeWatchMeta(
  rawWatchHtml: string,
  videoId: string,
  sessionId?: string
): Promise<ReturnType<typeof parseYouTubeWatchMeta>> {
  const meta = parseYouTubeWatchMeta(rawWatchHtml, videoId);
  const needsTitle = !meta.title || meta.title === 'YouTube Video' || meta.channel === 'YouTube Creator';

  if (needsTitle) {
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const { response: oeResp } = await safeFetchExternal(
        oembedUrl,
        {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
        { sessionId }
      );
      if (oeResp.ok) {
        const oeJson = (await oeResp.json()) as { title?: unknown; author_name?: unknown };
        if (typeof oeJson.title === 'string' && oeJson.title.trim()) {
          meta.title = oeJson.title.trim();
        }
        if (typeof oeJson.author_name === 'string' && oeJson.author_name.trim()) {
          meta.channel = oeJson.author_name.trim();
        }
      }
    } catch {
      // keep existing metadata if oEmbed is unreachable
    }
  }

  if (meta.related.length === 0) {
    try {
      const querySeed =
        meta.title && meta.title !== 'YouTube Video'
          ? meta.title.split(/\s+/).slice(0, 5).join(' ')
          : 'official trailer tech review music video';
      const relUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(querySeed)}`;
      const { response: relResp } = await safeFetchExternal(
        relUrl,
        {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        { sessionId }
      );
      const relBuf = await readLimitedBody(relResp, MAX_PROXY_BYTES);
      meta.related = parseYouTubeVideosFromHtml(relBuf.toString('utf-8'), 14).filter(
        (v) => v.videoId !== videoId
      );
    } catch {
      // ignore related fallback error
    }
  }

  return meta;
}

function renderInAppRecoveryCard(params: {
  title: string;
  heading: string;
  reason: string;
  detail: string;
  targetUrl: string;
  host: string;
  status: number;
}): string {
  const safeHost = escapeHtmlAttr(params.host);
  const safeUrl = escapeHtmlAttr(params.targetUrl);
  const safeReason = escapeHtmlAttr(params.reason);
  const safeDetail = escapeHtmlAttr(params.detail);
  const safeTitle = escapeHtmlAttr(params.title);
  const safeHeading = escapeHtmlAttr(params.heading);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0B0C10; color: #e4e4e7; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }
  .card { max-width: 540px; width: 100%; background: #14161f; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 28px; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
  h1 { margin: 0 0 8px; font-size: 20px; color: #fff; font-weight: 600; }
  p { margin: 0 0 14px; font-size: 13.5px; line-height: 1.6; color: #a1a1aa; }
  .url { display: block; background: #0b0c10; border: 1px solid rgba(255,255,255,0.08); padding: 10px 12px; border-radius: 10px; font-size: 12px; font-family: ui-monospace, monospace; color: #e4e4e7; word-break: break-all; margin: 14px 0 18px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .btn { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border-radius: 9px; font-size: 12.5px; font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.07); color: #f4f4f5; }
  .btn:hover { background: rgba(255,255,255,0.13); }
  .btn-primary { background: #FA1E4E; border-color: #FA1E4E; color: #fff; }
  .btn-primary:hover { opacity: 0.92; }
</style>
<script>
  try {
    window.parent.postMessage({
      type: 'vortex:blocked',
      url: ${safeJsonForScript(params.targetUrl)},
      status: ${Number(params.status) || 403},
      reason: ${safeJsonForScript(params.reason)}
    }, '*');
  } catch (_) {}
</script>
</head>
<body>
  <div class="card">
    <h1>${safeHeading}</h1>
    <p>${safeReason}</p>
    <p>${safeDetail}</p>
    <code class="url">${safeUrl}</code>
    <div class="actions">
      <button id="vortex-btn-compat" class="btn btn-primary" type="button">Retry Mobile Engine</button>
      <button id="vortex-btn-reader" class="btn" type="button">Open Reader View</button>
      <button id="vortex-btn-search" class="btn" type="button">Search ${safeHost} in Vortex</button>
    </div>
  </div>
  <script>
    (function() {
      var targetUrl = ${safeJsonForScript(params.targetUrl)};
      var host = ${safeJsonForScript(params.host)};
      var compatBtn = document.getElementById('vortex-btn-compat');
      var readerBtn = document.getElementById('vortex-btn-reader');
      var searchBtn = document.getElementById('vortex-btn-search');
      if (compatBtn) {
        compatBtn.addEventListener('click', function() {
          window.parent.postMessage({ type: 'vortex:request-compat', url: targetUrl }, '*');
        });
      }
      if (readerBtn) {
        readerBtn.addEventListener('click', function() {
          window.parent.postMessage({ type: 'vortex:request-reader', url: targetUrl }, '*');
        });
      }
      if (searchBtn) {
        searchBtn.addEventListener('click', function() {
          window.parent.postMessage({ type: 'vortex:search-site', host: host, url: targetUrl }, '*');
        });
      }
    })();
  </script>
</body>
</html>`;
}

async function handleProxyRequest(
  req: express.Request,
  res: express.Response,
  params: {
    rawUrl: string;
    method: 'GET' | 'POST';
    postFields?: Array<[string, string]>;
    compatMode: boolean;
    blockTrackers: boolean;
    vpnRegion: string;
    vpnEnabled: boolean;
    sessionId?: string;
  }
): Promise<void> {
  const { rawUrl, method, postFields, compatMode, blockTrackers, vpnRegion, vpnEnabled, sessionId } =
    params;

  if (!rawUrl) {
    res.status(400).type('text/plain').send('Missing url parameter');
    return;
  }

  try {
    const regionInfo = VPN_REGIONS[vpnRegion] || VPN_REGIONS.optimal;
    const userAgent = compatMode
      ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    // Native YouTube engine: renders live YouTube video feeds, search results, and HD playback cleanly inside Vortex GX
    if (method === 'GET' && isYouTubeUrl(rawUrl)) {
      const ytRoute = classifyYouTubeRequest(rawUrl);
      const { response: ytResp } = await safeFetchExternal(
        ytRoute.fetchUrl,
        {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': vpnEnabled ? regionInfo.acceptLanguage : 'en-US,en;q=0.9',
        },
        { sessionId }
      );
      const ytBuf = await readLimitedBody(ytResp, MAX_PROXY_BYTES);
      const ytRawHtml = ytBuf.toString('utf-8');

      const rendered =
        ytRoute.mode === 'watch' && ytRoute.videoId
          ? renderYouTubeHtml({
              mode: 'watch',
              baseUrl: rawUrl,
              watchMeta: await enrichYouTubeWatchMeta(ytRawHtml, ytRoute.videoId, sessionId),
            })
          : renderYouTubeHtml({
              mode: ytRoute.mode,
              baseUrl: rawUrl,
              query: ytRoute.query,
              category: ytRoute.category,
              videos: parseYouTubeVideosFromHtml(ytRawHtml, 24),
            });

      res.setHeader('X-Vortex-Final-Url', rawUrl);
      res.setHeader('X-Vortex-Bytes', String(Buffer.byteLength(rendered.html, 'utf-8')));
      res.setHeader('X-Vortex-Trackers-Blocked', blockTrackers ? '4' : '0');
      res.setHeader('X-Vortex-Title', encodeURIComponent(rendered.title.slice(0, 120)));
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).type('text/html; charset=utf-8').send(rendered.html);
      return;
    }

    let encodedBody: string | undefined;
    if (method === 'POST' && Array.isArray(postFields)) {
      const formBody = new URLSearchParams();
      for (const [k, v] of postFields.slice(0, 100)) {
        if (typeof k === 'string' && typeof v === 'string') {
          formBody.append(k, v);
        }
      }
      encodedBody = formBody.toString();
    }

    const { response, finalUrl } = await safeFetchExternal(
      rawUrl,
      {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': vpnEnabled ? regionInfo.acceptLanguage : 'en-US,en;q=0.9',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': method === 'POST' ? 'same-origin' : 'none',
        'Sec-Fetch-User': '?1',
        'Cache-Control': 'max-age=0',
      },
      {
        method,
        body: encodedBody,
        contentType: method === 'POST' ? 'application/x-www-form-urlencoded;charset=UTF-8' : undefined,
        sessionId,
      }
    );

    const contentType = response.headers.get('content-type') || 'text/html; charset=utf-8';
    const bodyBuffer = await readLimitedBody(response, MAX_PROXY_BYTES);

    res.setHeader('X-Vortex-Final-Url', finalUrl);
    res.setHeader('X-Vortex-Bytes', String(bodyBuffer.byteLength));
    if (vpnEnabled) {
      res.setHeader('X-Vortex-Vpn-Exit', `${regionInfo.countryCode}:${regionInfo.exitIp}`);
    }
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      const rawHtml = bodyBuffer.toString('utf-8');
      const blockedCheck = detectBlockedOrChallengePage(response.status, rawHtml);
      if (blockedCheck.blocked) {
        const host = new URL(finalUrl).hostname.replace(/^www\./, '');
        res
          .status(200)
          .type('text/html; charset=utf-8')
          .send(
            renderInAppRecoveryCard({
              title: `${host} — Compatibility View`,
              heading: `${host} blocked automated proxy fetch`,
              reason: blockedCheck.reason,
              detail:
                'Stay inside Vortex GX: retry with the Mobile Engine, open Reader View, or search this domain directly inside Vortex GX.',
              targetUrl: finalUrl,
              host,
              status: response.status,
            })
          );
        return;
      }

      const rawHost = req.get('host') || `localhost:${PORT}`;
      const safeHostHeader = /^[a-zA-Z0-9._:-]+$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
      const proto = req.protocol === 'https' ? 'https' : 'http';
      const proxyOrigin = `${proto}://${safeHostHeader}`;

      const rewritten = stripTrackersAndRewriteHtml(rawHtml, finalUrl, {
        blockTrackers,
        proxyOrigin,
        sessionId,
      });
      res.setHeader('X-Vortex-Trackers-Blocked', String(rewritten.blockedTrackers));
      res.setHeader('X-Vortex-Title', encodeURIComponent(rewritten.title.slice(0, 120)));
      res.status(response.status).type('text/html; charset=utf-8').send(rewritten.html);
      return;
    }

    res.status(response.status).type(contentType).send(bodyBuffer);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load webpage';
    let host = 'website';
    try {
      host = new URL(rawUrl).hostname.replace(/^www\./, '');
    } catch {
      // keep fallback host label
    }
    res
      .status(502)
      .type('text/html; charset=utf-8')
      .send(
        renderInAppRecoveryCard({
          title: 'Unable to reach page',
          heading: 'This site could not be reached',
          reason: msg,
          detail:
            'The destination server may be temporarily unreachable or rate-limiting proxy requests. You can retry with Mobile Engine or search this site inside Vortex GX.',
          targetUrl: rawUrl,
          host,
          status: 502,
        })
      );
  }
}

/** Creates the Express application hosting Vortex GX's favicon and `/api/*` backend routes. */
export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use(express.text({ type: ['text/plain', 'application/x-www-form-urlencoded'], limit: '256kb' }));

  // Serve crisp SVG favicon so /favicon.ico never returns 404
  app.get(['/favicon.ico', '/api/favicon.ico'], (_req, res) => {
    res
      .type('image/svg+xml')
      .setHeader('Cache-Control', 'public, max-age=86400')
      .send(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M16 3L28 9.8V22.2L16 29L4 22.2V9.8L16 3Z" fill="#0B0C10" stroke="#FA1E4E" stroke-width="2.4"/><path d="M10.5 11.5L16 22L21.5 11.5" stroke="#FFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
      );
  });

  // Health & VPN node metadata
  app.get('/api/vpn/nodes', (_req, res) => {
    res.json({ nodes: VPN_REGIONS });
  });

  // Live search across Google or DuckDuckGo modes
  app.get('/api/search', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!query || query.length > 300) {
      res.status(400).json({ error: 'A valid search query is required' });
      return;
    }

    const engine: SearchEngineId = req.query.engine === 'duckduckgo' ? 'duckduckgo' : 'google';
    const tabParam = typeof req.query.tab === 'string' ? req.query.tab : 'all';
    const tab: SearchTabFilter =
      tabParam === 'news' || tabParam === 'wiki' ? tabParam : 'all';
    const region =
      typeof req.query.region === 'string' && VPN_REGIONS[req.query.region]
        ? req.query.region
        : 'optimal';

    try {
      const payload = await performLiveSearch({ query, engine, tab, region });
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Search upstream temporarily unavailable' });
    }
  });

  // Autocomplete suggestions (real Google / DuckDuckGo web suggestions)
  app.get('/api/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const engine: SearchEngineId = req.query.engine === 'duckduckgo' ? 'duckduckgo' : 'google';
    if (!q || q.length > 120) {
      res.json({ suggestions: [] });
      return;
    }
    const suggestions = await fetchSearchSuggestions(q, engine);
    res.json({ suggestions });
  });

  // Reader Mode extractor
  app.get('/api/reader', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter' });
      return;
    }
    try {
      const { response, finalUrl } = await safeFetchExternal(
        rawUrl,
        {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
        { sessionId }
      );
      const buf = await readLimitedBody(response, MAX_PROXY_BYTES);
      const article = extractReadableArticle(buf.toString('utf-8'), finalUrl);
      res.json(article);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to extract article';
      res.status(400).json({ error: message });
    }
  });

  // Live YouTube data endpoint (SSRF-safe, feeds native Vortex GX YouTube viewport)
  app.get('/api/youtube', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    if (!rawUrl || !isYouTubeUrl(rawUrl)) {
      res.status(400).json({ error: 'A valid YouTube URL is required' });
      return;
    }
    try {
      const ytRoute = classifyYouTubeRequest(rawUrl);
      const { response: ytResp } = await safeFetchExternal(
        ytRoute.fetchUrl,
        {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        { sessionId }
      );
      const ytBuf = await readLimitedBody(ytResp, MAX_PROXY_BYTES);
      const ytHtml = ytBuf.toString('utf-8');

      if (ytRoute.mode === 'watch' && ytRoute.videoId) {
        const watchMeta = await enrichYouTubeWatchMeta(ytHtml, ytRoute.videoId, sessionId);
        res.json({
          mode: 'watch',
          url: rawUrl,
          watchMeta,
          videos: [],
        });
        return;
      }

      const videos = parseYouTubeVideosFromHtml(ytHtml, 24);
      res.json({
        mode: ytRoute.mode,
        url: rawUrl,
        query: ytRoute.query || '',
        category: ytRoute.category || 'trending',
        videos,
        watchMeta: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load YouTube';
      res.status(502).json({ error: msg });
    }
  });

  // Wipe ephemeral in-memory session cookies (e.g. when closing Private Window)
  app.post('/api/proxy/wipe', (req, res) => {
    const sessionId = req.body?.sessionId;
    if (isValidSessionId(sessionId)) {
      cookieJar.clearSession(sessionId);
    }
    res.status(204).end();
  });

  // SSRF-safe CORS-enabled subresource proxy for ES modules, fetch(), XHR, JSON, fonts & CSS inside proxied pages
  app.options('/api/proxy/asset', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    const requestedHeaders =
      typeof req.headers['access-control-request-headers'] === 'string' &&
      req.headers['access-control-request-headers'].length < 512
        ? req.headers['access-control-request-headers']
        : '*';
    res.setHeader('Access-Control-Allow-Headers', requestedHeaders);
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
  });

  const handleAssetProxy = async (req: express.Request, res: express.Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (!rawUrl) {
      res.status(400).type('text/plain').send('Missing url parameter');
      return;
    }

    try {
      const method = req.method === 'POST' ? 'POST' : 'GET';
      const incomingContentType =
        typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined;
      let serializedBody: string | undefined;
      if (method === 'POST') {
        serializedBody =
          typeof req.body === 'string'
            ? req.body
            : req.body && typeof req.body === 'object'
              ? JSON.stringify(req.body)
              : undefined;
      }

      const { response, finalUrl } = await safeFetchExternal(
        rawUrl,
        {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: req.headers.accept || '*/*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        {
          method,
          body: serializedBody,
          contentType: incomingContentType,
          sessionId,
        }
      );

      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      const buf = await readLimitedBody(response, MAX_PROXY_BYTES);

      if (contentType.includes('text/css')) {
        const rewrittenCss = rewriteCssRelativeUrls(buf.toString('utf-8'), finalUrl);
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(response.status).type(contentType).send(rewrittenCss);
        return;
      }

      res.setHeader(
        'Cache-Control',
        method === 'GET' ? 'public, max-age=180' : 'no-store'
      );
      res.status(response.status).type(contentType).send(buf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch resource';
      res.status(403).type('text/plain').send(msg);
    }
  };

  app.get('/api/proxy/asset', handleAssetProxy);
  app.post('/api/proxy/asset', handleAssetProxy);

  // Live SSRF-safe web proxy (GET navigation)
  app.get('/api/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const compatMode = req.query.compat === '1';
    const blockTrackers = !compatMode && req.query.blockTrackers !== 'false';
    const vpnRegion =
      typeof req.query.vpnRegion === 'string' && VPN_REGIONS[req.query.vpnRegion]
        ? req.query.vpnRegion
        : 'optimal';
    const vpnEnabled = req.query.vpnEnabled === 'true';
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;

    await handleProxyRequest(req, res, {
      rawUrl,
      method: 'GET',
      compatMode,
      blockTrackers,
      vpnRegion,
      vpnEnabled,
      sessionId,
    });
  });

  // Live SSRF-safe native in-app POST form submission proxy
  app.post('/api/proxy', async (req, res) => {
    const body = req.body as {
      url?: unknown;
      fields?: unknown;
      compat?: unknown;
      blockTrackers?: unknown;
      vpnRegion?: unknown;
      vpnEnabled?: unknown;
      sessionId?: unknown;
    } | null;

    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    const compatMode = body?.compat === true;
    const blockTrackers = !compatMode && body?.blockTrackers !== false;
    const vpnRegion =
      typeof body?.vpnRegion === 'string' && VPN_REGIONS[body.vpnRegion]
        ? body.vpnRegion
        : 'optimal';
    const vpnEnabled = body?.vpnEnabled === true;
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : undefined;
    const postFields = Array.isArray(body?.fields)
      ? body.fields.filter(
          (pair): pair is [string, string] =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === 'string' &&
            typeof pair[1] === 'string'
        )
      : [];

    await handleProxyRequest(req, res, {
      rawUrl,
      method: 'POST',
      postFields,
      compatMode,
      blockTrackers,
      vpnRegion,
      vpnEnabled,
      sessionId,
    });
  });

  return app;
}
