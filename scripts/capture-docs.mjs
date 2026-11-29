import { chromium } from '@playwright/test';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const chromiumPath = process.env.TABFLOW_CHROMIUM_PATH || process.env.TABLOOM_CHROMIUM_PATH;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'docs/images');
const builtAt = (await stat(path.join(root, '.output/build/chrome-mv3/manifest.json'))).mtimeMs;
execFileSync(process.execPath, [path.join(root, 'scripts/ui-smoke.mjs')], {
  cwd: root,
  env: { ...process.env, TABFLOW_UI_FOCUS: 'docs' },
  stdio: 'inherit',
});
const manifest = JSON.parse(
  await readFile(path.join(root, 'artifacts/docs-capture-manifest.json'), 'utf8'),
);
const captures = ['workspace', 'sessions', 'sidebar', 'tags', 'projects', 'proposal', 'assistant'];
if (!captures.every((name) => manifest.captures.includes(name)))
  throw Error('Documentation capture set is incomplete.');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromiumPath || undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1640, height: 920 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  await page.route('**/*', (route) => route.abort());
  const sources = {};
  for (const name of captures)
    for (const theme of ['dark', 'light']) {
      const suffix = theme === 'light' ? '-light' : '';
      const source = path.join(root, 'artifacts', `docs-${name}${suffix}.png`);
      if ((await stat(source)).mtimeMs < builtAt)
        throw Error(`Stale documentation capture: ${name}`);
      sources[`${name}${suffix}`] =
        `data:image/png;base64,${(await readFile(source)).toString('base64')}`;
      const png = await page.evaluate(
        async ({ src, theme }) => {
          const image = document.createElement('img');
          image.src = src;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.beginPath();
          context.roundRect(0, 0, canvas.width, canvas.height, 16);
          context.clip();
          context.drawImage(image, 0, 0);
          context.strokeStyle = theme === 'dark' ? '#626262' : '#a9a9a9';
          context.lineWidth = 4;
          context.stroke();
          return canvas.toDataURL('image/png').split(',')[1];
        },
        { src: sources[`${name}${suffix}`], theme },
      );
      await writeFile(path.join(output, `${name}${suffix}.png`), Buffer.from(png, 'base64'));
    }
  await page.setContent(await readFile(path.join(root, 'scripts/docs/overview.html'), 'utf8'));
  await page.addStyleTag({
    content: await readFile(path.join(root, 'scripts/docs/overview.css'), 'utf8'),
  });
  for (const theme of ['dark', 'light']) {
    const suffix = theme === 'light' ? '-light' : '';
    await page.locator('body').evaluate((body, theme) => (body.dataset.theme = theme), theme);
    const reference = `data:image/png;base64,${(await readFile(path.join(root, 'scripts/docs/reference', `vue-${theme}.png`))).toString('base64')}`;
    await page.locator('.page img').evaluate(async (image, src) => {
      image.src = src;
      await image.decode();
    }, reference);
    await page.locator('.sidebar img').evaluate(async (image, src) => {
      image.src = src;
      await image.decode();
    }, sources[`sidebar${suffix}`]);
    await page.screenshot({
      path: path.join(output, `overview${suffix}.png`),
      omitBackground: true,
      animations: 'disabled',
    });
  }
  console.log('Rounded PNG gallery generated from current app captures.');
} finally {
  await browser.close();
}
