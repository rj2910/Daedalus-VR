#!/usr/bin/env node
// Writes assets/sizes.json: the real (uncompressed) byte size of every .glb under assets/, for the loading count.
// Run it whenever a model changes; tools/check-xr-test.mjs fails if the file is out of date.
//   node tools/make_sizes.mjs
import { readdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export async function sizes() {
  const out = {};
  const walk = async d => {
    for (const e of (await readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith('.glb')) out[relative(root, p).split(sep).join('/')] = (await stat(p)).size;
    }
  };
  await walk(join(root, 'assets'));
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await sizes();
  await writeFile(join(root, 'assets', 'sizes.json'), JSON.stringify(s, null, 1) + '\n');
  console.log(s);
}
