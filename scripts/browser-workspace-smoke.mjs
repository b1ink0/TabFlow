import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const chromiumPath = process.env.TABFLOW_CHROMIUM_PATH || process.env.TABLOOM_CHROMIUM_PATH;

const temporary = await mkdtemp(path.join(tmpdir(), 'tabflow-workspace-'));
if (
  !path.resolve(temporary).startsWith(path.resolve(tmpdir()) + path.sep) ||
  !path.basename(temporary).startsWith('tabflow-workspace-')
)
  throw new Error('Unsafe fixture directory.');
const extension = path.join(temporary, 'extension');
await cp(path.resolve('.output/build/chrome-mv3'), extension, { recursive: true });
const manifestPath = path.join(extension, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
manifest.host_permissions = ['http://127.0.0.1/*'];
await writeFile(manifestPath, JSON.stringify(manifest));
const server = createServer((request, response) =>
  response.end(
    request.url === '/temporary-mic-check'
      ? '<!doctype html><title>Microphone check</title><h1>Microphone check</h1>'
      : '<!doctype html><title>Workspace fixture</title><h1>Local reference</h1>',
  ),
);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let context;
try {
  context = await chromium.launchPersistentContext(path.join(temporary, 'profile'), {
    channel: chromiumPath ? undefined : 'chromium',
    executablePath: chromiumPath || undefined,
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const sourcePage = await context.newPage();
  await sourcePage.goto(`${base}/parent`);
  const dashboard = await context.newPage();
  const errors = [];
  dashboard.on('pageerror', (error) => errors.push(error.message));
  await dashboard.goto(`chrome-extension://${id}/dashboard.html#tabs`);
  await dashboard.getByRole('searchbox', { name: 'Search tabs', exact: true }).waitFor();
  const call = (type, payload) =>
    dashboard.evaluate(
      async ({ type, payload }) => {
        const result = await chrome.runtime.sendMessage({ type, payload });
        if (!result.ok) throw new Error(result.error);
        return result.value;
      },
      { type, payload },
    );
  await sourcePage.reload();
  await sourcePage.waitForFunction(
    () => Reflect.get(globalThis, '__tabflowDisplayCaptureActive')?.() === false,
  );
  const original = (await call('state')).records.find((record) => record.url === `${base}/parent`);
  assert(original);
  if (process.env.TABFLOW_WORKSPACE_FOCUS === 'search-bar') {
    const sidebar = await context.newPage();
    await sidebar.setViewportSize({ width: 320, height: 640 });
    await sidebar.goto(`chrome-extension://${id}/sidepanel.html`);
    const bar = sidebar.locator('[data-workspace-search-bar]');
    const field = bar.getByRole('searchbox', { name: 'Search tabs' });
    const filter = bar.getByRole('button', { name: 'Filters', exact: true });
    const actions = bar.getByRole('button', { name: 'Tab list actions', exact: true });
    for (const theme of ['dark', 'light']) {
      await sidebar.evaluate(
        (value) => globalThis.localStorage.setItem('tabflow-theme', value),
        theme,
      );
      await sidebar.reload();
      await field.focus();
      await field.press('Tab');
      assert(await filter.evaluate((button) => button === globalThis.document.activeElement));
      await filter.press('Space');
      await sidebar.getByText('Filter tabs', { exact: true }).waitFor();
      await sidebar.getByRole('button', { name: 'Done', exact: true }).click();
      await actions.click();
      await sidebar.getByRole('menuitemcheckbox', { name: 'Nested tabs' }).waitFor();
      await sidebar.keyboard.press('Escape');
      await field.fill('Workspace fixture');
      const clear = bar.getByRole('button', { name: 'Clear search' });
      await field.press('Tab');
      assert(await clear.evaluate((button) => button === globalThis.document.activeElement));
      await clear.press('Enter');
      assert.equal(await field.inputValue(), '');
      await clear.waitFor({ state: 'hidden' });
      assert(await field.evaluate((input) => input === globalThis.document.activeElement));
      await sidebar.mouse.move(310, 500);
      await field.blur();
      await sidebar.screenshot({
        path: `artifacts/ui-search-bar-${theme}.png`,
        animations: 'disabled',
      });
    }
    await dashboard.getByRole('searchbox', { name: 'Search tabs', exact: true }).waitFor();
    console.log('Shared search bar passed in both themes at 320px.');
  }
  const project = await call('project', { name: 'Fixture research' });
  const category = await call('category', { projectId: project.id, name: 'References' });
  if (process.env.TABFLOW_WORKSPACE_FOCUS === 'temporary-tabs') {
    const sidebar = await context.newPage();
    await sidebar.setViewportSize({ width: 360, height: 700 });
    await sidebar.goto(`chrome-extension://${id}/sidepanel.html`);
    await sidebar.getByRole('button', { name: 'Inbox', exact: true }).click();
    const temporary = sidebar.getByRole('region', { name: 'Temporary tabs' });
    const inboxMenu = sidebar.getByRole('button', { name: 'Inbox actions', exact: true });
    const review = sidebar.getByRole('menuitemcheckbox', {
      name: 'Suggest organization for new tabs',
    });
    await inboxMenu.click();
    await sidebar.getByRole('menuitem', { name: 'Ask about Inbox' }).waitFor();
    await review.click();
    await sidebar.waitForFunction(async () => {
      const state = await chrome.runtime.sendMessage({ type: 'state', payload: {} });
      return state.value?.settings.maintainCollectionReview === true;
    });
    await review.waitFor({ state: 'hidden' });
    await inboxMenu.click();
    assert.equal(await review.getAttribute('aria-checked'), 'true');
    await review.click();
    await review.waitFor({ state: 'hidden' });
    await temporary.getByRole('button', { name: 'New temporary tab' }).click();
    await temporary.locator('[data-workspace-record-id]').waitFor();
    const record = (await call('state')).records.find((item) => item.temporary);
    assert(record?.nativeNewTab);
    assert.equal(record.windowId, original.windowId);
    await dashboard.evaluate(({ id, url }) => chrome.tabs.update(id, { url }), {
      id: record.tabId,
      url: `${base}/temporary-mic-check`,
    });
    await sidebar.reload();
    await sidebar.getByRole('button', { name: 'Inbox', exact: true }).click();
    await temporary.locator(`[data-workspace-record-id="${record.id}"]`).waitFor();
    const child = await dashboard.evaluate(
      ({ openerTabId, windowId }) =>
        chrome.tabs.create({ openerTabId, windowId, url: 'about:blank', active: false }),
      { openerTabId: record.tabId, windowId: record.windowId },
    );
    const inherited = (await call('state')).records.find((item) => item.tabId === child.id);
    assert(inherited?.temporary && inherited.nativeNewTab);
    await temporary.locator(`[data-workspace-record-id="${inherited.id}"]`).waitFor();
    await dashboard.evaluate((id) => chrome.tabs.remove(id), child.id);
    const checkpoint = await call('snapshot', { label: 'Temporary tab fixture' });
    assert(
      !checkpoint.windows
        .flatMap((window) => window.tabs)
        .some((tab) => tab.recordId === record.id),
    );
    await call('saveSession', {});
    const backup = await call('export', {});
    assert(!backup.records.some((item) => item.id === record.id));
    assert(
      !backup.snapshots.some((item) =>
        item.windows.some((window) => window.tabs.some((tab) => tab.recordId === record.id)),
      ),
    );
    for (const theme of ['dark', 'light']) {
      await sidebar.evaluate(
        (value) => globalThis.localStorage.setItem('tabflow-theme', value),
        theme,
      );
      await sidebar.reload();
      await sidebar.getByRole('button', { name: 'Inbox', exact: true }).click();
      await temporary.getByText('Microphone check', { exact: true }).waitFor();
      await sidebar.waitForFunction(
        () =>
          globalThis.document.querySelector('[data-workspace-scope-content]')?.getAnimations()
            .length === 0,
      );
      await sidebar.screenshot({ path: `artifacts/ui-temporary-inbox-${theme}.png` });
    }
    const fresh = (await call('state')).records.find((item) => item.id === record.id);
    const close = await call('tabCommand', {
      command: 'close',
      id: record.id,
      expected: { url: fresh.url, navigationVersion: fresh.navigationVersion },
    });
    assert.equal(close.status, 'complete');
    assert((await call('undo', { id: close.id })).every((result) => result.ok));
    const reopened = (await call('state')).records.find((item) => item.id === record.id);
    assert(reopened?.temporary);
    assert.equal(reopened.windowId, record.windowId);
    await sidebar.getByRole('button', { name: 'Inbox', exact: true }).click();
    await temporary.locator(`[data-workspace-record-id="${record.id}"]`).click({ button: 'right' });
    await sidebar.getByRole('menuitem', { name: 'Organize', exact: true }).hover();
    await sidebar.getByRole('menuitem', { name: 'Assign project or category' }).click();
    const assignment = sidebar.getByRole('dialog', { name: 'Assign project and category' });
    await assignment.getByLabel('Project', { exact: true }).click();
    await sidebar.getByRole('option', { name: 'Fixture research', exact: true }).click();
    await assignment.getByRole('button', { name: 'Assign', exact: true }).click();
    await assignment.waitFor({ state: 'hidden' });
    await temporary
      .locator(`[data-workspace-record-id="${record.id}"]`)
      .waitFor({ state: 'hidden' });
    assert(!(await call('state')).records.find((item) => item.id === record.id).temporary);
    const promoted = await call('snapshot', { label: 'Promoted tab fixture' });
    assert(
      promoted.windows.flatMap((window) => window.tabs).some((tab) => tab.recordId === record.id),
    );

    const empty = await call('project', { name: 'Empty fixture' });
    await sidebar.reload();
    async function openProject(projectId) {
      const toggle = sidebar
        .locator(`[data-project-order-id="${projectId}"] [aria-expanded]`)
        .first();
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
    }
    await openProject(empty.id);
    const emptyButton = sidebar.getByRole('button', {
      name: 'New tab in Empty fixture',
      exact: true,
    });
    await emptyButton.waitFor();
    await openProject(project.id);
    const categoryButton = sidebar.getByRole('button', {
      name: 'New tab in References',
      exact: true,
    });
    await categoryButton.waitFor();
    for (const theme of ['dark', 'light']) {
      await sidebar.evaluate(
        (value) => globalThis.localStorage.setItem('tabflow-theme', value),
        theme,
      );
      await sidebar.reload();
      await categoryButton.waitFor();
      await emptyButton.waitFor();
      await sidebar.getByText('Microphone check', { exact: true }).waitFor();
      await sidebar.mouse.move(350, 590);
      await sidebar.screenshot({
        path: `artifacts/ui-empty-add-${theme}.png`,
        animations: 'disabled',
      });
    }
    await emptyButton.click();
    let live = await call('state');
    assert(
      live.memberships.some((item) => item.projectId === empty.id && item.categoryId === null),
    );
    await openProject(project.id);
    await categoryButton.click();
    live = await call('state');
    assert(live.memberships.some((item) => item.categoryId === category.id));
    const desktopProject = await call('project', { name: 'Desktop empty fixture' });
    await dashboard.goto(`chrome-extension://${id}/dashboard.html#projects`);
    await dashboard.locator(`[data-project-order-id="${desktopProject.id}"]`).click();
    await dashboard.getByRole('tab', { name: 'Tabs', exact: true }).click();
    await dashboard
      .getByRole('button', { name: 'New tab in Desktop empty fixture', exact: true })
      .click();
    assert(
      (await call('state')).memberships.some(
        (item) => item.projectId === desktopProject.id && item.categoryId === null,
      ),
    );
    assert.deepEqual(errors, []);
    console.log('Temporary tabs and empty actions browser fixture passed.');
    await dashboard.goto(`chrome-extension://${id}/dashboard.html#tabs`);
  }
  const beforeNew = new Set((await call('state')).records.map((record) => record.id));
  await call('createProjectTab', { projectId: project.id, categoryId: category.id });
  const scopedState = await call('state');
  const scopedTab = scopedState.records.find(
    (record) => !beforeNew.has(record.id) && record.nativeNewTab,
  );
  assert(scopedTab, 'A new tab in an empty category must be tracked');
  assert.equal(
    scopedState.memberships.find((item) => item.recordId === scopedTab.id)?.categoryId,
    category.id,
  );
  await dashboard.evaluate(({ id, url }) => chrome.tabs.update(id, { url }), {
    id: scopedTab.tabId,
    url: `${base}/category-tab`,
  });
  await dashboard.waitForFunction(async ({ id, url }) => (await chrome.tabs.get(id)).url === url, {
    id: scopedTab.tabId,
    url: `${base}/category-tab`,
  });
  const afterNavigation = await call('state');
  assert.equal(
    afterNavigation.memberships.find((item) => item.recordId === scopedTab.id)?.categoryId,
    category.id,
  );
  await call('assignMembership', {
    recordIds: [original.id],
    projectId: project.id,
    categoryId: category.id,
  });
  const nativeChild = await dashboard.evaluate(
    ({ tabId, windowId, url }) =>
      chrome.tabs.create({ windowId, openerTabId: tabId, active: false, url }),
    { tabId: original.tabId, windowId: original.windowId, url: `${base}/child` },
  );
  await dashboard.waitForFunction(
    async (id) => (await chrome.tabs.get(id)).status === 'complete',
    nativeChild.id,
  );
  let state = await call('state');
  const child = state.records.find((record) => record.tabId === nativeChild.id);
  assert.equal(child.parentRecordId, original.id);
  assert.equal(child.openerRecordId, original.id);
  assert.equal(
    state.memberships.find((item) => item.recordId === child.id).categoryId,
    category.id,
  );
  const trace = await call('executeWorkspaceEdit', {
    kind: 'workspace_edits',
    summary: 'Detach local child',
    edits: [
      {
        edit: { kind: 'tab_parent', recordId: child.id, parentRecordId: null },
        before: JSON.stringify({
          url: child.url,
          navigationVersion: child.navigationVersion,
          parentRecordId: original.id,
          parent: null,
        }),
      },
    ],
  });
  assert.equal(
    (await call('state')).records.find((record) => record.id === child.id).parentRecordId,
    null,
  );
  assert.equal((await call('undoAssistantChange', { id: trace.id })).status, 'undone');
  assert.equal(
    (await call('state')).records.find((record) => record.id === child.id).parentRecordId,
    original.id,
  );
  const duplicate = await call('tabCommand', {
    id: child.id,
    command: 'duplicate',
    expected: { url: child.url, navigationVersion: child.navigationVersion },
  });
  state = await call('state');
  const copy = state.records.find((record) => record.id === duplicate.tabCommand.created.recordId);
  assert.equal(copy.parentRecordId, original.id);
  assert.equal(state.memberships.find((item) => item.recordId === copy.id).categoryId, category.id);
  const blank = await call('tabCommand', {
    id: child.id,
    command: 'new',
    expected: { url: child.url, navigationVersion: child.navigationVersion },
  });
  await dashboard.evaluate(({ id, url }) => chrome.tabs.update(id, { url }), {
    id: blank.tabCommand.created.tabId,
    url: `${base}/new-reference`,
  });
  await dashboard.waitForFunction(
    async ({ id, url }) => {
      const tab = await chrome.tabs.get(id);
      return tab.url === url && tab.status === 'complete';
    },
    { id: blank.tabCommand.created.tabId, url: `${base}/new-reference` },
  );
  await dashboard.waitForFunction(
    async (id) => {
      const result = await chrome.runtime.sendMessage({ type: 'state' });
      return result.ok && result.value.records.some((record) => record.tabId === id);
    },
    blank.tabCommand.created.tabId,
    { timeout: 10000 },
  );
  state = await call('state');
  const newReference = state.records.find(
    (record) => record.tabId === blank.tabCommand.created.tabId,
  );
  assert(newReference);
  assert.equal(newReference.parentRecordId, original.id);
  assert.equal(
    state.memberships.find((item) => item.recordId === newReference.id).categoryId,
    category.id,
  );
  const transfer = await call('backupExportStart');
  let text = '',
    offset = 0;
  while (offset !== null) {
    const chunk = await call('backupExportRead', { id: transfer.id, offset });
    text += chunk.text;
    offset = chunk.nextOffset;
  }
  await call('backupTransferRelease', { id: transfer.id });
  const backup = JSON.parse(text);
  assert(
    backup.assistant.records.some(
      (record) => record.id === child.id && record.parentRecordId === original.id,
    ),
  );
  assert.equal('previews' in backup, false);
  const liveIds = (await call('state')).records.map((record) => record.id).sort();
  const importedTransfer = await call('backupImportStart', { length: text.length });
  for (let offset = 0; offset < text.length; offset += 512 * 1024)
    await call('backupImportWrite', {
      id: importedTransfer.id,
      offset,
      text: text.slice(offset, offset + 512 * 1024),
    });
  const imported = await call('backupImportCommit', { id: importedTransfer.id });
  assert.equal(imported.assistantImported, true);
  assert.deepEqual((await call('state')).records.map((record) => record.id).sort(), liveIds);
  const menuSupport = await dashboard.evaluate(async () => {
    const value = (await chrome.storage.local.get('nativeContextMenuSupport'))
      .nativeContextMenuSupport;
    await chrome.contextMenus.update('tabflow-page', { title: 'TabFlow' });
    if (value?.tabStrip) await chrome.contextMenus.update('tabflow-tab', { title: 'TabFlow' });
    return value;
  });
  assert.equal(typeof menuSupport.tabStrip, 'boolean');
  const panelLayout = await dashboard.evaluate(() => chrome.sidePanel.getLayout());
  assert(['left', 'right'].includes(panelLayout.side));
  const beforeAppearance = await dashboard.evaluate(async () =>
    (await chrome.tabs.query({})).map((tab) => tab.id),
  );
  await call('openBrowserAppearance');
  const appearance = await dashboard.evaluate(
    async (before) => (await chrome.tabs.query({})).find((tab) => !before.includes(tab.id)),
    beforeAppearance,
  );
  assert(appearance, 'Browser appearance shortcut opens a native settings tab');
  await dashboard.waitForFunction(async (id) => {
    const tab = await chrome.tabs.get(id);
    return /^(chrome|brave):\/\/settings\/appearance/.test(tab.url || '');
  }, appearance.id);
  await dashboard.evaluate((id) => chrome.tabs.remove(id), appearance.id);
  const parent = original;
  const childForClose = newReference;
  const selector = (record) => dashboard.locator(`[data-tabloom-id="${record.id}"]`);
  await dashboard.reload();
  await selector(childForClose).hover();
  await selector(childForClose).locator('[data-tab-close]').click();
  await selector(childForClose).waitFor({ state: 'hidden' });
  assert.equal(await dashboard.getByRole('dialog').count(), 0);
  await dashboard.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await selector(childForClose).waitFor();
  await selector(parent).hover();
  await selector(parent).locator('[data-tab-close]').click();
  const closeDialog = dashboard.getByRole('dialog', { name: 'Close tab branch?' });
  await closeDialog.getByRole('button', { name: 'Close this tab', exact: true }).waitFor();
  await closeDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await selector(parent).hover();
  await selector(parent).locator('[data-tab-close]').click();
  await dashboard.screenshot({ path: 'artifacts/ui-branch-close.png', animations: 'disabled' });
  await closeDialog.getByRole('button', { name: 'Close whole branch', exact: true }).click();
  await selector(parent).waitFor({ state: 'hidden' });
  await selector(childForClose).waitFor({ state: 'hidden' });
  await dashboard.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await selector(parent).waitFor();
  await selector(childForClose).waitFor();
  const closeState = await call('state');
  assert.equal(
    closeState.records.find((item) => item.id === childForClose.id).parentRecordId,
    parent.id,
  );
  assert.deepEqual(errors, []);
  console.log(
    `Native workspace checks passed: opener/membership inheritance, duplicate/new-tab branches, journal Undo, backup export/import IPC, native panel layout/appearance shortcut and context-menu registration (tab strip: ${menuSupport.tabStrip}). Native OS menu clicking and closed-window session restoration are separate acceptance checks.`,
  );
} finally {
  await context?.close();
  server.close();
  await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
