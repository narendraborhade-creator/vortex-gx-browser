import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Moon } from 'lucide-react';
import type {
  AccentThemeId,
  BookmarkItem,
  BrowserTab,
  BrowsingHistoryRecord,
  PerformanceSettings,
  SearchEngineId,
  SidebarPanelId,
  SpeedDialItem,
  TabGroup,
  TabGroupColorId,
  VpnState,
  WindowMode,
  Workspace,
  WorkspaceId,
} from './types/browser';
import {
  ACCENT_THEMES,
  buildSearchInternalUrl,
  createInitialWorkspaces,
  createTab,
  DEFAULT_BOOKMARKS,
  DEFAULT_PERFORMANCE,
  DEFAULT_SPEED_DIAL,
  DEFAULT_VPN_STATE,
  extractHostname,
  goBackTab,
  goForwardTab,
  isSafeHttpUrl,
  navigateTabHistory,
  parseOmniboxInput,
  parseSearchInternalUrl,
  VORTEX_PRIVATE_START_URL,
  VORTEX_START_URL,
} from './utils/browserEngine';
import {
  auth,
  formatAuthError,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  ensureUserProfile,
  loadUserCloudBundle,
  syncBookmarkCreate,
  syncBookmarkDelete,
  syncHistoryAdd,
  syncHistoryClear,
  syncHistoryDelete,
  syncShortcutCreate,
  syncShortcutDelete,
  updateCloudPreferences,
} from './services/cloudSync';
import {
  computeThemeTokens,
  DEFAULT_CUSTOM_THEME,
  hexToRgb,
  rgbToHex,
  sanitizeCustomThemeConfig,
  THEME_PRESETS,
  type CustomThemeConfig,
  type SavedCustomTheme,
} from './utils/themeEngine';
import {
  assignTabToGroup,
  createTabGroup,
  deleteTabGroup,
  pruneEmptyGroups,
  toggleGroupCollapsed,
  ungroupTab,
  updateTabGroupMeta,
} from './utils/tabGroups';
import { doesEntryMatchUrl, type PasswordEntry } from './utils/passwordVault';
import { SidebarRail } from './components/SidebarRail';
import { SidebarDrawer } from './components/SidebarDrawer';
import { TabStrip } from './components/TabStrip';
import { AddressToolbar } from './components/AddressToolbar';
import { VpnPopover } from './components/VpnPopover';
import { AccountPopover } from './components/AccountPopover';
import { BrowserMenuPopover } from './components/BrowserMenuPopover';
import { StartPage } from './components/StartPage';
import { SearchResultsView } from './components/SearchResultsView';
import { WebViewport, type AutofillPayload } from './components/WebViewport';
import { isClientYouTubeUrl, YouTubeViewport } from './components/YouTubeViewport';

const STORAGE_KEY = 'vortex_gx_browser_state_v1';

interface PersistedBrowserData {
  searchEngine: SearchEngineId;
  accentTheme: AccentThemeId;
  customTheme?: CustomThemeConfig;
  savedThemes?: SavedCustomTheme[];
  showBookmarksBar: boolean;
  showWallpaper: boolean;
  bookmarks: BookmarkItem[];
  speedDial: SpeedDialItem[];
  history: BrowsingHistoryRecord[];
  vpn: VpnState;
  performance: PerformanceSettings;
}

function loadPersistedState(): Partial<PersistedBrowserData> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<PersistedBrowserData>;
  } catch {
    return {};
  }
}

function createProxySessionId(prefix: 'norm' | 'priv'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `vx_${prefix}_${rand}`.slice(0, 48);
}

export default function App() {
  const initialPersisted = useRef<Partial<PersistedBrowserData> | null>(null);
  if (initialPersisted.current === null) {
    initialPersisted.current = loadPersistedState();
  }
  const saved = initialPersisted.current;

  const [windowMode, setWindowMode] = useState<WindowMode>('normal');
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => createInitialWorkspaces());
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<WorkspaceId>('main');

  // Private window tabs & tab groups live strictly in React memory — never persisted to localStorage
  const [privateTabs, setPrivateTabs] = useState<BrowserTab[]>(() => [
    createTab(VORTEX_PRIVATE_START_URL, 'Private Start', 'tab-private-1'),
  ]);
  const [privateTabGroups, setPrivateTabGroups] = useState<TabGroup[]>([]);
  const [activePrivateTabId, setActivePrivateTabId] = useState<string>('tab-private-1');

  // Isolated proxy cookie-jar session IDs (Normal vs ephemeral Private Window)
  const [normalSessionId] = useState<string>(() => createProxySessionId('norm'));
  const [privateSessionId, setPrivateSessionId] = useState<string>(() =>
    createProxySessionId('priv')
  );

  const [searchEngine, setSearchEngine] = useState<SearchEngineId>(
    saved.searchEngine === 'duckduckgo' ? 'duckduckgo' : 'google'
  );
  const [accentTheme, setAccentTheme] = useState<AccentThemeId>(
    saved.accentTheme && ACCENT_THEMES[saved.accentTheme] ? saved.accentTheme : 'crimson'
  );
  const [customTheme, setCustomTheme] = useState<CustomThemeConfig>(() => {
    if (saved.customTheme) {
      return sanitizeCustomThemeConfig(saved.customTheme);
    }
    const matchingPreset = THEME_PRESETS.find((p) => p.id === saved.accentTheme);
    if (matchingPreset) {
      return {
        presetId: matchingPreset.id,
        accentRgb: { ...matchingPreset.accentRgb },
        bgRgb: { ...matchingPreset.bgRgb },
        bgDepth: matchingPreset.bgDepth,
        glowIntensity: matchingPreset.glowIntensity,
      };
    }
    return DEFAULT_CUSTOM_THEME;
  });
  const [savedThemes, setSavedThemes] = useState<SavedCustomTheme[]>(() =>
    Array.isArray(saved.savedThemes) ? saved.savedThemes.slice(0, 6) : []
  );
  const [showBookmarksBar, setShowBookmarksBar] = useState<boolean>(
    saved.showBookmarksBar ?? true
  );
  const [showWallpaper, setShowWallpaper] = useState<boolean>(saved.showWallpaper ?? true);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(
    Array.isArray(saved.bookmarks) && saved.bookmarks.length > 0
      ? saved.bookmarks
      : DEFAULT_BOOKMARKS
  );
  const [speedDial, setSpeedDial] = useState<SpeedDialItem[]>(
    Array.isArray(saved.speedDial) && saved.speedDial.length > 0
      ? saved.speedDial
      : DEFAULT_SPEED_DIAL
  );
  const [history, setHistory] = useState<BrowsingHistoryRecord[]>(
    Array.isArray(saved.history) ? saved.history : []
  );
  const [vpn, setVpn] = useState<VpnState>(
    saved.vpn ? { ...DEFAULT_VPN_STATE, ...saved.vpn } : DEFAULT_VPN_STATE
  );
  const [performance, setPerformance] = useState<PerformanceSettings>(
    saved.performance ? { ...DEFAULT_PERFORMANCE, ...saved.performance } : DEFAULT_PERFORMANCE
  );

  const [activePanel, setActivePanel] = useState<SidebarPanelId>('none');
  const [vpnPopoverOpen, setVpnPopoverOpen] = useState(false);
  const [accountPopoverOpen, setAccountPopoverOpen] = useState(false);
  const [browserMenuOpen, setBrowserMenuOpen] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [totalBlockedTrackers, setTotalBlockedTrackers] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [autofillRequest, setAutofillRequest] = useState<AutofillPayload | null>(null);
  const [autofillStatus, setAutofillStatus] = useState<string | null>(null);

  // Firebase Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const profileReadyUidRef = useRef<string | null>(null);
  const latestPrefsRef = useRef({
    searchEngine,
    accentTheme,
    showBookmarksBar,
    showWallpaper,
    customAccentHex: rgbToHex(customTheme.accentRgb),
    customBgHex: rgbToHex(customTheme.bgRgb),
    glowIntensity: customTheme.glowIntensity,
    bgDepth: customTheme.bgDepth,
  });
  latestPrefsRef.current = {
    searchEngine,
    accentTheme,
    showBookmarksBar,
    showWallpaper,
    customAccentHex: rgbToHex(customTheme.accentRgb),
    customBgHex: rgbToHex(customTheme.bgRgb),
    glowIntensity: customTheme.glowIntensity,
    bgDepth: customTheme.bgDepth,
  };

  const omniboxInputRef = useRef<HTMLInputElement | null>(null);

  // Compute and apply live CSS theme variables across root document
  const themeTokens = computeThemeTokens(customTheme, windowMode === 'private');
  useEffect(() => {
    const root = document.documentElement;
    Object.entries(themeTokens.cssVars).forEach(([key, val]) => {
      root.style.setProperty(key, val);
    });
  }, [themeTokens]);

  // Subscribe to Firebase Authentication state and load synced user data
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);
      setSyncError(null);
      if (!nextUser) {
        profileReadyUidRef.current = null;
        setCloudSyncing(false);
        return;
      }

      setCloudSyncing(true);
      try {
        const ready = await ensureUserProfile(nextUser, latestPrefsRef.current);
        if (!ready) {
          profileReadyUidRef.current = null;
          setCloudSyncing(false);
          return;
        }
        profileReadyUidRef.current = nextUser.uid;
        const bundle = await loadUserCloudBundle(nextUser.uid);
        if (bundle.preferences) {
          setSearchEngine(bundle.preferences.searchEngine);
          setAccentTheme(bundle.preferences.accentTheme);
          setShowBookmarksBar(bundle.preferences.showBookmarksBar);
          setShowWallpaper(bundle.preferences.showWallpaper);
          const cloudAccentRgb = bundle.preferences.customAccentHex
            ? hexToRgb(bundle.preferences.customAccentHex)
            : null;
          const cloudBgRgb = bundle.preferences.customBgHex
            ? hexToRgb(bundle.preferences.customBgHex)
            : null;
          if (cloudAccentRgb || cloudBgRgb || bundle.preferences.glowIntensity !== undefined || bundle.preferences.bgDepth !== undefined) {
            setCustomTheme((prev) =>
              sanitizeCustomThemeConfig({
                ...prev,
                presetId: 'custom',
                accentRgb: cloudAccentRgb ?? prev.accentRgb,
                bgRgb: cloudBgRgb ?? prev.bgRgb,
                glowIntensity: bundle.preferences?.glowIntensity ?? prev.glowIntensity,
                bgDepth: bundle.preferences?.bgDepth ?? prev.bgDepth,
              })
            );
          }
        }
        if (bundle.bookmarks.length > 0) {
          setBookmarks(bundle.bookmarks);
        }
        if (bundle.speedDial.length > 0) {
          setSpeedDial(bundle.speedDial);
        }
        if (bundle.history.length > 0) {
          setHistory(bundle.history);
        }
      } catch (err) {
        console.error('Cloud sync load failed:', err);
        setSyncError('Cloud sync paused — local settings remain active.');
      } finally {
        setCloudSyncing(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Sync user preferences & custom RGB theme to Firestore when signed in (debounced 1.2s)
  useEffect(() => {
    if (!user || profileReadyUidRef.current !== user.uid) return;
    const timer = setTimeout(() => {
      void updateCloudPreferences(user.uid, {
        searchEngine,
        accentTheme,
        showBookmarksBar,
        showWallpaper,
        customAccentHex: rgbToHex(customTheme.accentRgb),
        customBgHex: rgbToHex(customTheme.bgRgb),
        glowIntensity: customTheme.glowIntensity,
        bgDepth: customTheme.bgDepth,
      })
        .then(() => setSyncError(null))
        .catch((err) => {
          console.error('Preference sync failed:', err);
          setSyncError('Cloud sync temporarily unavailable.');
        });
    }, 1200);
    return () => clearTimeout(timer);
  }, [user, searchEngine, accentTheme, showBookmarksBar, showWallpaper, customTheme]);

  const handleSignInGoogle = useCallback(async (forceAccountSelect = false) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle(forceAccountSelect);
      setAccountPopoverOpen(false);
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    setSyncError(null);
    try {
      profileReadyUidRef.current = null;
      await signOutUser();
    } catch (error) {
      setAuthError(formatAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSelectAccentPreset = useCallback((themeId: AccentThemeId) => {
    setAccentTheme(themeId);
    const preset = THEME_PRESETS.find((p) => p.id === themeId);
    if (preset) {
      setCustomTheme((prev) => ({
        ...prev,
        presetId: preset.id,
        accentRgb: { ...preset.accentRgb },
        bgRgb: { ...preset.bgRgb },
        bgDepth: preset.bgDepth,
        glowIntensity: preset.glowIntensity,
      }));
    }
  }, []);

  const handleChangeCustomTheme = useCallback((next: CustomThemeConfig) => {
    const sanitized = sanitizeCustomThemeConfig(next);
    setCustomTheme(sanitized);
    if (sanitized.presetId in ACCENT_THEMES) {
      setAccentTheme(sanitized.presetId as AccentThemeId);
    }
  }, []);

  const handleSaveCustomTheme = useCallback((name: string, config: CustomThemeConfig) => {
    const nextItem: SavedCustomTheme = {
      id: `custom-${Date.now()}`,
      name,
      config: sanitizeCustomThemeConfig(config),
    };
    setSavedThemes((prev) => [nextItem, ...prev].slice(0, 6));
  }, []);

  const handleDeleteSavedTheme = useCallback((id: string) => {
    setSavedThemes((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Persist Normal browser settings, custom RGB theme, bookmarks, speed dial & history (never private tabs)
  useEffect(() => {
    try {
      const payload: PersistedBrowserData = {
        searchEngine,
        accentTheme,
        customTheme,
        savedThemes,
        showBookmarksBar,
        showWallpaper,
        bookmarks,
        speedDial,
        history: history.slice(0, 120),
        vpn,
        performance,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    searchEngine,
    accentTheme,
    customTheme,
    savedThemes,
    showBookmarksBar,
    showWallpaper,
    bookmarks,
    speedDial,
    history,
    vpn,
    performance,
  ]);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const currentTabs = windowMode === 'private' ? privateTabs : activeWorkspace.tabs;
  const currentTabGroups =
    windowMode === 'private' ? privateTabGroups : activeWorkspace.tabGroups;
  const currentActiveTabId =
    windowMode === 'private' ? activePrivateTabId : activeWorkspace.activeTabId;
  const activeTab =
    currentTabs.find((t) => t.id === currentActiveTabId) || currentTabs[0];

  const accentHex = themeTokens.accentHex;

  const updateCurrentTab = useCallback(
    (updater: (tab: BrowserTab) => BrowserTab) => {
      if (windowMode === 'private') {
        setPrivateTabs((prev) =>
          prev.map((t) => (t.id === activePrivateTabId ? updater(t) : t))
        );
      } else {
        setWorkspaces((prev) =>
          prev.map((ws) =>
            ws.id === activeWorkspaceId
              ? {
                  ...ws,
                  tabs: ws.tabs.map((t) => (t.id === ws.activeTabId ? updater(t) : t)),
                }
              : ws
          )
        );
      }
    },
    [windowMode, activePrivateTabId, activeWorkspaceId]
  );

  const recordHistoryIfNormal = useCallback(
    (url: string, title: string, engine?: SearchEngineId) => {
      if (windowMode === 'private') return;
      if (url === VORTEX_START_URL || url === VORTEX_PRIVATE_START_URL) return;
      const entry: BrowsingHistoryRecord = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        url,
        visitedAt: Date.now(),
        engine,
      };
      setHistory((prev) => {
        const deduped = prev.filter((item) => item.url !== url);
        return [entry, ...deduped].slice(0, 120);
      });
      if (user && profileReadyUidRef.current === user.uid) {
        void syncHistoryAdd(user.uid, entry).catch((err) =>
          console.error('History sync failed:', err)
        );
      }
    },
    [windowMode, user]
  );

  const handleNavigate = useCallback(
    (
      rawInput: string,
      overrideEngine?: SearchEngineId,
      options?: { preserveDirectPortal?: boolean }
    ) => {
      const targetEngine = overrideEngine || searchEngine;
      const parsed = parseOmniboxInput(rawInput, targetEngine, options);
      if (parsed.kind === 'start' && parsed.engine) {
        setSearchEngine(parsed.engine);
      }
      const nextUrl =
        parsed.kind === 'start' && windowMode === 'private'
          ? VORTEX_PRIVATE_START_URL
          : parsed.url;
      updateCurrentTab((tab) =>
        navigateTabHistory(tab, {
          url: nextUrl,
          title: parsed.title,
          engine: parsed.engine,
          query: parsed.query,
        })
      );
      if (parsed.kind === 'search' || parsed.kind === 'web') {
        recordHistoryIfNormal(parsed.url, parsed.title, parsed.engine);
      }
    },
    [searchEngine, windowMode, updateCurrentTab, recordHistoryIfNormal]
  );

  const handleOpenInNewTab = useCallback(
    (url: string) => {
      const parsed = parseOmniboxInput(url, searchEngine);
      const nextTab = createTab(parsed.url, parsed.title);
      if (windowMode === 'private') {
        setPrivateTabs((prev) => [...prev, nextTab]);
        setActivePrivateTabId(nextTab.id);
      } else {
        setWorkspaces((prev) =>
          prev.map((ws) =>
            ws.id === activeWorkspaceId
              ? { ...ws, tabs: [...ws.tabs, nextTab], activeTabId: nextTab.id }
              : ws
          )
        );
      }
      recordHistoryIfNormal(parsed.url, parsed.title, parsed.engine);
    },
    [searchEngine, windowMode, activeWorkspaceId, recordHistoryIfNormal]
  );

  const handleNewTab = useCallback(() => {
    const startUrl = windowMode === 'private' ? VORTEX_PRIVATE_START_URL : VORTEX_START_URL;
    const nextTab = createTab(startUrl);
    if (windowMode === 'private') {
      setPrivateTabs((prev) => [...prev, nextTab]);
      setActivePrivateTabId(nextTab.id);
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === activeWorkspaceId
            ? { ...ws, tabs: [...ws.tabs, nextTab], activeTabId: nextTab.id }
            : ws
        )
      );
    }
  }, [windowMode, activeWorkspaceId]);

  const handleSelectTab = (tabId: string) => {
    if (windowMode === 'private') {
      setActivePrivateTabId(tabId);
      setPrivateTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, hibernated: false, lastActiveAt: Date.now() } : t))
      );
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === activeWorkspaceId
            ? {
                ...ws,
                activeTabId: tabId,
                tabs: ws.tabs.map((t) =>
                  t.id === tabId ? { ...t, hibernated: false, lastActiveAt: Date.now() } : t
                ),
              }
            : ws
        )
      );
    }
  };

  const handleCloseTab = (tabId: string) => {
    if (windowMode === 'private') {
      setPrivateTabs((prev) => {
        const remaining = prev.filter((t) => t.id !== tabId);
        if (remaining.length === 0) {
          const fresh = createTab(VORTEX_PRIVATE_START_URL, 'Private Start');
          setActivePrivateTabId(fresh.id);
          setPrivateTabGroups([]);
          return [fresh];
        }
        setPrivateTabGroups((gPrev) => pruneEmptyGroups(remaining, gPrev));
        if (activePrivateTabId === tabId) {
          setActivePrivateTabId(remaining[remaining.length - 1].id);
        }
        return remaining;
      });
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== activeWorkspaceId) return ws;
          const remaining = ws.tabs.filter((t) => t.id !== tabId);
          if (remaining.length === 0) {
            const fresh = createTab(VORTEX_START_URL, 'Speed Dial');
            return { ...ws, tabs: [fresh], tabGroups: [], activeTabId: fresh.id };
          }
          const nextActive =
            ws.activeTabId === tabId ? remaining[remaining.length - 1].id : ws.activeTabId;
          return {
            ...ws,
            tabs: remaining,
            tabGroups: pruneEmptyGroups(remaining, ws.tabGroups),
            activeTabId: nextActive,
          };
        })
      );
    }
  };

  // Tab Group handlers (Normal workspaces + Private window)
  const handleCreateGroupForTab = (tabId: string, name: string, color: TabGroupColorId) => {
    const newGroup = createTabGroup(name, color);
    if (windowMode === 'private') {
      setPrivateTabs((prev) => {
        const nextTabs = assignTabToGroup(prev, tabId, newGroup.id);
        setPrivateTabGroups((gPrev) => pruneEmptyGroups(nextTabs, [...gPrev, newGroup]));
        return nextTabs;
      });
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== activeWorkspaceId) return ws;
          const nextTabs = assignTabToGroup(ws.tabs, tabId, newGroup.id);
          return {
            ...ws,
            tabs: nextTabs,
            tabGroups: pruneEmptyGroups(nextTabs, [...ws.tabGroups, newGroup]),
          };
        })
      );
    }
  };

  const handleAssignTabToGroup = (tabId: string, groupId: string) => {
    if (windowMode === 'private') {
      setPrivateTabs((prev) => {
        const nextTabs = assignTabToGroup(prev, tabId, groupId);
        setPrivateTabGroups((gPrev) => pruneEmptyGroups(nextTabs, gPrev));
        return nextTabs;
      });
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== activeWorkspaceId) return ws;
          const nextTabs = assignTabToGroup(ws.tabs, tabId, groupId);
          return {
            ...ws,
            tabs: nextTabs,
            tabGroups: pruneEmptyGroups(nextTabs, ws.tabGroups),
          };
        })
      );
    }
  };

  const handleUngroupTab = (tabId: string) => {
    if (windowMode === 'private') {
      setPrivateTabs((prev) => {
        const nextTabs = ungroupTab(prev, tabId);
        setPrivateTabGroups((gPrev) => pruneEmptyGroups(nextTabs, gPrev));
        return nextTabs;
      });
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== activeWorkspaceId) return ws;
          const nextTabs = ungroupTab(ws.tabs, tabId);
          return {
            ...ws,
            tabs: nextTabs,
            tabGroups: pruneEmptyGroups(nextTabs, ws.tabGroups),
          };
        })
      );
    }
  };

  const handleToggleGroupCollapsed = (groupId: string) => {
    if (windowMode === 'private') {
      setPrivateTabGroups((prev) => toggleGroupCollapsed(prev, groupId));
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === activeWorkspaceId
            ? { ...ws, tabGroups: toggleGroupCollapsed(ws.tabGroups, groupId) }
            : ws
        )
      );
    }
  };

  const handleUpdateGroup = (
    groupId: string,
    patch: { name?: string; color?: TabGroupColorId }
  ) => {
    if (windowMode === 'private') {
      setPrivateTabGroups((prev) => updateTabGroupMeta(prev, groupId, patch));
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === activeWorkspaceId
            ? { ...ws, tabGroups: updateTabGroupMeta(ws.tabGroups, groupId, patch) }
            : ws
        )
      );
    }
  };

  const handleNewTabInGroup = (groupId: string) => {
    const startUrl = windowMode === 'private' ? VORTEX_PRIVATE_START_URL : VORTEX_START_URL;
    const nextTab = createTab(startUrl);
    if (windowMode === 'private') {
      setPrivateTabs((prev) => assignTabToGroup([...prev, nextTab], nextTab.id, groupId));
      setPrivateTabGroups((gPrev) =>
        gPrev.map((g) => (g.id === groupId ? { ...g, collapsed: false } : g))
      );
      setActivePrivateTabId(nextTab.id);
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== activeWorkspaceId) return ws;
          const nextTabs = assignTabToGroup([...ws.tabs, nextTab], nextTab.id, groupId);
          return {
            ...ws,
            tabs: nextTabs,
            tabGroups: ws.tabGroups.map((g) =>
              g.id === groupId ? { ...g, collapsed: false } : g
            ),
            activeTabId: nextTab.id,
          };
        })
      );
    }
  };

  const handleDeleteGroup = (groupId: string, closeMemberTabs: boolean) => {
    if (windowMode === 'private') {
      const result = deleteTabGroup(privateTabs, privateTabGroups, groupId, closeMemberTabs);
      if (result.tabs.length === 0) {
        const fresh = createTab(VORTEX_PRIVATE_START_URL, 'Private Start');
        setPrivateTabs([fresh]);
        setPrivateTabGroups([]);
        setActivePrivateTabId(fresh.id);
      } else {
        setPrivateTabs(result.tabs);
        setPrivateTabGroups(result.groups);
        if (!result.tabs.some((t) => t.id === activePrivateTabId)) {
          setActivePrivateTabId(result.tabs[result.tabs.length - 1].id);
        }
      }
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) => {
          if (ws.id !== activeWorkspaceId) return ws;
          const result = deleteTabGroup(ws.tabs, ws.tabGroups, groupId, closeMemberTabs);
          if (result.tabs.length === 0) {
            const fresh = createTab(VORTEX_START_URL, 'Speed Dial');
            return { ...ws, tabs: [fresh], tabGroups: [], activeTabId: fresh.id };
          }
          const nextActive = result.tabs.some((t) => t.id === ws.activeTabId)
            ? ws.activeTabId
            : result.tabs[result.tabs.length - 1].id;
          return {
            ...ws,
            tabs: result.tabs,
            tabGroups: result.groups,
            activeTabId: nextActive,
          };
        })
      );
    }
  };

  // Explicit user-triggered Password Manager autofill
  const handleAutofillCredential = useCallback(
    (entry: PasswordEntry) => {
      if (!doesEntryMatchUrl(entry, activeTab.url)) {
        setAutofillStatus(`Open ${entry.domain} first to autofill.`);
        setTimeout(() => setAutofillStatus(null), 2600);
        return;
      }
      setAutofillRequest({
        id: Date.now(),
        domain: entry.domain,
        username: entry.username,
        password: entry.password,
      });
      setAutofillStatus(`Sent login for ${entry.domain} to page.`);
      setTimeout(() => setAutofillStatus(null), 2600);
    },
    [activeTab.url]
  );

  const handleAutofillResult = useCallback((filled: boolean) => {
    setAutofillStatus(
      filled
        ? 'Credentials filled into sign-in form.'
        : 'No login input detected on this page.'
    );
    setTimeout(() => setAutofillStatus(null), 2600);
  }, []);

  const handleTogglePrivateWindow = useCallback(() => {
    setVpnPopoverOpen(false);
    setAccountPopoverOpen(false);
    setBrowserMenuOpen(false);
    setWindowMode((prev) => {
      const next = prev === 'normal' ? 'private' : 'normal';
      if (next === 'private' && vpn.autoConnectPrivate && !vpn.enabled) {
        setVpn((v) => ({ ...v, enabled: true, connectedSince: Date.now() }));
      }
      return next;
    });
  }, [vpn.autoConnectPrivate, vpn.enabled]);

  const handleWipePrivateWindow = () => {
    const expiredSessionId = privateSessionId;
    void fetch('/api/proxy/wipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: expiredSessionId }),
    }).catch(() => {
      // ignore offline wipe error
    });
    setPrivateSessionId(createProxySessionId('priv'));
    const fresh = createTab(VORTEX_PRIVATE_START_URL, 'Private Start');
    setPrivateTabs([fresh]);
    setPrivateTabGroups([]);
    setActivePrivateTabId(fresh.id);
    setWindowMode('normal');
  };

  const handleChangeSearchEngine = (engine: SearchEngineId) => {
    setSearchEngine(engine);
    // If the user is currently viewing a search results tab, immediately switch that tab to the new engine!
    const currentSearch = parseSearchInternalUrl(activeTab.url);
    if (currentSearch && currentSearch.engine !== engine) {
      const nextUrl = buildSearchInternalUrl(currentSearch.query, engine);
      const nextTitle = `${currentSearch.query} — ${engine === 'duckduckgo' ? 'DuckDuckGo' : 'Google'}`;
      updateCurrentTab((tab) =>
        navigateTabHistory(tab, {
          url: nextUrl,
          title: nextTitle,
          engine,
          query: currentSearch.query,
        })
      );
    }
  };

  const handleToggleBookmarkCurrent = () => {
    if (!isSafeHttpUrl(activeTab.url)) return;
    const existing = bookmarks.find((b) => b.url === activeTab.url);
    if (existing) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.url));
      if (user && profileReadyUidRef.current === user.uid) {
        void syncBookmarkDelete(user.uid, existing.id).catch((err) =>
          console.error('Bookmark delete sync failed:', err)
        );
      }
    } else {
      const nextBm: BookmarkItem = {
        id: `bm-${Date.now()}`,
        title: activeTab.title || extractHostname(activeTab.url),
        url: activeTab.url,
        folder: 'Bookmarks Bar',
        createdAt: Date.now(),
      };
      setBookmarks((prev) => [nextBm, ...prev]);
      if (user && profileReadyUidRef.current === user.uid) {
        void syncBookmarkCreate(user.uid, nextBm).catch((err) =>
          console.error('Bookmark create sync failed:', err)
        );
      }
    }
  };

  const handleHibernateInactiveTabs = () => {
    if (windowMode === 'private') {
      setPrivateTabs((prev) =>
        prev.map((t) => (t.id === activePrivateTabId ? t : { ...t, hibernated: true }))
      );
    } else {
      setWorkspaces((prev) =>
        prev.map((ws) =>
          ws.id === activeWorkspaceId
            ? {
                ...ws,
                tabs: ws.tabs.map((t) =>
                  t.id === ws.activeTabId ? t : { ...t, hibernated: true }
                ),
              }
            : ws
        )
      );
    }
  };

  const handleApplyWorkPreset = (mode: 'focus' | 'full') => {
    if (mode === 'focus') {
      setPerformance({
        adTrackerBlocker: true,
        autoHibernateMinutes: 5,
        ramLimitGb: 4,
        cpuLimitPercent: 50,
        networkLimitMbps: 50,
        ramLimiterActive: true,
        cpuLimiterActive: true,
        networkLimiterActive: false,
      });
      setWindowMode('normal');
      setActiveWorkspaceId('work');
    } else {
      setPerformance((prev) => ({
        ...prev,
        ramLimiterActive: false,
        cpuLimiterActive: false,
        networkLimiterActive: false,
        autoHibernateMinutes: 0,
      }));
    }
  };

  const handleWebLoadComplete = useCallback(
    (metrics: { blockedTrackers: number; bytes: number }) => {
      updateCurrentTab((tab) => ({
        ...tab,
        isLoading: false,
        blockedTrackersOnPage: metrics.blockedTrackers,
      }));
      if (metrics.blockedTrackers > 0) {
        setTotalBlockedTrackers((c) => c + metrics.blockedTrackers);
      }
      if (vpn.enabled && metrics.bytes > 0) {
        setVpn((v) => ({ ...v, bytesTransferred: v.bytesTransferred + metrics.bytes }));
      }
    },
    [updateCurrentTab, vpn.enabled]
  );

  const handlePageTitleUpdate = useCallback(
    (nextTitle: string) => {
      updateCurrentTab((tab) => ({ ...tab, title: nextTitle }));
    },
    [updateCurrentTab]
  );

  // Global keyboard shortcuts (Ctrl/Cmd+L, Ctrl/Cmd+Shift+N, Ctrl/Cmd+0)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        omniboxInputRef.current?.focus();
        omniboxInputRef.current?.select();
      } else if (e.key.toLowerCase() === 'n' && e.shiftKey) {
        e.preventDefault();
        handleTogglePrivateWindow();
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomPercent(100);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePrivateWindow]);

  // Android hardware/gesture Back button bridge
  const androidBackHandlerRef = useRef<() => boolean>(() => false);
  androidBackHandlerRef.current = () => {
    if (vpnPopoverOpen) {
      setVpnPopoverOpen(false);
      return true;
    }
    if (accountPopoverOpen) {
      setAccountPopoverOpen(false);
      return true;
    }
    if (browserMenuOpen) {
      setBrowserMenuOpen(false);
      return true;
    }
    if (activePanel !== 'none') {
      setActivePanel('none');
      return true;
    }
    if (activeTab.readerMode) {
      updateCurrentTab((tab) => ({ ...tab, readerMode: false }));
      return true;
    }
    if (activeTab.historyIndex > 0) {
      updateCurrentTab(goBackTab);
      return true;
    }
    return false;
  };

  useEffect(() => {
    const win = window as unknown as { __vortexAndroidBack?: () => boolean };
    win.__vortexAndroidBack = () => androidBackHandlerRef.current();
    return () => {
      delete win.__vortexAndroidBack;
    };
  }, []);

  const limiterActiveCount =
    (performance.ramLimiterActive ? 1 : 0) +
    (performance.cpuLimiterActive ? 1 : 0) +
    (performance.networkLimiterActive ? 1 : 0);

  const hibernatedTabCount = currentTabs.filter((t) => t.hibernated).length;
  const activeSearch = parseSearchInternalUrl(activeTab.url);
  const isStartPage =
    activeTab.url === VORTEX_START_URL || activeTab.url === VORTEX_PRIVATE_START_URL;
  const isYouTubePage = isClientYouTubeUrl(activeTab.url);
  const isWebPage = isSafeHttpUrl(activeTab.url);

  return (
    <div
      data-window-mode={windowMode}
      data-search-engine={searchEngine}
      data-accent-hex={themeTokens.accentHex}
      data-bg-canvas={themeTokens.bgCanvasHex}
      style={themeTokens.cssVars as React.CSSProperties}
      className={`h-screen w-screen flex overflow-hidden transition-colors ${
        windowMode === 'private' ? 'bg-[#090713]' : 'bg-[var(--gx-bg-canvas)]'
      }`}
    >
      {/* Left Opera GX-Style Vertical Icon Rail */}
      <SidebarRail
        windowMode={windowMode}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        activePanel={activePanel}
        accentHex={accentHex}
        privateTabCount={privateTabs.length}
        limiterActiveCount={limiterActiveCount}
        onSelectWorkspace={(wsId) => {
          setWindowMode('normal');
          setActiveWorkspaceId(wsId);
        }}
        onTogglePrivateWindow={handleTogglePrivateWindow}
        onTogglePanel={(panel) =>
          setActivePanel((prev) => (prev === panel ? 'none' : panel))
        }
      />

      {/* Optional Slide-Out Utility Drawer */}
      <SidebarDrawer
        activePanel={activePanel}
        windowMode={windowMode}
        searchEngine={searchEngine}
        accentTheme={accentTheme}
        accentHex={accentHex}
        customTheme={customTheme}
        savedThemes={savedThemes}
        showBookmarksBar={showBookmarksBar}
        showWallpaper={showWallpaper}
        bookmarks={bookmarks}
        history={history}
        performance={performance}
        activeTabCount={currentTabs.length}
        hibernatedTabCount={hibernatedTabCount}
        totalBlockedTrackers={totalBlockedTrackers}
        user={user}
        authLoading={authLoading}
        authError={authError}
        onClose={() => setActivePanel('none')}
        onOpenPanel={(panel) => setActivePanel(panel)}
        onOpenUrl={(url) => {
          handleNavigate(url);
        }}
        onDeleteBookmark={(id) => {
          setBookmarks((prev) => prev.filter((b) => b.id !== id));
          if (user && profileReadyUidRef.current === user.uid) {
            void syncBookmarkDelete(user.uid, id).catch((err) =>
              console.error('Bookmark delete sync failed:', err)
            );
          }
        }}
        onAddBookmark={(title, url, folder) => {
          const nextBm: BookmarkItem = {
            id: `bm-${Date.now()}`,
            title,
            url,
            folder,
            createdAt: Date.now(),
          };
          setBookmarks((prev) => [nextBm, ...prev]);
          if (user && profileReadyUidRef.current === user.uid) {
            void syncBookmarkCreate(user.uid, nextBm).catch((err) =>
              console.error('Bookmark create sync failed:', err)
            );
          }
        }}
        onClearHistory={() => {
          const ids = history.map((h) => h.id);
          setHistory([]);
          if (user && profileReadyUidRef.current === user.uid) {
            void syncHistoryClear(user.uid, ids).catch((err) =>
              console.error('History clear sync failed:', err)
            );
          }
        }}
        onDeleteHistoryItem={(id) => {
          setHistory((prev) => prev.filter((item) => item.id !== id));
          if (user && profileReadyUidRef.current === user.uid) {
            void syncHistoryDelete(user.uid, id).catch((err) =>
              console.error('History delete sync failed:', err)
            );
          }
        }}
        onChangeSearchEngine={handleChangeSearchEngine}
        onChangeAccentTheme={handleSelectAccentPreset}
        onChangeCustomTheme={handleChangeCustomTheme}
        onSaveCustomTheme={handleSaveCustomTheme}
        onDeleteSavedTheme={handleDeleteSavedTheme}
        onToggleBookmarksBar={() => setShowBookmarksBar((v) => !v)}
        onToggleWallpaper={() => setShowWallpaper((v) => !v)}
        onUpdatePerformance={(patch) =>
          setPerformance((prev) => ({ ...prev, ...patch }))
        }
        onHibernateInactiveTabs={handleHibernateInactiveTabs}
        onApplyWorkPreset={handleApplyWorkPreset}
        activeUrl={activeTab.url}
        activeTitle={activeTab.title}
        autofillStatus={autofillStatus}
        onAutofillCredential={handleAutofillCredential}
        onSignInGoogle={() => void handleSignInGoogle(false)}
        onSwitchAccount={() => void handleSignInGoogle(true)}
        onSignOut={() => void handleSignOut()}
      />

      {/* Main Browser Frame */}
      <div className="flex-1 min-w-0 flex flex-col h-full relative">
        {/* Top Tab Strip with Colored Tab Groups */}
        <TabStrip
          tabs={currentTabs}
          tabGroups={currentTabGroups}
          activeTabId={activeTab.id}
          windowMode={windowMode}
          workspaceName={activeWorkspace.name}
          accentHex={accentHex}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onNewTab={handleNewTab}
          onExitPrivateWindow={handleWipePrivateWindow}
          onCreateGroupForTab={handleCreateGroupForTab}
          onAssignTabToGroup={handleAssignTabToGroup}
          onUngroupTab={handleUngroupTab}
          onToggleGroupCollapsed={handleToggleGroupCollapsed}
          onUpdateGroup={handleUpdateGroup}
          onNewTabInGroup={handleNewTabInGroup}
          onDeleteGroup={handleDeleteGroup}
        />

        {/* Navigation & Omnibox Toolbar */}
        <div className="relative">
          <AddressToolbar
            activeTab={activeTab}
            windowMode={windowMode}
            searchEngine={searchEngine}
            vpn={vpn}
            vpnPopoverOpen={vpnPopoverOpen}
            accountPopoverOpen={accountPopoverOpen}
            browserMenuOpen={browserMenuOpen}
            user={user}
            zoomPercent={zoomPercent}
            adTrackerBlocker={performance.adTrackerBlocker}
            totalBlockedTrackers={totalBlockedTrackers}
            bookmarks={bookmarks}
            history={history}
            showBookmarksBar={showBookmarksBar && windowMode === 'normal'}
            accentHex={accentHex}
            inputRef={omniboxInputRef}
            onNavigate={(input) => handleNavigate(input)}
            onGoBack={() => updateCurrentTab(goBackTab)}
            onGoForward={() => updateCurrentTab(goForwardTab)}
            onReload={() => setReloadToken((n) => n + 1)}
            onGoHome={() =>
              handleNavigate(
                windowMode === 'private' ? VORTEX_PRIVATE_START_URL : VORTEX_START_URL
              )
            }
            onChangeSearchEngine={handleChangeSearchEngine}
            onToggleBookmark={handleToggleBookmarkCurrent}
            onToggleReaderMode={() =>
              updateCurrentTab((tab) => ({ ...tab, readerMode: !tab.readerMode }))
            }
            onToggleVpnPopover={() => {
              setAccountPopoverOpen(false);
              setBrowserMenuOpen(false);
              setVpnPopoverOpen((v) => !v);
            }}
            onToggleAccountPopover={() => {
              setVpnPopoverOpen(false);
              setBrowserMenuOpen(false);
              setAuthError(null);
              setAccountPopoverOpen((v) => !v);
            }}
            onToggleBrowserMenu={() => {
              setVpnPopoverOpen(false);
              setAccountPopoverOpen(false);
              setBrowserMenuOpen((v) => !v);
            }}
            onResetZoom={() => setZoomPercent(100)}
            onToggleTrackerBlocker={() =>
              setPerformance((prev) => ({
                ...prev,
                adTrackerBlocker: !prev.adTrackerBlocker,
              }))
            }
            onTogglePrivateWindow={handleTogglePrivateWindow}
            onOpenPasswords={() => setActivePanel('passwords')}
          />

          {/* Opera GX-Style VPN Popover */}
          {vpnPopoverOpen && (
            <VpnPopover
              vpn={vpn}
              accentHex={accentHex}
              onClose={() => setVpnPopoverOpen(false)}
              onToggleVpn={() =>
                setVpn((v) => ({
                  ...v,
                  enabled: !v.enabled,
                  connectedSince: !v.enabled ? Date.now() : null,
                }))
              }
              onSelectRegion={(regionId) =>
                setVpn((v) => ({
                  ...v,
                  regionId,
                  enabled: true,
                  connectedSince: v.connectedSince || Date.now(),
                }))
              }
              onToggleBypassSearch={() =>
                setVpn((v) => ({ ...v, bypassSearchEngines: !v.bypassSearchEngines }))
              }
              onToggleAutoPrivate={() =>
                setVpn((v) => ({ ...v, autoConnectPrivate: !v.autoConnectPrivate }))
              }
            />
          )}

          {/* Google Account & Switch Account Popover */}
          {accountPopoverOpen && (
            <AccountPopover
              user={user}
              authLoading={authLoading}
              syncing={cloudSyncing}
              authError={authError}
              syncError={syncError}
              accentHex={accentHex}
              isPrivate={windowMode === 'private'}
              onClose={() => setAccountPopoverOpen(false)}
              onSignInGoogle={() => void handleSignInGoogle(false)}
              onSwitchAccount={() => void handleSignInGoogle(true)}
              onSignOut={() => void handleSignOut()}
            />
          )}

          {/* Browser Menu (⋮) */}
          {browserMenuOpen && (
            <BrowserMenuPopover
              currentUrl={activeTab.url}
              zoomPercent={zoomPercent}
              isSignedIn={Boolean(user)}
              userEmail={user?.email}
              onClose={() => setBrowserMenuOpen(false)}
              onNewTab={handleNewTab}
              onTogglePrivateWindow={handleTogglePrivateWindow}
              onZoomChange={setZoomPercent}
              onOpenPanel={(panel) => setActivePanel(panel)}
              onOpenAccount={() => {
                setAuthError(null);
                setAccountPopoverOpen(true);
              }}
            />
          )}
        </div>

        {/* Active Tab Viewport */}
        <main className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
          {activeTab.hibernated ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-[#0B0C10] text-center p-6">
              <Moon className="w-8 h-8 text-zinc-500 mb-3" />
              <h2 className="font-display text-lg font-semibold text-white">
                Tab Hibernated to Save Memory
              </h2>
              <p className="text-xs text-zinc-400 mt-1 max-w-sm">
                {activeTab.title} was paused by GX Work Limiter.
              </p>
              <button
                type="button"
                onClick={() => updateCurrentTab((t) => ({ ...t, hibernated: false }))}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: accentHex }}
              >
                Wake Tab
              </button>
            </div>
          ) : isStartPage ? (
            <StartPage
              windowMode={windowMode}
              workspaceName={activeWorkspace.name}
              searchEngine={searchEngine}
              accentHex={accentHex}
              showWallpaper={showWallpaper}
              speedDial={speedDial}
              vpn={vpn}
              adTrackerBlocker={performance.adTrackerBlocker}
              user={user}
              onSearchOrNavigate={handleNavigate}
              onChangeSearchEngine={handleChangeSearchEngine}
              onAddSpeedDial={(title, url) => {
                const shortCode = title
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                const nextShortcut: SpeedDialItem = {
                  id: `sd-${Date.now()}`,
                  title,
                  url,
                  shortCode: shortCode || 'W',
                  accent: accentHex,
                };
                setSpeedDial((prev) => [...prev, nextShortcut]);
                if (user && profileReadyUidRef.current === user.uid) {
                  void syncShortcutCreate(user.uid, nextShortcut).catch((err) =>
                    console.error('Shortcut create sync failed:', err)
                  );
                }
              }}
              onRemoveSpeedDial={(id) => {
                setSpeedDial((prev) => prev.filter((item) => item.id !== id));
                if (user && profileReadyUidRef.current === user.uid) {
                  void syncShortcutDelete(user.uid, id).catch((err) =>
                    console.error('Shortcut delete sync failed:', err)
                  );
                }
              }}
              onToggleVpnPopover={() => {
                setAccountPopoverOpen(false);
                setBrowserMenuOpen(false);
                setVpnPopoverOpen((v) => !v);
              }}
              onOpenAccount={() => {
                setVpnPopoverOpen(false);
                setBrowserMenuOpen(false);
                setAuthError(null);
                setAccountPopoverOpen(true);
              }}
              onTogglePrivateWindow={handleTogglePrivateWindow}
              onWipePrivateWindow={handleWipePrivateWindow}
            />
          ) : activeSearch ? (
            <SearchResultsView
              query={activeSearch.query}
              engine={activeSearch.engine}
              vpn={vpn}
              accentHex={accentHex}
              zoomPercent={zoomPercent}
              reloadToken={reloadToken}
              onSearch={(q, eng) => handleNavigate(q, eng)}
              onOpenUrl={(url) => handleNavigate(url)}
              onOpenDirectPortal={(url) =>
                handleNavigate(url, undefined, { preserveDirectPortal: true })
              }
              onOpenInNewTab={handleOpenInNewTab}
              onChangeDefaultEngine={setSearchEngine}
            />
          ) : isYouTubePage && !activeTab.readerMode ? (
            <YouTubeViewport
              key={activeTab.id}
              url={activeTab.url}
              sessionId={windowMode === 'private' ? privateSessionId : normalSessionId}
              reloadToken={reloadToken}
              onNavigate={(nextUrl) => handleNavigate(nextUrl)}
              onPageTitleUpdate={handlePageTitleUpdate}
              onLoadComplete={handleWebLoadComplete}
            />
          ) : isWebPage ? (
            <WebViewport
              key={activeTab.id}
              url={activeTab.url}
              sessionId={windowMode === 'private' ? privateSessionId : normalSessionId}
              readerMode={activeTab.readerMode}
              blockTrackers={performance.adTrackerBlocker}
              vpn={vpn}
              zoomPercent={zoomPercent}
              reloadToken={reloadToken}
              autofillRequest={autofillRequest}
              onAutofillResult={handleAutofillResult}
              onNavigateFromPage={(nextUrl) => handleNavigate(nextUrl)}
              onOpenInNewTab={handleOpenInNewTab}
              onSearchSite={(siteQuery) => handleNavigate(siteQuery)}
              onPageTitleUpdate={handlePageTitleUpdate}
              onLoadComplete={handleWebLoadComplete}
              onEnterReaderMode={() =>
                updateCurrentTab((tab) => ({ ...tab, readerMode: true }))
              }
              onExitReaderMode={() =>
                updateCurrentTab((tab) => ({ ...tab, readerMode: false }))
              }
            />
          ) : (
            <StartPage
              windowMode={windowMode}
              workspaceName={activeWorkspace.name}
              searchEngine={searchEngine}
              accentHex={accentHex}
              showWallpaper={showWallpaper}
              speedDial={speedDial}
              vpn={vpn}
              adTrackerBlocker={performance.adTrackerBlocker}
              user={user}
              onSearchOrNavigate={handleNavigate}
              onChangeSearchEngine={handleChangeSearchEngine}
              onAddSpeedDial={(title, url) => {
                const nextShortcut: SpeedDialItem = {
                  id: `sd-${Date.now()}`,
                  title,
                  url,
                  shortCode: title.slice(0, 2).toUpperCase(),
                  accent: accentHex,
                };
                setSpeedDial((prev) => [...prev, nextShortcut]);
                if (user && profileReadyUidRef.current === user.uid) {
                  void syncShortcutCreate(user.uid, nextShortcut).catch((err) =>
                    console.error('Shortcut create sync failed:', err)
                  );
                }
              }}
              onRemoveSpeedDial={(id) => {
                setSpeedDial((prev) => prev.filter((item) => item.id !== id));
                if (user && profileReadyUidRef.current === user.uid) {
                  void syncShortcutDelete(user.uid, id).catch((err) =>
                    console.error('Shortcut delete sync failed:', err)
                  );
                }
              }}
              onToggleVpnPopover={() => {
                setAccountPopoverOpen(false);
                setBrowserMenuOpen(false);
                setVpnPopoverOpen((v) => !v);
              }}
              onOpenAccount={() => {
                setVpnPopoverOpen(false);
                setBrowserMenuOpen(false);
                setAuthError(null);
                setAccountPopoverOpen(true);
              }}
              onTogglePrivateWindow={handleTogglePrivateWindow}
              onWipePrivateWindow={handleWipePrivateWindow}
            />
          )}
        </main>
      </div>
    </div>
  );
}
