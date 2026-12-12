import type {
  AccentThemeId,
  BookmarkItem,
  BrowserTab,
  HistoryEntry,
  PerformanceSettings,
  SearchEngineId,
  SpeedDialItem,
  VpnRegionOption,
  VpnState,
  Workspace,
} from '../types/browser';

export const VORTEX_START_URL = 'vortex://start';
export const VORTEX_PRIVATE_START_URL = 'vortex://private';

export const ACCENT_THEMES: Record<
  AccentThemeId,
  { name: string; hex: string; softBg: string; border: string; ring: string }
> = {
  crimson: {
    name: 'GX Crimson',
    hex: '#FA1E4E',
    softBg: 'rgba(250, 30, 78, 0.14)',
    border: 'rgba(250, 30, 78, 0.45)',
    ring: 'rgba(250, 30, 78, 0.35)',
  },
  violet: {
    name: 'Stealth Violet',
    hex: '#8B5CF6',
    softBg: 'rgba(139, 92, 246, 0.14)',
    border: 'rgba(139, 92, 246, 0.45)',
    ring: 'rgba(139, 92, 246, 0.35)',
  },
  cyan: {
    name: 'Arctic Cyan',
    hex: '#06B6D4',
    softBg: 'rgba(6, 182, 212, 0.14)',
    border: 'rgba(6, 182, 212, 0.45)',
    ring: 'rgba(6, 182, 212, 0.35)',
  },
  emerald: {
    name: 'Signal Emerald',
    hex: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.45)',
    ring: 'rgba(16, 185, 129, 0.35)',
  },
  amber: {
    name: 'Solar Amber',
    hex: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.45)',
    ring: 'rgba(245, 158, 11, 0.35)',
  },
};

export const VPN_REGION_LIST: VpnRegionOption[] = [
  {
    id: 'optimal',
    label: 'Optimal Location',
    shortLabel: 'Optimal',
    countryCode: 'NL',
    exitIp: '185.216.34.92',
  },
  {
    id: 'americas_ny',
    label: 'Americas — New York',
    shortLabel: 'US-NY',
    countryCode: 'US',
    exitIp: '198.54.132.47',
  },
  {
    id: 'europe_ams',
    label: 'Europe — Amsterdam',
    shortLabel: 'EU-AMS',
    countryCode: 'NL',
    exitIp: '185.216.34.118',
  },
  {
    id: 'europe_zur',
    label: 'Europe — Zurich',
    shortLabel: 'EU-ZUR',
    countryCode: 'CH',
    exitIp: '178.197.248.61',
  },
  {
    id: 'asia_sgp',
    label: 'Asia — Singapore',
    shortLabel: 'AS-SGP',
    countryCode: 'SG',
    exitIp: '103.214.20.84',
  },
  {
    id: 'asia_tyo',
    label: 'Asia — Tokyo',
    shortLabel: 'AS-TYO',
    countryCode: 'JP',
    exitIp: '153.126.194.29',
  },
];

export const DEFAULT_SPEED_DIAL: SpeedDialItem[] = [
  {
    id: 'sd-wiki',
    title: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    shortCode: 'W',
    accent: '#E4E4E7',
  },
  {
    id: 'sd-hn',
    title: 'Hacker News',
    url: 'https://news.ycombinator.com',
    shortCode: 'HN',
    accent: '#F97316',
  },
  {
    id: 'sd-mdn',
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/',
    shortCode: 'MDN',
    accent: '#38BDF8',
  },
  {
    id: 'sd-github',
    title: 'GitHub',
    url: 'https://github.com/explore',
    shortCode: 'GH',
    accent: '#A1A1AA',
  },
  {
    id: 'sd-example',
    title: 'Example Domain',
    url: 'https://example.com',
    shortCode: 'EX',
    accent: '#10B981',
  },
  {
    id: 'sd-arxiv',
    title: 'arXiv Research',
    url: 'https://arxiv.org',
    shortCode: 'aX',
    accent: '#FA1E4E',
  },
];

export const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  {
    id: 'bm-1',
    title: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    folder: 'Bookmarks Bar',
    createdAt: Date.now() - 4000,
  },
  {
    id: 'bm-2',
    title: 'Hacker News',
    url: 'https://news.ycombinator.com',
    folder: 'Bookmarks Bar',
    createdAt: Date.now() - 3000,
  },
  {
    id: 'bm-3',
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/',
    folder: 'Bookmarks Bar',
    createdAt: Date.now() - 2000,
  },
  {
    id: 'bm-4',
    title: 'Example Domain',
    url: 'https://example.com',
    folder: 'Bookmarks Bar',
    createdAt: Date.now() - 1000,
  },
  {
    id: 'bm-5',
    title: 'arXiv Computer Science',
    url: 'https://arxiv.org/list/cs/recent',
    folder: 'Work',
    createdAt: Date.now(),
  },
];

export const DEFAULT_VPN_STATE: VpnState = {
  enabled: false,
  regionId: 'optimal',
  bypassSearchEngines: false,
  autoConnectPrivate: true,
  bytesTransferred: 0,
  connectedSince: null,
};

export const DEFAULT_PERFORMANCE: PerformanceSettings = {
  adTrackerBlocker: true,
  autoHibernateMinutes: 15,
  ramLimitGb: 4,
  cpuLimitPercent: 50,
  networkLimitMbps: 100,
  ramLimiterActive: false,
  cpuLimiterActive: false,
  networkLimiterActive: false,
};

export interface ParsedOmniboxTarget {
  url: string;
  title: string;
  kind: 'start' | 'private' | 'search' | 'web';
  engine?: SearchEngineId;
  query?: string;
}

export function buildSearchInternalUrl(query: string, engine: SearchEngineId): string {
  const params = new URLSearchParams();
  params.set('engine', engine);
  params.set('q', query);
  return `vortex://search?${params.toString()}`;
}

export function parseSearchInternalUrl(
  url: string
): { query: string; engine: SearchEngineId } | null {
  if (!url.startsWith('vortex://search?')) return null;
  const queryString = url.slice('vortex://search?'.length);
  const params = new URLSearchParams(queryString);
  const q = params.get('q')?.trim() || '';
  const engine: SearchEngineId =
    params.get('engine') === 'duckduckgo' ? 'duckduckgo' : 'google';
  if (!q) return null;
  return { query: q, engine };
}

function matchSearchPortalUrl(parsed: URL): ParsedOmniboxTarget | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathname = parsed.pathname.replace(/\/+$/, '');

  if (host === 'google.com' || host === 'google.co.in' || host === 'google.co.uk') {
    const q = parsed.searchParams.get('q')?.trim();
    if (q) {
      return {
        url: buildSearchInternalUrl(q, 'google'),
        title: `${q} — Google`,
        kind: 'search',
        engine: 'google',
        query: q,
      };
    }
    if (pathname === '' || pathname === '/search' || pathname === '/webhp') {
      return {
        url: VORTEX_START_URL,
        title: 'Speed Dial',
        kind: 'start',
        engine: 'google',
      };
    }
  }

  if (host === 'duckduckgo.com' || host === 'html.duckduckgo.com') {
    const q = parsed.searchParams.get('q')?.trim();
    if (q) {
      return {
        url: buildSearchInternalUrl(q, 'duckduckgo'),
        title: `${q} — DuckDuckGo`,
        kind: 'search',
        engine: 'duckduckgo',
        query: q,
      };
    }
    if (pathname === '' || pathname === '/html') {
      return {
        url: VORTEX_START_URL,
        title: 'Speed Dial',
        kind: 'start',
        engine: 'duckduckgo',
      };
    }
  }

  return null;
}

export function parseOmniboxInput(
  rawInput: string,
  defaultEngine: SearchEngineId,
  options?: { preserveDirectPortal?: boolean }
): ParsedOmniboxTarget {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === VORTEX_START_URL) {
    return { url: VORTEX_START_URL, title: 'Speed Dial', kind: 'start' };
  }
  if (trimmed === VORTEX_PRIVATE_START_URL) {
    return { url: VORTEX_PRIVATE_START_URL, title: 'Private Start', kind: 'private' };
  }

  // Internal search URL passthrough
  const internalSearch = parseSearchInternalUrl(trimmed);
  if (internalSearch) {
    return {
      url: trimmed,
      title: `${internalSearch.query} — ${internalSearch.engine === 'duckduckgo' ? 'DuckDuckGo' : 'Google'}`,
      kind: 'search',
      engine: internalSearch.engine,
      query: internalSearch.query,
    };
  }

  // Bang shortcuts for work speed
  const bangMatch = trimmed.match(/^!([a-z]+)\s+(.+)$/i);
  if (bangMatch) {
    const bang = bangMatch[1].toLowerCase();
    const rest = bangMatch[2].trim();
    if (bang === 'g' || bang === 'google') {
      return {
        url: buildSearchInternalUrl(rest, 'google'),
        title: `${rest} — Google`,
        kind: 'search',
        engine: 'google',
        query: rest,
      };
    }
    if (bang === 'ddg' || bang === 'd' || bang === 'duck') {
      return {
        url: buildSearchInternalUrl(rest, 'duckduckgo'),
        title: `${rest} — DuckDuckGo`,
        kind: 'search',
        engine: 'duckduckgo',
        query: rest,
      };
    }
    if (bang === 'w' || bang === 'wiki') {
      const target = `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(rest)}`;
      return { url: target, title: `Wikipedia: ${rest}`, kind: 'web' };
    }
    if (bang === 'gh' || bang === 'github') {
      const target = `https://github.com/search?q=${encodeURIComponent(rest)}`;
      return { url: target, title: `GitHub: ${rest}`, kind: 'web' };
    }
    if (bang === 'mdn') {
      const target = `https://developer.mozilla.org/en-US/search?q=${encodeURIComponent(rest)}`;
      return { url: target, title: `MDN: ${rest}`, kind: 'web' };
    }
  }

  // Explicit http/https URL
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!options?.preserveDirectPortal) {
        const portalMatch = matchSearchPortalUrl(parsed);
        if (portalMatch) return portalMatch;
      }
      return {
        url: parsed.href,
        title: parsed.hostname.replace(/^www\./, ''),
        kind: 'web',
      };
    } catch {
      // fall through to search
    }
  }

  // Domain-like input (no spaces, valid TLD)
  const looksLikeDomain =
    !/\s/.test(trimmed) &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?(\/.*)?$/i.test(trimmed) &&
    !/^[0-9.]+$/.test(trimmed);

  if (looksLikeDomain) {
    try {
      const withHttps = new URL(`https://${trimmed}`);
      if (!options?.preserveDirectPortal) {
        const portalMatch = matchSearchPortalUrl(withHttps);
        if (portalMatch) return portalMatch;
      }
      return {
        url: withHttps.href,
        title: withHttps.hostname.replace(/^www\./, ''),
        kind: 'web',
      };
    } catch {
      // fall through to search
    }
  }

  // Otherwise run search on the active engine
  const engineLabel = defaultEngine === 'duckduckgo' ? 'DuckDuckGo' : 'Google';
  return {
    url: buildSearchInternalUrl(trimmed, defaultEngine),
    title: `${trimmed} — ${engineLabel}`,
    kind: 'search',
    engine: defaultEngine,
    query: trimmed,
  };
}

export function createTab(
  initialUrl: string = VORTEX_START_URL,
  title?: string,
  id?: string
): BrowserTab {
  const isPrivateStart = initialUrl === VORTEX_PRIVATE_START_URL;
  const resolvedTitle =
    title || (isPrivateStart ? 'Private Start' : initialUrl === VORTEX_START_URL ? 'Speed Dial' : extractHostname(initialUrl));
  const entry: HistoryEntry = {
    url: initialUrl,
    title: resolvedTitle,
  };
  return {
    id: id || `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: resolvedTitle,
    url: initialUrl,
    history: [entry],
    historyIndex: 0,
    isLoading: false,
    readerMode: false,
    blockedTrackersOnPage: 0,
    hibernated: false,
    lastActiveAt: Date.now(),
  };
}

export function createInitialWorkspaces(): Workspace[] {
  const mainTab = createTab(VORTEX_START_URL, 'Speed Dial', 'tab-main-1');
  const workTab = createTab(VORTEX_START_URL, 'Speed Dial', 'tab-work-1');
  const researchTab = createTab(VORTEX_START_URL, 'Speed Dial', 'tab-research-1');

  return [
    {
      id: 'main',
      name: 'Main',
      description: 'Daily browsing & speed dial',
      tabs: [mainTab],
      tabGroups: [],
      activeTabId: mainTab.id,
    },
    {
      id: 'work',
      name: 'Work',
      description: 'Docs, code & focused tasks',
      tabs: [workTab],
      tabGroups: [],
      activeTabId: workTab.id,
    },
    {
      id: 'research',
      name: 'Research',
      description: 'Deep reading & references',
      tabs: [researchTab],
      tabGroups: [],
      activeTabId: researchTab.id,
    },
  ];
}

export function navigateTabHistory(tab: BrowserTab, nextEntry: HistoryEntry): BrowserTab {
  const truncatedHistory = tab.history.slice(0, tab.historyIndex + 1);
  const current = truncatedHistory[truncatedHistory.length - 1];
  if (current && current.url === nextEntry.url) {
    return {
      ...tab,
      title: nextEntry.title || tab.title,
      readerMode: false,
      hibernated: false,
      lastActiveAt: Date.now(),
    };
  }
  const updatedHistory = [...truncatedHistory, nextEntry];
  return {
    ...tab,
    url: nextEntry.url,
    title: nextEntry.title,
    history: updatedHistory,
    historyIndex: updatedHistory.length - 1,
    isLoading: nextEntry.url.startsWith('http'),
    readerMode: false,
    blockedTrackersOnPage: 0,
    hibernated: false,
    lastActiveAt: Date.now(),
  };
}

export function goBackTab(tab: BrowserTab): BrowserTab {
  if (tab.historyIndex <= 0) return tab;
  const nextIndex = tab.historyIndex - 1;
  const target = tab.history[nextIndex];
  return {
    ...tab,
    url: target.url,
    title: target.title,
    historyIndex: nextIndex,
    isLoading: target.url.startsWith('http'),
    readerMode: false,
    hibernated: false,
    lastActiveAt: Date.now(),
  };
}

export function goForwardTab(tab: BrowserTab): BrowserTab {
  if (tab.historyIndex >= tab.history.length - 1) return tab;
  const nextIndex = tab.historyIndex + 1;
  const target = tab.history[nextIndex];
  return {
    ...tab,
    url: target.url,
    title: target.title,
    historyIndex: nextIndex,
    isLoading: target.url.startsWith('http'),
    readerMode: false,
    hibernated: false,
    lastActiveAt: Date.now(),
  };
}

export function extractHostname(rawUrl: string): string {
  if (rawUrl === VORTEX_START_URL) return 'Speed Dial';
  if (rawUrl === VORTEX_PRIVATE_START_URL) return 'Private Start';
  const searchInfo = parseSearchInternalUrl(rawUrl);
  if (searchInfo) {
    return searchInfo.engine === 'duckduckgo' ? 'duckduckgo.com' : 'google.com';
  }
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function formatOmniboxDisplay(url: string): string {
  if (url === VORTEX_START_URL || url === VORTEX_PRIVATE_START_URL) {
    return '';
  }
  const searchInfo = parseSearchInternalUrl(url);
  if (searchInfo) {
    return searchInfo.query;
  }
  return url;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return idx === 0 ? `${Math.round(value)} B` : `${value.toFixed(1)} ${units[idx]}`;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatBrowserDateTime(date: Date = new Date()): {
  dateLabel: string;
  timeLabel: string;
} {
  const dateLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return { dateLabel, timeLabel };
}

export function formatHistoryTimestamp(timestampMs: number, nowMs: number = Date.now()): string {
  const target = new Date(timestampMs);
  const now = new Date(nowMs);
  if (Number.isNaN(target.getTime())) return '';

  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(target);

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000);

  if (diffDays === 0) return `Today · ${time}`;
  if (diffDays === 1) return `Yesterday · ${time}`;

  const datePart = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(target);
  return `${datePart} · ${time}`;
}

