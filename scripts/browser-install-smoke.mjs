import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { installExtension } from './install-extension.mjs';

const temporary = await mkdtemp(path.join(tmpdir(), 'tabflow-install-browser-'));
const extension = path.join(temporary, 'extension');
const source = path.resolve('.output/build/chrome-mv3');
let context;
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
  console.log('Installed assets retained and the isolated extension reloaded successfully.');
} finally {
  await context?.close();
  await rm(temporary, { recursive: true, force: true });
}
