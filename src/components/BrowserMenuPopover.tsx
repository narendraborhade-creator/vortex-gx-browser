import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Copy,
  EyeOff,
  Gauge,
  KeyRound,
  Minus,
  Palette,
  Plus,
  PlusSquare,
  Settings,
  UserCircle2,
} from 'lucide-react';
import type { SidebarPanelId } from '../types/browser';

interface BrowserMenuPopoverProps {
  currentUrl: string;
  zoomPercent: number;
  isSignedIn: boolean;
  userEmail?: string | null;
  onClose: () => void;
  onNewTab: () => void;
  onTogglePrivateWindow: () => void;
  onZoomChange: (nextZoom: number) => void;
  onOpenPanel: (panel: Exclude<SidebarPanelId, 'none'>) => void;
  onOpenAccount: () => void;
}

export function BrowserMenuPopover({
  currentUrl,
  zoomPercent,
  isSignedIn,
  userEmail,
  onClose,
  onNewTab,
  onTogglePrivateWindow,
  onZoomChange,
  onOpenPanel,
  onOpenAccount,
}: BrowserMenuPopoverProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function handleOutside(e: Event) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-popover-trigger="menu"]')) return;
      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose();
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard failures in restricted frames
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Browser menu"
      className="absolute right-2.5 top-[50px] w-[264px] rounded-xl bg-[var(--gx-bg-surface)] border border-white/[0.12] shadow-2xl z-50 py-1.5 text-xs text-zinc-200"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onNewTab();
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-white/[0.06] transition-colors"
      >
        <span className="flex items-center gap-2.5">
          <PlusSquare className="w-4 h-4 text-zinc-400" />
          <span>New Tab</span>
        </span>
        <span className="text-[11px] font-mono text-zinc-500">Ctrl+T</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onTogglePrivateWindow();
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-white/[0.06] transition-colors"
      >
        <span className="flex items-center gap-2.5">
          <EyeOff className="w-4 h-4 text-purple-300" />
          <span>Private Window</span>
        </span>
        <span className="text-[11px] font-mono text-zinc-500">Ctrl+Shift+N</span>
      </button>

      <div className="my-1.5 border-t border-white/[0.07]" />

      {/* Zoom Controls */}
      <div className="px-3.5 py-2 flex items-center justify-between">
        <span className="text-zinc-300">Zoom</span>
        <div className="flex items-center gap-1 bg-[#0B0C10] border border-white/[0.08] rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(75, zoomPercent - 10))}
            disabled={zoomPercent <= 75}
            aria-label="Zoom out"
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-300 hover:bg-white/[0.08] disabled:opacity-40"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(100)}
            title="Reset zoom to 100%"
            className="px-2 h-6 rounded text-[11px] font-mono tabular-nums text-zinc-100 hover:bg-white/[0.08]"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(150, zoomPercent + 10))}
            disabled={zoomPercent >= 150}
            aria-label="Zoom in"
            className="w-6 h-6 rounded flex items-center justify-center text-zinc-300 hover:bg-white/[0.08] disabled:opacity-40"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      <button
        type="button"
        role="menuitem"
        onClick={handleCopyUrl}
        className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-white/[0.06] transition-colors"
      >
        <span className="flex items-center gap-2.5">
          {copied ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <Copy className="w-4 h-4 text-zinc-400" />
          )}
          <span>{copied ? 'URL Copied' : 'Copy Current URL'}</span>
        </span>
      </button>

      <div className="my-1.5 border-t border-white/[0.07]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenPanel('passwords');
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <KeyRound className="w-4 h-4 text-zinc-400" />
        <span>Password Manager</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenPanel('bookmarks');
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <Bookmark className="w-4 h-4 text-zinc-400" />
        <span>Bookmarks</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenPanel('history');
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <Clock className="w-4 h-4 text-zinc-400" />
        <span>History</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenPanel('theme');
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <Palette className="w-4 h-4 text-zinc-400" />
        <span>RGB Theme Studio</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenPanel('limiter');
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <Gauge className="w-4 h-4 text-zinc-400" />
        <span>GX Work Limiter</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onOpenPanel('settings');
          onClose();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <Settings className="w-4 h-4 text-zinc-400" />
        <span>Settings</span>
      </button>

      <div className="my-1.5 border-t border-white/[0.07]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onOpenAccount();
        }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
      >
        <UserCircle2 className="w-4 h-4 text-zinc-400 shrink-0" />
        <span className="truncate">
          {isSignedIn ? userEmail || 'Manage Google Account' : 'Sign in with Google'}
        </span>
      </button>
    </div>
  );
}
