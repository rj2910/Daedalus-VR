// Headset test driver: loaded only by tools/xr-test.html, after IWER and the app.
// Every function is async and returns plain data, so it can be called from the browser console,
// from the built-in browser's javascript tool, or over the DevTools protocol (tools/run-xr-test.mjs).
//   await __xrTest.run({ kit: 'humanoid' })   // the whole walkthrough, returns a report
import * as THREE from 'three';

const app = () => window.__app, dev = () => window.__xrDevice;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = id => document.getElementById(id);
async function until(fn, ms = 60000, what = 'condition') {
  const t0 = performance.now();
  while (!fn()) { if (performance.now() - t0 > ms) throw new Error('timed out waiting for ' + what); await sleep(50); }
}
// Wait for the app to render n more frames (button presses must last at least one frame).
async function frames(n = 2) { const r = app().renderer.info.render; const f0 = r.frame; await until(() => r.frame >= f0 + n, 20000, `${n} frames (stuck at frame ${r.frame}, step ${app().S.step + 1}, presenting ${app().renderer.xr.isPresenting}, visibility ${document.visibilityState})`); }
const v3 = v => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];

// ---- set-up
export async function ready(kit = 'humanoid') {
  await until(() => app() && app().S.ready, 90000, 'the app to load');
  const w = $('welcome'); if (w && w.style.display !== 'none') $('w-browse').click();
  if (app().S.kit !== kit) { await app().loadKit(kit); await until(() => app().S.ready && app().S.kit === kit, 90000, kit + ' to load'); }
  app().S.voice = false;            // the run is silent; voice clips are checked by the asset tests
  app().go(0, false);
  return { kit: app().S.kit, steps: app().STEPS().length };
}

// ---- headset
export function setHead({ x = 0, y = 1.6, z = 0, yaw = 0, pitch = 0 } = {}) {
  const d = dev();
  d.position.set(x, y, z);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  d.quaternion.set(q.x, q.y, q.z, q.w);
}
export async function enter() {
  if (app().renderer.xr.isPresenting) return { presenting: true };
  setHead();
  $('vr-button').click();
  await until(() => app().renderer.xr.isPresenting, 15000, 'the VR session to start');
  // controllers join on the session's first frames: wait in frames, not milliseconds (CI renders slowly)
  const sess = app().renderer.xr.getSession();
  await until(() => sess.inputSources.length >= 2, 60000, 'both controllers to connect');
  await frames(3);
  const ins = [...app().renderer.xr.getSession().inputSources].map(s => `${s.handedness}:${s.profiles[0]}`);
  return { presenting: true, label: $('vr-button').textContent, inputs: ins, hudOpacity: $('hud').style.opacity };
}
export async function exit() {
  const s = app().renderer.xr.getSession(); if (s) await s.end();
  await until(() => !app().renderer.xr.isPresenting, 10000, 'the VR session to end');
  await sleep(200);
  return { presenting: false, label: $('vr-button').textContent, hudOpacity: $('hud').style.opacity };
}
// Turn the head and report where the app's XR camera now looks.
export async function look(yawDeg, pitchDeg = 0) {
  setHead({ yaw: THREE.MathUtils.degToRad(yawDeg), pitch: THREE.MathUtils.degToRad(pitchDeg) });
  await frames(3);
  const dir = new THREE.Vector3(); app().renderer.xr.getCamera().getWorldDirection(dir);
  const want = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(pitchDeg), THREE.MathUtils.degToRad(yawDeg), 0, 'YXZ'));
  return { yaw: yawDeg, pitch: pitchDeg, camDir: v3(dir), ok: dir.angleTo(want) < 0.02 };
}

// ---- controllers
const hand = h => dev().controllers[h];
function ctrlOf(h) { return app().ctrls.find(c => c.userData.source && c.userData.source.handedness === h); }
// Hold a controller beside the body and aim its ray at a world point.
export function aimAt(h, target) {
  const origin = new THREE.Vector3(h === 'right' ? 0.18 : -0.18, 1.25, -0.15);
  const m = new THREE.Matrix4().lookAt(origin, target, new THREE.Vector3(0, 1, 0));   // -Z towards the target
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  const c = hand(h); c.position.set(origin.x, origin.y, origin.z); c.quaternion.set(q.x, q.y, q.z, q.w);
}
export async function press(h, id = 'trigger') {
  hand(h).updateButtonValue(id, 1); await frames(3);
  hand(h).updateButtonValue(id, 0); await frames(3);
}
// Point at one of the app's VR panel buttons by its label and pull the trigger.
export async function clickButton(label, h = 'right') {
  const b = app().buttons.find(b => b.label === label && b.mesh.visible);
  if (!b) throw new Error('no visible VR button "' + label + '"');
  const p = b.mesh.getWorldPosition(new THREE.Vector3());
  aimAt(h, p); await frames(3);
  const hovered = ctrlOf(h) && ctrlOf(h).userData.hover === b;
  await press(h, 'trigger');
  return { label, hand: h, hovered };
}
export async function aimAtButton(label, h = 'right') {
  const b = app().buttons.find(b => b.label === label && b.mesh.visible);
  aimAt(h, b.mesh.getWorldPosition(new THREE.Vector3())); await frames(3);
}
export async function stick(h, x, y, ms) {
  hand(h).updateAxes('thumbstick', x, y); await sleep(ms);
  hand(h).updateAxes('thumbstick', 0, 0); await sleep(100);
}
// Hold the stick over for a number of turning frames and record, each XR frame after the app's own update,
// how far the robot turned and the app time that frame advanced. Frame-based, so CI speed does not matter.
export async function stickTurn(h = 'right', x = 1, turningFrames = 8) {
  const sess = app().renderer.xr.getSession(), rec = [];
  let last = app().S.yaw, on = true;
  const tick = () => { if (!on) return; const y = app().S.yaw; rec.push({ d: y - last, dt: app().frameDt() }); last = y; sess.requestAnimationFrame(tick); };
  sess.requestAnimationFrame(tick);
  hand(h).updateAxes('thumbstick', x, 0);
  await until(() => rec.filter(r => r.d !== 0).length >= turningFrames, 120000, turningFrames + ' turning frames');
  hand(h).updateAxes('thumbstick', 0, 0);
  const n = rec.length; await until(() => rec.length >= n + 3, 20000, 'frames after release');
  on = false;
  const turning = rec.slice(0, n).filter(r => r.d !== 0), after = rec.slice(n + 1);
  const rates = turning.map(r => r.d / r.dt);
  return { frames: turning.length, rates: rates.map(r => +r.toFixed(4)), expected: -x * app().TURN_RATE,
    total: +turning.reduce((a, r) => a + r.d, 0).toFixed(4), appTime: +turning.reduce((a, r) => a + r.dt, 0).toFixed(4),
    stopsOnRelease: after.every(r => r.d === 0) };
}

// ---- what the user sees for the current step
export function stepView() {
  const a = app(), st = a.STEPS()[a.S.step];
  return { i: a.S.step, n: st.n, chapter: st.chapter, title: st.title,
    hudTitle: $('h-title').textContent, hudChapter: $('h-chapter').textContent, hudText: $('h-text').textContent, hudCheck: $('h-check').textContent };
}
function checkStep(v, data) {
  const s = data[v.i], bad = [];
  if (!s) return ['no step data for index ' + v.i];
  if (v.title !== s.title) bad.push(`app step ${v.n} title "${v.title}" ≠ data "${s.title}"`);
  if (v.hudTitle !== s.title) bad.push(`HUD title "${v.hudTitle}" ≠ data "${s.title}"`);
  if (v.hudText !== s.text) bad.push(`HUD text differs at step ${v.n}`);
  if (v.hudCheck !== '✓ Check: ' + s.check) bad.push(`HUD check differs at step ${v.n}`);
  if (!v.hudChapter.startsWith(`${s.chapter} · Step ${s.n} of ${data.length}`)) bad.push(`HUD chapter "${v.hudChapter}" ≠ "${s.chapter} · Step ${s.n} of ${data.length}"`);
  return bad;
}

// ---- the whole walkthrough
// daedalus: optional URL of the Daedalus step data (portal/src/data/assembly.json) to compare titles, text and checks with.
export async function run({ kit = 'humanoid', daedalus = null } = {}) {
  const r = { kit, ok: false, checks: [], problems: [], errorsBefore: window.__errors.length };
  const ok = (name, pass, detail) => { r.checks.push({ name, pass: !!pass, detail }); if (!pass) r.problems.push(name + (detail ? ': ' + JSON.stringify(detail) : '')); };
  try {
    const info = await ready(kit);
    const kitFile = kit === 'arm' ? 'assets/arm/steps.json' : 'assets/steps.json';
    const data = await (await fetch(kitFile, { cache: 'no-store' })).json();
    ok('step data loaded', info.steps === data.length && data.length > 0, { app: info.steps, file: data.length });

    const e = await enter();
    ok('VR session starts', e.presenting, e);
    ok('both Quest controllers connected', e.inputs.includes('left:meta-quest-touch-plus') && e.inputs.includes('right:meta-quest-touch-plus'), e.inputs);
    ok('desktop HUD hidden in VR', e.hudOpacity === '0', e.hudOpacity);

    const looks = [];
    for (const [y, p] of [[0, 0], [60, 0], [-60, 0], [0, 25], [0, -30], [150, 0], [0, 0]]) looks.push(await look(y, p));
    ok('head turns move the XR camera', looks.every(l => l.ok), looks.filter(l => !l.ok));

    // point the right controller at "Next ▶" and select through every step
    const fwd = [], bad = [];
    let v = stepView(); bad.push(...checkStep(v, data)); fwd.push(v.n);
    for (let i = 1; i < data.length; i++) {
      const c = await clickButton('Next ▶', 'right');
      if (!c.hovered) bad.push(`right ray not on "Next ▶" before step ${i + 1}`);
      v = stepView(); fwd.push(v.n); bad.push(...checkStep(v, data));
      if (v.i !== i) { bad.push(`Next went to index ${v.i}, expected ${i}`); break; }
    }
    ok(`forward through all ${data.length} steps with the right controller`, bad.length === 0 && fwd.length === data.length, bad.slice(0, 8));

    // and back with the left controller on "◀ Prev"
    const back = []; bad.length = 0;
    for (let i = data.length - 2; i >= 0; i--) {
      const c = await clickButton('◀ Prev', 'left');
      if (!c.hovered) bad.push(`left ray not on "◀ Prev" before step ${i + 1}`);
      v = stepView(); back.push(v.n); bad.push(...checkStep(v, data));
      if (v.i !== i) { bad.push(`Prev went to index ${v.i}, expected ${i}`); break; }
    }
    ok('back to step 1 with the left controller', bad.length === 0 && app().S.step === 0, bad.slice(0, 8));

    // face buttons: A next, B previous (right controller)
    hand('left').position.set(-0.2, 1.0, 0.2); hand('right').position.set(0.2, 1.0, 0.2);   // rays off the panel
    await press('right', 'a-button'); const afterA = app().S.step;
    await press('right', 'b-button'); const afterB = app().S.step;
    ok('A / B buttons step forward and back', afterA === 1 && afterB === 0, { afterA, afterB });

    // moving: the app has no teleport; the right stick turns the build in front of you, "Reset view" puts it back
    // full right on the right stick: every turning frame must turn at -TURN_RATE rad per second of app time
    // (so the turn does not depend on frame rate), clockwise from above, and stop when the stick is let go
    const t = await stickTurn('right', 1, 8);
    ok('right stick turns the robot at a steady rate, and stops on release',
      t.frames >= 8 && t.rates.every(r => Math.abs(r - t.expected) < 1e-6 * Math.max(1, Math.abs(t.expected)) + 1e-3) && t.stopsOnRelease, t);
    await clickButton('Reset view', 'right');
    ok('"Reset view" button', Math.abs(app().S.yaw) < 1e-6, { yaw: app().S.yaw });
    await clickButton('Close-up: off', 'right'); await sleep(1200);
    const closeOn = app().S.close && app().S.c > 0.5;
    await clickButton('Close-up: on', 'right'); await sleep(1200);
    ok('close-up on and off', closeOn && !app().S.close, { closeOn });

    const x = await exit();
    ok('VR session ends, desktop HUD back', !x.presenting && x.hudOpacity === '1', x);

    if (daedalus) {
      const src = await (await fetch(daedalus, { cache: 'no-store' })).json(), ds = src.steps || src, diff = [];
      if (ds.length !== data.length) diff.push(`Daedalus has ${ds.length} steps, the app ${data.length}`);
      for (let i = 0; i < Math.min(ds.length, data.length); i++)
        for (const k of ['chapter', 'title', 'text', 'check']) if (ds[i][k] !== data[i][k]) diff.push(`step ${i + 1} ${k}: app "${String(data[i][k]).slice(0, 60)}" ≠ Daedalus "${String(ds[i][k]).slice(0, 60)}"`);
      ok('step text matches the Daedalus step data', diff.length === 0, diff.slice(0, 12));
    }
  } catch (err) { ok('run finished', false, String(err && err.stack || err)); }
  const errs = window.__errors.slice(r.errorsBefore);
  ok('no console errors', errs.length === 0, errs.slice(0, 10));
  r.ok = r.problems.length === 0;
  return r;
}
