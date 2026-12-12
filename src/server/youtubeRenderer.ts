import { escapeHtmlAttr, safeJsonForScript } from './urlGuard.ts';

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  views: string;
  duration: string;
  published: string;
  thumbnail: string;
}

export interface YouTubeWatchMeta {
  videoId: string;
  title: string;
  channel: string;
  views: string;
  description: string;
  related: YouTubeVideoItem[];
}

export interface YouTubeRouteInfo {
  mode: 'home' | 'search' | 'watch';
  videoId?: string;
  query?: string;
  category?: string;
  fetchUrl: string;
}

export const YOUTUBE_CATEGORIES: Array<{ id: string; label: string; query: string }> = [
  { id: 'trending', label: 'Trending', query: 'official trailer tech review music video 2026' },
  { id: 'music', label: 'Music', query: 'official music video 2026' },
  { id: 'gaming', label: 'Gaming', query: 'gaming highlights walkthrough 2026' },
  { id: 'tech', label: 'Technology', query: 'tech review gadgets 2026' },
  { id: 'coding', label: 'Programming', query: 'web development tutorial 2026' },
  { id: 'news', label: 'News', query: 'world news live today' },
  { id: 'science', label: 'Science', query: 'space science documentary' },
];

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function isYouTubeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be'
    );
  } catch {
    return false;
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
      return VIDEO_ID_RE.test(seg) ? seg : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com'
    ) {
      const vParam = parsed.searchParams.get('v') || '';
      if (VIDEO_ID_RE.test(vParam)) return vParam;
      const pathMatch = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch && VIDEO_ID_RE.test(pathMatch[1])) return pathMatch[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function classifyYouTubeRequest(rawUrl: string): YouTubeRouteInfo {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (videoId) {
    return {
      mode: 'watch',
      videoId,
      fetchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
    };
  }

  try {
    const parsed = new URL(rawUrl);
    const searchQuery = parsed.searchParams.get('search_query')?.trim();
    if (searchQuery) {
      return {
        mode: 'search',
        query: searchQuery,
        fetchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
      };
    }

    const catParam = parsed.searchParams.get('vortex_cat')?.trim().toLowerCase();
    const matchedCat =
      YOUTUBE_CATEGORIES.find((c) => c.id === catParam) || YOUTUBE_CATEGORIES[0];
    return {
      mode: 'home',
      category: matchedCat.id,
      fetchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(matchedCat.query)}`,
    };
  } catch {
    const fallbackCat = YOUTUBE_CATEGORIES[0];
    return {
      mode: 'home',
      category: fallbackCat.id,
      fetchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(fallbackCat.query)}`,
    };
  }
}

function extractBalancedJsonAfter(source: string, markerRegex: RegExp): unknown | null {
  const match = markerRegex.exec(source);
  if (!match) return null;
  const startIdx = source.indexOf('{', match.index + match[0].length - 1);
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(startIdx, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function readYtText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText.trim();
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string'
        ? String((r as Record<string, unknown>).text)
        : ''))
      .join('')
      .trim();
  }
  return '';
}

function toVideoItem(renderer: Record<string, unknown>): YouTubeVideoItem | null {
  const videoId = typeof renderer.videoId === 'string' ? renderer.videoId.trim() : '';
  if (!VIDEO_ID_RE.test(videoId)) return null;

  const title = readYtText(renderer.title);
  if (!title) return null;

  const channel =
    readYtText(renderer.ownerText) ||
    readYtText(renderer.longBylineText) ||
    readYtText(renderer.shortBylineText) ||
    'YouTube';
  const views =
    readYtText(renderer.shortViewCountText) || readYtText(renderer.viewCountText) || '';
  const duration = readYtText(renderer.lengthText) || '';
  const published = readYtText(renderer.publishedTimeText) || '';

  return {
    videoId,
    title,
    channel,
    views,
    duration,
    published,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

function collectVideosFromObject(root: unknown, limit = 24): YouTubeVideoItem[] {
  const seen = new Set<string>();
  const results: YouTubeVideoItem[] = [];

  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 22 || results.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (results.length >= limit) break;
        walk(item, depth + 1);
      }
      return;
    }

    const rec = node as Record<string, unknown>;
    const candidate =
      (rec.videoRenderer as Record<string, unknown> | undefined) ||
      (rec.compactVideoRenderer as Record<string, unknown> | undefined) ||
      (rec.gridVideoRenderer as Record<string, unknown> | undefined);

    if (candidate && typeof candidate === 'object') {
      const parsed = toVideoItem(candidate);
      if (parsed && !seen.has(parsed.videoId)) {
        seen.add(parsed.videoId);
        results.push(parsed);
        return;
      }
    }

    for (const val of Object.values(rec)) {
      if (results.length >= limit) break;
      if (val && typeof val === 'object') {
        walk(val, depth + 1);
      }
    }
  };

  walk(root, 0);
  return results;
}

export function parseYouTubeVideosFromHtml(html: string, limit = 24): YouTubeVideoItem[] {
  const initialData =
    extractBalancedJsonAfter(html, /(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*\{/) ||
    extractBalancedJsonAfter(html, /ytInitialData\s*=\s*\{/);

  if (!initialData) return [];
  return collectVideosFromObject(initialData, limit);
}

function formatViewCount(rawCount: string | undefined): string {
  if (!rawCount) return '';
  const num = Number(rawCount);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `${num.toLocaleString('en-US')} views`;
}

export function parseYouTubeWatchMeta(html: string, videoId: string): YouTubeWatchMeta {
  const playerResponse = extractBalancedJsonAfter(
    html,
    /(?:var\s+ytInitialPlayerResponse|window\["ytInitialPlayerResponse"\])\s*=\s*\{/
  ) as Record<string, unknown> | null;

  const videoDetails =
    playerResponse && typeof playerResponse.videoDetails === 'object' && playerResponse.videoDetails
      ? (playerResponse.videoDetails as Record<string, unknown>)
      : null;

  const titleFromTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s*-\s*YouTube\s*$/i, '').trim();

  const title =
    (videoDetails && typeof videoDetails.title === 'string' && videoDetails.title.trim()) ||
    titleFromTag ||
    'YouTube Video';

  const channel =
    (videoDetails && typeof videoDetails.author === 'string' && videoDetails.author.trim()) ||
    'YouTube Creator';

  const views = formatViewCount(
    videoDetails && typeof videoDetails.viewCount === 'string' ? videoDetails.viewCount : undefined
  );

  const description =
    (videoDetails &&
      typeof videoDetails.shortDescription === 'string' &&
      videoDetails.shortDescription.trim().slice(0, 1400)) ||
    '';

  const related = parseYouTubeVideosFromHtml(html, 16).filter((v) => v.videoId !== videoId);

  return {
    videoId,
    title,
    channel,
    views,
    description,
    related,
  };
}

function renderVideoCard(v: YouTubeVideoItem, compact = false): string {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}`;
  const metaParts = [v.views, v.published].filter(Boolean).join(' • ');

  if (compact) {
    return `<a class="yt-compact-card" href="${escapeHtmlAttr(watchUrl)}">
      <div class="yt-compact-thumb">
        <img src="${escapeHtmlAttr(v.thumbnail)}" alt="" loading="lazy" />
        ${v.duration ? `<span class="yt-dur">${escapeHtmlAttr(v.duration)}</span>` : ''}
      </div>
      <div class="yt-compact-info">
        <div class="yt-compact-title">${escapeHtmlAttr(v.title)}</div>
        <div class="yt-compact-chan">${escapeHtmlAttr(v.channel)}</div>
        ${metaParts ? `<div class="yt-compact-meta">${escapeHtmlAttr(metaParts)}</div>` : ''}
      </div>
    </a>`;
  }

  return `<a class="yt-card" href="${escapeHtmlAttr(watchUrl)}">
    <div class="yt-thumb-wrap">
      <img src="${escapeHtmlAttr(v.thumbnail)}" alt="" loading="lazy" />
      ${v.duration ? `<span class="yt-dur">${escapeHtmlAttr(v.duration)}</span>` : ''}
    </div>
    <div class="yt-card-body">
      <div class="yt-card-title">${escapeHtmlAttr(v.title)}</div>
      <div class="yt-card-chan">${escapeHtmlAttr(v.channel)}</div>
      ${metaParts ? `<div class="yt-card-meta">${escapeHtmlAttr(metaParts)}</div>` : ''}
    </div>
  </a>`;
}

export function renderYouTubeHtml(params: {
  mode: 'home' | 'search' | 'watch';
  baseUrl: string;
  query?: string;
  category?: string;
  videos?: YouTubeVideoItem[];
  watchMeta?: YouTubeWatchMeta;
}): { html: string; title: string } {
  const { mode, baseUrl, query = '', category = 'trending', videos = [], watchMeta } = params;
  const pageTitle =
    mode === 'watch' && watchMeta
      ? `${watchMeta.title} - YouTube`
      : mode === 'search' && query
        ? `${query} - YouTube`
        : 'YouTube';

  const chipsHtml = YOUTUBE_CATEGORIES.map((cat) => {
    const active = mode === 'home' && category === cat.id;
    const href = `https://www.youtube.com/?vortex_cat=${encodeURIComponent(cat.id)}`;
    return `<a class="yt-chip${active ? ' active' : ''}" href="${escapeHtmlAttr(href)}">${escapeHtmlAttr(cat.label)}</a>`;
  }).join('');

  let mainHtml = '';
  if (mode === 'watch' && watchMeta) {
    const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(watchMeta.videoId)}?rel=0`;
    const relatedHtml =
      watchMeta.related.length > 0
        ? watchMeta.related.map((item) => renderVideoCard(item, true)).join('')
        : '<div class="yt-empty">Search above to discover more videos.</div>';

    mainHtml = `<div class="yt-watch-layout">
      <div class="yt-watch-primary">
        <div class="yt-player-frame">
          <iframe
            src="${escapeHtmlAttr(embedUrl)}"
            title="${escapeHtmlAttr(watchMeta.title)}"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowfullscreen
            referrerpolicy="strict-origin-when-cross-origin"
          ></iframe>
        </div>
        <h1 class="yt-watch-title">${escapeHtmlAttr(watchMeta.title)}</h1>
        <div class="yt-watch-sub">
          <span class="yt-watch-channel">${escapeHtmlAttr(watchMeta.channel)}</span>
          ${watchMeta.views ? `<span class="yt-watch-views">${escapeHtmlAttr(watchMeta.views)}</span>` : ''}
        </div>
        ${
          watchMeta.description
            ? `<div class="yt-watch-desc">${escapeHtmlAttr(watchMeta.description).replace(/\n/g, '<br />')}</div>`
            : ''
        }
      </div>
      <aside class="yt-watch-sidebar">
        <div class="yt-sidebar-heading">Up next</div>
        <div class="yt-compact-list">${relatedHtml}</div>
      </aside>
    </div>`;
  } else {
    const heading =
      mode === 'search' && query
        ? `Search results for "${query}"`
        : YOUTUBE_CATEGORIES.find((c) => c.id === category)?.label || 'Trending';

    const gridHtml =
      videos.length > 0
        ? `<div class="yt-grid">${videos.map((v) => renderVideoCard(v, false)).join('')}</div>`
        : `<div class="yt-empty">No videos loaded for this query yet. Try searching another topic above.</div>`;

    mainHtml = `<div class="yt-feed-wrap">
      <div class="yt-chips">${chipsHtml}</div>
      <div class="yt-section-title">${escapeHtmlAttr(heading)}</div>
      ${gridHtml}
    </div>`;
  }

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtmlAttr(pageTitle)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #0f0f0f; color: #f1f1f1; min-height: 100vh; }
  a { color: inherit; text-decoration: none; }
  .yt-header { position: sticky; top: 0; z-index: 30; height: 56px; padding: 0 20px; background: rgba(15, 15, 15, 0.96); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(255,255,255,0.08); display: flex; align-items: center; gap: 20px; }
  .yt-brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 18px; letter-spacing: -0.02em; flex-shrink: 0; }
  .yt-logo-badge { width: 28px; height: 20px; border-radius: 5px; background: #ff0033; display: inline-flex; align-items: center; justify-content: center; }
  .yt-logo-tri { width: 0; height: 0; border-left: 7px solid #fff; border-top: 4.5px solid transparent; border-bottom: 4.5px solid transparent; margin-left: 2px; }
  .yt-search-form { flex: 1; max-width: 580px; margin: 0 auto; display: flex; }
  .yt-search-input { flex: 1; height: 38px; padding: 0 14px; border-radius: 20px 0 0 20px; border: 1px solid rgba(255,255,255,0.16); border-right: 0; background: #121212; color: #f1f1f1; font-size: 14px; outline: none; }
  .yt-search-input:focus { border-color: #3ea6ff; }
  .yt-search-btn { height: 38px; padding: 0 18px; border-radius: 0 20px 20px 0; border: 1px solid rgba(255,255,255,0.16); background: #222222; color: #f1f1f1; font-size: 13px; font-weight: 600; cursor: pointer; }
  .yt-search-btn:hover { background: #2d2d2d; }
  .yt-feed-wrap { max-width: 1400px; margin: 0 auto; padding: 16px 24px 40px; }
  .yt-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
  .yt-chip { padding: 6px 14px; border-radius: 8px; background: #222222; color: #e4e4e7; font-size: 13px; font-weight: 500; transition: background 0.15s; }
  .yt-chip:hover { background: #333333; }
  .yt-chip.active { background: #f1f1f1; color: #0f0f0f; font-weight: 600; }
  .yt-section-title { font-size: 16px; font-weight: 600; margin-bottom: 14px; color: #f1f1f1; }
  .yt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 20px 16px; }
  .yt-card { display: flex; flex-direction: column; gap: 10px; border-radius: 12px; transition: transform 0.15s; }
  .yt-card:hover .yt-thumb-wrap img { transform: scale(1.03); }
  .yt-thumb-wrap { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #1e1e1e; }
  .yt-thumb-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.2s; }
  .yt-dur { position: absolute; right: 6px; bottom: 6px; padding: 2px 6px; border-radius: 4px; background: rgba(0,0,0,0.82); color: #fff; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .yt-card-body { padding: 0 2px; }
  .yt-card-title { font-size: 14px; font-weight: 600; line-height: 1.35; color: #f1f1f1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .yt-card-chan { font-size: 12.5px; color: #aaaaaa; margin-top: 5px; }
  .yt-card-meta { font-size: 12px; color: #888888; margin-top: 2px; }
  .yt-watch-layout { max-width: 1420px; margin: 0 auto; padding: 20px 24px 40px; display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 24px; }
  @media (max-width: 980px) { .yt-watch-layout { grid-template-columns: 1fr; } }
  .yt-player-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 14px; overflow: hidden; background: #000; box-shadow: 0 18px 50px rgba(0,0,0,0.5); }
  .yt-player-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .yt-watch-title { font-size: 20px; font-weight: 700; margin: 14px 0 8px; line-height: 1.35; }
  .yt-watch-sub { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 13.5px; color: #aaaaaa; padding-bottom: 14px; border-bottom: 1px solid rgba(255,255,255,0.08); }
  .yt-watch-channel { color: #f1f1f1; font-weight: 600; }
  .yt-watch-desc { margin-top: 14px; padding: 14px; border-radius: 12px; background: #1a1a1a; font-size: 13px; line-height: 1.55; color: #d4d4d8; white-space: pre-wrap; word-break: break-word; }
  .yt-sidebar-heading { font-size: 14px; font-weight: 600; margin-bottom: 12px; color: #e4e4e7; }
  .yt-compact-list { display: flex; flex-direction: column; gap: 10px; }
  .yt-compact-card { display: flex; gap: 10px; border-radius: 8px; padding: 4px; transition: background 0.15s; }
  .yt-compact-card:hover { background: rgba(255,255,255,0.06); }
  .yt-compact-thumb { position: relative; width: 156px; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; background: #1e1e1e; flex-shrink: 0; }
  .yt-compact-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .yt-compact-info { min-width: 0; flex: 1; }
  .yt-compact-title { font-size: 13px; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .yt-compact-chan { font-size: 11.5px; color: #aaaaaa; margin-top: 4px; }
  .yt-compact-meta { font-size: 11px; color: #888888; margin-top: 2px; }
  .yt-empty { padding: 36px 20px; text-align: center; color: #a1a1aa; font-size: 14px; border-radius: 12px; background: #181818; border: 1px solid rgba(255,255,255,0.06); }
</style>
</head>
<body>
  <header class="yt-header">
    <a class="yt-brand" href="https://www.youtube.com/">
      <span class="yt-logo-badge"><span class="yt-logo-tri"></span></span>
      <span>YouTube</span>
    </a>
    <form class="yt-search-form" id="yt-search-form" action="https://www.youtube.com/results" method="get">
      <input
        class="yt-search-input"
        id="yt-search-input"
        type="search"
        name="search_query"
        value="${escapeHtmlAttr(query)}"
        placeholder="Search YouTube videos..."
        aria-label="Search YouTube"
      />
      <button class="yt-search-btn" type="submit">Search</button>
    </form>
  </header>
  <main>${mainHtml}</main>
  <script>
    (function() {
      var BASE = ${safeJsonForScript(baseUrl)};
      var TITLE = ${safeJsonForScript(pageTitle)};
      function post(msg) {
        try { window.parent.postMessage(msg, '*'); } catch (_) {}
      }
      post({ type: 'vortex:meta', title: TITLE, url: BASE, textLength: 500 });

      document.addEventListener('click', function(ev) {
        var el = ev.target;
        while (el && el.tagName !== 'A') el = el.parentElement;
        if (!el) return;
        var href = el.getAttribute('href');
        if (!href) return;
        try {
          var resolved = new URL(href, BASE).href;
          if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
            ev.preventDefault();
            var newTab = ev.ctrlKey || ev.metaKey || ev.shiftKey;
            post({ type: newTab ? 'vortex:newtab' : 'vortex:navigate', url: resolved });
          }
        } catch (_) {}
      }, true);

      var form = document.getElementById('yt-search-form');
      if (form) {
        form.addEventListener('submit', function(ev) {
          ev.preventDefault();
          var input = document.getElementById('yt-search-input');
          var q = input && typeof input.value === 'string' ? input.value.trim() : '';
          if (!q) return;
          post({
            type: 'vortex:navigate',
            url: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q)
          });
        });
      }
    })();
  </script>
</body>
</html>`;

  return { html, title: pageTitle };
}
