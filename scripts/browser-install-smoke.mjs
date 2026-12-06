import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import path from 'node:path';
import { installExtension } from './install-extension.mjs';

const temporary = await mkdtemp(path.join(tmpdir(), 'tabflow-install-browser-'));
const extension = path.join(temporary, 'extension');
const source = path.resolve('.output/build/chrome-mv3');
let context;
const server = createServer((_request, response) => {
  response.end('<!doctype html><title>Reload fixture</title><h1>Open tab</h1>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
try {
  await cp(source, extension, { recursive: true });
  await mkdir(path.join(extension, 'chunks'), { recursive: true });
  await writeFile(
    path.join(extension, 'chunks', 'previous-fixture.js'),
    'export const value = 42;',
  );
  const executablePath = process.env.TABFLOW_CHROMIUM_PATH || process.env.TABLOOM_CHROMIUM_PATH;
  context = await chromium.launchPersistentContext(path.join(temporary, 'profile'), {
    executablePath: executablePath || undefined,
    channel: executablePath ? undefined : 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const fixture = await context.newPage();
  await fixture.goto(`http://127.0.0.1:${server.address().port}/`);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/dashboard.html#tabs`);
  await page.getByRole('searchbox', { name: 'Search tabs', exact: true }).waitFor();
  await installExtension(source, extension);
  assert.equal(
    await page.evaluate(async () => (await import('/chunks/previous-fixture.js')).value),
    42,
  );
  const nextWorker = context.waitForEvent('serviceworker');
  await worker.evaluate(() => chrome.runtime.reload());
  await nextWorker;
  const reopened = await context.newPage();
  await reopened.goto(`chrome-extension://${id}/dashboard.html#tabs`);
  await reopened.getByRole('searchbox', { name: 'Search tabs', exact: true }).waitFor();
  const dashboardUrl = `chrome-extension://${id}/dashboard.html`;
  const updateUrl = `${dashboardUrl}#update`;
  const dashboardId = await reopened.evaluate(async () => (await chrome.tabs.getCurrent()).id);
  const dashboardTabs = async (serviceWorker) =>
    serviceWorker.evaluate(
      async (url) => (await chrome.tabs.query({})).filter((tab) => tab.url?.split('#')[0] === url),
      dashboardUrl,
    );
  async function safeReload(from) {
    return Promise.race([
      context.waitForEvent('serviceworker'),
      from
        .evaluate(async () => chrome.runtime.sendMessage({ type: 'reloadSafely' }))
        .catch(() => undefined)
        .then((response) => {
          if (response && !response.ok) throw new Error(response.error);
          return new Promise(() => {});
        }),
    ]);
  }
  await reopened.goto(updateUrl);
  await reopened.getByRole('button', { name: 'Save & reload' }).waitFor();
  const count = (await dashboardTabs(context.serviceWorkers().at(-1))).length;
  let updated = await safeReload(reopened);
  await reopened.getByText('TabFlow updated and ready', { exact: true }).waitFor();
  await reopened.waitForFunction(async () => (await chrome.tabs.getCurrent())?.active);
  const dashboards = await dashboardTabs(updated);
  assert.equal(dashboards.length, count);
  assert(dashboards.some((tab) => tab.id === dashboardId && tab.active && tab.url === updateUrl));

  const sidePanel = await context.newPage();
  await sidePanel.goto(`chrome-extension://${id}/sidepanel.html#update`);
  await sidePanel.getByRole('button', { name: 'Save & reload' }).waitFor();
  updated = await safeReload(sidePanel);
  await sidePanel.getByText('TabFlow updated and ready', { exact: true }).waitFor();
  await sidePanel.waitForFunction(
    async (url) => (await chrome.tabs.query({ active: true })).some((tab) => tab.url === url),
    updateUrl,
  );
  assert.equal((await dashboardTabs(updated)).length, count);

  await Promise.all([page.close(), reopened.close()]);
  const created = context.waitForEvent('page');
  updated = await safeReload(sidePanel);
  const fallback = await created;
  await fallback.waitForURL(updateUrl);
  assert.equal((await dashboardTabs(updated)).length, 1);
  console.log(
    'Safe reload reused the initiating dashboard and an existing dashboard, and opened one dashboard when absent.',
  );
} finally {
  await context?.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(temporary, { recursive: true, force: true });
}
