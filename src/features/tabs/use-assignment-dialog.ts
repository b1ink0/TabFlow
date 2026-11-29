import { useDialog, type DialogField } from '../../stores/dialog';
import { useWorkspace } from '../../stores/workspace';
import { rpc } from '../../shared/rpc';
import type { TabRecord } from '../../shared/types';
import { parseTagSelection } from '../../shared/tabs/tags';
import { workspaceEditBaseline } from '../../shared/workspace/workspace-edits';

export function useAssignmentDialog() {
  const dialog = useDialog();
  const store = useWorkspace();
  async function ask(record: TabRecord, includeBranch = false) {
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
          { label: 'Move the whole branch', value: 'with' },
          { label: 'This tab only', value: 'only' },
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
  return { ask, addTags };
}
