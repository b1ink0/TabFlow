import { useDialog, type DialogField } from '../../stores/dialog';
import { useWorkspace } from '../../stores/workspace';
import { rpc } from '../../shared/rpc';
import type { TabRecord } from '../../shared/types';
import { parseTagSelection } from '../../shared/tabs/tags';
import { tabAncestors, validateTabReparent } from '../../shared/tabs/tab-tree';
import { tabTreeDrop } from '../../shared/tabs/tab-tree-drop';
import { workspaceEditBaseline } from '../../shared/workspace/workspace-edits';

export function useAssignmentDialog() {
  const dialog = useDialog();
  const store = useWorkspace();
  async function ask(record: TabRecord, includeBranch = false, count = 1) {
    const current = store.app?.memberships.find((item) => item.recordId === record.id);
    const fields: DialogField[] = [
      {
        name: 'projectId',
        label: 'Project',
        value: current?.projectId || '',
        options: [
          { label: 'Inbox', value: '' },
          ...store.orderedProjects.map((project) => ({ label: project.name, value: project.id })),
        ],
        create: async (name) => {
          const project = await rpc('project', { name });
          await store.refresh();
          return { label: project.name, value: project.id };
        },
      },
      {
        name: 'categoryId',
        label: 'Category',
        value: current?.categoryId || '',
        dependsOn: 'projectId',
        optionsFor: (values) => [
          { label: 'No category', value: '' },
          ...(store.app?.categories || [])
            .filter((category) => category.projectId === values.projectId)
            .map((category) => ({ label: category.name, value: category.id })),
        ],
        create: async (name, values) => {
          if (!values.projectId) throw new Error('Choose a project before creating a category.');
          const category = await rpc('category', { projectId: values.projectId, name });
          await store.refresh();
          return { label: category.name, value: category.id };
        },
      },
      { name: 'tags', label: 'Add tags', value: '[]', tagOptions: store.tagVocabulary },
    ];
    if (includeBranch)
      fields.push({
        name: 'branch',
        label: 'Branch children',
        value: 'with',
        options: [
          { label: count > 1 ? 'Move whole branches' : 'Move the whole branch', value: 'with' },
          { label: count > 1 ? 'Selected tabs only' : 'This tab only', value: 'only' },
        ],
      });
    return dialog.ask('Assign project and category', fields, undefined, 'Assign');
  }
  async function addTags(records: TabRecord[], value: string | undefined) {
    const tags = parseTagSelection(value);
    if (!tags.length) return;
    if (!store.app) throw new Error('Workspace is unavailable.');
    const edits = records.map((record) => {
      const edit = { kind: 'tags' as const, mode: 'add' as const, recordId: record.id, tags };
      return { edit, before: workspaceEditBaseline(store.app!, edit) };
    });
    await rpc('executeWorkspaceEdit', {
      kind: 'workspace_edits',
      summary: 'Add tags to tabs',
      edits,
    });
  }
  async function moveToBranch(ids: string[]) {
    const app = store.app;
    if (!app || !ids.length) return;
    const selected = new Set(ids);
    const isInSelection = (id: string) =>
      selected.has(id) || tabAncestors(id, app.records).some((ancestor) => selected.has(ancestor));
    const roots = ids.filter(
      (id) => !tabAncestors(id, app.records).some((ancestor) => selected.has(ancestor)),
    );
    const parents = app.records.filter((record) => {
      if (!record.live || record.locked || isInSelection(record.id)) return false;
      try {
        for (const id of roots)
          validateTabReparent(app.records, id, record.id, app.settings.maxTabTreeLevels);
        return true;
      } catch {
        return false;
      }
    });
    if (!parents.length) throw new Error('No eligible parent tabs are available.');
    const choice = await dialog.ask(
      'Move selection to branch',
      [
        {
          name: 'parent',
          label: 'Parent tab',
          value: parents[0]!.id,
          options: parents.map((record) => ({
            label: record.branchName || record.title || record.url,
            value: record.id,
          })),
        },
      ],
      'Selected branches join the parent tab’s project and category.',
      'Move',
    );
    const parentId = choice?.parent;
    if (!parentId || !store.app) return;
    const current = store.app;
    const edits = roots.flatMap((id) => tabTreeDrop(current, id, parentId, 'inside').edits);
    if (!edits.length) return;
    await rpc('executeWorkspaceEdit', {
      kind: 'workspace_edits',
      summary: 'Move selection to branch',
      edits: edits.map((edit) => ({ edit, before: workspaceEditBaseline(current, edit) })),
    });
    store.collapsedBranches = store.collapsedBranches.filter((id) => id !== parentId);
    await store.refresh();
  }
  return { ask, addTags, moveToBranch };
}
