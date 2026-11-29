import { copyFile, mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function filesIn(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
    const name = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...(await filesIn(directory, name)));
    else if (entry.isFile()) files.push(name);
    else throw new Error(`Unsupported build entry: ${name}`);
  }
  return files;
}

export async function installExtension(source, destination) {
  const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
  if (manifest.manifest_version !== 3 || !manifest.name || !manifest.version)
    throw new Error('The staged build does not contain a valid MV3 manifest.');
  for (const file of ['background.js', 'dashboard.html', 'sidepanel.html', 'suspended.html']) {
    if (!(await stat(join(source, file))).isFile()) throw new Error(`Missing build file: ${file}`);
  }
  let previous;
  try {
    previous = JSON.parse(await readFile(join(destination, 'manifest.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (previous && (previous.name !== manifest.name || previous.key !== manifest.key))
    throw new Error('The installed extension has a different name or manifest key.');

  const files = await filesIn(source);
  // Install versioned assets first and the manifest last. Existing assets remain
  // available to pages that are still running the previous build.
  files.sort((a, b) => {
    const rank = (name) =>
      name === 'manifest.json' ? 2 : /^(chunks|assets)[\\/]/.test(name) ? 0 : 1;
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  for (const file of files) {
    const target = join(destination, file);
    const temporary = `${target}.tabflow-install-${process.pid}`;
    await mkdir(dirname(target), { recursive: true });
    try {
      await copyFile(join(source, file), temporary);
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const source = join(root, '.output', 'build', 'chrome-mv3');
  const destination = join(root, '.output', 'chrome-mv3');
  try {
    await installExtension(source, destination);
    console.log('Extension files installed. Use TabFlow’s Save & reload to finish updating.');
  } catch (error) {
    console.error(`Extension installation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
