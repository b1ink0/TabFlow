import type { TabRecord } from '../types';

export const MAX_TAB_TREE_LEVELS = 5;
export const MAX_SUPPORTED_TAB_TREE_LEVELS = 20;
type TreeRecord = Pick<TabRecord, 'id' | 'parentRecordId'> & Partial<Pick<TabRecord, 'live'>>;

export function tabAncestors(id: string, records: readonly TreeRecord[]): string[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  const visited = new Set([id]);
  const ancestors: string[] = [];
  let parent = byId.get(id)?.parentRecordId;
  while (parent && byId.has(parent)) {
    if (visited.has(parent)) throw new Error('Tab branches cannot contain a cycle.');
    visited.add(parent);
    ancestors.push(parent);
    parent = byId.get(parent)?.parentRecordId;
  }
  return ancestors;
}
export function validateTabTree(records: readonly TreeRecord[], maxLevels = MAX_TAB_TREE_LEVELS) {
  for (const record of records)
    if (tabAncestors(record.id, records).length >= maxLevels)
      throw new Error(`Tab branches support up to ${maxLevels === 5 ? 'five' : maxLevels} levels.`);
}

export function validateTabReparent(
  records: readonly TreeRecord[],
  id: string,
  parentRecordId: string | null,
  maxLevels = MAX_TAB_TREE_LEVELS,
) {
  const updated = records.map((record) =>
    record.id === id ? { ...record, parentRecordId } : record,
  );
  tabAncestors(id, updated);
  const live = records.filter((record) => record.live !== false);
  const nextLive = updated.filter((record) => record.live !== false);
  const before = tabAncestors(id, live);
  const after = tabAncestors(id, nextLive);
  if (!parentRecordId || before[0] === parentRecordId || after.length < before.length) return;
  for (const member of [id, ...tabDescendants(id, live)])
    if (tabAncestors(member, nextLive).length >= maxLevels)
      throw new Error(`Tab branches support up to ${maxLevels === 5 ? 'five' : maxLevels} levels.`);
}
export function tabDescendants(id: string, records: readonly TreeRecord[]): string[] {
  const childrenOf = new Map<string, string[]>();
  for (const record of records)
    if (record.parentRecordId) {
      const list = childrenOf.get(record.parentRecordId);
      if (list) list.push(record.id);
      else childrenOf.set(record.parentRecordId, [record.id]);
    }
  const descendants: string[] = [];
  const walk = (parentId: string) => {
    for (const child of childrenOf.get(parentId) || []) {
      descendants.push(child);
      walk(child);
    }
  };
  walk(id);
  return descendants;
}
export function automaticTabParent(
  openerId: string,
  records: readonly TreeRecord[],
  maxLevels = MAX_TAB_TREE_LEVELS,
) {
  if (maxLevels === 1) return null;
  const lineage = [openerId, ...tabAncestors(openerId, records)];
  return lineage[Math.max(0, lineage.length - (maxLevels - 1))] || null;
}
export interface TabTreeRow {
  record: TabRecord;
  depth: number;
  childCount: number;
}
/** Out-of-scope parents never hide matching children. Native ordering is left untouched. */
export function tabTreeRows(
  records: readonly TabRecord[],
  collapsed: readonly string[],
  expanded = false,
): TabTreeRow[] {
  const ids = new Set(records.map((record) => record.id));
  const children = new Map<string, TabRecord[]>();
  for (const record of records) {
    if (!record.parentRecordId || !ids.has(record.parentRecordId)) continue;
    const siblings = children.get(record.parentRecordId) || [];
    siblings.push(record);
    children.set(record.parentRecordId, siblings);
  }
  const visited = new Set<string>(),
    hidden = new Set(collapsed),
    rows: TabTreeRow[] = [];
  function walk(record: TabRecord, depth: number, visible: boolean) {
    if (visited.has(record.id)) return;
    visited.add(record.id);
    const descendants = children.get(record.id) || [];
    if (visible) rows.push({ record, depth, childCount: descendants.length });
    for (const child of descendants)
      walk(child, depth + 1, visible && (expanded || !hidden.has(record.id)));
  }
  for (const record of records)
    if (!record.parentRecordId || !ids.has(record.parentRecordId)) walk(record, 0, true);
  for (const record of records) if (!visited.has(record.id)) walk(record, 0, true);
  return rows;
}
