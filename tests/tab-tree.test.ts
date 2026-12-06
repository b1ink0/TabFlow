import { describe, expect, it } from 'vitest';
import {
  automaticTabParent,
  tabAncestors,
  tabDescendants,
  tabTreeRows,
  validateTabTree,
  validateTabReparent,
} from '../src/shared/tabs/tab-tree';
import { newRecord } from '../src/shared/model';

describe('persistent tab branches', () => {
  const chain = Array.from({ length: 5 }, (_, index) => ({
    ...newRecord(`https://example.test/${index}`, `tab-${index}`),
    parentRecordId: index ? `tab-${index - 1}` : null,
  }));
  it('allows five levels, rejects cycles and subtree moves beyond the depth limit', () => {
    expect(() => validateTabTree(chain)).not.toThrow();
    expect(tabAncestors('tab-4', chain)).toEqual(['tab-3', 'tab-2', 'tab-1', 'tab-0']);
    expect(() => validateTabTree([...chain, { id: 'too-deep', parentRecordId: 'tab-4' }])).toThrow(
      'five',
    );
    expect(() =>
      validateTabTree(
        chain.map((record) =>
          record.id === 'tab-0' ? { ...record, parentRecordId: 'tab-3' } : record,
        ),
      ),
    ).toThrow('cycle');
    expect(automaticTabParent('tab-4', chain)).toBe('tab-3');
  });
  it('uses current parent links and keeps deeper branches when the setting is lowered', () => {
    const extra = { id: 'extra', parentRecordId: null };
    const tree = [...chain.map((record) => ({ ...record, live: true })), extra];
    expect(() => validateTabReparent(tree, 'extra', 'tab-4', 5)).toThrow();
    expect(() => validateTabReparent(tree, 'extra', 'tab-4', 20)).not.toThrow();
    expect(() => validateTabReparent(tree, 'tab-1', null, 2)).not.toThrow();
    expect(() => validateTabReparent(tree, 'tab-0', 'tab-4', 20)).toThrow('cycle');
    const moved = tree.map((record) =>
      record.id === 'tab-1' ? { ...record, parentRecordId: null } : record,
    );
    expect(() => validateTabReparent(moved, 'extra', 'tab-4', 5)).not.toThrow();
    const closed = tree.map((record) =>
      record.id === 'tab-1' ? { ...record, live: false } : record,
    );
    expect(() => validateTabReparent(closed, 'extra', 'tab-4', 4)).not.toThrow();
  });
  it('collects every descendant of a branch in tree order', () => {
    expect(tabDescendants('tab-0', chain)).toEqual(['tab-1', 'tab-2', 'tab-3', 'tab-4']);
    expect(tabDescendants('tab-2', chain)).toEqual(['tab-3', 'tab-4']);
    expect(tabDescendants('tab-4', chain)).toEqual([]);
    expect(tabDescendants('missing', chain)).toEqual([]);
  });
  it('collapses descendants, promotes out-of-scope children and expands matching results', () => {
    expect(tabTreeRows(chain, ['tab-1']).map((row) => row.record.id)).toEqual(['tab-0', 'tab-1']);
    expect(tabTreeRows(chain.slice(2), []).map((row) => row.depth)).toEqual([0, 1, 2]);
    expect(tabTreeRows(chain, ['tab-1'], true)).toHaveLength(5);
    expect(
      tabTreeRows(
        chain.filter((record) => record.id === 'tab-4'),
        [],
      )[0]?.depth,
    ).toBe(0);
    expect(chain[4]?.parentRecordId).toBe('tab-3');
  });
});
