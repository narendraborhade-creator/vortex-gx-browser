import type { BrowserTab, TabGroup, TabGroupColorId } from '../types/browser';

export interface TabGroupColorTheme {
  id: TabGroupColorId;
  label: string;
  hex: string;
  bgTint: string;
  borderTint: string;
  textHex: string;
}

export const TAB_GROUP_COLORS: Record<TabGroupColorId, TabGroupColorTheme> = {
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    hex: '#FA1E4E',
    bgTint: 'rgba(250, 30, 78, 0.16)',
    borderTint: 'rgba(250, 30, 78, 0.45)',
    textHex: '#FDA4AF',
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    hex: '#06B6D4',
    bgTint: 'rgba(6, 182, 212, 0.16)',
    borderTint: 'rgba(6, 182, 212, 0.45)',
    textHex: '#67E8F9',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    hex: '#10B981',
    bgTint: 'rgba(16, 185, 129, 0.16)',
    borderTint: 'rgba(16, 185, 129, 0.45)',
    textHex: '#6EE7B7',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    hex: '#F59E0B',
    bgTint: 'rgba(245, 158, 11, 0.16)',
    borderTint: 'rgba(245, 158, 11, 0.45)',
    textHex: '#FCD34D',
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    hex: '#A855F7',
    bgTint: 'rgba(168, 85, 247, 0.16)',
    borderTint: 'rgba(168, 85, 247, 0.45)',
    textHex: '#D8B4FE',
  },
  blue: {
    id: 'blue',
    label: 'Cobalt',
    hex: '#3B82F6',
    bgTint: 'rgba(59, 130, 246, 0.16)',
    borderTint: 'rgba(59, 130, 246, 0.45)',
    textHex: '#93C5FD',
  },
  pink: {
    id: 'pink',
    label: 'Magenta',
    hex: '#EC4899',
    bgTint: 'rgba(236, 72, 153, 0.16)',
    borderTint: 'rgba(236, 72, 153, 0.45)',
    textHex: '#F9A8D4',
  },
};

export const TAB_GROUP_COLOR_LIST: TabGroupColorTheme[] = Object.values(TAB_GROUP_COLORS);

export function createTabGroup(
  name: string,
  color: TabGroupColorId = 'cyan',
  id?: string
): TabGroup {
  const cleanName = name.trim().slice(0, 28) || 'Tab Group';
  return {
    id: id || `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    color: color in TAB_GROUP_COLORS ? color : 'cyan',
    collapsed: false,
  };
}

export function assignTabToGroup(
  tabs: BrowserTab[],
  tabId: string,
  groupId: string
): BrowserTab[] {
  const targetTab = tabs.find((t) => t.id === tabId);
  if (!targetTab) return tabs;

  const updatedTab: BrowserTab = { ...targetTab, groupId };
  const others = tabs.filter((t) => t.id !== tabId);

  // Place right after the last existing member of this group so grouped tabs stay contiguous
  let lastGroupIndex = -1;
  for (let i = 0; i < others.length; i += 1) {
    if (others[i].groupId === groupId) {
      lastGroupIndex = i;
    }
  }

  if (lastGroupIndex >= 0) {
    const next = [...others];
    next.splice(lastGroupIndex + 1, 0, updatedTab);
    return next;
  }

  // First tab in this group: keep its original slot
  const originalIdx = tabs.findIndex((t) => t.id === tabId);
  const next = [...others];
  next.splice(originalIdx, 0, updatedTab);
  return next;
}

export function ungroupTab(tabs: BrowserTab[], tabId: string): BrowserTab[] {
  return tabs.map((t) => {
    if (t.id !== tabId) return t;
    const copy = { ...t };
    delete copy.groupId;
    return copy;
  });
}

export function pruneEmptyGroups(tabs: BrowserTab[], groups: TabGroup[]): TabGroup[] {
  const usedIds = new Set(tabs.map((t) => t.groupId).filter(Boolean));
  return groups.filter((g) => usedIds.has(g.id));
}

export function toggleGroupCollapsed(groups: TabGroup[], groupId: string): TabGroup[] {
  return groups.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g));
}

export function updateTabGroupMeta(
  groups: TabGroup[],
  groupId: string,
  patch: { name?: string; color?: TabGroupColorId }
): TabGroup[] {
  return groups.map((g) => {
    if (g.id !== groupId) return g;
    const nextName =
      typeof patch.name === 'string' && patch.name.trim()
        ? patch.name.trim().slice(0, 28)
        : g.name;
    const nextColor =
      patch.color && patch.color in TAB_GROUP_COLORS ? patch.color : g.color;
    return { ...g, name: nextName, color: nextColor };
  });
}

export function deleteTabGroup(
  tabs: BrowserTab[],
  groups: TabGroup[],
  groupId: string,
  closeMemberTabs: boolean
): { tabs: BrowserTab[]; groups: TabGroup[] } {
  const nextGroups = groups.filter((g) => g.id !== groupId);
  if (closeMemberTabs) {
    return {
      tabs: tabs.filter((t) => t.groupId !== groupId),
      groups: nextGroups,
    };
  }
  return {
    tabs: tabs.map((t) => {
      if (t.groupId !== groupId) return t;
      const copy = { ...t };
      delete copy.groupId;
      return copy;
    }),
    groups: nextGroups,
  };
}

export type TabStripSegment =
  | { kind: 'ungrouped'; tab: BrowserTab }
  | { kind: 'group'; group: TabGroup; tabs: BrowserTab[] };

export function buildTabStripSegments(
  tabs: BrowserTab[],
  groups: TabGroup[]
): TabStripSegment[] {
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const segments: TabStripSegment[] = [];

  for (const tab of tabs) {
    const group = tab.groupId ? groupMap.get(tab.groupId) : undefined;
    if (!group) {
      segments.push({ kind: 'ungrouped', tab });
      continue;
    }
    const last = segments[segments.length - 1];
    if (last && last.kind === 'group' && last.group.id === group.id) {
      last.tabs.push(tab);
    } else {
      segments.push({ kind: 'group', group, tabs: [tab] });
    }
  }

  return segments;
}
