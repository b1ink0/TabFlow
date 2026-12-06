import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useEventListener, useStorage } from '@vueuse/core';
import {
  emptyTabFilters,
  readTabFilters,
  writeTabFilters,
  type TabFilters,
} from '../shared/tabs/tab-filters';
import { rpc, type RpcMap } from '../shared/rpc';
import { backupTextChunk, MAX_BACKUP_CHARACTERS } from '../shared/backup/backup-transfer';
import { reuseWorkspaceState } from '../shared/utils/state-equality';
import { tabTreeRows } from '../shared/tabs/tab-tree';
import { useTabSearch } from '../features/tabs/useTabSearch';
import { workspaceRows } from '../shared/workspace/workspace-navigation';
import type { WorkspaceEditDraft } from '../shared/workspace/workspace-edits';
import {
  errorMessage,
  type AppState,
  type PlanAction,
  type Plan,
  type TabRecord,
  type CalendarEvent,
  type Settings,
} from '../shared/types';

export const useWorkspace = defineStore('workspace', () => {
  const settingsDraft = ref<Settings>();
  const suppressTabClicksUntil = ref(0);
  const semanticTabOrder = useStorage<Record<string, string[]>>(
    'tabflow.workspace.semanticOrder',
    {},
  );
  const browserWindow = typeof window === 'undefined' ? undefined : window;
  const app = ref<AppState>(),
    loading = ref(false),
    loadError = ref(''),
    notice = ref(''),
    notification = ref<{
      sequence: number;
      message: string;
      error: boolean;
      action?: { label: string; run: () => void };
    }>(),
    search = ref(''),
    filters = ref(readTabFilters(new URLSearchParams(browserWindow?.location.search || '')));
  const projectFilters = ref(emptyTabFilters());
  const activeFilterScope = ref<'tabs' | 'projects'>('tabs');
  const activeFilters = computed({
    get: () => (activeFilterScope.value === 'projects' ? projectFilters.value : filters.value),
    set: (value: TabFilters) => {
      if (activeFilterScope.value === 'projects') projectFilters.value = value;
      else filters.value = value;
    },
  });
  const projectFilter = computed({
    get: () => filters.value.projectId[0] || null,
    set: (id: string | null) => {
      filters.value.projectId = id ? [id] : [];
      filters.value.categoryId = [];
    },
  });
  const savedViews = useStorage<
    Array<{
      id: string;
      name: string;
      filters: TabFilters;
      search: string;
      scope?: 'tabs' | 'projects';
    }>
  >('tabflow.savedTabViews', []);
  const projectSection = useStorage('tabflow.projects.section', 'tabs');
  const hideEmptyCategories = useStorage('tabflow.workspace.hideEmptyCategories', false);
  const projectSort = useStorage<'manual' | 'name' | 'recent' | 'count'>(
    'tabflow.projects.sort',
    'manual',
  );
  const projectOrder = useStorage<string[]>('tabflow.projects.order', []);
  const activeProject = computed(
    () =>
      app.value?.projects.find((project) => project.id === projectFilter.value) ||
      app.value?.projects[0],
  );
  const orderedProjects = computed(() => {
    const order = new Map(projectOrder.value.map((id, index) => [id, index]));
    const counts = new Map<string, number>();
    const memberships = new Map(
      (app.value?.memberships || []).map((item) => [item.recordId, item]),
    );
    for (const record of app.value?.records || []) {
      if (!record.live) continue;
      const membership = memberships.get(record.id);
      const id = membership ? membership.projectId : record.projectId;
      if (id) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return [...(app.value?.projects || [])].sort((a, b) =>
      projectSort.value === 'name'
        ? a.name.localeCompare(b.name)
        : projectSort.value === 'recent'
          ? b.updatedAt - a.updatedAt
          : projectSort.value === 'count'
            ? (counts.get(b.id) || 0) - (counts.get(a.id) || 0)
            : (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
              (order.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
  });
  function reorderProjects(ids: string[]) {
    const current = app.value?.projects || [];
    if (
      new Set(ids).size !== ids.length ||
      ids.length !== current.length ||
      current.some((item) => !ids.includes(item.id))
    )
      throw new Error('Reorder the complete project list. Clear search and filters first.');
    projectOrder.value = [...ids];
    projectSort.value = 'manual';
  }
  function moveProject(id: string, direction: -1 | 1) {
    const ids = orderedProjects.value.map((item) => item.id);
    const index = ids.indexOf(id),
      to = index + direction;
    if (index < 0 || to < 0 || to >= ids.length) return;
    ids.splice(index, 1);
    ids.splice(to, 0, id);
    projectOrder.value = ids;
    projectSort.value = 'manual';
  }

  const assistantContext = ref<{ recordIds: string[] }>();
  const revealRequest = ref<{ id: string }>();
  // The workspace view decides whether search or filters must be cleared, so a
  // target visible under them is revealed without wiping the user's constraints.
  function revealTab(id: string) {
    revealRequest.value = { id };
    show('tabs');
  }
  function clearReveal() {
    revealRequest.value = undefined;
  }
  const panelProject = ref<{ id: string; name: string } | null>(null);
  function askAssistant(recordIds: string[]) {
    assistantContext.value = {
      recordIds: [...new Set(recordIds)].filter((id) =>
        records.value.some((item) => item.id === id && item.live),
      ),
    };
  }
  search.value = new URLSearchParams(browserWindow?.location.search || '').get('q') || '';
  watch(
    [filters, search],
    () => {
      if (!browserWindow) return;
      const url = new URL(browserWindow.location.href);
      url.search = writeTabFilters(url.searchParams, filters.value).toString();
      if (search.value) url.searchParams.set('q', search.value);
      else url.searchParams.delete('q');
      browserWindow.history.replaceState(null, '', url);
    },
    { deep: true },
  );
  useEventListener(browserWindow, 'popstate', () => {
    filters.value = readTabFilters(new URLSearchParams(browserWindow?.location.search || ''));
    search.value = new URLSearchParams(browserWindow?.location.search || '').get('q') || '';
  });
  function clearFilters() {
    filters.value = emptyTabFilters();
  }
  function clearProjectFilters() {
    projectFilters.value = emptyTabFilters();
  }
  function clearActiveFilters() {
    if (activeFilterScope.value === 'projects') clearProjectFilters();
    else clearFilters();
  }
  function filterTag(tag: string) {
    filters.value = { ...filters.value, tags: [tag], untagged: false };
  }
  const hasFilters = computed(() =>
    Boolean(
      filters.value.tags.length ||
      filters.value.untagged ||
      filters.value.projectId.length ||
      filters.value.categoryId.length ||
      filters.value.groupId.length ||
      filters.value.windowId.length,
    ),
  );
  const hasProjectFilters = computed(() =>
    Boolean(
      projectFilters.value.tags.length ||
      projectFilters.value.untagged ||
      projectFilters.value.projectId.length ||
      projectFilters.value.categoryId.length ||
      projectFilters.value.groupId.length ||
      projectFilters.value.windowId.length,
    ),
  );
  const draggingTabs = ref(false);
  const tabTreeMode = useStorage('tabflow.tabs.treeMode', true);
  const collapsedBranches = useStorage<string[]>('tabflow.tabs.collapsedBranches', []);
  function toggleBranch(id: string) {
    collapsedBranches.value = collapsedBranches.value.includes(id)
      ? collapsedBranches.value.filter((item) => item !== id)
      : [...collapsedBranches.value, id];
  }
  function treeRows(rows: readonly TabRecord[], expanded = false) {
    return tabTreeMode.value
      ? tabTreeRows(
          rows,
          collapsedBranches.value,
          expanded || searchMatches.value !== null || hasFilters.value,
        )
      : rows.map((record) => ({ record, depth: 0, childCount: 0 }));
  }
  useEventListener('pointerup', () => {
    draggingTabs.value = false;
  });
  useEventListener('pointercancel', () => {
    draggingTabs.value = false;
  });
  useEventListener('blur', () => {
    draggingTabs.value = false;
  });
  const selected = ref(new Set<string>()),
    collapsedUngrouped = ref(new Set<number>()),
    collapsedWindows = ref(new Set<number>()),
    sort = ref('position'),
    view = ref('assistant'),
    pendingPlan = ref<Plan | null>(null);
  const calendarEvents = ref<CalendarEvent[]>([]),
    calendarAccessToken = ref(''),
    calendarTokenExpiresAt = ref(0),
    calendarFetchedAt = ref<number | null>(null);
  const records = computed(() => app.value?.records || []);
  const tagVocabulary = computed(
    () =>
      app.value?.tagVocabulary ||
      [...new Set(records.value.flatMap((record) => record.tags))].sort(),
  );
  const { matches: searchMatches, searching } = useTabSearch(
    search,
    () => records.value,
    () => app.value,
  );
  const visible = computed(() =>
    workspaceRows(
      records.value,
      app.value?.memberships || [],
      { kind: 'all' },
      '',
      filters.value,
      app.value,
    ).filter((record) => !searchMatches.value || searchMatches.value.has(record.id)),
  );
  function notify(message: string, error = false, action?: { label: string; run: () => void }) {
    notice.value = message;
    notification.value = {
      sequence: (notification.value?.sequence || 0) + 1,
      message,
      error,
      ...(action ? { action } : {}),
    };
  }
  async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
    try {
      return await task();
    } catch (e) {
      notify(errorMessage(e), true);
      console.error(e);
      return undefined;
    }
  }
  let refreshing: Promise<void> | undefined;
  let authoritative: AppState | undefined;
  const savingTabDrop = ref(false);
  let projectTabDrop: ((state: AppState) => AppState) | undefined;
  async function saveTabDrop(draft: WorkspaceEditDraft, applyOrder: () => void) {
    if (!app.value || savingTabDrop.value) return;
    const baseline = app.value;
    const originalOrder = semanticTabOrder.value;
    const originalCollapsed = collapsedBranches.value;
    applyOrder();
    if (!draft.edits.length) return;
    const optimisticOrder = semanticTabOrder.value;
    const optimisticCollapsed = collapsedBranches.value;
    const parents = new Map<string, string | null>();
    const memberships = new Map<string, { projectId: string | null; categoryId: string | null }>();
    for (const { edit } of draft.edits) {
      if (edit.kind === 'tab_parent') parents.set(edit.recordId, edit.parentRecordId);
      if (edit.kind === 'membership')
        memberships.set(edit.recordId, { projectId: edit.projectId, categoryId: edit.categoryId });
    }
    const updatedAt = Date.now();
    projectTabDrop = (state) => {
      const existing = new Set(state.memberships.map((row) => row.recordId));
      const live = new Set(state.records.map((row) => row.id));
      return {
        ...state,
        records: state.records.map((row) => {
          const membership = memberships.get(row.id);
          return membership || parents.has(row.id)
            ? {
                ...row,
                ...(membership ? { projectId: membership.projectId } : {}),
                ...(parents.has(row.id) ? { parentRecordId: parents.get(row.id) } : {}),
              }
            : row;
        }),
        memberships: [
          ...state.memberships.map((row) => {
            const membership = memberships.get(row.recordId);
            return membership ? { ...row, ...membership } : row;
          }),
          ...[...memberships].flatMap(([recordId, membership]) =>
            live.has(recordId) && !existing.has(recordId)
              ? [{ recordId, ...membership, source: 'owner' as const, updatedAt }]
              : [],
          ),
        ],
      };
    };
    savingTabDrop.value = true;
    app.value = reuseWorkspaceState(app.value, projectTabDrop(baseline));
    function rollbackOrder() {
      if (semanticTabOrder.value === optimisticOrder) semanticTabOrder.value = originalOrder;
      if (collapsedBranches.value === optimisticCollapsed)
        collapsedBranches.value = originalCollapsed;
    }
    try {
      try {
        await rpc('executeWorkspaceEdit', draft);
      } catch (error) {
        rollbackOrder();
        app.value = reuseWorkspaceState(app.value, authoritative ?? baseline);
        throw error;
      }
      // Discard any refresh already in flight before asking for the acknowledged state.
      if (refreshing) await refreshing.catch(() => {});
      projectTabDrop = undefined;
      await refresh();
      if (
        [...parents].some(([id, parent]) => {
          const actual = app.value?.records.find((row) => row.id === id);
          return !actual || (actual.parentRecordId ?? null) !== parent;
        }) ||
        [...memberships].some(([id, expected]) => {
          const actual = app.value?.memberships.find((row) => row.recordId === id);
          return (
            actual?.projectId !== expected.projectId || actual?.categoryId !== expected.categoryId
          );
        })
      )
        rollbackOrder();
    } finally {
      projectTabDrop = undefined;
      savingTabDrop.value = false;
    }
  }
  let activationRevision = 0,
    focusSequence = 0;
  const recentActivations = new Map<number, { tabId: number; revision: number }>();
  const lastActivation = ref<{ tabId: number; windowId: number }>();
  function noteTabActivated(info: chrome.tabs.OnActivatedInfo) {
    lastActivation.value = { tabId: info.tabId, windowId: info.windowId };
    const target = records.value.find(
      (record) => record.live && record.tabId === info.tabId && record.windowId === info.windowId,
    );
    if (!target) return;
    recentActivations.set(info.windowId, { tabId: info.tabId, revision: ++activationRevision });
    for (const record of records.value)
      if (record.live && record.windowId === info.windowId) record.active = record.id === target.id;
    return target.id;
  }
  async function focusTab(id: string) {
    const record = records.value.find((item) => item.id === id && item.live);
    if (!record || record.tabId === undefined || record.windowId === undefined)
      throw new Error('Tab is closed.');
    const sequence = ++focusSequence,
      revision = activationRevision;
    await rpc('focus', { id });
    if (sequence === focusSequence && revision === activationRevision)
      noteTabActivated({ tabId: record.tabId, windowId: record.windowId });
  }
  function refresh(): Promise<void> {
    if (refreshing) return refreshing;
    refreshing = loadState().finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  }
  async function loadState() {
    // Background refresh keeps an already usable workspace interactive.
    loading.value = !app.value;
    loadError.value = '';
    const startingRevision = activationRevision;
    try {
      const incoming = await rpc('state', undefined);
      for (const record of incoming.records) {
        const activation =
          record.windowId === undefined ? undefined : recentActivations.get(record.windowId);
        if (activation && activation.revision > startingRevision && record.live)
          record.active = record.tabId === activation.tabId;
      }
      authoritative = incoming;
      app.value = reuseWorkspaceState(app.value, projectTabDrop?.(incoming) ?? incoming);
      const liveIds = new Set(incoming.records.map((record) => record.id));
      const retainedSelection = [...selected.value].filter((id) => liveIds.has(id));
      if (retainedSelection.length !== selected.value.size)
        selected.value = new Set(retainedSelection);
    } catch (error) {
      loadError.value = errorMessage(error);
      throw error;
    } finally {
      loading.value = false;
    }
  }
  function ordered(rows: TabRecord[]) {
    return [...rows].sort((a, b) =>
      sort.value === 'recent'
        ? b.lastAccessed - a.lastAccessed
        : sort.value === 'old'
          ? a.lastAccessed - b.lastAccessed
          : sort.value === 'frequent'
            ? b.activations - a.activations
            : sort.value === 'focus'
              ? b.focusedMs - a.focusedMs
              : a.index - b.index,
    );
  }
  function toggle(id: string) {
    const copy = new Set(selected.value);
    if (copy.has(id)) copy.delete(id);
    else copy.add(id);
    selected.value = copy;
  }
  function select(ids: string[]) {
    const allSelected = ids.length > 0 && ids.every((id) => selected.value.has(id));
    selected.value = new Set(
      allSelected
        ? [...selected.value].filter((id) => !ids.includes(id))
        : [...selected.value, ...ids],
    );
  }
  function toggleWindow(windowId: number) {
    const next = new Set(collapsedWindows.value);
    if (next.has(windowId)) next.delete(windowId);
    else next.add(windowId);
    collapsedWindows.value = next;
  }
  function toggleUngrouped(windowId: number) {
    const next = new Set(collapsedUngrouped.value);
    if (next.has(windowId)) next.delete(windowId);
    else next.add(windowId);
    collapsedUngrouped.value = next;
  }
  function toggleAllWindows(windowIds: number[]) {
    const collapse = windowIds.some((id) => !collapsedWindows.value.has(id));
    collapsedWindows.value = new Set(
      collapse
        ? [...collapsedWindows.value, ...windowIds]
        : [...collapsedWindows.value].filter((id) => !windowIds.includes(id)),
    );
  }
  function selection() {
    if (!selected.value.size) throw new Error('Select some tabs first.');
    return [...selected.value];
  }
  async function apply(actions: PlanAction[], summary: string) {
    const expected = Object.fromEntries(
      actions
        .flatMap((a) => a.recordIds)
        .map((id) => {
          const r = records.value.find((r) => r.id === id);
          if (!r) throw new Error('Tab no longer open');
          return [
            id,
            {
              url: r.url,
              navigationVersion: r.navigationVersion,
              windowId: r.windowId,
              groupId: r.groupId,
            },
          ];
        }),
    );
    const result = await rpc('apply', { summary, actions, expected });
    const failed = result.results.find((r) => !r.ok);
    const skipped = result.results.flatMap((r) => r.outcomes || []).filter((r) => r.skipped);
    const blocked = skipped.find((r) => /Unsaved input|Playing media/.test(r.skipped || ''));
    const forceable = actions.some((a) => a.type === 'suspend' && !a.force);
    notify(
      (result.queued && result.status === 'running'
        ? `${summary} queued. Progress and pause controls are shown in the workspace.`
        : failed?.error) ||
        `${summary}${skipped.length ? ` · ${skipped.length} skipped (${skipped[0]?.skipped})` : ' · undo available'}`,
      false,
      !failed && blocked && forceable
        ? {
            label: 'Force suspend',
            run: () =>
              void run(() =>
                apply(
                  actions.map((a) => (a.type === 'suspend' ? { ...a, force: true } : a)),
                  'Force suspend tab',
                ),
              ),
          }
        : undefined,
    );
    await refresh();
    return result;
  }
  async function requestInspectionAccess(ids: string[]) {
    if (!ids.length) throw new Error('No eligible tabs.');
    const origins = [
      ...new Set(
        ids.map((id) => {
          const record = records.value.find((entry) => entry.id === id);
          if (!record) throw new Error('Inspection target no longer exists.');
          return `${new URL(record.url).origin}/*`;
        }),
      ),
    ];
    if (
      !(await chrome.permissions.contains({ origins })) &&
      !(await chrome.permissions.request({ origins }))
    )
      throw new Error('Page inspection permission was declined.');
  }
  async function inspect(ids: string[], expected?: Plan['expected']) {
    await requestInspectionAccess(ids);
    const j = await rpc('inspect', { ids, expected });
    notify(`Inspection queued for ${j.items.length} tabs`);
    await rpc('tick', undefined);
    await refresh();
    return j;
  }
  const backupBusy = ref(false);
  const backupProgress = ref('');
  async function exportBackup() {
    if (backupBusy.value) return;
    backupBusy.value = true;
    let transferId = '';
    try {
      await rpc('snapshot', { label: 'Export checkpoint' });
      const transfer = await rpc('backupExportStart', undefined);
      transferId = transfer.id;
      const parts: string[] = [];
      let offset: number | null = 0;
      while (offset !== null) {
        backupProgress.value = `Preparing backup · ${Math.floor((offset / transfer.length) * 100)}%`;
        const chunk: RpcMap['backupExportRead']['response'] = await rpc('backupExportRead', {
          id: transfer.id,
          offset,
        });
        if (!chunk.text.length || (chunk.nextOffset !== null && chunk.nextOffset <= offset))
          throw new Error('Backup transfer did not advance. Retry export.');
        parts.push(chunk.text);
        offset = chunk.nextOffset;
      }
      const url = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `tabflow-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify('Backup exported');
      await refresh();
    } finally {
      if (transferId) await rpc('backupTransferRelease', { id: transferId }).catch(() => undefined);
      backupBusy.value = false;
      backupProgress.value = '';
    }
  }
  async function importBackupFile(file: File) {
    if (backupBusy.value) throw new Error('Wait for the current backup transfer to finish.');
    backupBusy.value = true;
    let transferId = '';
    try {
      backupProgress.value = 'Reading backup…';
      const text = await file.text();
      if (!text.length || text.length > MAX_BACKUP_CHARACTERS)
        throw new Error('Backup is empty or exceeds the safe in-memory import size.');
      const transfer = await rpc('backupImportStart', { length: text.length });
      transferId = transfer.id;
      let offset = 0;
      while (offset < text.length) {
        const chunk = backupTextChunk(text, offset);
        const result = await rpc('backupImportWrite', {
          id: transfer.id,
          offset,
          text: chunk.text,
        });
        if (result.nextOffset !== offset + chunk.text.length)
          throw new Error('Backup upload did not advance correctly. Retry import.');
        offset = result.nextOffset;
        backupProgress.value = `Uploading backup · ${Math.floor((offset / text.length) * 100)}%`;
      }
      backupProgress.value = 'Validating and importing backup…';
      const result = await rpc('backupImportCommit', { id: transfer.id });
      await refresh();
      return result;
    } finally {
      if (transferId) await rpc('backupTransferRelease', { id: transferId }).catch(() => undefined);
      backupBusy.value = false;
      backupProgress.value = '';
    }
  }
  function show(name: string) {
    view.value = name;
    location.hash = name;
  }
  return {
    settingsDraft,
    suppressTabClicksUntil,
    semanticTabOrder,
    savingTabDrop,
    saveTabDrop,
    tabTreeMode,
    collapsedBranches,
    toggleBranch,
    treeRows,
    revealRequest,
    revealTab,
    clearReveal,
    lastActivation,
    panelProject,
    backupBusy,
    backupProgress,
    importBackupFile,
    draggingTabs,
    app,
    loading,
    noteTabActivated,
    focusTab,
    loadError,
    notice,
    notification,
    search,
    searchMatches,
    searching,
    projectFilter,
    activeProject,
    projectSection,
    hideEmptyCategories,
    projectSort,
    orderedProjects,
    moveProject,
    reorderProjects,
    assistantContext,
    askAssistant,
    filters,
    hasFilters,
    hasProjectFilters,
    savedViews,
    clearFilters,
    clearProjectFilters,
    clearActiveFilters,
    projectFilters,
    activeFilterScope,
    activeFilters,
    filterTag,
    selected,
    collapsedWindows,
    collapsedUngrouped,
    sort,
    view,
    pendingPlan,
    calendarEvents,
    calendarAccessToken,
    calendarTokenExpiresAt,
    calendarFetchedAt,
    records,
    tagVocabulary,
    visible,
    notify,
    run,
    refresh,
    ordered,
    toggle,
    select,
    toggleWindow,
    toggleUngrouped,
    toggleAllWindows,
    selection,
    apply,
    inspect,
    requestInspectionAccess,
    exportBackup,
    show,
  };
});
