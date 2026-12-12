import {
  Bookmark,
  Briefcase,
  Compass,
  EyeOff,
  FlaskConical,
  Gauge,
  History,
  KeyRound,
  Palette,
  Settings,
} from 'lucide-react';
import type { SidebarPanelId, WindowMode, Workspace, WorkspaceId } from '../types/browser';
import { VortexLogo } from './EngineBrandIcon';

interface SidebarRailProps {
  windowMode: WindowMode;
  workspaces: Workspace[];
  activeWorkspaceId: WorkspaceId;
  activePanel: SidebarPanelId;
  accentHex: string;
  privateTabCount: number;
  limiterActiveCount: number;
  onSelectWorkspace: (id: WorkspaceId) => void;
  onTogglePrivateWindow: () => void;
  onTogglePanel: (panel: SidebarPanelId) => void;
}

const WORKSPACE_ICONS: Record<WorkspaceId, typeof Compass> = {
  main: Compass,
  work: Briefcase,
  research: FlaskConical,
};

export function SidebarRail({
  windowMode,
  workspaces,
  activeWorkspaceId,
  activePanel,
  accentHex,
  privateTabCount,
  limiterActiveCount,
  onSelectWorkspace,
  onTogglePrivateWindow,
  onTogglePanel,
}: SidebarRailProps) {
  const effectiveAccent = windowMode === 'private' ? '#A855F7' : accentHex;

  const activeButtonStyle = {
    boxShadow: `inset 0 0 0 1px ${effectiveAccent}66, var(--gx-accent-soft-glow)`,
  };

  return (
    <aside
      aria-label="Browser sidebar"
      className={`w-[52px] shrink-0 flex flex-col items-center justify-between py-2.5 border-r select-none z-20 transition-colors ${
        windowMode === 'private'
          ? 'bg-[#090713] border-purple-500/20'
          : 'bg-[var(--gx-bg-rail)] border-[var(--gx-border)]'
      }`}
    >
      <div className="flex flex-col items-center gap-2 w-full">
        {/* Brand mark */}
        <div
          className="w-9 h-9 flex items-center justify-center rounded-lg mb-1"
          title="Vortex GX Browser"
        >
          <VortexLogo accentColor={effectiveAccent} size={24} />
        </div>

        {/* Workspaces */}
        <div className="flex flex-col items-center gap-1 w-full px-1.5" role="group" aria-label="Workspaces">
          {workspaces.map((ws) => {
            const Icon = WORKSPACE_ICONS[ws.id];
            const isSelected = windowMode === 'normal' && activeWorkspaceId === ws.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                title={`${ws.name} workspace (${ws.tabs.length} ${ws.tabs.length === 1 ? 'tab' : 'tabs'})`}
                aria-label={`${ws.name} workspace`}
                aria-pressed={isSelected}
                className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
                  isSelected
                    ? 'text-white bg-white/[0.09]'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                }`}
                style={isSelected ? activeButtonStyle : undefined}
              >
                <Icon className="w-[18px] h-[18px]" style={isSelected ? { color: effectiveAccent } : undefined} />
              </button>
            );
          })}
        </div>

        <div className="w-6 h-px bg-white/[0.08] my-1" />

        {/* Private Window Toggle */}
        <button
          type="button"
          onClick={onTogglePrivateWindow}
          title={
            windowMode === 'private'
              ? 'Switch back to Normal Window'
              : `Open Private Window${privateTabCount > 0 ? ` (${privateTabCount} open)` : ''}`
          }
          aria-label={windowMode === 'private' ? 'Switch to Normal Window' : 'Open Private Window'}
          aria-pressed={windowMode === 'private'}
          className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            windowMode === 'private'
              ? 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-400/50'
              : 'text-zinc-400 hover:text-purple-300 hover:bg-purple-500/10'
          }`}
        >
          <EyeOff className="w-[18px] h-[18px]" />
        </button>

        {/* RGB Theme Studio */}
        <button
          type="button"
          onClick={() => onTogglePanel('theme')}
          title="RGB Theme Studio & Dark Shades"
          aria-label="Theme Studio"
          aria-pressed={activePanel === 'theme'}
          className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            activePanel === 'theme'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
          style={activePanel === 'theme' ? activeButtonStyle : undefined}
        >
          <Palette
            className="w-[18px] h-[18px]"
            style={activePanel === 'theme' ? { color: effectiveAccent } : undefined}
          />
        </button>

        {/* GX Control / Work Limiter */}
        <button
          type="button"
          onClick={() => onTogglePanel('limiter')}
          title="GX Work Limiter & Tab Hibernation"
          aria-label="Work Limiter and Performance"
          aria-pressed={activePanel === 'limiter'}
          className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            activePanel === 'limiter'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
          style={activePanel === 'limiter' ? activeButtonStyle : undefined}
        >
          <Gauge
            className="w-[18px] h-[18px]"
            style={limiterActiveCount > 0 || activePanel === 'limiter' ? { color: effectiveAccent } : undefined}
          />
        </button>

        {/* Password Manager */}
        <button
          type="button"
          onClick={() => onTogglePanel('passwords')}
          title="Password Manager (Encrypted Vault)"
          aria-label="Password Manager"
          aria-pressed={activePanel === 'passwords'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            activePanel === 'passwords'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
          style={activePanel === 'passwords' ? activeButtonStyle : undefined}
        >
          <KeyRound
            className="w-[18px] h-[18px]"
            style={activePanel === 'passwords' ? { color: effectiveAccent } : undefined}
          />
        </button>

        {/* Bookmarks */}
        <button
          type="button"
          onClick={() => onTogglePanel('bookmarks')}
          title="Bookmarks"
          aria-label="Bookmarks panel"
          aria-pressed={activePanel === 'bookmarks'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            activePanel === 'bookmarks'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
          style={activePanel === 'bookmarks' ? activeButtonStyle : undefined}
        >
          <Bookmark className="w-[18px] h-[18px]" />
        </button>

        {/* History */}
        <button
          type="button"
          onClick={() => onTogglePanel('history')}
          title="Browsing History"
          aria-label="History panel"
          aria-pressed={activePanel === 'history'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            activePanel === 'history'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
          style={activePanel === 'history' ? activeButtonStyle : undefined}
        >
          <History className="w-[18px] h-[18px]" />
        </button>
      </div>

      {/* Bottom Settings */}
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => onTogglePanel('settings')}
          title="Browser Settings & Search Engine"
          aria-label="Browser settings"
          aria-pressed={activePanel === 'settings'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 ${
            activePanel === 'settings'
              ? 'bg-white/[0.1] text-white'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          }`}
          style={activePanel === 'settings' ? activeButtonStyle : undefined}
        >
          <Settings className="w-[18px] h-[18px]" />
        </button>
      </div>
    </aside>
  );
}
