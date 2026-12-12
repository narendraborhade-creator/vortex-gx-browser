import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  Check,
  Clock,
  Cpu,
  ExternalLink,
  EyeOff,
  Gauge,
  Globe,
  HardDrive,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AccentThemeId,
  BookmarkItem,
  BrowsingHistoryRecord,
  PerformanceSettings,
  SearchEngineId,
  SidebarPanelId,
  WindowMode,
} from '../types/browser';
import {
  ACCENT_THEMES,
  extractHostname,
  formatHistoryTimestamp,
} from '../utils/browserEngine';
import type { CustomThemeConfig, SavedCustomTheme } from '../utils/themeEngine';
import type { PasswordEntry } from '../utils/passwordVault';
import { isEmbeddedFrame } from '../firebase';
import { EngineBrandIcon } from './EngineBrandIcon';
import { ThemeStudioPanel } from './ThemeStudioPanel';
import { PasswordManagerPanel } from './PasswordManagerPanel';

interface SidebarDrawerProps {
  activePanel: SidebarPanelId;
  windowMode: WindowMode;
  searchEngine: SearchEngineId;
  accentTheme: AccentThemeId;
  accentHex: string;
  customTheme: CustomThemeConfig;
  savedThemes: SavedCustomTheme[];
  showBookmarksBar: boolean;
  showWallpaper: boolean;
  bookmarks: BookmarkItem[];
  history: BrowsingHistoryRecord[];
  performance: PerformanceSettings;
  activeTabCount: number;
  hibernatedTabCount: number;
  totalBlockedTrackers: number;
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  onClose: () => void;
  onOpenPanel: (panel: SidebarPanelId) => void;
  onOpenUrl: (url: string) => void;
  onDeleteBookmark: (id: string) => void;
  onAddBookmark: (title: string, url: string, folder: BookmarkItem['folder']) => void;
  onClearHistory: () => void;
  onDeleteHistoryItem: (id: string) => void;
  onChangeSearchEngine: (engine: SearchEngineId) => void;
  onChangeAccentTheme: (theme: AccentThemeId) => void;
  onChangeCustomTheme: (theme: CustomThemeConfig) => void;
  onSaveCustomTheme: (name: string, config: CustomThemeConfig) => void;
  onDeleteSavedTheme: (id: string) => void;
  onToggleBookmarksBar: () => void;
  onToggleWallpaper: () => void;
  onUpdatePerformance: (patch: Partial<PerformanceSettings>) => void;
  onHibernateInactiveTabs: () => void;
  onApplyWorkPreset: (mode: 'focus' | 'full') => void;
  activeUrl: string;
  activeTitle: string;
  autofillStatus: string | null;
  onAutofillCredential: (entry: PasswordEntry) => void;
  onSignInGoogle: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

export function SidebarDrawer({
  activePanel,
  windowMode,
  searchEngine,
  accentTheme,
  accentHex,
  customTheme,
  savedThemes,
  showBookmarksBar,
  showWallpaper,
  bookmarks,
  history,
  performance,
  activeTabCount,
  hibernatedTabCount,
  totalBlockedTrackers,
  user,
  authLoading,
  authError,
  onClose,
  onOpenPanel,
  onOpenUrl,
  onDeleteBookmark,
  onAddBookmark,
  onClearHistory,
  onDeleteHistoryItem,
  onChangeSearchEngine,
  onChangeAccentTheme,
  onChangeCustomTheme,
  onSaveCustomTheme,
  onDeleteSavedTheme,
  onToggleBookmarksBar,
  onToggleWallpaper,
  onUpdatePerformance,
  onHibernateInactiveTabs,
  onApplyWorkPreset,
  activeUrl,
  activeTitle,
  autofillStatus,
  onAutofillCredential,
  onSignInGoogle,
  onSwitchAccount,
  onSignOut,
}: SidebarDrawerProps) {
  const [filterText, setFilterText] = useState('');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [showAddBmForm, setShowAddBmForm] = useState(false);

  if (activePanel === 'none') return null;

  const effectiveAccent = windowMode === 'private' ? '#A855F7' : accentHex;
  const embedded = isEmbeddedFrame();

  const panelMeta: Record<Exclude<SidebarPanelId, 'none'>, { title: string; icon: typeof Bookmark }> = {
    theme: { title: 'RGB Theme Studio', icon: Palette },
    passwords: { title: 'Password Manager', icon: KeyRound },
    bookmarks: { title: 'Bookmarks', icon: Bookmark },
    history: { title: 'History', icon: Clock },
    limiter: { title: 'GX Work Limiter', icon: Gauge },
    settings: { title: 'Browser Settings', icon: Settings },
  };

  const CurrentIcon = panelMeta[activePanel].icon;

  const handleAddBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newBmTitle.trim();
    let trimmedUrl = newBmUrl.trim();
    if (!trimmedTitle || !trimmedUrl) return;
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      trimmedUrl = `https://${trimmedUrl}`;
    }
    try {
      const validated = new URL(trimmedUrl);
      if (validated.protocol !== 'http:' && validated.protocol !== 'https:') return;
      onAddBookmark(trimmedTitle, validated.href, 'Bookmarks Bar');
      setNewBmTitle('');
      setNewBmUrl('');
      setShowAddBmForm(false);
    } catch {
      // invalid url
    }
  };

  const filteredBookmarks = bookmarks.filter(
    (b) =>
      b.title.toLowerCase().includes(filterText.toLowerCase()) ||
      b.url.toLowerCase().includes(filterText.toLowerCase())
  );

  const filteredHistory = history.filter(
    (h) =>
      h.title.toLowerCase().includes(filterText.toLowerCase()) ||
      h.url.toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="md:hidden fixed inset-0 left-[52px] bg-black/55 backdrop-blur-[1px] z-30"
      />
      <section
        aria-label={panelMeta[activePanel].title}
        className={`fixed md:static left-[52px] top-0 bottom-0 w-[324px] max-w-[calc(100vw-52px)] shrink-0 h-full flex flex-col border-r z-40 md:z-10 overflow-hidden shadow-2xl md:shadow-none transition-colors ${
          windowMode === 'private'
            ? 'bg-[#0E0B1D] border-purple-500/20'
            : 'bg-[var(--gx-bg-surface)] border-[var(--gx-border)]'
        }`}
      >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.07] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <CurrentIcon className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
          <h2 className="text-sm font-semibold text-white">{panelMeta[activePanel].title}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${panelMeta[activePanel].title}`}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* THEME STUDIO PANEL */}
        {activePanel === 'theme' && (
          <ThemeStudioPanel
            theme={customTheme}
            savedThemes={savedThemes}
            isPrivate={windowMode === 'private'}
            onChangeTheme={onChangeCustomTheme}
            onSaveCustomTheme={onSaveCustomTheme}
            onDeleteSavedTheme={onDeleteSavedTheme}
          />
        )}

        {/* PASSWORD MANAGER PANEL */}
        {activePanel === 'passwords' && (
          <PasswordManagerPanel
            activeUrl={activeUrl}
            activeTitle={activeTitle}
            accentHex={effectiveAccent}
            autofillStatus={autofillStatus}
            onAutofillCredential={onAutofillCredential}
            onOpenUrl={onOpenUrl}
          />
        )}

        {/* BOOKMARKS PANEL */}
        {activePanel === 'bookmarks' && (
          <>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter bookmarks..."
                  aria-label="Filter bookmarks"
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#0B0C10] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAddBmForm((v) => !v)}
                aria-label="Add new bookmark"
                className="h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 flex items-center gap-1 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {showAddBmForm && (
              <form
                onSubmit={handleAddBookmarkSubmit}
                className="p-3 rounded-xl bg-[#0B0C10] border border-white/[0.08] space-y-2.5"
              >
                <input
                  type="text"
                  value={newBmTitle}
                  onChange={(e) => setNewBmTitle(e.target.value)}
                  placeholder="Bookmark title"
                  aria-label="Bookmark title"
                  required
                  className="w-full h-8 px-2.5 rounded-lg bg-[#14161F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={newBmUrl}
                  onChange={(e) => setNewBmUrl(e.target.value)}
                  placeholder="https://example.com"
                  aria-label="Bookmark URL"
                  required
                  className="w-full h-8 px-2.5 rounded-lg bg-[#14161F] border border-white/[0.08] text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddBmForm(false)}
                    className="px-2.5 py-1 rounded-md text-xs text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-md text-xs font-medium text-white"
                    style={{ backgroundColor: effectiveAccent }}
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {filteredBookmarks.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                No bookmarks match your filter.
              </div>
            ) : (
              <div className="space-y-1">
                {filteredBookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="group flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUrl(bm.url)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                    >
                      <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {bm.title}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono truncate">
                          {extractHostname(bm.url)}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(bm.id)}
                      aria-label={`Remove bookmark ${bm.title}`}
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* HISTORY PANEL */}
        {activePanel === 'history' && (
          <>
            {windowMode === 'private' && (
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-400/25 text-xs text-purple-200 flex items-start gap-2.5">
                <EyeOff className="w-4 h-4 text-purple-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Private Window is active. Pages and searches opened in this window are never added to your browsing history.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Search history..."
                  aria-label="Search browsing history"
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#0B0C10] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="h-8 px-2.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-red-300 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  Clear all
                </button>
              )}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                No browsing history recorded yet.
              </div>
            ) : (
              <div className="space-y-1">
                {filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="group flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUrl(item.url)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="text-xs font-medium text-zinc-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono truncate">{extractHostname(item.url)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums shrink-0">
                          {formatHistoryTimestamp(item.visitedAt)}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteHistoryItem(item.id)}
                      aria-label={`Delete history entry ${item.title}`}
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-400 transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* GX WORK LIMITER PANEL */}
        {activePanel === 'limiter' && (
          <div className="space-y-5">
            {/* Quick Work Presets */}
            <div>
              <h3 className="text-xs font-medium text-zinc-400 mb-2">Work Optimization Profile</h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onApplyWorkPreset('focus')}
                  className="px-3 py-2 rounded-lg bg-[#0B0C10] border border-white/[0.08] hover:border-white/25 text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-white">Focus Work</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">Strict shield &amp; sleep tabs</div>
                </button>
                <button
                  type="button"
                  onClick={() => onApplyWorkPreset('full')}
                  className="px-3 py-2 rounded-lg bg-[#0B0C10] border border-white/[0.08] hover:border-white/25 text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-white">Unrestricted</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">Disable all limiters</div>
                </button>
              </div>
            </div>

            {/* Tab Hibernation */}
            <div className="pt-4 border-t border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-2">
                  <Moon className="w-3.5 h-3.5 text-zinc-400" />
                  Tab Hibernation
                </span>
                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                  {hibernatedTabCount}/{activeTabCount} sleeping
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0B0C10] border border-white/[0.06]">
                {[0, 5, 15, 30].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onUpdatePerformance({ autoHibernateMinutes: mins })}
                    className={`py-1.5 rounded text-xs font-medium transition-colors ${
                      performance.autoHibernateMinutes === mins
                        ? 'bg-white/[0.12] text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {mins === 0 ? 'Off' : `${mins}m`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onHibernateInactiveTabs}
                className="w-full py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-100 transition-colors"
              >
                Hibernate inactive tabs now
              </button>
            </div>

            {/* Resource Limiters (Opera GX style) */}
            <div className="pt-4 border-t border-white/[0.07] space-y-4">
              {/* RAM Limiter */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-zinc-200 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={performance.ramLimiterActive}
                      onChange={(e) => onUpdatePerformance({ ramLimiterActive: e.target.checked })}
                      className="rounded cursor-pointer"
                    />
                    <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
                    RAM Limiter
                  </label>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {performance.ramLimitGb} GB
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  disabled={!performance.ramLimiterActive}
                  value={performance.ramLimitGb}
                  onChange={(e) => onUpdatePerformance({ ramLimitGb: Number(e.target.value) })}
                  aria-label="RAM limit in gigabytes"
                  className="w-full accent-[#FA1E4E] disabled:opacity-40 cursor-pointer"
                />
              </div>

              {/* CPU Limiter */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-zinc-200 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={performance.cpuLimiterActive}
                      onChange={(e) => onUpdatePerformance({ cpuLimiterActive: e.target.checked })}
                      className="rounded cursor-pointer"
                    />
                    <Cpu className="w-3.5 h-3.5 text-zinc-400" />
                    CPU Limiter
                  </label>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {performance.cpuLimitPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={100}
                  step={25}
                  disabled={!performance.cpuLimiterActive}
                  value={performance.cpuLimitPercent}
                  onChange={(e) =>
                    onUpdatePerformance({ cpuLimitPercent: Number(e.target.value) })
                  }
                  aria-label="CPU limit percentage"
                  className="w-full accent-[#FA1E4E] disabled:opacity-40 cursor-pointer"
                />
              </div>

              {/* Network Limiter */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-zinc-200 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={performance.networkLimiterActive}
                      onChange={(e) =>
                        onUpdatePerformance({ networkLimiterActive: e.target.checked })
                      }
                      className="rounded cursor-pointer"
                    />
                    <Wifi className="w-3.5 h-3.5 text-zinc-400" />
                    Network Limiter
                  </label>
                  <span className="font-mono tabular-nums text-zinc-300">
                    {performance.networkLimitMbps} Mbps
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={500}
                  step={10}
                  disabled={!performance.networkLimiterActive}
                  value={performance.networkLimitMbps}
                  onChange={(e) =>
                    onUpdatePerformance({ networkLimitMbps: Number(e.target.value) })
                  }
                  aria-label="Network bandwidth limit in Mbps"
                  className="w-full accent-[#FA1E4E] disabled:opacity-40 cursor-pointer"
                />
              </div>
            </div>

            {/* Tracker Shield Summary */}
            <div className="pt-4 border-t border-white/[0.07]">
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span className="flex items-center gap-2 text-zinc-200 font-medium">
                  <ShieldCheck className="w-4 h-4" style={{ color: effectiveAccent }} />
                  Ad &amp; Tracker Shield
                </span>
                <input
                  type="checkbox"
                  checked={performance.adTrackerBlocker}
                  onChange={(e) => onUpdatePerformance({ adTrackerBlocker: e.target.checked })}
                  className="w-4 h-4 rounded cursor-pointer"
                />
              </label>
              <p className="text-[11.5px] text-zinc-500 mt-1.5 leading-relaxed">
                Strips ad networks and analytics trackers from proxied pages.{' '}
                <span className="font-mono tabular-nums text-zinc-300">
                  {totalBlockedTrackers} blocked
                </span>{' '}
                this session.
              </p>
            </div>
          </div>
        )}

        {/* SETTINGS PANEL */}
        {activePanel === 'settings' && (
          <div className="space-y-6">
            {/* Google Account & Cloud Sync */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-300">Account &amp; Sync</h3>
              {user ? (
                <div className="p-3 rounded-xl bg-[#0B0C10] border border-white/[0.08] space-y-3">
                  <div className="flex items-center gap-2.5">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                        style={{ backgroundColor: effectiveAccent }}
                      >
                        {(user.displayName || user.email || 'U')[0].toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {user.displayName || 'Google User'}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400 truncate">
                        {user.email}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={onSwitchAccount}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[11.5px] font-medium text-white flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Switch account</span>
                    </button>
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={onSignOut}
                      className="h-8 px-2.5 rounded-lg border border-white/[0.08] hover:border-red-400/30 hover:text-red-300 text-[11.5px] text-zinc-400 flex items-center gap-1 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-[#0B0C10] border border-white/[0.08] space-y-2">
                  <p className="text-[11.5px] text-zinc-400 leading-relaxed">
                    Sign in to sync your bookmarks, Speed Dial, search engine, and settings.
                  </p>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onSignInGoogle}
                    className="w-full h-9 px-3 rounded-lg bg-white hover:bg-zinc-100 text-[#11131B] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <EngineBrandIcon engine="google" size={14} />
                    <span>Sign in with Google</span>
                  </button>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onSwitchAccount}
                    className="w-full h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-[11.5px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Sign in with another account</span>
                  </button>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-red-500/10 border border-red-400/30 text-[11.5px] text-red-200 leading-relaxed space-y-1.5"
                >
                  <p>{authError}</p>
                  {embedded && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-white underline underline-offset-2"
                    >
                      <span>Open Vortex GX in a full tab</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Search Engine Setting */}
            <div className="pt-4 border-t border-white/[0.07] space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-300">Default Search Engine</h3>
              <p className="text-[11.5px] text-zinc-500 leading-relaxed">
                Switch any time from the address bar, Start Page, or with <span className="font-mono text-zinc-300">!g</span> and <span className="font-mono text-zinc-300">!ddg</span> shortcuts.
              </p>
              <div className="space-y-2">
                {(['google', 'duckduckgo'] as SearchEngineId[]).map((engineId) => {
                  const selected = searchEngine === engineId;
                  return (
                    <button
                      key={engineId}
                      type="button"
                      onClick={() => onChangeSearchEngine(engineId)}
                      aria-pressed={selected}
                      className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-colors ${
                        selected
                          ? 'bg-white/[0.07] border-white/25 text-white'
                          : 'bg-[#0B0C10] border-white/[0.07] text-zinc-300 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <EngineBrandIcon engine={engineId} size={18} />
                        <div>
                          <div className="text-xs font-semibold">
                            {engineId === 'google' ? 'Google Search' : 'DuckDuckGo'}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {engineId === 'google'
                              ? 'Comprehensive web index & knowledge cards'
                              : 'Privacy-first search with zero tracking'}
                          </div>
                        </div>
                      </div>
                      {selected && <Check className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent Color Customizer */}
            <div className="pt-4 border-t border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-300">GX Accent Theme</h3>
                <button
                  type="button"
                  onClick={() => onOpenPanel('theme')}
                  className="text-[11px] font-medium text-zinc-300 hover:text-white flex items-center gap-1 transition-colors"
                >
                  <Palette className="w-3 h-3" style={{ color: effectiveAccent }} />
                  <span>RGB Studio</span>
                </button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {(Object.keys(ACCENT_THEMES) as AccentThemeId[]).map((themeKey) => {
                  const theme = ACCENT_THEMES[themeKey];
                  const isSelected = accentTheme === themeKey && customTheme.presetId === themeKey;
                  return (
                    <button
                      key={themeKey}
                      type="button"
                      onClick={() => onChangeAccentTheme(themeKey)}
                      title={theme.name}
                      aria-label={`Select ${theme.name} theme`}
                      aria-pressed={isSelected}
                      className={`h-9 rounded-lg flex items-center justify-center border transition-transform ${
                        isSelected
                          ? 'border-white scale-105'
                          : 'border-white/10 hover:scale-105'
                      }`}
                      style={{ backgroundColor: `${theme.hex}24` }}
                    >
                      <span
                        className="w-4 h-4 rounded-full"
                        style={{ backgroundColor: theme.hex }}
                      />
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => onOpenPanel('theme')}
                className="w-full h-8 px-3 rounded-lg bg-[var(--gx-bg-input)] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Palette className="w-3.5 h-3.5" style={{ color: effectiveAccent }} />
                <span>Customize RGB Glow &amp; Dark Shades</span>
              </button>
            </div>

            {/* Chrome Preferences */}
            <div className="pt-4 border-t border-white/[0.07] space-y-3 text-xs">
              <h3 className="font-semibold text-zinc-300">Interface</h3>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-zinc-300">Show Bookmarks Bar</span>
                <input
                  type="checkbox"
                  checked={showBookmarksBar}
                  onChange={onToggleBookmarksBar}
                  className="w-4 h-4 rounded cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-zinc-300">Start Page Architectural Wallpaper</span>
                <input
                  type="checkbox"
                  checked={showWallpaper}
                  onChange={onToggleWallpaper}
                  className="w-4 h-4 rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Keyboard & Bang Shortcuts */}
            <div className="pt-4 border-t border-white/[0.07] space-y-2 text-xs">
              <h3 className="font-semibold text-zinc-300">Work Shortcuts</h3>
              <div className="space-y-1.5 text-[11.5px] text-zinc-400">
                <div className="flex justify-between">
                  <span>Search Google directly</span>
                  <span className="font-mono text-zinc-200">!g query</span>
                </div>
                <div className="flex justify-between">
                  <span>Search DuckDuckGo directly</span>
                  <span className="font-mono text-zinc-200">!ddg query</span>
                </div>
                <div className="flex justify-between">
                  <span>Search Wikipedia</span>
                  <span className="font-mono text-zinc-200">!w topic</span>
                </div>
                <div className="flex justify-between">
                  <span>Search GitHub / MDN</span>
                  <span className="font-mono text-zinc-200">!gh / !mdn</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
    </>
  );
}
