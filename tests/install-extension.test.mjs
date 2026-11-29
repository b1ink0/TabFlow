import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installExtension } from '../scripts/install-extension.mjs';

test('installs a staged build while retaining prior chunks and checking identity', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tabflow-install-'));
  const source = join(directory, 'build');
  const destination = join(directory, 'installed');
  try {
    await mkdir(join(source, 'chunks'), { recursive: true });
    await mkdir(join(destination, 'chunks'), { recursive: true });
    const manifest = { manifest_version: 3, name: 'TabFlow', version: '1', key: 'key' };
    await writeFile(join(source, 'manifest.json'), JSON.stringify(manifest));
    await writeFile(join(destination, 'manifest.json'), JSON.stringify(manifest));
    for (const file of ['background.js', 'dashboard.html', 'sidepanel.html', 'suspended.html'])
      await writeFile(join(source, file), file);
    await writeFile(join(source, 'chunks', 'new.js'), 'new');
    await writeFile(join(destination, 'chunks', 'old.js'), 'old');
    await installExtension(source, destination);
    assert.equal(await readFile(join(destination, 'chunks', 'old.js'), 'utf8'), 'old');
    assert.equal(await readFile(join(destination, 'chunks', 'new.js'), 'utf8'), 'new');
    await writeFile(join(source, 'manifest.json'), JSON.stringify({ ...manifest, key: 'other' }));
    await assert.rejects(installExtension(source, destination), /different name or manifest key/);
    assert.deepEqual(
      JSON.parse(await readFile(join(destination, 'manifest.json'), 'utf8')),
      manifest,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
