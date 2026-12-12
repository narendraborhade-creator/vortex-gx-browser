import { useEffect, useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  LogOut,
  RefreshCw,
  Shield,
  UserPlus,
  X,
} from 'lucide-react';
import { isEmbeddedFrame } from '../firebase';
import { EngineBrandIcon } from './EngineBrandIcon';

interface AccountPopoverProps {
  user: User | null;
  authLoading: boolean;
  syncing: boolean;
  authError: string | null;
  syncError: string | null;
  accentHex: string;
  isPrivate: boolean;
  onClose: () => void;
  onSignInGoogle: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

export function AccountPopover({
  user,
  authLoading,
  syncing,
  authError,
  syncError,
  accentHex,
  isPrivate,
  onClose,
  onSignInGoogle,
  onSwitchAccount,
  onSignOut,
}: AccountPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const embedded = isEmbeddedFrame();

  useEffect(() => {
    function handleOutside(e: Event) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-popover-trigger="account"]')) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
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

  const initials = (user?.displayName || user?.email || 'G')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Google Account and Browser Profile"
      className="absolute right-3 top-[50px] w-[332px] max-w-[calc(100vw-24px)] rounded-2xl bg-[var(--gx-bg-surface)] border border-white/[0.12] shadow-2xl z-50 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <EngineBrandIcon engine="google" size={16} />
          <h2 className="font-display text-sm font-semibold text-white">
            {user ? 'Google Account' : 'Browser Profile'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account menu"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-4 space-y-4">
        {user ? (
          <>
            {/* Signed-in Profile Identity */}
            <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--gx-bg-input)] border border-white/[0.08]">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Google profile'}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center font-display font-semibold text-sm shrink-0"
                  style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text)' }}
                >
                  {initials || 'U'}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">
                  {user.displayName || 'Google User'}
                </div>
                <div className="text-xs text-zinc-400 truncate font-mono">
                  {user.email}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-emerald-400">
                  {syncing ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Syncing theme, bookmarks &amp; settings...</span>
                    </>
                  ) : syncError ? (
                    <>
                      <AlertTriangle className="w-3 h-3 text-amber-400" />
                      <span className="text-amber-300">Signed in (local save active)</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Cloud Sync active</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {isPrivate && (
              <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-400/25 text-[11.5px] text-purple-200 flex items-start gap-2">
                <Shield className="w-3.5 h-3.5 text-purple-300 shrink-0 mt-0.5" />
                <span>Private Window history is never synced to your account.</span>
              </div>
            )}

            {/* Account Actions */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={authLoading}
                onClick={onSwitchAccount}
                className="w-full h-10 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4 text-zinc-300 shrink-0" />
                <span>Sign in with another account</span>
              </button>

              <button
                type="button"
                disabled={authLoading}
                onClick={onSignOut}
                className="w-full h-9 px-3.5 rounded-xl bg-transparent hover:bg-red-500/10 border border-white/[0.08] hover:border-red-400/30 text-xs font-medium text-zinc-300 hover:text-red-300 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Sign out</span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Guest Mode Notice */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                <Cloud className="w-4 h-4 text-zinc-400" />
                <span>Sync across sessions with Google</span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Sign in to back up your bookmarks, Speed Dial shortcuts, custom RGB theme, search engine, and normal browsing history securely.
              </p>
            </div>

            {/* Primary Google Sign-in & Account Chooser Buttons */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={authLoading}
                onClick={onSignInGoogle}
                className="w-full h-10 px-4 rounded-xl bg-white hover:bg-zinc-100 text-[#11131B] text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 shadow-sm"
              >
                <EngineBrandIcon engine="google" size={16} />
                <span>{authLoading ? 'Opening Google Sign-In...' : 'Sign in with Google'}</span>
              </button>

              <button
                type="button"
                disabled={authLoading}
                onClick={onSwitchAccount}
                className="w-full h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-zinc-100 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                <span>Sign in with another account</span>
              </button>
            </div>

            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Currently browsing in local Guest profile. You can continue without signing in at any time.
            </p>
          </>
        )}

        {authError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-500/10 border border-red-400/30 text-[11.5px] text-red-200 leading-relaxed space-y-2"
          >
            <p>{authError}</p>
            {embedded && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-white underline underline-offset-2 hover:text-zinc-200"
              >
                <span>Open Vortex GX in a full tab to sign in</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {!authError && embedded && !user && (
          <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between text-[11px] text-zinc-400">
            <span>Popup blocked in preview?</span>
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-zinc-200 hover:text-white font-medium"
            >
              <span>Open full tab</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
