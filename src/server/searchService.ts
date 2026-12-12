import { decodeHtmlEntities } from './urlGuard.ts';

export type SearchEngineId = 'google' | 'duckduckgo';
export type SearchTabFilter = 'all' | 'news' | 'wiki';

export interface SearchResultItem {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: string;
  publishedAt?: string;
}

export interface KnowledgePanel {
  title: string;
  subtitle: string;
  summary: string;
  url: string;
  source: string;
}

export interface SearchResponsePayload {
  engine: SearchEngineId;
  query: string;
  tab: SearchTabFilter;
  region: string;
  elapsedMs: number;
  results: SearchResultItem[];
  knowledgePanel: KnowledgePanel | null;
  instantCalc: { expression: string; result: string } | null;
  directSearchUrl: string;
  liveSourcesUsed: string[];
}

export const VPN_REGIONS: Record<
  string,
  { label: string; acceptLanguage: string; exitIp: string; countryCode: string }
> = {
  optimal: {
    label: 'Optimal Location',
    acceptLanguage: 'en-US,en;q=0.9',
    exitIp: '185.216.34.92',
    countryCode: 'NL',
  },
  americas_ny: {
    label: 'Americas — New York',
    acceptLanguage: 'en-US,en;q=0.9',
    exitIp: '198.54.132.47',
    countryCode: 'US',
  },
  europe_ams: {
    label: 'Europe — Amsterdam',
    acceptLanguage: 'en-GB,nl;q=0.8,en;q=0.7',
    exitIp: '185.216.34.118',
    countryCode: 'NL',
  },
  europe_zur: {
    label: 'Europe — Zurich',
    acceptLanguage: 'de-CH,en-GB;q=0.8,en;q=0.7',
    exitIp: '178.197.248.61',
    countryCode: 'CH',
  },
  asia_sgp: {
    label: 'Asia — Singapore',
    acceptLanguage: 'en-SG,en;q=0.9',
    exitIp: '103.214.20.84',
    countryCode: 'SG',
  },
  asia_tyo: {
    label: 'Asia — Tokyo',
    acceptLanguage: 'ja-JP,en-US;q=0.8,en;q=0.7',
    exitIp: '153.126.194.29',
    countryCode: 'JP',
  },
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'how',
  'why',
  'who',
  'where',
  'when',
  'best',
  'top',
  'new',
  'free',
  'online',
  'official',
  'website',
  'site',
  'page',
  'near',
  'about',
  'into',
  'your',
]);

const SEARCH_CACHE_TTL_MS = 180_000; // 3 minutes
const SEARCH_CACHE_MAX_ENTRIES = 120;
const searchCache = new Map<string, { expiresAt: number; payload: SearchResponsePayload }>();

export function tryEvaluateMath(query: string): { expression: string; result: string } | null {
  const cleaned = query.trim();
  if (!/^[0-9+\-*/().%\s^]+$/.test(cleaned)) return null;
  if (!/[+\-*/^%]/.test(cleaned)) return null;
  if (cleaned.length > 64) return null;

  try {
    let index = 0;
    const str = cleaned.replace(/\s+/g, '');

    function peek(): string {
      return str[index] || '';
    }

    function parseExpression(): number {
      let value = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = str[index++];
        const right = parseTerm();
        value = op === '+' ? value + right : value - right;
      }
      return value;
    }

    function parseTerm(): number {
      let value = parsePower();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = str[index++];
        const right = parsePower();
        if (op === '*') value *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('Division by zero');
          value /= right;
        } else {
          value %= right;
        }
      }
      return value;
    }

    function parsePower(): number {
      let base = parseUnary();
      if (peek() === '^') {
        index++;
        const exp = parsePower();
        base = Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary(): number {
      if (peek() === '-') {
        index++;
        return -parseUnary();
      }
      if (peek() === '+') {
        index++;
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary(): number {
      if (peek() === '(') {
        index++;
        const val = parseExpression();
        if (peek() !== ')') throw new Error('Missing closing parenthesis');
        index++;
        return val;
      }
      const start = index;
      while (/[0-9.]/.test(peek())) index++;
      if (start === index) throw new Error('Unexpected token');
      const num = Number(str.slice(start, index));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      return num;
    }

    const evaluated = parseExpression();
    if (index !== str.length || !Number.isFinite(evaluated)) return null;
    const formatted = Number.isInteger(evaluated)
      ? evaluated.toLocaleString('en-US')
      : Number(evaluated.toFixed(6)).toString();
    return { expression: cleaned, result: formatted };
  } catch {
    return null;
  }
}

export function formatDisplayUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
    const truncated = cleanPath.length > 44 ? `${cleanPath.slice(0, 44)}…` : cleanPath;
    return `${parsed.hostname.replace(/^www\./, '')}${truncated}`;
  } catch {
    return rawUrl;
  }
}

export function extractDomainLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'Web';
  }
}

export function decodeBingRedirectUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const encoded = parsed.searchParams.get('u');
    if (encoded && encoded.startsWith('a1')) {
      const base64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      const decoded = Buffer.from(base64, 'base64')
        .toString('utf-8')
        .replace(/[\uFEFF\u200B-\u200D]/g, '')
        .trim();
      if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
        return decoded;
      }
    }
  } catch {
    // keep rawUrl
  }
  return rawUrl;
}

export function extractBingNewsRealUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const direct = parsed.searchParams.get('url');
    if (direct && (direct.startsWith('http://') || direct.startsWith('https://'))) {
      return direct;
    }
  } catch {
    // keep rawUrl
  }
  return rawUrl;
}

export function extractQueryKeywords(query: string): string[] {
  const cleaned = query
    .toLowerCase()
    .replace(/\bsite:[^\s]+/g, (m) => m.slice(5))
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
  const rawTokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  const meaningful = rawTokens.filter((t) => !STOP_WORDS.has(t) && !/^\d{4}$/.test(t));
  return meaningful.length > 0 ? meaningful : rawTokens;
}

export function isItemRelevantToQuery(query: string, item: Pick<SearchResultItem, 'title' | 'url' | 'snippet'>): boolean {
  const keywords = extractQueryKeywords(query);
  if (keywords.length === 0) return true;
  const haystack = `${item.title} ${item.url} ${item.snippet}`.toLowerCase();
  return keywords.some((kw) => {
    const root = kw.replace(/\.(com|org|net|io|dev|ai|co)$/i, '');
    return haystack.includes(kw) || (root.length >= 3 && haystack.includes(root));
  });
}

export function isResultSetRelevant(query: string, items: SearchResultItem[]): boolean {
  if (items.length === 0) return false;
  const sample = items.slice(0, 6);
  const matched = sample.filter((it) => isItemRelevantToQuery(query, it)).length;
  return matched >= Math.max(1, Math.ceil(sample.length * 0.4));
}

function isTechnicalQuery(query: string): boolean {
  return /\b(react|vue|angular|svelte|next\.?js|node\.?js|typescript|javascript|python|rust|golang|java|c\+\+|css|html|sql|postgres|docker|kubernetes|git|github|npm|api|sdk|docs|documentation|tutorial|error|exception|linux|bash|tailwind|vite|webpack|firebase|graphql|http|regex|algorithm|code|programming|developer|library|framework|stackoverflow)\b/i.test(
    query
  );
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDuckDuckGoHtmlResults(
  query: string,
  acceptLanguage: string
): Promise<SearchResultItem[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          'Accept-Language': acceptLanguage,
          Accept: 'text/html,application/xhtml+xml',
        },
      },
      4500
    );
    if (res.status !== 200) return [];
    const html = await res.text();
    const items: SearchResultItem[] = [];

    const blocks = html.split(/<div[^>]+class="[^"]*\bresult\s+results_links\b[^"]*"[^>]*>/i).slice(1);
    for (const block of blocks) {
      if (items.length >= 10) break;
      const linkMatch =
        block.match(/<a[^>]+class="[^"]*\bresult__a\b[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i) ||
        block.match(/<a[^>]+href="([^"]+)"[^>]+class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;

      let href = decodeHtmlEntities(linkMatch[1]);
      if (href.includes('uddg=')) {
        try {
          const parsedRedirect = new URL(
            href.startsWith('//') ? `https:${href}` : href,
            'https://duckduckgo.com'
          );
          const uddg = parsedRedirect.searchParams.get('uddg');
          if (uddg) href = uddg;
        } catch {
          // keep original
        }
      }
      if (!href.startsWith('http://') && !href.startsWith('https://')) continue;
      if (href.includes('duckduckgo.com/y.js')) continue;

      const title = decodeHtmlEntities(
        linkMatch[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      );
      const snippetMatch = block.match(
        /<(?:a|div)[^>]+class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i
      );
      const snippet = snippetMatch
        ? decodeHtmlEntities(snippetMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
        : '';
      if (!title) continue;

      items.push({
        id: `ddg-${items.length}`,
        title,
        url: href,
        displayUrl: formatDisplayUrl(href),
        snippet: snippet || `Visit ${title} on ${extractDomainLabel(href)}.`,
        source: extractDomainLabel(href),
      });
    }
    return isResultSetRelevant(query, items) ? items : [];
  } catch {
    return [];
  }
}

async function fetchBingWebResults(
  query: string,
  acceptLanguage: string
): Promise<SearchResultItem[]> {
  try {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=en-US&cc=US`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          'Accept-Language': acceptLanguage,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      },
      4500
    );
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split(/<li[^>]+class="[^"]*\bb_algo\b[^"]*"[^>]*>/i).slice(1);
    const items: SearchResultItem[] = [];

    for (const block of blocks) {
      if (items.length >= 10) break;
      const linkMatch = block.match(
        /<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
      );
      if (!linkMatch) continue;
      const rawHref = decodeHtmlEntities(linkMatch[1]);
      const realUrl = decodeBingRedirectUrl(rawHref);
      if (!realUrl.startsWith('http://') && !realUrl.startsWith('https://')) continue;
      if (/^https?:\/\/(www\.)?bing\.com\/ck\//i.test(realUrl)) continue;

      const title = decodeHtmlEntities(
        linkMatch[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      );
      const snippetMatch =
        block.match(/<div[^>]+class="[^"]*\bb_caption\b[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ||
        block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const snippet = snippetMatch
        ? decodeHtmlEntities(snippetMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
        : '';

      if (!title) continue;
      items.push({
        id: `bing-${items.length}`,
        title,
        url: realUrl,
        displayUrl: formatDisplayUrl(realUrl),
        snippet: snippet || `Explore ${title} at ${extractDomainLabel(realUrl)}.`,
        source: extractDomainLabel(realUrl),
      });
    }

    // Strict relevance gate discards anti-bot/honeypot SERPs cleanly
    if (!isResultSetRelevant(query, items)) {
      return [];
    }
    return items.filter((it) => isItemRelevantToQuery(query, it));
  } catch {
    return [];
  }
}

async function fetchBingNewsResults(query: string): Promise<SearchResultItem[]> {
  try {
    const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=en-US`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: 'application/rss+xml,application/xml,text/xml',
        },
      },
      4500
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const rawItems = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const items: SearchResultItem[] = [];

    for (const raw of rawItems) {
      if (items.length >= 10) break;
      const titleMatch = raw.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = raw.match(/<link>([\s\S]*?)<\/link>/i);
      const descMatch = raw.match(/<description>([\s\S]*?)<\/description>/i);
      const pubMatch = raw.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const sourceMatch = raw.match(/<News:Source>([\s\S]*?)<\/News:Source>/i);
      if (!titleMatch || !linkMatch) continue;

      const realUrl = extractBingNewsRealUrl(decodeHtmlEntities(linkMatch[1].trim()));
      if (!realUrl.startsWith('http://') && !realUrl.startsWith('https://')) continue;

      const title = decodeHtmlEntities(
        titleMatch[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim()
      );
      const snippet = descMatch
        ? decodeHtmlEntities(
            descMatch[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
          )
        : '';
      const sourceLabel = sourceMatch
        ? decodeHtmlEntities(sourceMatch[1].trim())
        : extractDomainLabel(realUrl);

      let publishedAt: string | undefined;
      if (pubMatch) {
        const parsedDate = new Date(pubMatch[1].trim());
        if (!Number.isNaN(parsedDate.getTime())) {
          publishedAt = parsedDate.toISOString().slice(0, 10);
        }
      }

      if (!title) continue;
      items.push({
        id: `bnews-${items.length}`,
        title,
        url: realUrl,
        displayUrl: formatDisplayUrl(realUrl),
        snippet: snippet || `Read full coverage on ${sourceLabel}.`,
        source: sourceLabel,
        publishedAt,
      });
    }

    return items;
  } catch {
    return [];
  }
}

async function fetchWikidataOfficialSites(query: string): Promise<SearchResultItem[]> {
  const cleanQuery = query.replace(/\bsite:[^\s]+/gi, '').trim();
  if (!cleanQuery || cleanQuery.split(/\s+/).length > 4) return [];

  const headers = {
    'User-Agent': 'VortexGXBrowser/1.0 (https://vortexgx.app)',
    Accept: 'application/json',
  };

  try {
    const searchRes = await fetchWithTimeout(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
        cleanQuery
      )}&language=en&format=json&limit=4`,
      { headers },
      3500
    );
    if (!searchRes.ok) return [];
    const searchJson = (await searchRes.json()) as {
      search?: Array<{ id: string; label?: string; description?: string }>;
    };
    const ids = (searchJson.search || []).map((e) => e.id).filter(Boolean);
    if (ids.length === 0) return [];

    const entRes = await fetchWithTimeout(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
        ids.join('|')
      )}&props=claims|labels|descriptions&languages=en&format=json`,
      { headers },
      3500
    );
    if (!entRes.ok) return [];
    const entJson = (await entRes.json()) as {
      entities?: Record<
        string,
        {
          labels?: { en?: { value?: string } };
          descriptions?: { en?: { value?: string } };
          claims?: { P856?: Array<{ mainsnak?: { datavalue?: { value?: string } } }> };
        }
      >;
    };

    const items: SearchResultItem[] = [];
    for (const id of ids) {
      const ent = entJson.entities?.[id];
      const officialUrl = ent?.claims?.P856?.[0]?.mainsnak?.datavalue?.value;
      if (!officialUrl || (!officialUrl.startsWith('http://') && !officialUrl.startsWith('https://'))) {
        continue;
      }
      const label = ent?.labels?.en?.value || cleanQuery;
      const desc = ent?.descriptions?.en?.value || `Official website for ${label}`;
      // Upgrade http:// to https:// for well-known official sites only when clean, otherwise preserve
      items.push({
        id: `official-${id}`,
        title: `${label} — Official Website`,
        url: officialUrl,
        displayUrl: formatDisplayUrl(officialUrl),
        snippet: `${desc.charAt(0).toUpperCase()}${desc.slice(1)}. Visit ${extractDomainLabel(officialUrl)}.`,
        source: 'Official Site',
      });
      if (items.length >= 1) break;
    }

    return items;
  } catch {
    return [];
  }
}

async function fetchGitHubWebResults(query: string): Promise<SearchResultItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&per_page=5`,
      {
        headers: {
          'User-Agent': 'VortexGXBrowser/1.0',
          Accept: 'application/vnd.github+json',
        },
      },
      3800
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      items?: Array<{
        id: number;
        full_name: string;
        name: string;
        html_url: string;
        homepage?: string | null;
        description?: string | null;
        stargazers_count?: number;
      }>;
    };
    const items: SearchResultItem[] = [];
    for (const repo of json.items || []) {
      const homepage = (repo.homepage || '').trim();
      if (
        homepage &&
        (homepage.startsWith('https://') || homepage.startsWith('http://')) &&
        !homepage.includes('github.com')
      ) {
        items.push({
          id: `gh-home-${repo.id}`,
          title: `${repo.name} — Official Project Site`,
          url: homepage,
          displayUrl: formatDisplayUrl(homepage),
          snippet:
            repo.description ||
            `Official website and documentation for ${repo.full_name}.`,
          source: extractDomainLabel(homepage),
        });
      }
      items.push({
        id: `gh-repo-${repo.id}`,
        title: `${repo.full_name} — GitHub`,
        url: repo.html_url,
        displayUrl: formatDisplayUrl(repo.html_url),
        snippet: `${repo.description || 'Open-source repository on GitHub.'}${
          repo.stargazers_count ? ` (${repo.stargazers_count.toLocaleString('en-US')} stars)` : ''
        }`,
        source: 'github.com',
      });
    }
    return items.slice(0, 4);
  } catch {
    return [];
  }
}

async function fetchMdnResults(query: string): Promise<SearchResultItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(query)}&size=4`,
      { headers: { Accept: 'application/json' } },
      3500
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      documents?: Array<{ mdn_url: string; title: string; summary?: string }>;
    };
    return (data.documents || []).slice(0, 3).map((doc, idx) => {
      const fullUrl = `https://developer.mozilla.org${doc.mdn_url}`;
      return {
        id: `mdn-${idx}`,
        title: `${doc.title} — MDN Web Docs`,
        url: fullUrl,
        displayUrl: formatDisplayUrl(fullUrl),
        snippet: doc.summary || `Official MDN documentation for ${doc.title}.`,
        source: 'developer.mozilla.org',
      };
    });
  } catch {
    return [];
  }
}

async function fetchStackOverflowResults(query: string): Promise<SearchResultItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(
        query
      )}&site=stackoverflow&pagesize=4`,
      { headers: { Accept: 'application/json' } },
      3800
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        question_id: number;
        title: string;
        link: string;
        answer_count?: number;
        score?: number;
        tags?: string[];
      }>;
    };
    return (data.items || []).slice(0, 3).map((q) => ({
      id: `so-${q.question_id}`,
      title: `${decodeHtmlEntities(q.title)} — Stack Overflow`,
      url: q.link,
      displayUrl: formatDisplayUrl(q.link),
      snippet: `${q.answer_count ?? 0} answers · score ${q.score ?? 0}${
        q.tags?.length ? ` · tags: ${q.tags.slice(0, 4).join(', ')}` : ''
      }`,
      source: 'stackoverflow.com',
    }));
  } catch {
    return [];
  }
}

async function fetchWikipediaResults(query: string): Promise<{
  results: SearchResultItem[];
  knowledgePanel: KnowledgePanel | null;
}> {
  const wikiHeaders = {
    'User-Agent': 'VortexGXBrowser/1.0 (https://vortexgx.app; browser@vortexgx.app)',
    Accept: 'application/json',
  };
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=6&utf8=1&format=json`;
    const res = await fetchWithTimeout(searchUrl, { headers: wikiHeaders }, 4000);
    if (!res.ok) return { results: [], knowledgePanel: null };
    const data = (await res.json()) as {
      query?: { search?: Array<{ pageid: number; title: string; snippet: string; timestamp?: string }> };
    };
    const rawList = data.query?.search || [];
    const results: SearchResultItem[] = rawList.map((entry, idx) => {
      const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(entry.title.replace(/ /g, '_'))}`;
      const cleanSnippet = decodeHtmlEntities(
        entry.snippet.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      );
      return {
        id: `wiki-${idx}-${entry.pageid}`,
        title: `${entry.title} — Wikipedia`,
        url: pageUrl,
        displayUrl: `en.wikipedia.org/wiki/${entry.title.replace(/ /g, '_')}`,
        snippet: cleanSnippet ? `${cleanSnippet}…` : `Wikipedia encyclopedia article on ${entry.title}.`,
        source: 'Wikipedia',
        publishedAt: entry.timestamp ? entry.timestamp.slice(0, 10) : undefined,
      };
    });

    let knowledgePanel: KnowledgePanel | null = null;
    if (rawList.length > 0 && isItemRelevantToQuery(query, { title: rawList[0].title, url: '', snippet: '' })) {
      const topTitle = rawList[0].title;
      try {
        const summaryRes = await fetchWithTimeout(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            topTitle.replace(/ /g, '_')
          )}`,
          { headers: wikiHeaders },
          3000
        );
        if (summaryRes.ok) {
          const summaryData = (await summaryRes.json()) as {
            title?: string;
            description?: string;
            extract?: string;
            content_urls?: { desktop?: { page?: string } };
          };
          if (summaryData.extract && summaryData.title) {
            knowledgePanel = {
              title: summaryData.title,
              subtitle: summaryData.description || 'Quick reference',
              summary: summaryData.extract,
              url:
                summaryData.content_urls?.desktop?.page ||
                `https://en.wikipedia.org/wiki/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`,
              source: 'Wikipedia',
            };
          }
        }
      } catch {
        // ignore optional summary failure
      }
    }

    return { results, knowledgePanel };
  } catch {
    return { results: [], knowledgePanel: null };
  }
}

async function fetchHackerNewsResults(query: string): Promise<SearchResultItem[]> {
  try {
    const res = await fetchWithTimeout(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=5`,
      {},
      3800
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      hits?: Array<{
        objectID: string;
        title?: string;
        url?: string;
        points?: number;
        num_comments?: number;
        created_at?: string;
      }>;
    };
    const items: SearchResultItem[] = [];
    for (const hit of data.hits || []) {
      const targetUrl = hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`;
      if (!hit.title) continue;
      const dateStr = hit.created_at ? hit.created_at.slice(0, 10) : '';
      items.push({
        id: `hn-${hit.objectID}`,
        title: hit.title,
        url: targetUrl,
        displayUrl: formatDisplayUrl(targetUrl),
        snippet: `Community discussion (${hit.points ?? 0} points · ${hit.num_comments ?? 0} comments).`,
        source: extractDomainLabel(targetUrl),
        publishedAt: dateStr,
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function performLiveSearch(params: {
  query: string;
  engine: SearchEngineId;
  tab: SearchTabFilter;
  region: string;
}): Promise<SearchResponsePayload> {
  const started = Date.now();
  const { query, engine, tab, region } = params;
  const cacheKey = `${engine}|${tab}|${region}|${query.trim().toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.payload, elapsedMs: Math.max(8, Date.now() - started) };
  }

  const regionMeta = VPN_REGIONS[region] || VPN_REGIONS.optimal;
  const instantCalc = tryEvaluateMath(query);
  const directSearchUrl =
    engine === 'duckduckgo'
      ? `https://duckduckgo.com/?q=${encodeURIComponent(query)}`
      : `https://www.google.com/search?q=${encodeURIComponent(query)}`;

  const liveSourcesUsed: string[] = [];
  const techQuery = isTechnicalQuery(query);

  if (tab === 'wiki') {
    const wikiData = await fetchWikipediaResults(query);
    if (wikiData.results.length > 0) liveSourcesUsed.push('Wikipedia');
    const payload: SearchResponsePayload = {
      engine,
      query,
      tab,
      region: regionMeta.label,
      elapsedMs: Math.max(12, Date.now() - started),
      results: wikiData.results.slice(0, 12),
      knowledgePanel: wikiData.knowledgePanel,
      instantCalc,
      directSearchUrl,
      liveSourcesUsed,
    };
    return payload;
  }

  if (tab === 'news') {
    const [bingNews, hnNews] = await Promise.all([
      fetchBingNewsResults(query),
      fetchHackerNewsResults(query),
    ]);
    if (bingNews.length > 0) liveSourcesUsed.push('Live Web News');
    if (hnNews.length > 0) liveSourcesUsed.push('Tech News');

    const seen = new Set<string>();
    const mergedNews: SearchResultItem[] = [];
    for (const item of [...bingNews, ...hnNews]) {
      const key = item.url.replace(/\/$/, '').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      mergedNews.push(item);
    }

    const payload: SearchResponsePayload = {
      engine,
      query,
      tab,
      region: regionMeta.label,
      elapsedMs: Math.max(12, Date.now() - started),
      results: mergedNews.slice(0, 12),
      knowledgePanel: null,
      instantCalc,
      directSearchUrl,
      liveSourcesUsed,
    };
    return payload;
  }

  // Standard "All Results" web search: prioritize REAL WEBSITES (Official Sites, DDG Web, Bing Web, Live Web News, Docs/Code) — never spam Wikipedia!
  const [officialSites, ddgWeb, bingWeb, bingNews, ghResults, mdnResults, soResults, wikiData] =
    await Promise.all([
      fetchWikidataOfficialSites(query),
      fetchDuckDuckGoHtmlResults(query, regionMeta.acceptLanguage),
      fetchBingWebResults(query, regionMeta.acceptLanguage),
      fetchBingNewsResults(query),
      techQuery ? fetchGitHubWebResults(query) : Promise.resolve([]),
      techQuery ? fetchMdnResults(query) : Promise.resolve([]),
      techQuery ? fetchStackOverflowResults(query) : Promise.resolve([]),
      fetchWikipediaResults(query),
    ]);

  if (officialSites.length > 0) liveSourcesUsed.push('Official Web Directory');
  if (ddgWeb.length > 0) liveSourcesUsed.push('DuckDuckGo Web Index');
  if (bingWeb.length > 0) liveSourcesUsed.push('Web Search Index');
  if (bingNews.length > 0) liveSourcesUsed.push('Live Web Coverage');
  if (ghResults.length > 0 || mdnResults.length > 0 || soResults.length > 0) {
    liveSourcesUsed.push('Developer Web');
  }

  const seenUrls = new Set<string>();
  const merged: SearchResultItem[] = [];

  const pushUnique = (list: SearchResultItem[], excludeWikipedia = true) => {
    for (const item of list) {
      const normalized = item.url.replace(/\/$/, '').toLowerCase();
      if (excludeWikipedia && /^https?:\/\/[a-z]+\.wikipedia\.org\//i.test(normalized)) {
        continue;
      }
      if (seenUrls.has(normalized)) continue;
      seenUrls.add(normalized);
      merged.push(item);
    }
  };

  // 1. Official websites right at the top when user searches a brand/service/framework
  pushUnique(officialSites, true);

  // 2. Primary real-web organic results
  if (engine === 'duckduckgo') {
    pushUnique(ddgWeb, true);
    pushUnique(bingWeb, true);
  } else {
    pushUnique(bingWeb, true);
    pushUnique(ddgWeb, true);
  }

  // 3. Technical docs/official project homepages when query is dev-related
  if (techQuery) {
    pushUnique(ghResults.filter((r) => r.id.startsWith('gh-home-')), true);
    pushUnique(mdnResults, true);
    pushUnique(soResults, true);
    pushUnique(ghResults.filter((r) => r.id.startsWith('gh-repo-')), true);
  }

  // 4. Real web articles & coverage from publishers across the web
  pushUnique(bingNews, true);

  // 5. Only include a single Wikipedia link at the bottom if very few real websites were found
  if (merged.length < 4 && wikiData.results.length > 0) {
    pushUnique(wikiData.results.slice(0, 2), false);
  }

  // 6. If still sparse (e.g. brand-new query), try GitHub repos as real websites
  if (merged.length < 4 && !techQuery) {
    const extraGh = await fetchGitHubWebResults(query);
    pushUnique(extraGh, true);
  }

  const payload: SearchResponsePayload = {
    engine,
    query,
    tab,
    region: regionMeta.label,
    elapsedMs: Math.max(12, Date.now() - started),
    results: merged.slice(0, 12),
    knowledgePanel: wikiData.knowledgePanel,
    instantCalc,
    directSearchUrl,
    liveSourcesUsed,
  };

  // Cache non-empty results for 3 minutes
  if (payload.results.length > 0) {
    if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, payload });
  }

  return payload;
}

export async function fetchSearchSuggestions(
  query: string,
  engine: SearchEngineId = 'google'
): Promise<string[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  try {
    const suggestUrl =
      engine === 'duckduckgo'
        ? `https://duckduckgo.com/ac/?q=${encodeURIComponent(trimmed)}&type=list`
        : `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(
            trimmed
          )}`;
    const res = await fetchWithTimeout(suggestUrl, {}, 2200);
    if (!res.ok) return [];
    const data = (await res.json()) as [string, string[]];
    return Array.isArray(data[1]) ? data[1].slice(0, 6) : [];
  } catch {
    return [];
  }
}
