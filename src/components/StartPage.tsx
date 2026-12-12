import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Calendar,
  EyeOff,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  SearchEngineId,
  SpeedDialItem,
  VpnState,
  WindowMode,
} from '../types/browser';
import { formatBrowserDateTime, VPN_REGION_LIST } from '../utils/browserEngine';
import { EngineBrandIcon, VortexLogo } from './EngineBrandIcon';

const NORMAL_WALLPAPER = '/src/assets/images/gx_wallpaper_obsidian_1796887267192.jpg';
const PRIVATE_WALLPAPER = '/src/assets/images/gx_wallpaper_stealth_1796887273531.jpg';

interface StartPageProps {
  windowMode: WindowMode;
  workspaceName: string;
  searchEngine: SearchEngineId;
  accentHex: string;
  showWallpaper: boolean;
  speedDial: SpeedDialItem[];
  vpn: VpnState;
  adTrackerBlocker: boolean;
  user: User | null;
  onSearchOrNavigate: (input: string, overrideEngine?: SearchEngineId) => void;
  onChangeSearchEngine: (engine: SearchEngineId) => void;
  onAddSpeedDial: (title: string, url: string) => void;
  onRemoveSpeedDial: (id: string) => void;
  onToggleVpnPopover: () => void;
  onOpenAccount: () => void;
  onTogglePrivateWindow: () => void;
  onWipePrivateWindow: () => void;
}

export function StartPage({
  windowMode,
  workspaceName,
  searchEngine,
  accentHex,
  showWallpaper,
  speedDial,
  vpn,
  adTrackerBlocker,
  user,
  onSearchOrNavigate,
  onChangeSearchEngine,
  onAddSpeedDial,
  onRemoveSpeedDial,
  onToggleVpnPopover,
  onOpenAccount,
  onTogglePrivateWindow,
  onWipePrivateWindow,
}: StartPageProps) {
  const [query, setQuery] = useState('');
  const [dateTime, setDateTime] = useState(() => formatBrowserDateTime(new Date()));
  const [showAddModal, setShowAddModal] = useState(false);
  const [shortcutTitle, setShortcutTitle] = useState('');
  const [shortcutUrl, setShortcutUrl] = useState('');
  const [wallpaperFailed, setWallpaperFailed] = useState(false);

  const isPrivate = windowMode === 'private';
  const effectiveAccent = isPrivate ? '#A855F7' : accentHex;
  const currentRegion = VPN_REGION_LIST.find((r) => r.id === vpn.regionId) || VPN_REGION_LIST[0];

  useEffect(() => {
    const timer = setInterval(() => {
      setDateTime(formatBrowserDateTime(new Date()));
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setWallpaperFailed(false);
  }, [isPrivate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onSearchOrNavigate(query.trim(), searchEngine);
  };

  const handleAddShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    const title = shortcutTitle.trim();
    let url = shortcutUrl.trim();
    if (!title || !url) return;
    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      onAddSpeedDial(title, parsed.href);
      setShortcutTitle('');
      setShortcutUrl('');
      setShowAddModal(false);
    } catch {
      // ignore invalid url
    }
  };

  return (
    <div
      className="relative flex-1 h-full overflow-hidden transition-colors"
      style={{ backgroundColor: isPrivate ? '#090713' : 'var(--gx-bg-canvas)' }}
    >
      {/* Architectural Wallpaper with Measured Contrast Scrim (strictly confined inside viewport) */}
      {showWallpaper && !wallpaperFailed && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none select-none overflow-hidden">
          <img
            src={isPrivate ? PRIVATE_WALLPAPER : NORMAL_WALLPAPER}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setWallpaperFailed(true)}
            className="w-full h-full object-cover opacity-35 scale-[1.01] mix-blend-luminosity"
          />
          <div
            className="absolute inset-0"
            style={{
              background: isPrivate
                ? 'radial-gradient(circle at 50% 20%, rgba(16,12,32,0.55) 0%, rgba(10,8,22,0.90) 72%, rgba(9,7,19,0.97) 100%)'
                : 'radial-gradient(circle at 50% 18%, rgba(var(--gx-accent-rgb), 0.08) 0%, transparent 45%), linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.68) 100%)',
            }}
          />
        </div>
      )}

      {/* Scrollable Main Content Container */}
      <div className="relative z-10 h-full overflow-y-auto">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-8 sm:py-14 flex flex-col min-h-full">
        {/* Top Quiet Metadata Row */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-zinc-400 mb-8 sm:mb-14">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <VortexLogo accentColor={effectiveAccent} size={22} />
            <span className="font-display font-semibold text-sm text-white tracking-tight">
              Vortex GX
            </span>
            <span aria-hidden="true" className="text-zinc-600 hidden sm:inline">
              ·
            </span>
            <span className={`hidden sm:inline ${isPrivate ? 'text-purple-300 font-medium' : 'text-zinc-400'}`}>
              {isPrivate ? 'Private Session' : `${workspaceName} Workspace`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-zinc-300 whitespace-nowrap">
            <span className="flex items-center gap-1.5 text-zinc-300" data-testid="browser-date-time">
              <Calendar className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span>{dateTime.dateLabel}</span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span>{dateTime.timeLabel}</span>
            </span>
            <span aria-hidden="true" className="text-zinc-600 hidden sm:inline">
              ·
            </span>
            <button
              type="button"
              onClick={onToggleVpnPopover}
              className="hidden sm:flex hover:text-white transition-colors items-center gap-1.5 text-zinc-400"
            >
              <Shield className="w-3.5 h-3.5 shrink-0" style={{ color: vpn.enabled ? '#10B981' : '#71717A' }} />
              <span>{vpn.enabled ? `VPN ${currentRegion.shortLabel}` : 'VPN Off'}</span>
            </button>
            <span aria-hidden="true" className="text-zinc-600 hidden md:inline">
              ·
            </span>
            <button
              type="button"
              onClick={onOpenAccount}
              className="hidden md:flex items-center gap-1.5 font-sans text-xs text-zinc-300 hover:text-white transition-colors"
            >
              <EngineBrandIcon engine="google" size={13} />
              <span>{user ? user.email || user.displayName : 'Sign in with Google'}</span>
            </button>
          </div>
        </div>

        {/* Hero / Search Anchor */}
        <div className="w-full max-w-[720px] mx-auto flex flex-col items-center text-center">
          {isPrivate ? (
            <>
              <div className="w-12 h-12 rounded-2xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center mb-4">
                <EyeOff className="w-6 h-6 text-purple-300" />
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
                Private Window
              </h1>
              <p className="mt-2.5 text-sm text-zinc-400 max-w-lg leading-relaxed">
                Search and browse without saving local history or session traces. Closing this window clears all private tabs immediately.
              </p>
            </>
          ) : (
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight text-balance">
              Search the web at work speed
            </h1>
          )}

          {/* Primary Search Bar + Instant Google / DuckDuckGo Switcher */}
          <form onSubmit={handleSubmit} className="w-full mt-7">
            <div
              className={`flex flex-col sm:flex-row sm:items-center gap-2 p-2 rounded-2xl border backdrop-blur-md transition-all ${
                isPrivate
                  ? 'bg-[#130F26]/90 border-purple-400/30 focus-within:border-purple-400/70'
                  : 'bg-[var(--gx-bg-surface)]/95 border-[var(--gx-border)] focus-within:border-[var(--gx-accent)]'
              }`}
              style={!isPrivate ? { boxShadow: 'var(--gx-accent-soft-glow)' } : undefined}
            >
              {/* Segmented Search Engine Selector */}
              <div
                role="group"
                aria-label="Choose search engine"
                className="flex items-center p-1 rounded-xl bg-[var(--gx-bg-input)] border border-white/[0.06] shrink-0 self-start sm:self-auto"
              >
                <button
                  type="button"
                  onClick={() => onChangeSearchEngine('google')}
                  aria-pressed={searchEngine === 'google'}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    searchEngine === 'google'
                      ? 'bg-white/[0.12] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <EngineBrandIcon engine="google" size={14} />
                  <span>Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSearchEngine('duckduckgo')}
                  aria-pressed={searchEngine === 'duckduckgo'}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    searchEngine === 'duckduckgo'
                      ? 'bg-white/[0.12] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <EngineBrandIcon engine="duckduckgo" size={14} />
                  <span>DuckDuckGo</span>
                </button>
              </div>

              {/* Search Text Input */}
              <div className="flex items-center flex-1 min-w-0 px-2 gap-2">
                <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search with ${searchEngine === 'google' ? 'Google' : 'DuckDuckGo'} or enter a URL...`}
                  aria-label="Start page search"
                  className="flex-1 min-w-0 h-10 bg-transparent text-[15px] text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Submit search"
                  className="h-9 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all hover:opacity-90 whitespace-nowrap shrink-0"
                  style={{
                    backgroundColor: effectiveAccent,
                    color: isPrivate ? '#FFFFFF' : 'var(--gx-accent-text)',
                    boxShadow: isPrivate ? undefined : 'var(--gx-accent-glow)',
                  }}
                >
                  <span>Search</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Clean unboxed shortcut hints */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-zinc-500">
              <span>
                Tip: use <span className="font-mono text-zinc-300">!g</span> for Google
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <span className="font-mono text-zinc-300">!ddg</span> for DuckDuckGo
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <span className="font-mono text-zinc-300">!w</span> Wikipedia
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <span className="font-mono text-zinc-300">!mdn</span> Docs
              </span>
            </div>
          </form>
        </div>

        {/* Normal Mode: Speed Dial Grid */}
        {!isPrivate ? (
          <section aria-label="Speed Dial shortcuts" className="mt-12 w-full">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-semibold text-zinc-400">Speed Dial</h2>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="text-xs font-medium text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add shortcut</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {speedDial.map((tile) => (
                <div
                  key={tile.id}
                  className="group relative rounded-xl bg-[var(--gx-bg-surface)]/90 hover:bg-[var(--gx-bg-elevated)] border border-white/[0.08] hover:border-[var(--gx-border)] transition-all"
                >
                  <button
                    type="button"
                    onClick={() => onSearchOrNavigate(tile.url)}
                    className="w-full p-4 flex flex-col items-center justify-center gap-3 text-center focus-visible:outline-none focus-visible:ring-2 rounded-xl"
                  >
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center font-display font-bold text-sm tracking-tight bg-[var(--gx-bg-input)] border border-white/[0.08]"
                      style={{ color: tile.accent }}
                    >
                      {tile.shortCode}
                    </div>
                    <span className="text-xs font-medium text-zinc-200 truncate w-full">
                      {tile.title}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveSpeedDial(tile.id);
                    }}
                    aria-label={`Remove ${tile.title} shortcut`}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md flex items-center justify-center text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-400 hover:bg-black/40 transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Bottom Quiet Quick Actions */}
            <div className="mt-10 pt-6 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
              <div className="flex flex-wrap items-center gap-5">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" style={{ color: adTrackerBlocker ? effectiveAccent : '#71717A' }} />
                  <span>Tracker Shield {adTrackerBlocker ? 'Active' : 'Off'}</span>
                </span>
                <button
                  type="button"
                  onClick={onToggleVpnPopover}
                  className="flex items-center gap-1.5 hover:text-white transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-zinc-400" />
                  <span>
                    {vpn.enabled
                      ? `VPN routing via ${currentRegion.label}`
                      : 'Enable built-in VPN'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={onTogglePrivateWindow}
                className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-purple-500/15 hover:text-purple-200 border border-white/[0.08] text-zinc-300 font-medium flex items-center gap-1.5 transition-colors"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Open Private Window</span>
              </button>
            </div>
          </section>
        ) : (
          /* Private Window Mode: Clean Privacy Protections Overview */
          <section aria-label="Private browsing protections" className="mt-12 w-full max-w-[780px] mx-auto">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-xl bg-[#141026]/85 border border-purple-400/20">
                <h2 className="text-sm font-semibold text-white">Zero local history</h2>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  Visited sites, omnibox queries, and tab lists stay in memory only and never touch browser storage.
                </p>
              </div>
              <div className="p-5 rounded-xl bg-[#141026]/85 border border-purple-400/20">
                <h2 className="text-sm font-semibold text-white">Tracker stripping</h2>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  Known ad networks and analytics scripts are stripped server-side before pages reach your viewport.
                </p>
              </div>
              <div className="p-5 rounded-xl bg-[#141026]/85 border border-purple-400/20">
                <h2 className="text-sm font-semibold text-white">Built-in VPN tunnel</h2>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  {vpn.enabled
                    ? `Currently tunneling through ${currentRegion.label} (${currentRegion.exitIp}).`
                    : 'Connect the built-in VPN to mask your region headers and isolate traffic.'}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onToggleVpnPopover}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.1] transition-colors"
              >
                {vpn.enabled ? `VPN Connected (${currentRegion.shortLabel})` : 'Configure VPN Tunnel'}
              </button>
              <button
                type="button"
                onClick={onWipePrivateWindow}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-400/30 transition-colors"
              >
                Close &amp; Wipe Private Session
              </button>
            </div>
          </section>
        )}
        </div>
      </div>

      {/* Add Speed Dial Shortcut Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Speed Dial shortcut"
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#14161F] border border-white/[0.12] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-white">
                Add Speed Dial Shortcut
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddShortcut} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Site Name
                </label>
                <input
                  type="text"
                  value={shortcutTitle}
                  onChange={(e) => setShortcutTitle(e.target.value)}
                  placeholder="e.g. Stack Overflow"
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Website URL
                </label>
                <input
                  type="text"
                  value={shortcutUrl}
                  onChange={(e) => setShortcutUrl(e.target.value)}
                  placeholder="https://stackoverflow.com"
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                  style={{ backgroundColor: effectiveAccent }}
                >
                  Add Shortcut
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
