import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const executablePath = process.env.TABFLOW_CHROMIUM_PATH || process.env.TABLOOM_CHROMIUM_PATH;
const browser = await chromium.launch({ executablePath: executablePath || undefined });
try {
  await mkdir('scripts/docs/reference', { recursive: true });
  for (const theme of ['dark', 'light']) {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 890 },
      colorScheme: theme,
    });
    await page.addInitScript(
      (value) => globalThis.localStorage.setItem('vitepress-theme-appearance', value),
      theme,
    );
    await page.goto('https://vuejs.org/guide/introduction.html', { waitUntil: 'networkidle' });
    const dismiss = page.getByRole('button', { name: 'Got it', exact: true });
    if (await dismiss.isVisible()) await dismiss.click();
    await page.addStyleTag({
      content:
        'html { --vp-layout-top-height: 0px !important; } img, svg { visibility: hidden !important; } iframe, #bb-banner-container, .vp-ad, .carbon-ads, .vue-mastery-link { display: none !important; }',
    });
    await page.screenshot({
      path: path.join('scripts/docs/reference', `vue-${theme}.png`),
      animations: 'disabled',
    });
    await page.close();
  }
} finally {
  await browser.close();
}
