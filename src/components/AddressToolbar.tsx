import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  EyeOff,
  Globe,
  Home,
  KeyRound,
  Lock,
  MoreVertical,
  RotateCw,
  Search,
  Shield,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import type {
  BookmarkItem,
  BrowserTab,
  BrowsingHistoryRecord,
  SearchEngineId,
  VpnState,
  WindowMode,
} from '../types/browser';
import {
  formatOmniboxDisplay,
  isSafeHttpUrl,
  VPN_REGION_LIST,
} from '../utils/browserEngine';
import { EngineBrandIcon } from './EngineBrandIcon';

interface AddressToolbarProps {
  activeTab: BrowserTab;
  windowMode: WindowMode;
  searchEngine: SearchEngineId;
  vpn: VpnState;
  vpnPopoverOpen: boolean;
  accountPopoverOpen: boolean;
  browserMenuOpen: boolean;
  user: User | null;
  zoomPercent: number;
  adTrackerBlocker: boolean;
  totalBlockedTrackers: number;
  bookmarks: BookmarkItem[];
  history: BrowsingHistoryRecord[];
  showBookmarksBar: boolean;
  accentHex: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onNavigate: (input: string) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  onGoHome: () => void;
  onChangeSearchEngine: (engine: SearchEngineId) => void;
  onToggleBookmark: () => void;
  onToggleReaderMode: () => void;
  onToggleVpnPopover: () => void;
  onToggleAccountPopover: () => void;
  onToggleBrowserMenu: () => void;
  onResetZoom: () => void;
  onToggleTrackerBlocker: () => void;
  onTogglePrivateWindow: () => void;
  onOpenPasswords: () => void;
}

export function AddressToolbar({
  activeTab,
  windowMode,
  searchEngine,
  vpn,
  vpnPopoverOpen,
  accountPopoverOpen,
  browserMenuOpen,
  user,
  zoomPercent,
  adTrackerBlocker,
  totalBlockedTrackers,
  bookmarks,
  history,
  showBookmarksBar,
  accentHex,
  inputRef,
  onNavigate,
  onGoBack,
  onGoForward,
  onReload,
  onGoHome,
  onChangeSearchEngine,
  onToggleBookmark,
  onToggleReaderMode,
  onToggleVpnPopover,
  onToggleAccountPopover,
  onToggleBrowserMenu,
  onResetZoom,
  onToggleTrackerBlocker,
  onTogglePrivateWindow,
  onOpenPasswords,
}: AddressToolbarProps) {
  const [addressValue, setAddressValue] = useState(() => formatOmniboxDisplay(activeTab.url));
  const [isFocused, setIsFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const effectiveAccent = windowMode === 'private' ? '#A855F7' : accentHex;
  const canGoBack = activeTab.historyIndex > 0;
  const canGoForward = activeTab.historyIndex < activeTab.history.length - 1;
  const isWebPage = isSafeHttpUrl(activeTab.url);
  const isBookmarked = isWebPage && bookmarks.some((b) => b.url === activeTab.url);
  const activeRegion = VPN_REGION_LIST.find((r) => r.id === vpn.regionId) || VPN_REGION_LIST[0];

  useEffect(() => {
    if (!isFocused) {
      setAddressValue(formatOmniboxDisplay(activeTab.url));
    }
  }, [activeTab.url, activeTab.id, isFocused]);

  // Fetch live search suggestions while typing
  useEffect(() => {
    if (!isFocused) return;
    const trimmed = addressValue.trim();
    if (trimmed.length < 2 || trimmed.startsWith('http') || trimmed.startsWith('vortex://')) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/suggest?q=${encodeURIComponent(trimmed)}&engine=${encodeURIComponent(searchEngine)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions?: string[] };
        setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      } catch {
        setSuggestions([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [addressValue, isFocused, searchEngine]);

  // Close dropdown on outside click/touch
  useEffect(() => {
    function handleOutsideClick(e: Event) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  const matchedBookmarks = isFocused && addressValue.trim().length > 0
    ? bookmarks
        .filter(
          (b) =>
            b.title.toLowerCase().includes(addressValue.toLowerCase()) ||
            b.url.toLowerCase().includes(addressValue.toLowerCase())
        )
        .slice(0, 3)
    : [];

  const matchedHistory =
    isFocused && windowMode === 'normal' && addressValue.trim().length > 0
      ? history
          .filter(
            (h) =>
              h.title.toLowerCase().includes(addressValue.toLowerCase()) ||
              h.url.toLowerCase().includes(addressValue.toLowerCase())
          )
          .slice(0, 3)
      : [];

  const showDropdown =
    isFocused &&
    addressValue.trim().length > 0 &&
    (suggestions.length > 0 || matchedBookmarks.length > 0 || matchedHistory.length > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addressValue.trim()) return;
    setIsFocused(false);
    inputRef.current?.blur();
    onNavigate(addressValue.trim());
  };

  const nextEngine: SearchEngineId = searchEngine === 'google' ? 'duckduckgo' : 'google';
  const barBookmarks = bookmarks.filter((b) => b.folder === 'Bookmarks Bar').slice(0, 8);

  return (
    <div
      className={`border-b z-20 transition-colors ${
        windowMode === 'private'
          ? 'bg-[#16122A] border-purple-500/20'
          : 'bg-[var(--gx-bg-surface)] border-[var(--gx-border)]'
      }`}
    >
      {/* Main Toolbar Row */}
      <div className="h-[46px] px-1.5 sm:px-2.5 flex items-center gap-1 sm:gap-2">
        {/* Nav buttons */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onGoBack}
            disabled={!canGoBack}
            aria-label="Go back"
            title="Back"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-white/[0.08] disabled:text-zinc-600 disabled:hover:bg-transparent transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onGoForward}
            disabled={!canGoForward}
            aria-label="Go forward"
            title="Forward"
            className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center text-zinc-300 hover:bg-white/[0.08] disabled:text-zinc-600 disabled:hover:bg-transparent transition-colors"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onReload}
            aria-label="Reload page"
            title="Reload"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-white/[0.08] transition-colors"
          >
            <RotateCw className={`w-3.5 h-3.5 ${activeTab.isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Speed Dial home"
            title="Speed Dial"
            className="hidden sm:flex w-8 h-8 rounded-lg items-center justify-center text-zinc-300 hover:bg-white/[0.08] transition-colors"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        {/* Omnibox Container */}
        <div ref={containerRef} className="relative flex-1 min-w-0">
          <form
            onSubmit={handleSubmit}
            className={`flex items-center h-[34px] rounded-lg px-1.5 gap-1.5 border transition-all ${
              windowMode === 'private'
                ? 'bg-[#0C0918] border-purple-400/25'
                : 'bg-[var(--gx-bg-input)] border-white/[0.1]'
            }`}
            style={
              isFocused
                ? {
                    borderColor: effectiveAccent,
                    boxShadow: `0 0 0 1px ${effectiveAccent}55, var(--gx-accent-glow)`,
                  }
                : undefined
            }
          >
            {/* Opera GX-style VPN Button inside left edge of address bar */}
            <button
              type="button"
              onClick={onToggleVpnPopover}
              aria-label={vpn.enabled ? `VPN connected via ${activeRegion.shortLabel}` : 'VPN off, open settings'}
              aria-expanded={vpnPopoverOpen}
              className={`h-[24px] px-1.5 sm:px-2 rounded text-[11px] font-mono font-semibold tracking-wide flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                vpn.enabled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/30'
                  : 'bg-white/[0.06] text-zinc-400 border border-white/[0.08] hover:text-zinc-200 hover:bg-white/[0.1]'
              }`}
            >
              <span>VPN</span>
              {vpn.enabled && <span className="hidden sm:inline text-[10px] opacity-85">{activeRegion.countryCode}</span>}
            </button>

            {/* Security lock */}
            <span className="hidden sm:inline-flex text-zinc-500 pl-0.5 shrink-0" title={isWebPage ? 'Encrypted proxy connection' : 'Internal Vortex page'}>
              <Lock className="w-3.5 h-3.5" />
            </span>

            {/* Search Engine Instant Toggle right inside Omnibox */}
            <button
              type="button"
              onClick={() => onChangeSearchEngine(nextEngine)}
              title={`Current search engine: ${searchEngine === 'google' ? 'Google' : 'DuckDuckGo'}. Click to switch to ${nextEngine === 'google' ? 'Google' : 'DuckDuckGo'}`}
              aria-label={`Switch search engine from ${searchEngine === 'google' ? 'Google' : 'DuckDuckGo'} to ${nextEngine === 'google' ? 'Google' : 'DuckDuckGo'}`}
              className="h-[24px] px-1.5 rounded flex items-center gap-1.5 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <EngineBrandIcon engine={searchEngine} size={13} />
              <span className="hidden md:inline text-[11.5px]">
                {searchEngine === 'google' ? 'Google' : 'DuckDuckGo'}
              </span>
            </button>

            {/* Address / Search Input */}
            <input
              ref={inputRef}
              type="text"
              value={addressValue}
              onChange={(e) => setAddressValue(e.target.value)}
              onFocus={(e) => {
                setIsFocused(true);
                e.currentTarget.select();
              }}
              placeholder={`Search with ${searchEngine === 'google' ? 'Google' : 'DuckDuckGo'} or enter URL (try !g, !ddg, !w)`}
              aria-label="Address bar or search"
              className="flex-1 min-w-0 bg-transparent text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none font-mono"
            />

            {isFocused && addressValue && (
              <button
                type="button"
                onClick={() => setAddressValue('')}
                aria-label="Clear address bar"
                className="p-1 text-zinc-500 hover:text-zinc-200 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Right Omnibox Actions: Reader Mode & Bookmark Star */}
            {isWebPage && (
              <button
                type="button"
                onClick={onToggleReaderMode}
                title={activeTab.readerMode ? 'Exit Reader Mode' : 'Open Reader Mode'}
                aria-label={activeTab.readerMode ? 'Exit Reader Mode' : 'Open Reader Mode'}
                aria-pressed={activeTab.readerMode}
                className={`${isFocused ? 'hidden sm:flex' : 'flex'} w-6 h-6 rounded items-center justify-center transition-colors shrink-0 ${
                  activeTab.readerMode
                    ? 'text-white bg-white/15'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/10'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>
            )}

            {isWebPage && (
              <button
                type="button"
                onClick={onOpenPasswords}
                title="Password Manager for this site"
                aria-label="Open Password Manager"
                className="hidden sm:flex w-6 h-6 rounded items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/10 transition-colors shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
            )}

            {isWebPage && (
              <button
                type="button"
                onClick={onToggleBookmark}
                title={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
                aria-pressed={isBookmarked}
                className={`${isFocused ? 'hidden sm:flex' : 'flex'} w-6 h-6 rounded items-center justify-center text-zinc-400 hover:text-amber-300 hover:bg-white/10 transition-colors shrink-0`}
              >
                <Star
                  className="w-3.5 h-3.5"
                  fill={isBookmarked ? '#F59E0B' : 'none'}
                  stroke={isBookmarked ? '#F59E0B' : 'currentColor'}
                />
              </button>
            )}
          </form>

          {/* Autocomplete Dropdown */}
          {showDropdown && (
            <div
              role="listbox"
              aria-label="Address bar suggestions"
              className="absolute left-0 right-0 top-[38px] rounded-xl bg-[var(--gx-bg-surface)] border border-white/[0.12] shadow-2xl overflow-hidden z-50 py-1.5"
            >
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setIsFocused(false);
                  onNavigate(addressValue.trim());
                }}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-sm hover:bg-white/[0.06] transition-colors"
              >
                <Search className="w-4 h-4 text-zinc-400 shrink-0" />
                <span className="text-zinc-100 truncate font-medium">{addressValue.trim()}</span>
                <span className="text-xs text-zinc-500 ml-auto whitespace-nowrap shrink-0">
                  {searchEngine === 'google' ? 'Google Search' : 'DuckDuckGo Search'}
                </span>
              </button>

              {matchedBookmarks.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsFocused(false);
                    onNavigate(bm.url);
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-sm hover:bg-white/[0.06] transition-colors"
                >
                  <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-zinc-100 truncate">{bm.title}</span>
                  <span className="text-xs text-zinc-500 font-mono truncate ml-auto max-w-[40%]">
                    {bm.url}
                  </span>
                </button>
              ))}

              {matchedHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsFocused(false);
                    onNavigate(item.url);
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-sm hover:bg-white/[0.06] transition-colors"
                >
                  <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span className="text-zinc-200 truncate">{item.title}</span>
                  <span className="text-xs text-zinc-500 font-mono truncate ml-auto max-w-[40%]">
                    {item.url}
                  </span>
                </button>
              ))}

              {suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsFocused(false);
                    onNavigate(sug);
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-sm hover:bg-white/[0.06] transition-colors"
                >
                  <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span className="text-zinc-200 truncate">{sug}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Toolbar Controls: Zoom, Shield, Private Window, Google Account, Menu */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {zoomPercent !== 100 && (
            <button
              type="button"
              onClick={onResetZoom}
              title="Click to reset zoom to 100%"
              aria-label={`Zoom ${zoomPercent} percent, reset to 100 percent`}
              className="hidden sm:flex h-8 px-2 rounded-lg items-center text-[11px] font-mono tabular-nums text-zinc-200 bg-white/[0.08] hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0"
            >
              {zoomPercent}%
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTrackerBlocker}
            title={
              adTrackerBlocker
                ? `Ad & Tracker Shield ON (${totalBlockedTrackers} blocked this session)`
                : 'Ad & Tracker Shield OFF'
            }
            aria-label={
              adTrackerBlocker
                ? `Tracker shield enabled, ${totalBlockedTrackers} blocked`
                : 'Tracker shield disabled'
            }
            aria-pressed={adTrackerBlocker}
            className={`hidden md:flex h-8 px-2.5 rounded-lg items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              adTrackerBlocker
                ? 'text-zinc-200 bg-white/[0.06] hover:bg-white/[0.1]'
                : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.06]'
            }`}
          >
            {adTrackerBlocker ? (
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
            ) : (
              <Shield className="w-4 h-4 shrink-0" />
            )}
            <span className="font-mono tabular-nums text-[11.5px]">{totalBlockedTrackers}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePrivateWindow}
            aria-label={windowMode === 'private' ? 'Return to Normal Window' : 'New Private Window'}
            title={windowMode === 'private' ? 'Return to Normal Window' : 'New Private Window (Ctrl+Shift+N)'}
            className={`hidden sm:flex h-8 px-2.5 rounded-lg items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              windowMode === 'private'
                ? 'bg-purple-500/20 text-purple-200 border border-purple-400/40'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Private</span>
          </button>

          {/* Google Account / Sign In Button */}
          <button
            type="button"
            data-popover-trigger="account"
            onClick={onToggleAccountPopover}
            aria-expanded={accountPopoverOpen}
            aria-label={user ? `Google Account: ${user.displayName || user.email}` : 'Sign in with Google'}
            title={user ? `${user.displayName || user.email} — Switch account` : 'Sign in with Google or another account'}
            className={`h-8 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              user
                ? 'pl-1.5 pr-2.5 bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-zinc-100'
                : 'px-2.5 bg-white hover:bg-zinc-100 text-[#11131B] font-semibold'
            }`}
          >
            {user ? (
              <>
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                    style={{ backgroundColor: effectiveAccent, color: 'var(--gx-accent-text)' }}
                  >
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </span>
                )}
                <span className="hidden xl:inline max-w-[110px] truncate">
                  {user.displayName?.split(' ')[0] || 'Account'}
                </span>
              </>
            ) : (
              <>
                <EngineBrandIcon engine="google" size={14} />
                <span className="hidden sm:inline">Sign in</span>
              </>
            )}
          </button>

          {/* Browser Menu (⋮) */}
          <button
            type="button"
            data-popover-trigger="menu"
            onClick={onToggleBrowserMenu}
            aria-expanded={browserMenuOpen}
            aria-label="Browser menu"
            title="Customize and control Vortex GX"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
              browserMenuOpen
                ? 'bg-white/[0.14] text-white'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bookmarks Bar */}
      {showBookmarksBar && barBookmarks.length > 0 && (
        <div className="h-[30px] px-3 flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-white/[0.05]">
          {barBookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => onNavigate(bm.url)}
              className="px-2 py-0.5 rounded text-[12px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Globe className="w-3 h-3 text-zinc-500 shrink-0" />
              <span>{bm.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
