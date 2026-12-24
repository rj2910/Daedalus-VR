// Daedalus VR build: step-by-step assembly of the Daedalus robots in WebXR, for Meta Quest (and any desktop browser).
// Sub-assemblies are built on a workbench or a low assembly table from parts on each technician's trolley,
// then carried by hand to the robot: the humanoid hangs from a hoist on its stand, the arm sits on its own table.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Avatar } from './avatar.js';
import { Button, InfoPanel, CanvasPlane, wrap } from './ui.js';
import { buildWorkshop, buildRigProps, makeTrolley, makeTool, BENCH, CART, ARM_TABLE } from './workshop.js';
import { Sound } from './sound.js';

const KITS = {
  humanoid: { name: 'Streamlined humanoid', brand: 'STREAMLINED HUMANOID', steps: 'assets/steps.json', model: 'assets/humanoid_streamlined.glb', voice: 'assets/voice/', hang: 0.45, robotUnit: 'pelvis',
    chapters: ['Legs', 'Pelvis and hips', 'Waist', 'Torso', 'Arms', 'Forearms and hands', 'Head and closing'], short: ['Legs', 'Hips', 'Waist', 'Torso', 'Arms', 'Hands', 'Head'] },
  arm: { name: 'Tabletop arm', brand: 'TABLETOP ARM', steps: 'assets/arm/steps.json', model: 'assets/arm/arm.glb', voice: 'assets/arm/voice/', hang: ARM_TABLE.top, robotUnit: 'base',
    chapters: ['Base', 'Shoulder', 'Arm', 'Gripper', 'Wiring'], short: ['Base', 'Shoulder', 'Arm', 'Gripper', 'Wiring'], draft: true },
};
const ROBOT_Z = -1.25;
const BUILD = '20261224r3';           // cache-buster: bump when assets change
const asset = u => u + (u.includes('?') ? '&' : '?') + 'v=' + BUILD;
const SCREW_COLOR = new THREE.Color(0xff8a1f), SCREW_DARK = new THREE.Color(0x24272b);
const TEAL = new THREE.Color(0x0aa0a4);
const USER_RIG = new THREE.Vector3(1.25, 1.6, 0);     // the viewer, in the rig's frame (rig +x points at the viewer)

// ---------------------------------------------------------------- renderer, scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(0.6);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a3038);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.02, 60);
camera.position.set(0.3, 1.65, 0.9);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0.2, 1.0, ROBOT_Z - 0.05);
orbit.enableDamping = true;
orbit.update();

const sun = buildWorkshop(scene, ROBOT_Z);
const rig = new THREE.Group(); scene.add(rig);
const holder = new THREE.Group(); rig.add(holder);
const workSpace = new THREE.Group(); rig.add(workSpace);
const props = buildRigProps(rig, KITS.humanoid.hang);

// ---------------------------------------------------------------- UI (VR)
const uiRoot = new THREE.Group(); scene.add(uiRoot);
uiRoot.position.set(-0.98, 0, -0.3); uiRoot.rotation.y = 0.95;
const panel = new InfoPanel(0.92, 0.80); panel.mesh.position.set(0, 1.58, 0); uiRoot.add(panel.mesh);
const buttons = [];
function addButton(label, x, y, w, onClick, opts) { const b = new Button(label, w, 0.075, onClick, opts); b.mesh.position.set(x, y, 0.002); uiRoot.add(b.mesh); buttons.push(b); return b; }
const bPrev = addButton('◀ Prev', -0.345, 1.125, 0.2, () => go(S.step - 1));
const bPlay = addButton('▶ Play', -0.115, 1.125, 0.24, () => togglePlay(), { accent: true });
const bNext = addButton('Next ▶', 0.12, 1.125, 0.2, () => go(S.step + 1));
const bReplay = addButton('↺ Step', 0.345, 1.125, 0.2, () => go(S.step));
const bAll = addButton('Watch whole build', -0.235, 1.04, 0.44, () => wholeBuild());
const bMode = addButton('Mode: Watch', 0.235, 1.04, 0.44, () => setMode(S.mode === 'watch' ? 'do' : 'watch'));
const bClose = addButton('Close-up: off', -0.235, 0.955, 0.44, () => setClose(!S.close));
const bSpeed = addButton('Speed 1×', 0.235, 0.955, 0.44, () => cycleSpeed());
const bVoice = addButton('Voice: on', -0.235, 0.87, 0.44, () => setVoice(!S.voice));
const bTurn = addButton('Reset view', 0.235, 0.87, 0.44, () => { S.yaw = 0; });
const bKitH = addButton('Humanoid', -0.235, 2.13, 0.44, () => loadKit('humanoid'));
const bKitA = addButton('Tabletop arm', 0.235, 2.13, 0.44, () => loadKit('arm'));
const chapterButtons = [];
for (let i = 0; i < 7; i++) { const b = addButton('', -0.395 + i * 0.1317, 2.03, 0.125, () => goChapter(KIT.chapters[i])); b.mesh.scale.set(1, 0.8, 1); chapterButtons.push(b); }

// assembly fixtures: adjustable stands that hold a half-built sub-assembly at its final height on the bench
const fixtures = [];
function makeFixture() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x59636e, metalness: 0.6, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23282e, metalness: 0.3, roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.012, 24), dark); base.position.y = 0.006; g.add(base);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 12), steel); g.add(col);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.012, 16), new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.6 })); g.add(pad);
  for (const m of [base, col, pad]) { m.castShadow = true; m.receiveShadow = true; }
  g.userData = { col, pad, h: 0 };
  workSpace.add(g); fixtures.push(g); return g;
}
const monitor = new CanvasPlane(0.5, 0.3, 900);
props.monitorMount.add(monitor.mesh);

// ---------------------------------------------------------------- state
const S = { kit: null, step: 0, t: 0, playing: false, auto: false, speed: 1, mode: 'watch', close: false, c: 0, yaw: 0, ready: false, voice: true,
  waitingDo: null, grab: null, userDone: null, focus: new THREE.Vector3(0, 1, 0), zoom: 2, loading: false };
let KIT = KITS.humanoid, STEPS = [], VOICE = {}, TL = [], parts = new Map(), screws = [], modelRoot = null, robotScene = null, avatars = [], trolleys = [], tools = [], totalScrewsBefore = [], screwsTotal = 0;
let groupInfo = new Map(), partGroupStart = [], robotCenter = new THREE.Vector3();
const hlCache = new Map();
const sound = new Sound(camera);
sound.setScene(scene); sound.build = BUILD;

// ---------------------------------------------------------------- load
const loader = new GLTFLoader();
const status = document.getElementById('loading');
// GitHub Pages sends models gzip-compressed: the progress total is then the compressed size while the bytes counted are
// uncompressed, so the count ran past 100 %. assets/sizes.json (tools/make_sizes.mjs) has each model's real size.
const SIZES = fetch(asset('assets/sizes.json')).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
const loadGLB = (url, onp) => SIZES.then(sizes => new Promise((res, rej) => loader.load(asset(url),
  g => { if (onp) onp(1); res(g); },
  e => { const total = sizes[url] || e.total; if (total && onp) onp(Math.min(1, e.loaded / total)); }, rej)));
const progress = { a: 0, b: 0, r: 0 };
const showProgress = () => { status.style.display = 'grid'; status.textContent = `Setting up the workshop… ${Math.round((progress.a + progress.b + progress.r) / 3 * 100)}%`; };
Promise.all([
  loadGLB('assets/people/maya.glb', p => { progress.a = p; showProgress(); }),
  loadGLB('assets/people/grace.glb', p => { progress.b = p; showProgress(); }),
]).then(([maya, grace]) => {
  avatars = [new Avatar(maya, { name: 'Maya' }), new Avatar(grace, { name: 'Grace' })];
  for (const a of avatars) workSpace.add(a.root);
  trolleys = [makeTrolley(0xd9482b), makeTrolley(0x2b6fd9)];
  for (const t of trolleys) workSpace.add(t);
  tools = [makeTool(), makeTool()];
  for (const t of tools) workSpace.add(t);
  sound.attachVoices(avatars);
  const want = new URLSearchParams(location.search).get('kit') === 'arm' ? 'arm' : 'humanoid';
  return loadKit(want);
}).catch(e => { status.textContent = 'Could not load: ' + e.message; console.error(e); });

async function loadKit(id) {
  if (S.loading || S.kit === id) return;
  S.loading = true; S.ready = false; S.playing = false; S.auto = false;
  sound.stopVoices();
  const kit = KITS[id];
  progress.r = 0; showProgress();
  const [steps, voice, robot] = await Promise.all([
    fetch(asset(kit.steps)).then(r => r.json()),
    fetch(asset(kit.voice + 'voice.json')).then(r => r.json()),
    loadGLB(kit.model, p => { progress.r = p; showProgress(); }),
  ]);
  if (robotScene) holder.remove(robotScene);
  KIT = kit; S.kit = id; STEPS = steps; VOICE = voice;
  parts = new Map(); screws = []; groupInfo = new Map(); partGroupStart = []; TL = []; hlCache.clear(); totalScrewsBefore = [];
  sound.setBase(kit.voice);
  props.setKit(id);
  setup(robot);
  S.loading = false;
  const u = new URL(location.href); if (id === 'arm') u.searchParams.set('kit', 'arm'); else u.searchParams.delete('kit'); history.replaceState(null, '', u);
}

// ---------------------------------------------------------------- frames: rig (metres) <-> CAD (millimetres, Z up)
const toRigM = new THREE.Matrix4(), toCadM = new THREE.Matrix4();
function rigVecToCad(v, out = new THREE.Vector3()) {
  const a = new THREE.Vector3(0, 0, 0).applyMatrix4(toCadM), b = v.clone().applyMatrix4(toCadM);
  return out.subVectors(b, a);
}
function cadPointToRig(v, out = new THREE.Vector3()) { return out.copy(v).applyMatrix4(toRigM); }
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const ease3 = x => x <= 0 ? 0 : x >= 1 ? 1 : (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = x => Math.min(1, Math.max(0, x));
const sideOf = n => n.endsWith('_right') ? 1 : 0;      // 0: left or centre (Maya), 1: right (Grace)
let upCad = new THREE.Vector3();

// ---------------------------------------------------------------- setup of one robot
function setup(robotGltf) {
  robotScene = robotGltf.scene;
  modelRoot = robotScene.children[0];
  holder.position.set(0, 0, 0);
  holder.add(robotScene);
  // measure with the rig at rest, so the rig's frame is the world frame
  const saved = { p: rig.position.clone(), r: rig.rotation.clone(), s: rig.scale.clone() };
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.scale.set(1, 1, 1);
  rig.updateMatrixWorld(true);

  modelRoot.children.forEach(o => {
    const p = { name: o.name, obj: o, base: o.position.clone(), off: new THREE.Vector3(), center: new THREE.Vector3(), meshes: [], firstStep: 99, firstMove: 0, right: o.name.endsWith('_right'), side: sideOf(o.name), box: new THREE.Box3() };
    o.traverse(m => { if (m.isMesh) { p.meshes.push(m); m.userData.part = p; m.userData.orig = m.material; m.castShadow = true; m.receiveShadow = true; } });
    parts.set(o.name, p);
  });
  const box = new THREE.Box3().setFromObject(holder);
  holder.position.set(-(box.min.x + box.max.x) / 2, KIT.hang - box.min.y, -(box.min.z + box.max.z) / 2);
  rig.updateMatrixWorld(true);
  new THREE.Box3().setFromObject(holder).getCenter(robotCenter);
  toCadM.copy(modelRoot.matrixWorld).invert();
  toRigM.copy(modelRoot.matrixWorld);
  rigVecToCad(new THREE.Vector3(0, 1, 0), upCad);
  for (const p of parts.values()) {
    p.low = new THREE.Vector3(0, 1e9, 0);
    for (const m of p.meshes) {
      const pos = m.geometry.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i += 3) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); if (v.y < p.low.y) p.low.copy(v); }
    }
    p.box.setFromObject(p.obj);
    if (!p.box.isEmpty()) p.box.getCenter(p.center).applyMatrix4(toCadM); else p.center.copy(p.base);
  }
  STEPS.forEach((st, si) => st.moves.forEach((m, mi) => {
    m.parts = m.parts.filter(n => parts.has(n));
    if (!m.joined) for (const n of m.parts) { const p = parts.get(n); if (p.firstStep === 99) { p.firstStep = si; p.firstMove = mi; } }
  }));
  planGroups();
  buildScrews();
  planTimelines();
  let acc = 0; STEPS.forEach((st, si) => { totalScrewsBefore[si] = acc; acc += st.scr.length; }); screwsTotal = acc;
  rig.position.copy(saved.p); rig.rotation.copy(saved.r); rig.scale.copy(saved.s);
  chapterButtons.forEach((b, i) => { b.mesh.visible = i < KIT.chapters.length; b.set(KIT.short[i] || ''); });
  const n = KIT.chapters.length, w = 0.92 / n; chapterButtons.forEach((b, i) => { b.mesh.position.x = -0.46 + w * (i + 0.5); b.mesh.scale.x = (w - 0.008) / 0.125; });
  status.style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  S.ready = true;
  go(0, false);
  if (!welcomed) { welcomed = true; document.getElementById('welcome').style.display = 'grid'; document.getElementById('hud').style.visibility = 'hidden'; }
}
let welcomed = false;
{
  const hide = () => { document.getElementById('welcome').style.display = 'none'; document.getElementById('hud').style.visibility = ''; };
  document.getElementById('w-start').onclick = () => { hide(); sound.unlock(); if (S.ready) { S.auto = true; go(0); } };
  document.getElementById('w-browse').onclick = () => { hide(); sound.unlock(); };
  document.getElementById('w-arm').onclick = async () => { hide(); sound.unlock(); await loadKit('arm'); S.auto = true; go(0); };
  const hud = document.getElementById('hud'), min = document.getElementById('d-min');
  const setMini = on => { hud.classList.toggle('mini', on); min.textContent = on ? '+' : '–'; min.title = on ? 'Show more' : 'Show less'; };
  min.onclick = () => setMini(!hud.classList.contains('mini'));
  if (innerHeight < 760 || innerWidth < 900) setMini(true);    // small windows: keep the robot in view
}

// ---------------------------------------------------------------- where every sub-assembly sits
// A unit is a sub-assembly. The robot unit (the humanoid's pelvis, the arm's base) stays where the robot is built;
// every other unit is built on the bench (or the low table if it is tall), left and right twins side by side,
// until it is carried over and joined.
function planGroups() {
  // pass 1: which parts each unit holds just before it is joined
  const unitOf = new Map(), mem = new Map(), instOfName = new Map(), finalSet = new Map(), events = [];
  let serial = 0;
  STEPS.forEach((st, si) => st.moves.forEach((m, mi) => {
    let inst = instOfName.get(m.unit);
    if (!inst) { inst = m.unit + '#' + (serial++); instOfName.set(m.unit, inst); mem.set(inst, new Set()); }
    let src = null;
    if (m.joined && m.parts.length) src = unitOf.get(m.parts[0]) || null;
    if (src && src !== inst) {
      finalSet.set(src, new Set(mem.get(src)));
      for (const n of mem.get(src)) { mem.get(inst).add(n); unitOf.set(n, inst); }
      mem.delete(src);
      for (const [k, v] of [...instOfName]) if (v === src) instOfName.delete(k);
    } else { src = null; for (const n of m.parts) { mem.get(inst).add(n); unitOf.set(n, inst); } }
    events.push({ si, mi, inst, src });
  }));
  for (const [k, v] of mem) if (!finalSet.has(k)) finalSet.set(k, v);
  const hasCenter = inst => [...finalSet.get(inst)].some(n => !/_(left|right)$/.test(n));
  const gkey = (inst, n) => hasCenter(inst) ? inst : inst + (sideOf(n) ? 'R' : 'L');
  // pass 2: room on each surface, along the rig's z axis
  const free = { bench: [[BENCH.z0 + 0.05, BENCH.z1 - 0.05]], cart: [[CART.z0 + 0.05, CART.z1 - 0.05]], floor: [[2.6, 4.0]] };
  const take = (surf, w, fromHigh) => {
    const L = free[surf], order = fromHigh ? [...L.keys()].reverse() : [...L.keys()];
    for (const i of order) { const [a, b] = L[i]; if (b - a >= w) { if (fromHigh) { L[i] = [a, b - w]; return [b - w, b]; } L[i] = [a + w, b]; return [a, a + w]; } }
    return null;
  };
  const give = (surf, iv) => {
    free[surf].push(iv); free[surf].sort((x, y) => x[0] - y[0]);
    const out = []; for (const v of free[surf]) { if (out.length && out[out.length - 1][1] >= v[0] - 1e-6) out[out.length - 1][1] = Math.max(out[out.length - 1][1], v[1]); else out.push(v.slice()); }
    free[surf] = out;
  };
  const allocated = new Map();
  function allocate(inst) {
    if (allocated.has(inst)) return;
    const keys = [...new Set([...finalSet.get(inst)].map(n => gkey(inst, n)))].sort();      // L before R
    allocated.set(inst, keys);
    for (const key of keys) {
      const b = new THREE.Box3();
      for (const n of finalSet.get(inst)) if (gkey(inst, n) === key) b.union(parts.get(n).box);
      const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
      const info = { key, inst, box: b, size, T: new THREE.Vector3(), Trig: new THREE.Vector3(), surface: 'robot', iv: null };
      groupInfo.set(key, info);
      if (inst.startsWith(KIT.robotUnit + '#')) continue;
      const w = size.z + 0.07;
      let surf = size.y > 0.46 ? 'cart' : 'bench';
      let iv = take(surf, w, surf === 'bench');
      if (!iv) { surf = surf === 'bench' ? 'cart' : 'bench'; iv = take(surf, w, surf === 'bench'); }
      if (!iv) { surf = 'floor'; iv = take('floor', w, false); }
      const S0 = surf === 'bench' ? BENCH : surf === 'cart' ? CART : { x0: -0.3, x1: 0.3, top: 0.0 };
      info.surface = surf; info.iv = iv;
      info.Trig.set((S0.x0 + S0.x1) / 2 - c.x, S0.top + 0.002 - b.min.y, (iv[0] + iv[1]) / 2 - c.z);
      rigVecToCad(info.Trig, info.T);
    }
  }
  const cur = new Map();
  let e = 0;
  STEPS.forEach((st, si) => {
    partGroupStart[si] = new Map(cur);
    for (; e < events.length && events[e].si === si; e++) {
      const ev = events[e], m = st.moves[ev.mi];
      allocate(ev.inst);
      m.to = new Map(); m.from = new Map();
      for (const n of m.parts) { if (ev.src) m.from.set(n, cur.get(n)); m.to.set(n, gkey(ev.inst, n)); }
      if (ev.src) for (const key of allocated.get(ev.src) || []) { const g = groupInfo.get(key); if (g && g.iv) give(g.surface, g.iv); }
      for (const n of m.parts) cur.set(n, gkey(ev.inst, n));
    }
  });
}
const T0 = new THREE.Vector3();
const groupT = key => (groupInfo.get(key) || { T: T0 }).T;
const groupTrig = key => (groupInfo.get(key) || { Trig: T0 }).Trig;
const groupSurface = key => (groupInfo.get(key) || { surface: 'robot' }).surface;
function partsCenterRig(names, cadOffset, out = new THREE.Vector3()) {
  out.set(0, 0, 0); let k = 0; const v = new THREE.Vector3();
  for (const n of names) { const p = parts.get(n); v.copy(p.center).add(cadOffset); cadPointToRig(v, v); out.add(v); k++; }
  return k ? out.multiplyScalar(1 / k) : out;
}
function namesBox(names) { const b = new THREE.Box3(); for (const n of names) b.union(parts.get(n).box); return b; }

// ---------------------------------------------------------------- people: where they stand
function standFor(surface, Q, who) {
  if (surface === 'robot') {
    if (S.kit === 'arm') { const z = who === 0 ? -0.58 : 0.58; const x = -0.05; return { x, z, yaw: Math.atan2(Q.x - x, Q.z - z) }; }
    const x = THREE.MathUtils.clamp(Q.x - 0.26, -0.45, 0.02);
    const z = who === 0 ? Math.min(Q.z - 0.46, -0.44) : Math.max(Q.z + 0.46, 0.44);
    return { x, z, yaw: Math.atan2(Q.x - x, Q.z - z) };
  }
  const S0 = surface === 'bench' ? BENCH : surface === 'cart' ? CART : { x0: Q.x - 0.15 };
  const T = surface === 'bench' ? BENCH : surface === 'cart' ? CART : null;
  return { x: S0.x0 - 0.24, z: T ? THREE.MathUtils.clamp(Q.z, T.z0 + 0.15, T.z1 - 0.15) : Q.z, yaw: Math.PI / 2 };
}
function idleNear(p, surface, who) {
  if (surface === 'robot') { const z = who === 0 ? -0.62 : 0.62; return { x: -0.3, z, yaw: Math.atan2(robotCenter.x + 0.3, robotCenter.z - z) }; }
  const dz = surface === 'bench' ? -0.62 : 0.62;
  return { x: p.x, z: p.z + (who === 1 ? dz : -dz), yaw: Math.PI / 2 };
}
function separate(a, b, surface, order) {
  if (!a || !b) return;
  const MIN = 0.72;
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d >= MIN) return;
  if (surface === 'bench' || surface === 'cart') {          // side by side along the table
    const T = surface === 'bench' ? BENCH : CART;
    const m = THREE.MathUtils.clamp((a.z + b.z) / 2, T.z0 + 0.02 + MIN / 2, T.z1 - 0.02 - MIN / 2);   // both stay along the table
    const sgn = order || (dz !== 0 ? Math.sign(dz) : (surface === 'bench' ? -1 : 1));
    a.z = m - sgn * MIN / 2; b.z = m + sgn * MIN / 2;
  } else {                                                  // push the helper away
    const ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 1;
    b.x = a.x + ux * MIN; b.z = a.z + uz * MIN;
  }
}
// her parts trolley stands beside her, away from the other person, clear of the robot and the furniture
function trolleySpot(p, other) {
  const best = { s: -1e9, x: 0, z: 0 };
  for (const [lx, lz] of [[-0.56, -0.06], [0.56, -0.06], [-0.5, -0.35], [0.5, -0.35], [0, -0.6], [-0.6, 0.3], [0.6, 0.3], [-0.8, -0.2], [0.8, -0.2], [0, -0.8]]) {
    const x = p.x + lx * Math.cos(p.yaw) + lz * Math.sin(p.yaw), z = p.z - lx * Math.sin(p.yaw) + lz * Math.cos(p.yaw);
    let s = other ? Math.hypot(x - other.x, z - other.z) : 0;
    if (Math.abs(z) < 0.34 && x > -0.35 && x < 0.35) s -= 5;
    if (x > BENCH.x0 - 0.3 && x < BENCH.x1 + 0.3 && z > BENCH.z0 - 0.3 && z < BENCH.z1 + 0.3) s -= 5;
    if (x > CART.x0 - 0.3 && x < CART.x1 + 0.3 && z > CART.z0 - 0.3 && z < CART.z1 + 0.3) s -= 5;
    if (S.kit === 'arm' && Math.abs(x) < 0.64 && Math.abs(z) < 0.64) s -= 5;
    if (Math.hypot(lx, lz) > 0.7) s -= 0.6;                         // a little further away only if nothing closer fits
    if (Math.abs(lz) > 0.3) s -= 0.4;                               // beside her is handier than behind
    if (S.kit === 'humanoid' && Math.abs(Math.abs(z) - 0.95) < 0.5 && x > -1.1 && x < -0.35) s -= 5;
    s -= x * 0.2;
    if (s > best.s) Object.assign(best, { s, x, z });
  }
  return new THREE.Vector3(best.x, 0, best.z);
}


// ---------------------------------------------------------------- walking routes: around the robot and the furniture
function obstacles(R) {
  const o = [[BENCH.x0, BENCH.x1, BENCH.z0, BENCH.z1], [CART.x0, CART.x1, CART.z0, CART.z1],
    [1.0, 2.2, -0.75, 0.75], [0.8, 1.25, 0.65, 1.35]];                   // the viewer and the control panel: nobody walks into you
  if (S.kit === 'arm') o.push([ARM_TABLE.x - ARM_TABLE.d / 2, ARM_TABLE.x + ARM_TABLE.d / 2, ARM_TABLE.z - ARM_TABLE.w / 2, ARM_TABLE.z + ARM_TABLE.w / 2]);
  else {
    o.push([-0.3, 0.3, -0.34, 0.34]);                                  // the hanging robot
    for (const z of [-0.95, 0.95]) o.push([-0.88, -0.57, z - 0.3, z + 0.3]);          // the hoist stand's posts and feet
  }
  return o.map(([x0, x1, z0, z1]) => ({ raw: [x0, x1, z0, z1], big: [x0 - R, x1 + R, z0 - R, z1 + R] }));
}
function segHits(a, b, r) {
  // does segment a-b pass through rectangle r (Liang-Barsky)?
  let t0 = 0, t1 = 1; const dx = b.x - a.x, dz = b.z - a.z;
  for (const [p, q] of [[-dx, a.x - r[0]], [dx, r[1] - a.x], [-dz, a.z - r[2]], [dz, r[3] - a.z]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-4;
}
const inside = (p, r) => p.x > r[0] && p.x < r[1] && p.z > r[2] && p.z < r[3];
let OBS = null;
// Maya keeps 0.2 m from things, Grace 0.45 m: two lanes, so they never walk through each other
function route(a, b, w = 0, extra = []) {
  OBS = OBS || [obstacles(0.2), obstacles(0.45), obstacles(0.07)];
  // near a work spot, shrink that margin just enough to let her stand there
  const gap = (p, r) => Math.max(r[0] - p.x, p.x - r[1], r[2] - p.z, p.z - r[3]);
  const obs = OBS[w].map(o => {
    let m = Math.min(gap(a, o.raw), gap(b, o.raw), (o.big[1] - o.raw[1])) - 0.02;
    if (!inside(a, o.big) && !inside(b, o.big)) return o.big;
    m = Math.max(0.03, m); const r = o.raw; return [r[0] - m, r[1] + m, r[2] - m, r[3] + m];
  }).concat(extra).filter(r => !inside(a, r) && !inside(b, r));
  const clear = (p, q) => !obs.some(r => segHits(p, q, r));
  if (clear(a, b)) return [a, b];
  const nodes = [a, b];
  for (const r of obs) for (const x of [r[0] - 0.01, r[1] + 0.01]) for (const z of [r[2] - 0.01, r[3] + 0.01]) { const n = { x, z }; if (!obs.some(o => inside(n, o))) nodes.push(n); }
  const dist = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = nodes.map(() => false);
  dist[0] = 0;
  for (;;) {
    let u = -1; for (let i = 0; i < nodes.length; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity || u === 1) break;
    done[u] = true;
    for (let v = 0; v < nodes.length; v++) {
      if (done[v]) continue;
      const d = dist[u] + Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
      if (d < dist[v] && clear(nodes[u], nodes[v])) { dist[v] = d; prev[v] = u; }
    }
  }
  // boxed in: try a narrower lane (Grace's wide lane, then Maya's, then the true outlines)
  if (prev[1] < 0) return w === 1 ? route(a, b, 0, extra) : w === 0 ? route(a, b, 2, extra) : extra.length ? route(a, b, 2) : [a, b];
  const out = []; for (let i = 1; i >= 0; i = prev[i]) out.unshift(nodes[i]);
  return out;
}
const polyLen = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return l; };
const routeLen = (a, b, w = 0) => polyLen(route(a, b, w));
function alongPoly(pts, f) {
  const L = polyLen(pts); let go = f * L;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (go <= l || i === pts.length - 1) { const k = l > 0 ? Math.min(1, go / l) : 1; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dir: Math.atan2(b.x - a.x, b.z - a.z) }; }
    go -= l;
  }
  return { x: pts[0].x, z: pts[0].z, dir: 0 };
}

// ---------------------------------------------------------------- timelines
function planTimelines() {
  OBS = null;
  const userYaw = p => Math.atan2(USER_RIG.x - p.x, USER_RIG.z - p.z);
  // they greet you in front of the robot, then go to work
  const hello = [{ x: 0.12, z: -0.5 }, { x: 0.12, z: 0.5 }].map(p => ({ ...p, yaw: userYaw(p) }));
  let pose = hello.map(p => ({ ...p }));
  STEPS.forEach((st, si) => {
    const tl = { acts: [], clips: [], tracks: [[], []], total: 0 };
    const key = (w, t, p) => {
      const tr = tl.tracks[w], last = tr[tr.length - 1];
      const k = { t, x: p.x, z: p.z, yaw: p.yaw };
      if (last && Math.hypot(p.x - last.x, p.z - last.z) > 0.05) {
        // Grace walks around wherever Maya is during this walk
        const extra = [];
        if (w === 1) for (let tt = last.t; tt <= t + 1e-6; tt += 0.25) { const m = trackAt(tl.tracks[0], tt); extra.push([m.x - 0.4, m.x + 0.4, m.z - 0.4, m.z + 0.4]); }
        const r = route(last, p, w, extra); if (r.length > 2) k.path = r.map(q => ({ x: q.x, z: q.z }));
        const hold = Math.min(0.7, (t - last.t) - polyLen(r) / 0.8);
        if (w === 1 && hold > 0.15) tr.push({ ...last, path: undefined, t: last.t + hold });   // Grace lets Maya go first
      }
      tr.push(k);
    };
    let t = 0;
    key(0, 0, pose[0]); key(1, 0, pose[1]);
    if (si === 0) {
      const a = VOICE.intro.d, b = VOICE.introB.d;
      const p0 = { ...pose[0], yaw: userYaw(pose[0]) }, p1 = { ...pose[1], yaw: userYaw(pose[1]) };
      key(0, 0.6, p0); key(1, 0.6, p1);
      tl.clips.push({ t: 0.5, id: 'intro', who: 0 }, { t: 0.7 + a, id: 'introB', who: 1 });
      t = 0.9 + a + b + 0.4;
      key(0, t, p0); key(1, t, p1);
      tl.acts.push({ kind: 'talk', t0: 0, d: t });
      pose = [p0, p1];
    }
    tl.clips.push({ t: t + 0.15, id: 's' + st.n, who: 0 });
    const narrEnd = t + 0.15 + (VOICE['s' + st.n] || { d: 0 }).d + 0.35;
    if (!st.moves.length) {
      // hands-on work at the robot itself (wiring)
      const p0 = standFor('robot', robotCenter, 0), p1 = idleNear(null, 'robot', 1);
      const walk = Math.max(routeLen(pose[0], p0), routeLen(pose[1], p1, 1) * 1.3) / 0.85;
      if (walk > 0.05) { key(0, t + walk, p0); key(1, t + walk, p1); }
      pose = [p0, p1];
      const d = Math.max(walk + 2, narrEnd - t);
      tl.acts.push({ kind: 'handwork', t0: t, d, walk, focus: robotCenter.clone(), zoom: 2.2 });
      t += d;
    }
    st.moves.forEach((m, mi) => {
      if (!m.parts.length) return;
      const sides = [m.parts.filter(n => sideOf(n) === 0), m.parts.filter(n => sideOf(n) === 1)];
      const info = [null, null];
      for (const w of [0, 1]) {
        const names = sides[w]; if (!names.length) continue;
        const to = m.to.get(names[0]), surf = groupSurface(to);
        const Q = partsCenterRig(names, groupT(to));
        const target = standFor(surf, Q, w);
        let pickup = target, from = null;
        if (m.joined) { from = m.from.get(names[0]); pickup = standFor(groupSurface(from), partsCenterRig(names, groupT(from)), w); }
        info[w] = { names, to, from, surf, Q, target: { ...target }, pickup: { ...pickup }, box: namesBox(names) };
      }
      const lead = info[0] ? 0 : 1, other = 1 - lead;
      if (!info[other]) {
        info[other] = { idle: true, target: idleNear(info[lead].pickup, m.joined ? groupSurface(info[lead].from) : info[lead].surf, other) };
        separate(info[lead].pickup, info[other].target, 'free'); separate(info[lead].target, info[other].target, 'free');
      } else { const ord = pose[1].z >= pose[0].z ? 1 : -1; separate(info[0].pickup, info[1].pickup, m.joined ? groupSurface(info[0].from) : info[0].surf, ord); separate(info[0].target, info[1].target, info[0].surf, ord); }
      const pick0 = w => info[w].idle ? info[w].target : info[w].pickup;
      let walk = 0;
      for (const w of [0, 1]) { const p = pick0(w), d = Math.hypot(p.x - pose[w].x, p.z - pose[w].z); walk = Math.max(walk, d < 0.04 ? 0 : Math.max(0.8, routeLen(pose[w], p, w) * (w ? 1.3 : 1) / 0.85)); }
      const pick = 0.6;
      let carry = 0.7;
      if (m.joined) for (const w of [0, 1]) if (!info[w].idle) carry = Math.max(carry, 0.6 + routeLen(info[w].pickup, info[w].target, w) * (w ? 1.3 : 1) / 0.65);
      const insert = m.path ? (m.joined ? 1.5 : 1.05) : 0.7, settle = 0.4;
      const act = { kind: 'move', mi, t0: t, walk, pick, carry, insert, settle, d: walk + pick + carry + insert + settle, info };
      for (const w of [0, 1]) {
        const I = info[w];
        if (walk > 0) key(w, t + walk, pick0(w));
        if (!I.idle && m.joined) { key(w, t + walk + pick, I.pickup); key(w, t + walk + pick + carry, I.target); }
        const o = info[1 - w];
        I.trolley = trolleySpot(I.idle ? I.target : I.pickup, o.idle ? o.target : o.pickup);
        pose[w] = I.target;
      }
      act.focus = (info[0].Q || info[1].Q).clone();
      const sz = (info[0].box || info[1].box).getSize(new THREE.Vector3());
      act.zoom = THREE.MathUtils.clamp(0.4 / Math.max(sz.x, sz.y, sz.z, 0.05), 1.6, 3.5);
      tl.acts.push(act);
      t += act.d;
    });
    if (t < narrEnd) { tl.acts.push({ kind: 'wait', t0: t, d: narrEnd - t }); t = narrEnd; }
    if (st.scr.length) {
      const v = VOICE['w' + st.n];
      if (v) tl.clips.push({ t: t + 0.1, id: 'w' + st.n, who: 0 });
      const d = Math.max(Math.min(7, 2 + st.scr.length * 0.07), v ? v.d + 0.5 : 0);
      tl.acts.push({ kind: 'screw', t0: t, d }); t += d;
    }
    const cv = VOICE['c' + st.n];
    tl.clips.push({ t: t + 0.1, id: 'c' + st.n, who: 1 });
    const cd = Math.max(1.8, (cv ? cv.d : 0) + 0.6);
    key(1, t, pose[1]); const pb = { ...pose[1], yaw: userYaw(pose[1]) }; key(1, t + 0.5, pb); pose[1] = pb;
    tl.acts.push({ kind: 'check', t0: t, d: cd }); t += cd;
    if (si === STEPS.length - 1 && VOICE.outro) {
      const pa = { ...pose[0], yaw: userYaw(pose[0]) }; key(0, t, pose[0]); key(0, t + 0.5, pa); pose[0] = pa;
      tl.clips.push({ t: t + 0.2, id: 'outro', who: 1 });
      tl.acts.push({ kind: 'cheer', t0: t, d: VOICE.outro.d + 1.2 }); t += VOICE.outro.d + 1.2;
    }
    key(0, t, pose[0]); key(1, t, pose[1]);
    tl.total = t;
    planDodge(tl);
    TL[si] = tl;
  });
}

// where their routes cross, Grace steps aside smoothly and lets Maya pass
const DODGE_DT = 0.05;
function planDodge(tl) {
  const n = Math.ceil(tl.total / DODGE_DT) + 1, raw = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i * DODGE_DT, a = trackAt(tl.tracks[0], t), b = trackAt(tl.tracks[1], t);
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.62) {
      const k = Math.min(0.3, 0.62 - d), ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 1;
      const q = { x: b.x + ux * k, z: b.z + uz * k };
      if (!OBS[2].some(o => inside(q, o.big))) { raw[2 * i] = ux * k; raw[2 * i + 1] = uz * k; }   // never into furniture
    }
  }
  const out = new Float32Array(n * 2), R = 20;          // ±1 s smoothing, so she eases out and back
  for (let i = 0; i < n; i++) {
    let sx = 0, sz = 0, wsum = 0, peak = 0;
    for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) {
      const w = Math.cos((j - i) / R * Math.PI / 2) ** 2; sx += raw[2 * j] * w; sz += raw[2 * j + 1] * w; wsum += w;
      peak = Math.max(peak, Math.hypot(raw[2 * j], raw[2 * j + 1]));
    }
    sx = sx / wsum * 2.2; sz = sz / wsum * 2.2;
    const m = Math.hypot(sx, sz); if (m > peak && m > 0) { sx *= peak / m; sz *= peak / m; }
    out[2 * i] = sx; out[2 * i + 1] = sz;
  }
  tl.dodge = out;
}
function posAt(tl, w, t) {
  const p = trackAt(tl.tracks[w], t);
  if (w === 1 && tl.dodge) {
    const f = Math.min(tl.dodge.length / 2 - 1, Math.max(0, t / DODGE_DT)), i = Math.floor(f), k = f - i, j = Math.min(i + 1, tl.dodge.length / 2 - 1);
    p.x += tl.dodge[2 * i] * (1 - k) + tl.dodge[2 * j] * k; p.z += tl.dodge[2 * i + 1] * (1 - k) + tl.dodge[2 * j + 1] * k;
  }
  return p;
}
function trackAt(tr, t) {
  if (t <= tr[0].t) return { ...tr[0], speed: 0, walking: false };
  for (let i = 1; i < tr.length; i++) {
    const a = tr[i - 1], b = tr[i];
    if (t <= b.t) {
      const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1, e = ease(k);
      const pts = b.path || [a, b];
      const dist = polyLen(pts), moving = dist > 0.05;
      const de = b.t > a.t ? 6 * k * (1 - k) / (b.t - a.t) : 0;
      const at = alongPoly(pts, e), ahead = alongPoly(pts, Math.min(1, e + 0.35 / Math.max(dist, 0.35)));
      if (Math.hypot(ahead.x - at.x, ahead.z - at.z) > 1e-3) at.dir = Math.atan2(ahead.x - at.x, ahead.z - at.z);   // look ahead: smooth turns at corners
      let dy = b.yaw - a.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      let yaw = a.yaw + dy * e;
      if (moving && dist > 0.25) {             // face where she walks, turning smoothly at the start and the end
        const blend = Math.min(1, Math.min(k, 1 - k) * 4);
        let d2 = at.dir - yaw; d2 = Math.atan2(Math.sin(d2), Math.cos(d2)); yaw += d2 * blend;
      }
      return { x: at.x, z: at.z, yaw, speed: moving ? dist * de : 0, walking: moving && k > 0.03 && k < 0.97 };
    }
  }
  return { ...tr[tr.length - 1], speed: 0, walking: false };
}

// ---------------------------------------------------------------- screws (instanced, in the CAD frame)
function screwGeometry(size, len, csk) {
  const head = csk ? new THREE.CylinderGeometry(size, size / 2, size * 0.6, 16) : new THREE.CylinderGeometry(size * 0.85, size * 0.85, size, 16);
  head.translate(0, csk ? -size * 0.3 : size / 2, 0);
  const shaft = new THREE.CylinderGeometry(size / 2, size / 2, len, 10); shaft.translate(0, -len / 2, 0);
  const pos = [], nor = [];
  for (const g0 of [head, shaft]) { const g = g0.toNonIndexed(); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
function buildScrews() {
  const groups = new Map();
  STEPS.forEach((st, si) => st.scr.forEach((s, k) => {
    const [ax, ay, az, dx, dy, dz, size, len, csk, under] = s;
    const key = `${size}-${len}-${csk}`;
    if (!groups.has(key)) groups.set(key, { size, len, csk, list: [] });
    const sc = { at: new THREE.Vector3(ax, ay, az), dir: new THREE.Vector3(dx, dy, dz).normalize(), size, len, under, step: si, k, n: st.scr.length, right: ay < -1 };
    sc.q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), sc.dir);
    groups.get(key).list.push(sc); screws.push(sc);
  }));
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.75, roughness: 0.32 });
  for (const g of groups.values()) {
    const im = new THREE.InstancedMesh(screwGeometry(g.size, g.len, g.csk), mat, g.list.length);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    g.list.forEach((sc, i) => { sc.im = im; sc.i = i; im.setColorAt(i, SCREW_DARK); });
    modelRoot.add(im);
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Vector3();
function setScrew(sc, k, spin, color) {
  if (k === null) { _m.makeScale(0, 0, 0); sc.im.setMatrixAt(sc.i, _m); return; }
  const p = parts.get(sc.under);
  _v.copy(sc.at).addScaledVector(sc.dir, -(1 - k) * (sc.len + 14));
  if (p) _v.add(p.off);
  _q.setFromAxisAngle(_s.set(0, 1, 0), spin).premultiply(sc.q);
  _m.compose(_v, _q, _s.set(1, 1, 1));
  sc.im.setMatrixAt(sc.i, _m);
  sc.im.setColorAt(sc.i, color);
}

// ---------------------------------------------------------------- moving along a path
function leave(path, s, mirror, out) {
  out.set(0, 0, 0);
  if (!path) path = [[0, 0, 70]];
  let total = 0; for (const v of path) total += Math.hypot(v[0], v[1], v[2]);
  let go = s * total;
  for (const v of path) {
    const l = Math.hypot(v[0], v[1], v[2]); const k = go > 0 ? Math.min(1, go / l) : 0;
    out.x += v[0] * k; out.y += v[1] * k * (mirror ? -1 : 1); out.z += v[2] * k; go -= l * k;
  }
  return out;
}
function highlight(p, on) {
  for (const m of p.meshes) {
    if (!on) { m.material = m.userData.orig; continue; }
    let h = hlCache.get(m.userData.orig);
    if (!h) { h = m.userData.orig.clone(); h.emissive = TEAL.clone(); h.emissiveIntensity = 0.22; hlCache.set(m.userData.orig, h); }
    m.material = h;
  }
}

// where the parts of one side of a move are, u seconds into the move
const _tmp = new THREE.Vector3(), _tmp2 = new THREE.Vector3(), _tmp3 = new THREE.Vector3();
function moveOffsets(act, m, w, u, outMap) {
  const I = act.info[w]; if (!I || I.idle) return null;
  const Tto = groupT(I.to);
  const p1 = act.walk, p2 = p1 + act.pick, p3 = p2 + act.carry, p4 = p3 + act.insert;
  const userPlaced = S.userDone && S.userDone.act === act && S.userDone.side === w;
  let phase = null;
  const cRig = partsCenterRig(I.names, T0, _tmp3);
  const hh = (I.box.max.y - I.box.min.y) / 2;
  const trayCad = rigVecToCad(_tmp2.copy(I.trolley).setY(0.86 + hh + 0.005).sub(cRig), new THREE.Vector3());
  for (const n of I.names) {
    const p = parts.get(n), off = outMap.get(n) || new THREE.Vector3();
    const start = leave(m.path, 1, p.right, new THREE.Vector3()).add(Tto);
    if (m.joined) {
      const Tfrom = groupT(I.from);
      const lift = upCad.clone().multiplyScalar(0.035);
      if (u < p1) { off.copy(Tfrom); phase = 'wait'; }
      else if (u < p2) { off.copy(Tfrom).addScaledVector(lift, ease((u - p1) / act.pick)); phase = 'pick'; }
      else if (u < p3) { const k = ease((u - p2) / act.carry); off.copy(Tfrom).add(lift).lerp(start, k); off.addScaledVector(upCad, Math.sin(Math.PI * k) * 0.04); phase = 'carry'; }
      else if (u < p4) { leave(m.path, 1 - ease3((u - p3) / act.insert), p.right, off).add(Tto); phase = 'insert'; }
      else { off.copy(Tto); phase = 'done'; }
    } else {
      if (u < p1) { off.copy(trayCad); phase = 'tray'; }
      else if (u < p2) { off.copy(trayCad); phase = 'pick'; }
      else if (u < p3) { const k = userPlaced ? 1 : ease((u - p2) / act.carry); off.copy(trayCad).lerp(start, k); off.addScaledVector(upCad, Math.sin(Math.PI * k) * 0.06); phase = 'carry'; }
      else if (u < p4) { leave(m.path, 1 - ease3((u - p3) / act.insert), p.right, off).add(Tto); phase = 'insert'; }
      else { off.copy(Tto); phase = 'done'; }
    }
    outMap.set(n, off);
  }
  return phase;
}

// ---------------------------------------------------------------- applying a moment of the build
let screwsDone = 0, statusText = '', yourTurn = false, frameDt = 1 / 60;
const events = [];
const dyn = new Map();
const lookUser = new THREE.Vector3();
function apply(prevT) {
  const si = S.step, st = STEPS[si], tl = TL[si], t = S.t;
  const groupNow = new Map(partGroupStart[si]);
  for (const a of tl.acts) if (a.kind === 'move' && t >= a.t0 + a.d) for (const n of st.moves[a.mi].parts) groupNow.set(n, st.moves[a.mi].to.get(n));
  for (const p of parts.values()) {
    const g = groupNow.get(p.name);
    p.off.copy(g ? groupT(g) : T0);
    p.obj.visible = p.firstStep < si || (p.firstStep === si && g !== undefined);
    if (p.cur !== (p.firstStep === si)) { p.cur = p.firstStep === si; highlight(p, p.cur); }
  }
  let active = null;
  dyn.clear();
  for (const a of tl.acts) {
    if (a.kind !== 'move' || t < a.t0) continue;
    const m = st.moves[a.mi], u = t - a.t0;
    if (u >= a.d) continue;
    active = { a, m, u, phase: [] };
    for (const w of [0, 1]) active.phase[w] = moveOffsets(a, m, w, u, dyn);
    for (const [n, off] of dyn) { const p = parts.get(n); p.off.copy(off); p.obj.visible = active.phase[p.side] !== 'hidden'; }
    const tSeat = a.t0 + a.walk + a.pick + a.carry + a.insert;
    if (prevT < tSeat && t >= tSeat) events.push({ kind: 'seat', heavy: m.joined || m.parts.length > 3, names: m.parts });
    const tPick = a.t0 + a.walk + 0.25;
    if (prevT < tPick && t >= tPick) events.push({ kind: 'lift', names: m.parts });
  }
  if (S.grab) for (const [n, base] of S.grab.base) parts.get(n).off.copy(base).add(S.grab.delta);
  for (const p of parts.values()) p.obj.position.copy(p.base).add(p.off);
  updateFixtures(groupNow, active);

  const sa = tl.acts.find(a => a.kind === 'screw');
  screwsDone = totalScrewsBefore[si];
  const cur = [null, null];
  for (const sc of screws) {
    if (sc.step < si) { setScrew(sc, 1, 0, SCREW_DARK); continue; }
    if (sc.step > si || !sa) { setScrew(sc, null); continue; }
    const s0 = sa.t0 + 0.3 + (sa.d - 1.2) * (sc.k / Math.max(1, sc.n)), k = clamp01((t - s0) / 0.8);
    if (t < s0) { setScrew(sc, null); continue; }
    setScrew(sc, ease3(k), k * Math.PI * 6, SCREW_COLOR);
    if (k >= 1) screwsDone++; else cur[sc.right ? 1 : 0] = { sc, k };
    if (prevT < s0 + 0.8 && t >= s0 + 0.8) events.push({ kind: 'screw', sc });
  }
  for (const sc of screws) { sc.im.instanceMatrix.needsUpdate = true; if (sc.im.instanceColor) sc.im.instanceColor.needsUpdate = true; }

  // the hoist chain hangs down to the top of what is on the stand
  if (S.kit === 'humanoid') {
    let top = -1;
    for (const p of parts.values()) { const g = groupNow.get(p.name); if (p.obj.visible && g && groupSurface(g) === 'robot' && p.off.lengthSq() < 1) top = Math.max(top, p.box.max.y); }
    props.setLoad(top > 0 ? top : null);
  }

  driveAvatars(st, tl, active, cur, sa);
  const fa = active ? active.a : tl.acts.find(a => t >= a.t0 && t < a.t0 + a.d && a.focus);
  if (fa && fa.focus) { const k = 1 - Math.exp(-frameDt * 2.2); S.focus.lerp(fa.focus, k); S.zoom += (fa.zoom - S.zoom) * k; }

  const ca = tl.acts.find(a => t >= a.t0 && t < a.t0 + a.d);
  yourTurn = !!S.waitingDo;
  if (S.waitingDo) statusText = 'Your turn: grab the glowing part and bring it to its place';
  else if (!ca) statusText = t >= tl.total ? '✓ Step done' : 'Getting ready…';
  else if (ca.kind === 'talk') statusText = 'Maya and Grace introduce the build';
  else if (ca.kind === 'move') statusText = describe(st.moves[ca.mi], active);
  else if (ca.kind === 'handwork') statusText = 'Maya works on the robot: ' + st.title[0].toLowerCase() + st.title.slice(1);   // keep USB, CAN and the like
  else if (ca.kind === 'wait') statusText = 'Maya explains the step';
  else if (ca.kind === 'screw') statusText = `Driving the screws: ${screwsDone - totalScrewsBefore[si]} of ${st.scr.length}`;
  else if (ca.kind === 'cheer') statusText = 'The robot is complete!';
  else statusText = 'Grace checks: ' + st.check;
}
function updateFixtures(groupNow, active) {
  // lowest resting point of every sub-assembly on the bench or the low table
  const low = new Map();
  const finishing = new Set();          // sub-assemblies getting a new lower part: the fixture lowers as it goes in
  if (active) for (const w of [0, 1]) { const I = active.a.info[w]; if (I && !I.idle && (active.phase[w] === 'insert' || active.phase[w] === 'done')) finishing.add(I.to); }
  for (const p of parts.values()) {
    if (!p.obj.visible || dyn.has(p.name)) continue;
    const g = groupNow.get(p.name); if (!g) continue;
    const surf = groupSurface(g); if (surf !== 'bench' && surf !== 'cart') continue;
    const y = p.low.y + groupTrig(g).y, cur = low.get(g);
    if (!cur || y < cur.y) low.set(g, { y, x: p.low.x + groupTrig(g).x, z: p.low.z + groupTrig(g).z, top: surf === 'bench' ? BENCH.top : CART.top });
  }
  if (active) for (const w of [0, 1]) {
    const I = active.a.info[w]; if (!I || I.idle || !finishing.has(I.to)) continue;
    for (const n of I.names) { const p = parts.get(n), T = groupTrig(I.to), y = p.low.y + T.y, cur = low.get(I.to); if (cur && y < cur.y) Object.assign(cur, { y, x: p.low.x + T.x, z: p.low.z + T.z }); }
  }
  let i = 0;
  const k = S.playing ? 1 - Math.exp(-frameDt * 3) : 1;
  for (const [g, L] of low) {
    const h = L.y - L.top;
    if (h < 0.015) continue;
    const f = fixtures[i] || makeFixture(); i++;
    f.visible = true;
    if (f.userData.key !== g) { f.userData.key = g; f.userData.h = h; }
    f.userData.h += (h - f.userData.h) * k;
    const H = f.userData.h;
    f.position.set(L.x, L.top, L.z);
    f.userData.col.scale.y = Math.max(0.01, H - 0.018); f.userData.col.position.y = 0.012 + (H - 0.018) / 2;
    f.userData.pad.position.y = H - 0.006;
  }
  for (; i < fixtures.length; i++) { fixtures[i].visible = false; fixtures[i].userData.key = null; }
}
function nice(m) {
  const names = [...new Set(m.parts.map(n => n.replace(/_(left|right)$/, '')))];
  let t = names.slice(0, 2).join(', ');
  if (names.length > 2) t = names[0] + ` and ${names.length - 1} more`;
  return t.replace(/actuator_/g, 'motor: ').replace(/_/g, ' ');
}
function describe(m, active) {
  const ph = active ? (active.phase[0] || active.phase[1]) : '';
  if (m.joined) {
    const surf = groupSurface(m.to.get(m.parts[0]));
    if (ph === 'wait') return 'Walking over to the sub-assembly';
    if (ph === 'pick' || ph === 'carry') return surf === 'robot' ? 'Carrying the sub-assembly to the robot' : 'Bringing the sub-assemblies together';
    return surf === 'robot' ? 'Fitting the sub-assembly to the robot' : 'Joining the sub-assemblies';
  }
  if (ph === 'tray') return 'Getting the ' + nice(m) + ' ready';
  if (ph === 'pick') return 'Taking the ' + nice(m) + ' from the trolley';
  return 'Fitting the ' + nice(m);
}

// ---------------------------------------------------------------- the two technicians
function rigToWorld(v, out = new THREE.Vector3()) { return out.copy(v).applyMatrix4(rig.matrixWorld); }
function driveAvatars(st, tl, active, cur, sa) {
  if (!avatars.length) return;
  const t = S.t;
  const ca = tl.acts.find(a => t >= a.t0 && t < a.t0 + a.d);
  const camWorld = renderer.xr.isPresenting ? renderer.xr.getCamera().getWorldPosition(lookUser) : lookUser.copy(camera.position);
  tools[0].visible = tools[1].visible = false;
  const tr = [0, 1].map(w => posAt(tl, w, t));
  for (const w of [0, 1]) {
    const av = avatars[w];
    av.root.position.set(tr[w].x, 0, tr[w].z); av.root.rotation.y = tr[w].yaw;
    av.root.updateMatrixWorld(true);
    av._mode = tr[w].walking ? 'walk' : 'idle'; av._speed = tr[w].speed; av._look = null;
    av.setHand('L', null); av.setHand('R', null);
    // her trolley follows her from job to job and then stays put (it never hops sides while she works)
    const I = active && active.a.info[w];
    const spot = I && I.trolley ? I.trolley : (trolleys[w].userData.spot || trolleySpot(tr[w], tr[1 - w]));
    trolleys[w].userData.spot = spot;
    const k = S.playing ? 1 - Math.exp(-frameDt * 2.5) : 1;
    trolleys[w].position.lerp(spot, k);
    if (I && I.trolley) trolleys[w].userData.yaw = I.idle ? I.target.yaw : I.pickup.yaw;
    let dy = (trolleys[w].userData.yaw ?? tr[w].yaw) - trolleys[w].rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    trolleys[w].rotation.y += dy * k;
  }
  if (!ca) return;
  const focusW = rigToWorld(S.focus, new THREE.Vector3());
  if (ca.kind === 'talk' || ca.kind === 'cheer') for (const w of [0, 1]) { const av = avatars[w]; av._look = camWorld; if (!tr[w].walking) av._mode = ca.kind === 'cheer' && w === 1 && !sound.isSpeaking(1) ? 'cheer' : sound.isSpeaking(w) ? 'talk' : 'idle'; }
  if (ca.kind === 'check') { avatars[1]._look = camWorld; if (!tr[1].walking) avatars[1]._mode = 'talk'; avatars[0]._look = focusW; }
  if (ca.kind === 'wait') for (const w of [0, 1]) avatars[w]._look = focusW;
  if (ca.kind === 'handwork') {
    const av = avatars[0]; av._look = focusW; avatars[1]._look = focusW;
    if (!tr[0].walking) {
      av._mode = 'work';
      const wob = Math.sin(t * 2.2) * 0.03;
      av.setHand('R', rigToWorld(robotCenter.clone().add(new THREE.Vector3(0.05, -0.05 + wob, -0.04)), new THREE.Vector3()));
      av.setHand('L', rigToWorld(robotCenter.clone().add(new THREE.Vector3(0.05, -0.08, 0.05 - wob)), new THREE.Vector3()));
    }
  }
  if (active && !S.grab) {
    const { a, m } = active;
    for (const w of [0, 1]) {
      const I = a.info[w], av = avatars[w];
      if (!I || I.idle) { av._look = rigToWorld(a.focus, new THREE.Vector3()); continue; }
      if (S.waitingDo && w === S.waitingDo.side) { av._look = camWorld; continue; }
      const ph = active.phase[w];
      const c = partsCenterRig(I.names, parts.get(I.names[0]).off, new THREE.Vector3());
      av._look = rigToWorld(c, new THREE.Vector3());
      const sx = I.box.max.x - I.box.min.x, sz = I.box.max.z - I.box.min.z;
      const big = m.joined || Math.max(sx, sz) > 0.12;
      if (ph === 'pick' || ph === 'carry' || ph === 'insert') {
        const toMe = new THREE.Vector3(tr[w].x, c.y, tr[w].z).sub(c).normalize();
        const half = Math.max(0.03, Math.min(0.14, (sx + sz) / 4));
        if (big) {
          const lat = new THREE.Vector3(Math.cos(tr[w].yaw), 0, -Math.sin(tr[w].yaw)).multiplyScalar(half + 0.02);
          av.setHand('L', rigToWorld(c.clone().add(lat).addScaledVector(toMe, 0.02), new THREE.Vector3()));
          av.setHand('R', rigToWorld(c.clone().sub(lat).addScaledVector(toMe, 0.02), new THREE.Vector3()));
        } else av.setHand(w === 0 ? 'R' : 'L', rigToWorld(c.clone().addScaledVector(toMe, half * 0.6), new THREE.Vector3()));
      }
      if (!tr[w].walking) av._mode = c.y < 0.72 ? 'crouch' : (ph === 'insert' || ph === 'carry' || ph === 'pick') ? 'work' : 'idle';
    }
  }
  if (sa && t >= sa.t0 && t < sa.t0 + sa.d) {
    cur.forEach((cs, i) => {
      if (!cs) return;
      const tool = tools[i], sc = cs.sc, av = avatars[i];
      _w.copy(sc.at).addScaledVector(sc.dir, -(1 - ease3(cs.k)) * (sc.len + 14)); const p = parts.get(sc.under); if (p) _w.add(p.off);
      cadPointToRig(_w, _w);
      tool.position.copy(_w);
      const dirRig = sc.dir.clone().transformDirection(toRigM);
      tool.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dirRig).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cs.k * Math.PI * 6));
      tool.visible = true; tool.updateMatrixWorld(true);
      av.setHand(i === 0 ? 'R' : 'L', tool.userData.grip.getWorldPosition(new THREE.Vector3()));
      av._look = rigToWorld(_w, new THREE.Vector3());
      if (!tr[i].walking) av._mode = _w.y < 0.72 ? 'crouch' : 'work';
    });
  }
}

// ---------------------------------------------------------------- navigation
function go(i, play = true) {
  if (!S.ready) return;
  S.step = THREE.MathUtils.clamp(i, 0, STEPS.length - 1);
  S.t = 0; S.grab = null; S.waitingDo = null; S.userDone = null;
  S.playing = play; if (!play) S.auto = false;
  sound.stopVoices();
  const a = TL[S.step].acts.find(a => a.focus); if (a) { S.focus.copy(a.focus); S.zoom = a.zoom; }
  for (const t of trolleys) t.userData.spot = null;
  const wasPlaying = S.playing; S.playing = false; apply(0); S.playing = wasPlaying; refreshUI();
  sound.preload(TL[S.step].clips.map(c => c.id));
}
function goChapter(c) { const i = STEPS.findIndex(s => s.chapter === c); if (i >= 0) { S.auto = false; go(i); } }
function togglePlay() {
  sound.unlock();
  if (!S.ready) return;
  if (S.t >= TL[S.step].total) { go(S.step + (S.auto ? 1 : 0)); return; }
  S.playing = !S.playing;
  if (S.playing) sound.resumeVoices(S.speed); else sound.pauseVoices();
  refreshUI();
}
function wholeBuild() { sound.unlock(); if (!S.ready) return; S.auto = true; setMode('watch'); go(0); refreshUI(); }
function setMode(m) { S.mode = m; S.waitingDo = null; S.grab = null; refreshUI(); }
function setClose(on) { S.close = on; refreshUI(); }
function cycleSpeed() { S.speed = S.speed === 1 ? 1.5 : S.speed === 1.5 ? 0.75 : 1; sound.setRate(S.speed); refreshUI(); }
function setVoice(on) { S.voice = on; if (!on) sound.stopVoices(); refreshUI(); }

function refreshUI() {
  if (!S.ready) return;
  const st = STEPS[S.step];
  bPlay.set(S.playing ? '❚❚ Pause' : '▶ Play', S.playing);
  bMode.set(S.mode === 'watch' ? 'Mode: Watch' : 'Mode: Do it yourself', S.mode === 'do');
  bClose.set(S.close ? 'Close-up: on' : 'Close-up: off', S.close);
  bSpeed.set(`Speed ${S.speed}×`);
  bVoice.set(S.voice ? 'Voice: on' : 'Voice: off', S.voice);
  bAll.set(S.auto ? 'Whole build: playing' : 'Watch whole build', S.auto);
  bKitH.set(undefined, S.kit === 'humanoid'); bKitA.set(undefined, S.kit === 'arm');
  chapterButtons.forEach((b, i) => b.set(undefined, KIT.chapters[i] === st.chapter));
  drawPanel(); drawMonitor();
  const $ = id => document.getElementById(id);
  $('h-brand').textContent = `DAEDALUS · ${KIT.brand} · VR BUILD`;
  for (const id of ['h-guide', 'w-guide']) $(id).href = 'https://rj2910.github.io/Daedalus/build' + (S.kit === 'arm' ? '?kit=arm' : '');
  $('h-draft').style.display = KIT.draft ? 'block' : 'none';
  $('h-chapter').textContent = `${st.chapter} · Step ${st.n} of ${STEPS.length}${st.times === 2 ? ' · left and right' : ''}`;
  $('h-title').textContent = st.title;
  $('h-text').textContent = st.text;
  $('h-screws').innerHTML = st.screws.map(s => `${s.count} × ${s.size.replace(' x ', '×')} ${s.head} · ${s.key} mm key · ${s.torque} N·m`).join('<br>') + (st.note ? (st.screws.length ? '<br>' : '') + '• ' + st.note : '');
  $('h-check').textContent = '✓ Check: ' + st.check;
  $('d-play').textContent = S.playing ? '❚❚ Pause' : '▶ Play';
  $('d-mode').textContent = S.mode === 'watch' ? 'Mode: Watch' : 'Mode: Do it yourself';
  $('d-close').textContent = S.close ? 'Close-up: on' : 'Close-up: off';
  $('d-speed').textContent = `Speed ${S.speed}×`;
  $('d-voice').textContent = S.voice ? 'Voice: on' : 'Voice: off';
  $('d-all').textContent = S.auto ? 'Whole build: playing' : 'Watch whole build';
  $('d-kit-h').classList.toggle('on', S.kit === 'humanoid'); $('d-kit-a').classList.toggle('on', S.kit === 'arm');
  const sel = $('d-step');
  if (sel.dataset.kit !== S.kit) { sel.innerHTML = ''; STEPS.forEach((s, i) => sel.add(new Option(`${s.n}. ${s.title}`, i))); sel.dataset.kit = S.kit; }
  sel.value = S.step;
}
function drawPanel() {
  const st = STEPS[S.step];
  const done = S.step + Math.min(1, S.t / TL[S.step].total);
  panel.draw({
    brand: `DAEDALUS · ${KIT.brand} · VR BUILD`, draft: KIT.draft,
    mode: S.mode === 'watch' ? 'WATCH' : 'DO IT YOURSELF', chapter: st.chapter, n: st.n, total: STEPS.length, times: st.times,
    title: st.title, text: st.text, screws: st.screws, note: st.note, check: st.check,
    status: statusText, yourTurn, stepFrac: Math.min(1, S.t / TL[S.step].total), buildFrac: done / STEPS.length, screwsDone, screwsTotal,
  });
  document.getElementById('h-status').textContent = statusText;
  document.getElementById('h-bar').style.width = (Math.min(1, S.t / TL[S.step].total) * 100) + '%';
  document.getElementById('h-build').style.width = (done / STEPS.length * 100) + '%';
}
function drawMonitor() {
  const st = STEPS[S.step], { ctx, canvas } = monitor, W = canvas.width;
  ctx.fillStyle = '#0b1218'; ctx.fillRect(0, 0, W, canvas.height);
  ctx.fillStyle = '#7fe3e6'; ctx.font = '600 24px Helvetica, Arial'; ctx.fillText(`STEP ${st.n} / ${STEPS.length} · ${st.chapter.toUpperCase()}`, 26, 44);
  ctx.fillStyle = '#fff'; ctx.font = '700 38px Helvetica, Arial';
  let y = 96; for (const l of wrap(ctx, st.title, W - 52).slice(0, 2)) { ctx.fillText(l, 26, y); y += 44; }
  ctx.fillStyle = '#ffb35c'; ctx.font = '500 22px Helvetica, Arial';
  for (const s of st.screws.slice(0, 3)) { ctx.fillText(`${s.count} × ${s.size.replace(' x ', '×')} · ${s.key} mm · ${s.torque} N·m`, 26, y + 6); y += 30; }
  if (!st.screws.length && st.note) for (const l of wrap(ctx, st.note, W - 52).slice(0, 2)) { ctx.fillText(l, 26, y + 6); y += 30; }
  monitor.tex.needsUpdate = true;
}

const $ = id => document.getElementById(id);
$('d-prev').onclick = () => go(S.step - 1);
$('d-next').onclick = () => go(S.step + 1);
$('d-play').onclick = () => togglePlay();
$('d-replay').onclick = () => go(S.step);
$('d-all').onclick = () => wholeBuild();
$('d-mode').onclick = () => setMode(S.mode === 'watch' ? 'do' : 'watch');
$('d-close').onclick = () => setClose(!S.close);
$('d-speed').onclick = () => cycleSpeed();
$('d-voice').onclick = () => setVoice(!S.voice);
$('d-kit-h').onclick = () => loadKit('humanoid');
$('d-kit-a').onclick = () => loadKit('arm');
$('d-step').onchange = e => { S.auto = false; go(+e.target.value); };
window.addEventListener('keydown', e => {
  sound.unlock();
  if (e.key === 'ArrowRight') go(S.step + 1); else if (e.key === 'ArrowLeft') go(S.step - 1);
  else if (e.key === ' ') { togglePlay(); e.preventDefault(); } else if (e.key === 'c') setClose(!S.close);
});
window.addEventListener('pointerdown', () => sound.unlock());

// ---------------------------------------------------------------- rig placement (normal / close-up), turning
function updateRig(dt) {
  S.c += ((S.close ? 1 : 0) - S.c) * Math.min(1, dt * 3);
  const k = THREE.MathUtils.lerp(1, S.zoom, S.c);
  rig.rotation.set(0, -Math.PI / 2 + S.yaw, 0);
  rig.scale.setScalar(k);
  const fw = S.focus.clone().multiplyScalar(k).applyEuler(rig.rotation);
  rig.position.lerpVectors(new THREE.Vector3(0, 0, ROBOT_Z), new THREE.Vector3(0, 1.2, -0.72).sub(fw), S.c);
  const hide = S.c > 0.5;
  props.stand.visible = !hide && S.kit !== 'arm';
  for (const a of avatars) a.root.visible = !hide;
  for (const t of trolleys) t.visible = !hide;
}

// ---------------------------------------------------------------- XR controllers, hands, haptics
const ctrls = [];
const cmf = new XRControllerModelFactory(), hmf = new XRHandModelFactory();
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x7fe3e6, transparent: true, opacity: 0.7 }));
  line.scale.z = 3; c.add(line);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: 0x7fe3e6 })); dot.visible = false; scene.add(dot);
  c.userData = { line, dot, hover: null, source: null, prevButtons: [] };
  c.addEventListener('connected', e => { c.userData.source = e.data; });
  c.addEventListener('disconnected', () => { c.userData.source = null; });
  c.addEventListener('selectstart', () => onSelectStart(c));
  c.addEventListener('selectend', () => onSelectEnd(c));
  c.addEventListener('squeezestart', () => onSelectStart(c, true));
  c.addEventListener('squeezeend', () => onSelectEnd(c));
  scene.add(c);
  const grip = renderer.xr.getControllerGrip(i); grip.add(cmf.createControllerModel(grip)); scene.add(grip);
  const hand = renderer.xr.getHand(i); hand.add(hmf.createHandModel(hand, 'mesh')); scene.add(hand);
  ctrls.push(c);
}
function pulse(c, strength, ms) {
  const gp = c.userData.source && c.userData.source.gamepad;
  if (!gp) return;
  const h = gp.hapticActuators && gp.hapticActuators[0];
  if (h && h.pulse) h.pulse(strength, ms);
  else if (gp.vibrationActuator && gp.vibrationActuator.playEffect) gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
}
function pulseAll(strength, ms) { for (const c of ctrls) pulse(c, strength, ms); }
const ray = new THREE.Raycaster();
function aim(c) {
  const m = new THREE.Matrix4().extractRotation(c.matrixWorld);
  ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
  ray.ray.direction.set(0, 0, -1).applyMatrix4(m);
}
const cadOfWorld = v => modelRoot.worldToLocal(v.clone());
function onSelectStart(c, squeeze) {
  sound.unlock();
  if (!squeeze && c.userData.hover) { c.userData.hover.onClick(); pulse(c, 0.25, 20); sound.click(); return; }
  if (!S.ready) return;
  const wd = S.waitingDo;
  if (wd && !S.grab) {
    const names = wd.act.info[wd.side].names;
    aim(c);
    const hit = ray.intersectObjects(names.flatMap(n => parts.get(n).meshes), false)[0];
    if (!hit) return;
    S.grab = { c, names, base: new Map(names.map(n => [n, parts.get(n).off.clone()])), delta: new THREE.Vector3(),
      local: hit.point.clone().applyMatrix4(new THREE.Matrix4().copy(c.matrixWorld).invert()), anchor0: cadOfWorld(hit.point) };
    pulse(c, 0.6, 40); sound.lift(hit.point);
  }
}
function onSelectEnd(c) { if (S.grab && S.grab.c === c) S.grab = null; }
function updateGrab() {
  const g = S.grab; if (!g) return;
  const wp = g.local.clone().applyMatrix4(g.c.matrixWorld);
  g.delta.copy(cadOfWorld(wp)).sub(g.anchor0);
  const wd = S.waitingDo, act = wd.act, m = STEPS[S.step].moves[act.mi];
  const p = parts.get(g.names[0]);
  const start = leave(m.path, 1, p.right, new THREE.Vector3()).add(groupT(act.info[wd.side].to));
  const now = g.base.get(g.names[0]).clone().add(g.delta);
  const dMm = now.distanceTo(start), d0 = Math.max(1, g.base.get(g.names[0]).distanceTo(start));
  const close = 1 - Math.min(1, dMm / d0);
  if (Math.random() < 0.5) pulse(g.c, 0.05 + 0.35 * close * close, 18);
  if (dMm < 60) {
    S.userDone = { act, side: wd.side };
    S.t = act.t0 + act.walk + act.pick + act.carry;
    S.grab = null; S.waitingDo = null; S.playing = true;
    pulse(g.c, 1.0, 110); sound.resumeVoices(S.speed);
  }
}
const _ndc = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', e => {
  if (!S.waitingDo) return;
  _ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(_ndc, camera);
  const names = S.waitingDo.act.info[S.waitingDo.side].names;
  if (ray.intersectObjects(names.flatMap(n => parts.get(n).meshes), false)[0]) { S.waitingDo = null; S.playing = true; sound.resumeVoices(S.speed); }
});
const TURN_RATE = 1.6;   // right stick fully over turns the robot 1.6 rad per second of app time
function pollGamepads(dt) {
  for (const c of ctrls) {
    const src = c.userData.source; if (!src || !src.gamepad) continue;
    const gp = src.gamepad, prev = c.userData.prevButtons;
    const pressed = i => gp.buttons[i] && gp.buttons[i].pressed && !prev[i];
    if (pressed(4)) { if (src.handedness === 'right') go(S.step + 1); else togglePlay(); }
    if (pressed(5)) { if (src.handedness === 'right') go(S.step - 1); else setClose(!S.close); }
    if (pressed(3)) setMode(S.mode === 'watch' ? 'do' : 'watch');
    const ax = gp.axes[2] || 0;
    if (Math.abs(ax) > 0.25) S.yaw -= ax * dt * TURN_RATE;
    c.userData.prevButtons = gp.buttons.map(b => b.pressed);
  }
}
function updatePointers() {
  if (!renderer.xr.isPresenting) return;
  const targets = buttons.filter(b => b.mesh.visible).map(b => b.mesh), hovered = new Set();
  for (const c of ctrls) {
    c.userData.line.visible = !!c.userData.source;
    aim(c);
    const hit = ray.intersectObjects(targets, false)[0];
    const b = hit ? hit.object.userData.button : null;
    if (b && b !== c.userData.hover) pulse(c, 0.12, 12);
    c.userData.hover = b; if (b) hovered.add(b);
    c.userData.line.scale.z = hit ? hit.distance : 3;
    c.userData.dot.visible = !!hit; if (hit) c.userData.dot.position.copy(hit.point);
  }
  for (const b of buttons) b.setHover(hovered.has(b));
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let panelTimer = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  frameDt = dt;
  if (S.ready) {
    pollGamepads(dt);
    const prevT = S.t;
    if (S.playing && !S.waitingDo && !S.grab) {
      S.t += dt * S.speed;
      if (S.voice) for (const c of TL[S.step].clips) if (prevT < c.t && S.t >= c.t) sound.say(c.id, c.who, S.speed);
      if (S.mode === 'do') {
        for (const a of TL[S.step].acts) {
          if (a.kind !== 'move') continue;
          const m = STEPS[S.step].moves[a.mi]; if (!m.path && !m.joined) continue;
          const th = a.t0 + a.walk + a.pick * 0.5, side = a.info[0] && !a.info[0].idle ? 0 : 1;
          if (prevT < th && S.t >= th) { S.t = th; S.waitingDo = { act: a, side }; pulseAll(0.3, 30); break; }
        }
      }
      if (S.t >= TL[S.step].total) {
        S.t = TL[S.step].total;
        if (S.auto && S.step < STEPS.length - 1) { if (!sound.anySpeaking()) go(S.step + 1); }
        else if (!sound.anySpeaking()) { S.playing = false; S.auto = false; refreshUI(); }
      }
    }
    updateGrab();
    updateRig(dt);
    rig.updateMatrixWorld(true);
    apply(prevT);
    for (const ev of events.splice(0)) {
      const where = ev.names ? rigToWorld(partsCenterRig(ev.names.slice(0, 1), parts.get(ev.names[0]).off), new THREE.Vector3()) : null;
      if (ev.kind === 'seat') { pulseAll(ev.heavy ? 0.9 : 0.55, ev.heavy ? 120 : 60); sound.seat(where, ev.heavy); }
      else if (ev.kind === 'lift') sound.lift(where);
      else if (ev.kind === 'screw') { pulseAll(0.18, 12); sound.screw(rigToWorld(cadPointToRig(ev.sc.at.clone().add(parts.get(ev.sc.under).off)))); }
    }
    for (let w = 0; w < avatars.length; w++) {
      const av = avatars[w];
      av.speaking = sound.isSpeaking(w); av.level = sound.level(w);
      av.update(dt * (S.playing ? S.speed : 1), { mode: av._mode, walkSpeed: av._speed, look: av._look });
      if (av._mode === 'walk' && S.playing) { av._step = (av._step || 0) + dt * S.speed * 1.9; if (av._step > 1) { av._step = 0; sound.footstep(av.root.getWorldPosition(new THREE.Vector3())); } }
    }
    updatePointers();
    panelTimer += dt; if (panelTimer > 0.1) { panelTimer = 0; drawPanel(); }
  }
  if (!renderer.xr.isPresenting) orbit.update();
  renderer.render(scene, camera);
});
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const vrb = VRButton.createButton(renderer, { optionalFeatures: ['hand-tracking', 'local-floor', 'bounded-floor'] });
vrb.id = 'vr-button';
document.body.appendChild(vrb);
renderer.xr.addEventListener('sessionstart', () => { sound.unlock(); document.getElementById('hud').style.opacity = 0; });
renderer.xr.addEventListener('sessionend', () => { document.getElementById('hud').style.opacity = 1; });

window.__app = { S, go, apply: p => apply(p), trackAt, posAt, route, obstacles: () => OBS, BENCH, CART, STEPS: () => STEPS, TL: () => TL, parts: () => parts, camera, orbit, setClose, setMode, groupInfo: () => groupInfo, avatars: () => avatars, sound, loadKit, renderer, buttons, panel, ctrls, TURN_RATE, frameDt: () => frameDt };
