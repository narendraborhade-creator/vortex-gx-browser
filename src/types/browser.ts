export type SearchEngineId = 'google' | 'duckduckgo';
export type WindowMode = 'normal' | 'private';
export type WorkspaceId = 'main' | 'work' | 'research';
export type AccentThemeId = 'crimson' | 'violet' | 'cyan' | 'emerald' | 'amber';
export type SidebarPanelId = 'none' | 'theme' | 'passwords' | 'bookmarks' | 'history' | 'limiter' | 'settings';
export type SearchTabFilter = 'all' | 'news' | 'wiki';
export type TabGroupColorId = 'crimson' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'blue' | 'pink';

export interface TabGroup {
  id: string;
  name: string;
  color: TabGroupColorId;
  collapsed: boolean;
}

export interface HistoryEntry {
  url: string;
  title: string;
  engine?: SearchEngineId;
  query?: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string; // e.g., 'vortex://start', 'vortex://search?engine=google&q=...', or 'https://...'
  history: HistoryEntry[];
  historyIndex: number;
  isLoading: boolean;
  readerMode: boolean;
  blockedTrackersOnPage: number;
  hibernated: boolean;
  lastActiveAt: number;
  groupId?: string;
}

export interface Workspace {
  id: WorkspaceId;
  name: string;
  description: string;
  tabs: BrowserTab[];
  activeTabId: string;
  tabGroups: TabGroup[];
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  folder: 'Bookmarks Bar' | 'Work' | 'Reading List';
  createdAt: number;
}

export interface SpeedDialItem {
  id: string;
  title: string;
  url: string;
  shortCode: string;
  accent: string;
}

export interface BrowsingHistoryRecord {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
  engine?: SearchEngineId;
}

export interface VpnRegionOption {
  id: string;
  label: string;
  shortLabel: string;
  countryCode: string;
  exitIp: string;
}

export interface VpnState {
  enabled: boolean;
  regionId: string;
  bypassSearchEngines: boolean;
  autoConnectPrivate: boolean;
  bytesTransferred: number;
  connectedSince: number | null;
}

export interface PerformanceSettings {
  adTrackerBlocker: boolean;
  autoHibernateMinutes: number; // 0 = off, 5, 15, 30
  ramLimitGb: number;
  cpuLimitPercent: number;
  networkLimitMbps: number;
  ramLimiterActive: boolean;
  cpuLimiterActive: boolean;
  networkLimiterActive: boolean;
}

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

export interface ReaderArticle {
  title: string;
  byline: string;
  siteName: string;
  url: string;
  blocks: Array<{ type: 'h1' | 'h2' | 'p' | 'li'; text: string }>;
  wordCount: number;
}
