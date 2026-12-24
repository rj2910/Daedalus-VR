#!/usr/bin/env node
// Static checks for the headset test set-up (fast, no browser):
//  - the live app (index.html and src/) never references IWER or the test page
//  - the test page's import map is the same as index.html's
//  - vendor/iwer/iwer.module.js is the file recorded in vendor/iwer/README.md and is self-contained
//   node tools/check-xr-test.mjs
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFile(join(root, p), 'utf8');
const fails = [];
const check = (name, pass, detail = '') => { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + detail}`); if (!pass) fails.push(name); };

const index = await read('index.html');
const banned = /iwer|xr-test|__xrDevice/i;
check('index.html never loads IWER or the test page', !banned.test(index), (index.match(banned) || [])[0]);
for (const f of (await readdir(join(root, 'src'))).filter(f => f.endsWith('.js'))) {
  const s = await read('src/' + f);
  check(`src/${f} never loads IWER`, !banned.test(s), (s.match(banned) || [])[0]);
}

const map = html => JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
const test = await read('tools/xr-test.html');
check('tools/xr-test.html uses the same import map as index.html', JSON.stringify(map(test)) === JSON.stringify(map(index)));
check('tools/xr-test.html loads IWER before the app', test.indexOf('installRuntime') > 0 && test.indexOf('installRuntime') < test.indexOf("import(entry.getAttribute('src'))"));

const iwer = await readFile(join(root, 'vendor/iwer/iwer.module.js'));
const sha = createHash('sha256').update(iwer).digest('hex');
const readme = await read('vendor/iwer/README.md');
check('vendor/iwer/iwer.module.js matches the sha256 in vendor/iwer/README.md', readme.includes(sha), sha);
check('vendor/iwer/iwer.module.js is under 3 MB', iwer.length < 3 * 1024 * 1024, String(iwer.length));
const text = iwer.toString('utf8');
check('vendor/iwer/iwer.module.js has no imports (dependencies bundled)', !/^\s*import\s[^(]/m.test(text) && !/\bimport\(\s*['"]/.test(text));
check('vendor/iwer/LICENSE present (MIT)', (await read('vendor/iwer/LICENSE')).startsWith('MIT License'));

const { sizes } = await import('./make_sizes.mjs');
const want = await sizes(), have = JSON.parse(await read('assets/sizes.json').catch(() => '{}'));
check('assets/sizes.json lists every model at its real size (run tools/make_sizes.mjs)', JSON.stringify(want) === JSON.stringify(have), JSON.stringify({ want, have }));

console.log(fails.length ? `\n${fails.length} check(s) failed` : '\nall static checks passed');
process.exit(fails.length ? 1 : 0);
