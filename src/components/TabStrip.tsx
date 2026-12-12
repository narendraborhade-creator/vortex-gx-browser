import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  EyeOff,
  FolderPlus,
  Globe,
  Layers,
  Loader2,
  Moon,
  Plus,
  SlidersHorizontal,
  Trash2,
  Ungroup,
  X,
} from 'lucide-react';
import type { BrowserTab, TabGroup, TabGroupColorId, WindowMode } from '../types/browser';
import {
  parseSearchInternalUrl,
  VORTEX_PRIVATE_START_URL,
  VORTEX_START_URL,
} from '../utils/browserEngine';
import {
  buildTabStripSegments,
  TAB_GROUP_COLOR_LIST,
  TAB_GROUP_COLORS,
} from '../utils/tabGroups';
import { EngineBrandIcon } from './EngineBrandIcon';

interface TabStripProps {
  tabs: BrowserTab[];
  tabGroups: TabGroup[];
  activeTabId: string;
  windowMode: WindowMode;
  workspaceName: string;
  accentHex: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  onExitPrivateWindow: () => void;
  onCreateGroupForTab: (tabId: string, name: string, color: TabGroupColorId) => void;
  onAssignTabToGroup: (tabId: string, groupId: string) => void;
  onUngroupTab: (tabId: string) => void;
  onToggleGroupCollapsed: (groupId: string) => void;
  onUpdateGroup: (groupId: string, patch: { name?: string; color?: TabGroupColorId }) => void;
  onNewTabInGroup: (groupId: string) => void;
  onDeleteGroup: (groupId: string, closeMemberTabs: boolean) => void;
}

export function TabStrip({
  tabs,
  tabGroups,
  activeTabId,
  windowMode,
  workspaceName,
  accentHex,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onExitPrivateWindow,
  onCreateGroupForTab,
  onAssignTabToGroup,
  onUngroupTab,
  onToggleGroupCollapsed,
  onUpdateGroup,
  onNewTabInGroup,
  onDeleteGroup,
}: TabStripProps) {
  const effectiveAccent = windowMode === 'private' ? '#A855F7' : accentHex;
  const segments = buildTabStripSegments(tabs, tabGroups);

  // Floating Group Editor popover (for editing an existing group)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupRenameValue, setGroupRenameValue] = useState('');

  // Floating Tab Grouping menu (for creating a new group or moving a specific tab)
  const [groupingTabId, setGroupingTabId] = useState<string | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState<TabGroupColorId>('cyan');

  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setEditingGroupId(null);
        setGroupingTabId(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setEditingGroupId(null);
        setGroupingTabId(null);
      }
    }
    if (editingGroupId || groupingTabId) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleEsc);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        document.removeEventListener('keydown', handleEsc);
      };
    }
  }, [editingGroupId, groupingTabId]);

  const openGroupEditor = (group: TabGroup) => {
    setGroupingTabId(null);
    setEditingGroupId(group.id);
    setGroupRenameValue(group.name);
  };

  const openTabGroupPicker = (tabId: string) => {
    setEditingGroupId(null);
    setGroupingTabId(tabId);
    setNewGroupName('');
    setNewGroupColor(
      TAB_GROUP_COLOR_LIST[tabGroups.length % TAB_GROUP_COLOR_LIST.length].id
    );
  };

  const editingGroup = editingGroupId
    ? tabGroups.find((g) => g.id === editingGroupId) || null
    : null;
  const groupingTab = groupingTabId
    ? tabs.find((t) => t.id === groupingTabId) || null
    : null;

  const renderTabPill = (tab: BrowserTab, groupThemeHex?: string) => {
    const isActive = tab.id === activeTabId;
    const searchInfo = parseSearchInternalUrl(tab.url);
    const isStart = tab.url === VORTEX_START_URL || tab.url === VORTEX_PRIVATE_START_URL;
    const topBarColor = groupThemeHex || effectiveAccent;

    return (
      <div
        key={tab.id}
        onContextMenu={(e) => {
          e.preventDefault();
          openTabGroupPicker(tab.id);
        }}
        className={`group relative flex items-center min-w-[120px] max-w-[210px] h-[33px] rounded-t-lg transition-colors shrink-0 ${
          isActive
            ? windowMode === 'private'
              ? 'bg-[#16122A] text-white border-t border-x border-purple-400/35'
              : 'bg-[var(--gx-bg-surface)] text-white border-t border-x border-white/[0.12]'
            : 'bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200 border-t border-x border-transparent'
        }`}
        style={
          groupThemeHex
            ? {
                borderBottom: `2px solid ${groupThemeHex}`,
              }
            : undefined
        }
      >
        {/* Top active or group accent line */}
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute top-0 left-2 right-2 h-[2px] rounded-b"
            style={{
              backgroundColor: topBarColor,
              boxShadow: groupThemeHex ? `0 0 8px ${groupThemeHex}88` : 'var(--gx-accent-glow)',
            }}
          />
        )}

        <button
          type="button"
          role="tab"
          aria-selected={isActive}
          onClick={() => onSelectTab(tab.id)}
          className="flex items-center gap-2 pl-2.5 pr-1 py-1.5 flex-1 min-w-0 text-left focus-visible:outline-none"
        >
          {tab.isLoading ? (
            <Loader2
              className="w-3.5 h-3.5 animate-spin shrink-0"
              style={{ color: topBarColor }}
            />
          ) : tab.hibernated ? (
            <Moon className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          ) : searchInfo ? (
            <EngineBrandIcon engine={searchInfo.engine} size={14} />
          ) : windowMode === 'private' && isStart ? (
            <EyeOff className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          )}
          <span className="text-[12.5px] font-medium truncate leading-none">
            {tab.title}
          </span>
        </button>

        {/* Quick Group Tab trigger */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openTabGroupPicker(tab.id);
          }}
          title="Add or move tab to group"
          aria-label={`Group options for ${tab.title}`}
          className={`w-5 h-5 rounded flex items-center justify-center transition-colors shrink-0 ${
            isActive
              ? 'text-zinc-500 hover:text-white hover:bg-white/10'
              : 'text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-white hover:bg-white/10'
          }`}
        >
          <Layers className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCloseTab(tab.id);
          }}
          aria-label={`Close tab ${tab.title}`}
          className={`mr-1 w-5 h-5 rounded flex items-center justify-center transition-colors shrink-0 ${
            isActive
              ? 'text-zinc-400 hover:text-white hover:bg-white/10'
              : 'text-zinc-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-white hover:bg-white/10'
          }`}
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <div
      className={`relative h-[40px] flex items-end justify-between px-2 pt-1.5 gap-2 border-b select-none transition-colors ${
        windowMode === 'private'
          ? 'bg-[#0A0816] border-purple-500/20'
          : 'bg-[var(--gx-bg-canvas)] border-[var(--gx-border)]'
      }`}
    >
      {/* Tabs & Tab Groups scrollable container */}
      <div
        role="tablist"
        aria-label={windowMode === 'private' ? 'Private window tabs' : `${workspaceName} tabs`}
        className="flex items-end gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0"
      >
        {segments.map((segment) => {
          if (segment.kind === 'ungrouped') {
            return renderTabPill(segment.tab);
          }

          const { group, tabs: memberTabs } = segment;
          const colorTheme = TAB_GROUP_COLORS[group.color] || TAB_GROUP_COLORS.cyan;
          const containsActive = memberTabs.some((t) => t.id === activeTabId);

          return (
            <div
              key={group.id}
              data-tab-group={group.id}
              className="flex items-end gap-0.5 shrink-0"
            >
              {/* Colored Tab Group Chip */}
              <div
                onContextMenu={(e) => {
                  e.preventDefault();
                  openGroupEditor(group);
                }}
                className="flex items-center h-[28px] mb-[3px] rounded-md border text-[11.5px] font-semibold transition-all shrink-0 overflow-hidden"
                style={{
                  backgroundColor: colorTheme.bgTint,
                  borderColor: containsActive ? colorTheme.hex : colorTheme.borderTint,
                  color: colorTheme.textHex,
                }}
              >
                <button
                  type="button"
                  onClick={() => onToggleGroupCollapsed(group.id)}
                  aria-expanded={!group.collapsed}
                  aria-label={`${group.collapsed ? 'Expand' : 'Collapse'} tab group ${group.name}`}
                  className="h-full pl-2 pr-1.5 flex items-center gap-1 hover:bg-white/[0.08] transition-colors"
                >
                  {group.collapsed ? (
                    <ChevronRight className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  )}
                  <span className="max-w-[110px] truncate">{group.name}</span>
                  <span className="text-[10px] opacity-80 font-mono tabular-nums">
                    ({memberTabs.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openGroupEditor(group)}
                  title={`Edit group ${group.name}`}
                  aria-label={`Edit tab group ${group.name}`}
                  className="h-full px-1.5 hover:bg-white/[0.12] border-l transition-colors"
                  style={{ borderColor: colorTheme.borderTint }}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
              </div>

              {/* Member tabs (hidden when group is collapsed) */}
              {!group.collapsed &&
                memberTabs.map((member) => renderTabPill(member, colorTheme.hex))}
            </div>
          );
        })}

        {/* New tab button */}
        <button
          type="button"
          onClick={onNewTab}
          aria-label="New tab"
          title="New Tab (Ctrl+T)"
          className="h-[30px] w-[30px] mb-0.5 ml-0.5 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>

        {/* Quick Group Active Tab button */}
        <button
          type="button"
          onClick={() => openTabGroupPicker(activeTabId)}
          aria-label="Group active tab"
          title="Create or assign a Tab Group"
          className="h-[30px] px-2 mb-0.5 rounded-md flex items-center gap-1 text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0 text-[11.5px] font-medium"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Group</span>
        </button>
      </div>

      {/* Right Window Mode Indicator */}
      <div className="flex items-center gap-2 pb-1 shrink-0">
        {windowMode === 'private' ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-purple-300 font-medium whitespace-nowrap">
              <EyeOff className="w-3.5 h-3.5" />
              Private Window
            </span>
            <button
              type="button"
              onClick={onExitPrivateWindow}
              className="px-2.5 py-1 rounded-md text-xs font-medium bg-purple-500/20 text-purple-200 hover:bg-purple-500/30 border border-purple-400/30 transition-colors whitespace-nowrap shrink-0"
            >
              Exit Private
            </button>
          </div>
        ) : (
          <span className="hidden sm:inline text-xs text-zinc-500 font-medium pr-1.5 whitespace-nowrap">
            {workspaceName}
          </span>
        )}
      </div>

      {/* Floating Popover: Edit Existing Tab Group */}
      {editingGroup && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={`Edit tab group ${editingGroup.name}`}
          className="absolute left-3 top-[42px] w-[264px] p-3 rounded-xl bg-[var(--gx-bg-surface)] border border-white/[0.14] shadow-2xl z-50 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Edit Tab Group</span>
            <button
              type="button"
              onClick={() => setEditingGroupId(null)}
              aria-label="Close group editor"
              className="text-zinc-500 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateGroup(editingGroup.id, { name: groupRenameValue });
              setEditingGroupId(null);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={groupRenameValue}
              onChange={(e) => setGroupRenameValue(e.target.value)}
              placeholder="Group name"
              aria-label="Group name"
              maxLength={28}
              className="flex-1 h-8 px-2.5 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-white/30"
            />
            <button
              type="submit"
              className="h-8 px-2.5 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-xs font-medium text-white"
            >
              Save
            </button>
          </form>

          {/* 7 Color Swatches */}
          <div className="flex items-center justify-between gap-1.5">
            {TAB_GROUP_COLOR_LIST.map((swatch) => {
              const selected = editingGroup.color === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => onUpdateGroup(editingGroup.id, { color: swatch.id })}
                  title={swatch.label}
                  aria-label={`Set group color ${swatch.label}`}
                  aria-pressed={selected}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                    selected ? 'ring-2 ring-white scale-110' : 'hover:scale-110'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/[0.08] space-y-1 text-xs">
            <button
              type="button"
              onClick={() => {
                onNewTabInGroup(editingGroup.id);
                setEditingGroupId(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-zinc-200 flex items-center gap-2 text-left"
            >
              <Plus className="w-3.5 h-3.5 text-zinc-400" />
              <span>New tab in group</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteGroup(editingGroup.id, false);
                setEditingGroupId(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-zinc-200 flex items-center gap-2 text-left"
            >
              <Ungroup className="w-3.5 h-3.5 text-zinc-400" />
              <span>Ungroup all tabs</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteGroup(editingGroup.id, true);
                setEditingGroupId(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-red-500/15 text-red-300 flex items-center gap-2 text-left"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Close group &amp; tabs</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Popover: Create Group or Assign Specific Tab */}
      {groupingTab && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Organize tab into group"
          className="absolute left-3 top-[42px] w-[276px] p-3 rounded-xl bg-[var(--gx-bg-surface)] border border-white/[0.14] shadow-2xl z-50 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white">Organize Tab Group</div>
              <div className="text-[11px] text-zinc-400 truncate">{groupingTab.title}</div>
            </div>
            <button
              type="button"
              onClick={() => setGroupingTabId(null)}
              aria-label="Close tab group menu"
              className="text-zinc-500 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Create a New Group */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const label = newGroupName.trim() || `Group ${tabGroups.length + 1}`;
              onCreateGroupForTab(groupingTab.id, label, newGroupColor);
              setGroupingTabId(null);
            }}
            className="space-y-2.5"
          >
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="New group name (e.g. Research)"
              aria-label="New tab group name"
              maxLength={28}
              className="w-full h-8 px-2.5 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
            <div className="flex items-center justify-between gap-1.5">
              {TAB_GROUP_COLOR_LIST.map((swatch) => {
                const selected = newGroupColor === swatch.id;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => setNewGroupColor(swatch.id)}
                    title={swatch.label}
                    aria-label={`Choose ${swatch.label} color`}
                    aria-pressed={selected}
                    className={`w-6 h-6 rounded-full transition-transform ${
                      selected ? 'ring-2 ring-white scale-110' : 'hover:scale-110'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
            </div>
            <button
              type="submit"
              className="w-full h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: TAB_GROUP_COLORS[newGroupColor].hex,
                color: '#FFFFFF',
              }}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Create New Group</span>
            </button>
          </form>

          {/* Existing Groups List */}
          {tabGroups.length > 0 && (
            <div className="pt-2 border-t border-white/[0.08] space-y-1">
              <div className="text-[10.5px] font-medium text-zinc-500 uppercase tracking-wider px-1">
                Move to existing group
              </div>
              {tabGroups.map((grp) => {
                const swatch = TAB_GROUP_COLORS[grp.color] || TAB_GROUP_COLORS.cyan;
                const isMember = groupingTab.groupId === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    disabled={isMember}
                    onClick={() => {
                      onAssignTabToGroup(groupingTab.id, grp.id);
                      setGroupingTabId(null);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.06] disabled:opacity-50 flex items-center gap-2 text-xs text-zinc-200 text-left"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span className="truncate flex-1">{grp.name}</span>
                    {isMember && <span className="text-[10px] text-zinc-500">Current</span>}
                  </button>
                );
              })}
            </div>
          )}

          {/* Remove from current group */}
          {groupingTab.groupId && (
            <div className="pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  onUngroupTab(groupingTab.id);
                  setGroupingTabId(null);
                }}
                className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.06] text-xs text-zinc-300 flex items-center gap-2"
              >
                <Ungroup className="w-3.5 h-3.5 text-zinc-400" />
                <span>Remove tab from group</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
