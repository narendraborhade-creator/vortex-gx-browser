import test from 'node:test';
import assert from 'node:assert/strict';
import { createTab } from './browserEngine';
import {
  assignTabToGroup,
  buildTabStripSegments,
  createTabGroup,
  deleteTabGroup,
  pruneEmptyGroups,
  toggleGroupCollapsed,
  ungroupTab,
  updateTabGroupMeta,
} from './tabGroups';

test('assignTabToGroup keeps member tabs contiguous and builds clean strip segments', () => {
  const t1 = createTab('https://react.dev', 'React', 't1');
  const t2 = createTab('https://github.com', 'GitHub', 't2');
  const t3 = createTab('https://developer.mozilla.org', 'MDN', 't3');
  const group = createTabGroup('Dev Docs', 'cyan', 'g1');

  let tabs = assignTabToGroup([t1, t2, t3], 't1', 'g1');
  tabs = assignTabToGroup(tabs, 't3', 'g1');

  assert.deepEqual(
    tabs.map((t) => t.id),
    ['t1', 't3', 't2']
  );

  const segments = buildTabStripSegments(tabs, [group]);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].kind, 'group');
  if (segments[0].kind === 'group') {
    assert.equal(segments[0].tabs.length, 2);
    assert.equal(segments[0].group.name, 'Dev Docs');
  }
  assert.equal(segments[1].kind, 'ungrouped');
});

test('toggleGroupCollapsed, updateTabGroupMeta, ungroupTab, and deleteTabGroup work cleanly', () => {
  const t1 = createTab('https://a.com', 'A', 't1');
  const t2 = createTab('https://b.com', 'B', 't2');
  const g = createTabGroup('Work', 'emerald', 'g1');

  const tabsGrouped = assignTabToGroup(assignTabToGroup([t1, t2], 't1', 'g1'), 't2', 'g1');
  const collapsed = toggleGroupCollapsed([g], 'g1');
  assert.equal(collapsed[0].collapsed, true);

  const renamed = updateTabGroupMeta(collapsed, 'g1', { name: 'Sprint', color: 'violet' });
  assert.equal(renamed[0].name, 'Sprint');
  assert.equal(renamed[0].color, 'violet');

  const afterUngroupOne = ungroupTab(tabsGrouped, 't1');
  assert.equal(afterUngroupOne.find((t) => t.id === 't1')?.groupId, undefined);
  assert.equal(pruneEmptyGroups(afterUngroupOne, renamed).length, 1);

  const afterUngroupAll = deleteTabGroup(afterUngroupOne, renamed, 'g1', false);
  assert.equal(afterUngroupAll.groups.length, 0);
  assert.equal(afterUngroupAll.tabs.length, 2);
  assert.equal(afterUngroupAll.tabs.every((t) => !t.groupId), true);

  const afterCloseGroup = deleteTabGroup(tabsGrouped, renamed, 'g1', true);
  assert.equal(afterCloseGroup.tabs.length, 0);
  assert.equal(afterCloseGroup.groups.length, 0);
});
