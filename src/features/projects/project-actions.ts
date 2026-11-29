import { computed, ref } from 'vue';
import ExternalClassificationDialog from './ExternalClassificationDialog.vue';
import { useWorkspace } from '../../stores/workspace';
import { useDialog } from '../../stores/dialog';
import { rpc } from '../../shared/rpc';
import { workspaceRows } from '../../shared/workspace/workspace-navigation';
import type { Project } from '../../shared/types';

/** Shared project menu actions: the ProjectActions trigger and the panel header menu. */
export function useProjectActions(project: () => Project | undefined, onAddCategory?: () => void) {
  const store = useWorkspace();
  const dialog = useDialog();
  const external = ref<InstanceType<typeof ExternalClassificationDialog>>();
  const records = computed(() => {
    const active = project();
    if (!active) return [];
    return workspaceRows(store.records, store.app?.memberships || [], {
      kind: 'project',
      projectId: active.id,
    });
  });
  function open(section: string) {
    const active = project();
    if (!active) return;
    store.projectFilter = active.id;
    store.projectSection = section;
    store.show('projects');
  }
  async function rename() {
    const active = project();
    if (!active) return;
    const values = await dialog.ask('Edit project', [
      { name: 'name', label: 'Project name', value: active.name },
      { name: 'purpose', label: 'Purpose', value: active.purpose },
      {
        name: 'displayColor',
        label: 'Project color',
        value: active.displayColor || '',
        color: true,
      },
    ]);
    if (!values) return;
    await store.run(async () => {
      await rpc('project', {
        id: active.id,
        name: values.name || '',
        purpose: values.purpose || '',
        displayColor: values.displayColor || null,
      });
      await store.refresh();
    });
  }
  async function addCategory() {
    const active = project();
    if (!active) return;
    if (onAddCategory) return onAddCategory();
    const values = await dialog.ask('Add category', [
      { name: 'name', label: 'Name' },
      { name: 'description', label: 'When does a tab belong here?' },
      { name: 'displayColor', label: 'Display color', color: true },
    ]);
    if (!values?.name?.trim()) return;
    await store.run(async () => {
      await rpc('category', {
        projectId: active.id,
        name: values.name!,
        description: values.description || '',
        displayColor: values.displayColor || null,
      });
      await store.refresh();
    });
  }
  const items = computed(() => {
    const active = project();
    if (!active) return [];
    return [
      {
        label: 'New tab in project',
        onSelect: () =>
          store.run(async () => {
            await rpc('createProjectTab', { projectId: active.id, categoryId: null });
            await store.refresh();
          }),
      },
      { label: 'Open project tabs', onSelect: () => open('tabs') },
      { label: 'Rename / edit project', onSelect: rename },
      {
        label: 'Add category',
        onSelect: addCategory,
      },
      {
        label: 'Ask about this project',
        disabled: !records.value.length,
        onSelect: () => store.askAssistant(records.value.map((item) => item.id)),
      },
      { label: 'Classify project externally', onSelect: () => external.value?.show() },
      {
        label: 'Project order',
        children: [
          {
            label: 'Move project up',
            disabled: store.orderedProjects[0]?.id === active.id,
            onSelect: () => store.moveProject(active.id, -1),
          },
          {
            label: 'Move project down',
            disabled: store.orderedProjects.at(-1)?.id === active.id,
            onSelect: () => store.moveProject(active.id, 1),
          },
          ...(
            [
              { label: 'Manual order', value: 'manual' },
              { label: 'Name', value: 'name' },
              { label: 'Recently edited', value: 'recent' },
              { label: 'Tab count', value: 'count' },
            ] as const
          ).map((item) => ({
            label: item.label,
            type: 'checkbox' as const,
            checked: store.projectSort === item.value,
            onSelect: () => {
              store.projectSort = item.value;
            },
          })),
        ],
      },
    ];
  });
  return { items, external, protectFocus: dialog.protectFocus };
}
