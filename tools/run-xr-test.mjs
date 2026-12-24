#!/usr/bin/env node
// Headless headset test: serves this repo, opens tools/xr-test.html (IWER as a Meta Quest 3) in headless Chrome,
// runs the walkthrough for both robots and saves headset-view screenshots. No npm packages: Node 22+ and Chrome.
//   node tools/run-xr-test.mjs [--out xr-test-output] [--kit humanoid|arm] [--chrome /path/to/chrome] [--cpu-throttle 6]
// --cpu-throttle slows the page's CPU N times, to reproduce a slow CI runner locally.
// Exit code 0 only if every check passes for every kit.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// Step data in this app was copied from this Daedalus commit; the run checks the app's text against it.
// The re-sync PR that copies newer step data moves this pin.
export const DAEDALUS_COMMIT = '9506555f49a5b7463334a731323ac7cf8c7a96f6';
const DAEDALUS_STEPS = `https://raw.githubusercontent.com/rj2910/Daedalus/${DAEDALUS_COMMIT}/portal/src/data/assembly.json`;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('--out', join(root, 'xr-test-output')));
const kits = arg('--kit') ? [arg('--kit')] : ['humanoid', 'arm'];
const chrome = arg('--chrome', process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync));
if (!chrome) { console.error('No Chrome found: pass --chrome /path/to/chrome or set CHROME.'); process.exit(2); }

// ---- static server for the repo
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = resolve(root, '.' + (p.endsWith('/') ? p + 'index.html' : p));
  if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    let b = await readFile(f); const h = { 'content-type': TYPES[extname(f)] || 'application/octet-stream' };
    // like GitHub Pages: models go gzip-compressed, so Content-Length is the compressed size
    if (extname(f) === '.glb') { b = gzipSync(b); h['content-encoding'] = 'gzip'; }
    h['content-length'] = b.length;
    res.writeHead(200, h).end(b);
  }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

// ---- headless Chrome over the DevTools protocol
const profile = await mkdtemp(join(tmpdir(), 'xr-test-'));
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1600,900',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
  '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let buf = ''; const t = setTimeout(() => rej(new Error('Chrome did not start')), 30000);
  proc.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } });
});
const port = new URL(wsUrl).port;
const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map(), logs = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  else if (m.method === 'Runtime.exceptionThrown') logs.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
};
const cdp = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr, timeout = 600000) => {
  const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true, timeout });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async name => {
  const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  await writeFile(join(out, name + '.jpg'), Buffer.from(data, 'base64')); return name + '.jpg';
};
await cdp('Runtime.enable'); await cdp('Page.enable');
if (arg('--cpu-throttle')) await cdp('Emulation.setCPUThrottlingRate', { rate: +arg('--cpu-throttle') });
await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });

// ---- run
await mkdir(out, { recursive: true });
const summary = { iwer: '2.10.0', device: 'Meta Quest 3, two Touch Plus controllers', daedalusCommit: DAEDALUS_COMMIT, kits: [] };
let allOk = true;
try {
  // the live page must never load the emulator
  console.log('=== live index.html ===');
  const { identifier: loadWatch } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__loadCounts = [];
    new MutationObserver(() => { const m = (document.getElementById('loading') || {}).textContent?.match(/(\\d+)%/); if (m && +m[1] !== window.__loadCounts.at(-1)) window.__loadCounts.push(+m[1]); })
      .observe(document, { subtree: true, childList: true, characterData: true });` });
  await cdp('Page.navigate', { url: base + 'index.html' });
  const live = await js(`const t0 = Date.now(); while (!(window.__app && window.__app.S.ready)) { if (Date.now() - t0 > 120000) throw new Error('app did not load'); await new Promise(r => setTimeout(r, 200)); }
    const urls = performance.getEntriesByType('resource').map(e => e.name).concat([...document.scripts].map(s => s.src));
    return { iwerUrls: urls.filter(u => /iwer|xr-test/i.test(u)), device: typeof window.__xrDevice, driver: typeof window.__xrTest, vrButton: document.getElementById('vr-button').textContent };`);
  const liveOk = live.iwerUrls.length === 0 && live.device === 'undefined' && live.driver === 'undefined';
  console.log(`${liveOk ? 'PASS' : 'FAIL'}  live index.html never loads IWER  ${JSON.stringify(live)}`);
  summary.live = { ok: liveOk, ...live }; allOk = allOk && liveOk;
  // models served gzip-compressed (as on GitHub Pages): the loading count must climb to exactly 100 % and never past it
  const counts = await js('return window.__loadCounts');
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: loadWatch });
  const countOk = counts.length > 1 && counts.at(-1) === 100 && Math.max(...counts) === 100 && counts.every((c, i) => i === 0 || c >= counts[i - 1]);
  console.log(`${countOk ? 'PASS' : 'FAIL'}  loading count ends at 100 % with gzip-compressed models  ${JSON.stringify({ steps: counts.length, first: counts[0], max: Math.max(...counts), last: counts.at(-1) })}`);
  summary.loadingCount = { ok: countOk, counts }; allOk = allOk && countOk;
  for (const kit of kits) {
    console.log(`\n=== ${kit} ===`);
    // Software rendering in headless Chrome now and then stops delivering XR frames (seen once in four local runs).
    // Only that stall gets one retry, and the report says so; any other failure fails at once.
    let r, retried = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      await cdp('Page.navigate', { url: base + 'tools/xr-test.html' });
      await js(`const t0 = Date.now(); while (!(window.__xrTest && window.__app && window.__app.S.ready)) { if (Date.now() - t0 > 120000) throw new Error('app did not load'); await new Promise(r => setTimeout(r, 200)); }`);
      r = await js(`return await __xrTest.run({ kit: '${kit}'${kit === 'humanoid' ? `, daedalus: '${DAEDALUS_STEPS}'` : ''} })`);
      const stall = r.problems.find(p => p.includes('frames (stuck'));
      if (!stall || attempt === 2) break;
      retried = stall; console.log('frame stall, retrying once: ' + stall.slice(0, 200));
    }
    r.retriedAfterStall = retried;
    for (const c of r.checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass ? '' : '  ' + JSON.stringify(c.detail)}`);
    // headset-view screenshots (both eyes, as IWER renders them)
    const shots = [];
    const n = await js(`await __xrTest.enter(); return __app.STEPS().length`);
    const at = async (i, name, yaw = 0, pitch = -8, wait = 3500) => {
      await js(`__app.go(${i}, true); await __xrTest.look(${yaw}, ${pitch}); await new Promise(r => setTimeout(r, ${wait})); __app.S.playing = false;`);
      shots.push(await shot(`${kit}-${name}`));
    };
    await at(0, 'step01-greeting', 0, -12);
    await js(`__app.go(0, false); await __xrTest.look(52, -14); await __xrTest.aimAtButton('Next ▶', 'right'); await __xrTest.aimAtButton('◀ Prev', 'left'); await new Promise(r => setTimeout(r, 600));`);
    shots.push(await shot(`${kit}-panel-pointing`));
    await at(Math.floor(n / 2), `step${String(Math.floor(n / 2) + 1).padStart(2, '0')}-midway`, 0, -12, 6000);
    await at(n - 1, `step${String(n).padStart(2, '0')}-last`, 0, -12, 6000);
    await js(`__app.setClose(true); await new Promise(r => setTimeout(r, 2500));`);
    shots.push(await shot(`${kit}-closeup`));
    await js(`__app.setClose(false); await __xrTest.exit();`);
    console.log('screenshots: ' + shots.join(', '));
    summary.kits.push({ kit, ok: r.ok, retriedAfterStall: r.retriedAfterStall, checks: r.checks, problems: r.problems, screenshots: shots });
    allOk = allOk && r.ok;
  }
} catch (e) { console.error(e); allOk = false; summary.error = String(e); }
summary.consoleErrorsAndWarnings = logs;
summary.ok = allOk;
await writeFile(join(out, 'report.json'), JSON.stringify(summary, null, 2));
console.log(`\n${allOk ? 'ALL PASSED' : 'FAILED'} · report and screenshots in ${out}`);
ws.close(); proc.kill(); server.close(); await rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(allOk ? 0 : 1);
