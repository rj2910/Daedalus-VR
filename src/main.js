// Daedalus VR build: the streamlined humanoid's 44 assembly steps, in WebXR for Meta Quest (and any desktop browser).
// Parts, their order and the directions they go in come from the Daedalus CAD (tools/assembly/steps.py and guide.py).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Worker } from './worker.js';
import { Button, InfoPanel, Label } from './ui.js';

const HANG = 0.45;            // the robot hangs on its stand with its feet this high (m)
const ROBOT_Z = -1.25;        // distance in front of the viewer (m)
const SCREW_COLOR = new THREE.Color(0xff8a1f), SCREW_DARK = new THREE.Color(0x24272b);
const TEAL = new THREE.Color(0x0aa0a4);

// ---------------------------------------------------------------- renderer, scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(0.5);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a222b);
scene.fog = new THREE.Fog(0x1a222b, 8, 22);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.02, 60);
camera.position.set(0.35, 1.55, 0.75);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 1.0, ROBOT_Z);
orbit.enableDamping = true;
orbit.update();

scene.add(new THREE.HemisphereLight(0xdfe9f3, 0x30302a, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(1.5, 3.5, 1.2);
scene.add(sun);

// workshop: floor, rug under the stand, workbench
{
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#3a414a'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 3;
  for (let i = 0; i <= 512; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12); t.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const mat = new THREE.Mesh(new THREE.CircleGeometry(1.15, 64), new THREE.MeshStandardMaterial({ color: 0x23303b, roughness: 0.95 }));
  mat.rotation.x = -Math.PI / 2; mat.position.set(0, 0.002, ROBOT_Z); scene.add(mat);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.13, 1.16, 96), new THREE.MeshBasicMaterial({ color: 0xffc233 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.004, ROBOT_Z); scene.add(ring);
  // workbench with a parts tray, to the viewer's right
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.8 }), steel = new THREE.MeshStandardMaterial({ color: 0x6d7782, metalness: 0.6, roughness: 0.4 });
  const bench = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.6), wood); top.position.y = 0.9; bench.add(top);
  for (const [x, z] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.05), steel); l.position.set(x, 0.45, z); bench.add(l); }
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.6 })); tray.position.set(0.2, 0.95, 0); bench.add(tray);
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.09), new THREE.MeshStandardMaterial({ color: [0xff8a1f, 0x24272b, 0x9aa4ae][i % 3], roughness: 0.5 })); b.position.set(-0.4 + (i % 3) * 0.09, 0.945, -0.08 + Math.floor(i / 3) * 0.12); bench.add(b); }
  bench.position.set(1.55, 0, ROBOT_Z + 0.35); bench.rotation.y = -1.2; scene.add(bench);
}

// everything that scales in close-up lives in the rig
const rig = new THREE.Group(); scene.add(rig);
const holder = new THREE.Group(); rig.add(holder);
const workSpace = new THREE.Group(); rig.add(workSpace);
const stand = new THREE.Group(); rig.add(stand);

// ---------------------------------------------------------------- UI (VR)
const uiRoot = new THREE.Group(); scene.add(uiRoot);
uiRoot.position.set(-1.0, 0, -0.72); uiRoot.rotation.y = 0.62;
const panel = new InfoPanel(0.92, 0.80); panel.mesh.position.set(0, 1.55, 0); uiRoot.add(panel.mesh);
const buttons = [];
function addButton(label, x, y, w, onClick, opts) { const b = new Button(label, w, 0.075, onClick, opts); b.mesh.position.set(x, y, 0.002); uiRoot.add(b.mesh); buttons.push(b); return b; }
const bPrev = addButton('◀ Prev', -0.345, 1.095, 0.2, () => go(S.step - 1));
const bPlay = addButton('▶ Play', -0.115, 1.095, 0.24, () => togglePlay(), { accent: true });
const bNext = addButton('Next ▶', 0.12, 1.095, 0.2, () => go(S.step + 1));
const bReplay = addButton('↺ Step', 0.345, 1.095, 0.2, () => go(S.step));
const bAll = addButton('Watch whole build', -0.255, 1.01, 0.4, () => wholeBuild());
const bMode = addButton('Mode: Watch', 0.22, 1.01, 0.44, () => setMode(S.mode === 'watch' ? 'do' : 'watch'));
const bClose = addButton('Close-up: off', -0.255, 0.925, 0.4, () => setClose(!S.close));
const bSpeed = addButton('Speed 1×', 0.22, 0.925, 0.44, () => cycleSpeed());
const chapterButtons = [];
const CHAPTERS = ['Legs', 'Pelvis and hips', 'Waist', 'Torso', 'Arms', 'Forearms and hands', 'Head and closing'];
const SHORT = ['Legs', 'Hips', 'Waist', 'Torso', 'Arms', 'Hands', 'Head'];
CHAPTERS.forEach((c, i) => chapterButtons.push(addButton(SHORT[i], -0.395 + i * 0.1317, 2.0, 0.125, () => goChapter(c))));
for (const b of chapterButtons) { b.mesh.scale.set(1, 0.8, 1); }

const floatLabel = new Label(0.7, 0.07); rig.add(floatLabel.mesh);

// ---------------------------------------------------------------- state
const S = { step: 0, t: 0, playing: false, auto: false, speed: 1, mode: 'watch', close: false, c: 0, yaw: 0, ready: false, waitingDo: false, grab: null };
let STEPS = [], TL = [], parts = new Map(), screws = [], modelRoot = null, workers = [], tools = [], totalScrewsBefore = [];
const hlCache = new Map();

// ---------------------------------------------------------------- load
const loader = new GLTFLoader();
const status = document.getElementById('loading');
Promise.all([
  fetch('assets/steps.json').then(r => r.json()),
  new Promise((res, rej) => loader.load('assets/humanoid_streamlined.glb', res, e => { if (e.total) status.textContent = `Loading the robot… ${Math.round(e.loaded / e.total * 100)}%`; }, rej)),
]).then(([steps, gltf]) => { setup(steps, gltf); }).catch(e => { status.textContent = 'Could not load: ' + e.message; console.error(e); });

function setup(steps, gltf) {
  STEPS = steps;
  modelRoot = gltf.scene.children[0];       // CAD frame: millimetres, Z up
  holder.add(gltf.scene);
  rig.updateMatrixWorld(true);

  // parts
  modelRoot.children.forEach(o => {
    const p = { name: o.name, obj: o, base: o.position.clone(), off: new THREE.Vector3(), center: new THREE.Vector3(), meshes: [], firstStep: 99, firstMove: 0, right: o.name.endsWith('_right'), left: o.name.endsWith('_left') };
    o.traverse(m => { if (m.isMesh) { p.meshes.push(m); m.userData.part = p; m.userData.orig = m.material; } });
    parts.set(o.name, p);
  });
  // centre the robot over the rig's origin with its feet at HANG
  const box = new THREE.Box3().setFromObject(holder);
  holder.position.set(-(box.min.x + box.max.x) / 2, HANG - box.min.y, -(box.min.z + box.max.z) / 2);
  rig.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(modelRoot.matrixWorld).invert();
  for (const p of parts.values()) {
    const b = new THREE.Box3().setFromObject(p.obj);
    if (!b.isEmpty()) b.getCenter(p.center).applyMatrix4(inv);   // centre in the CAD frame (mm), without its offset
    else p.center.copy(p.base);
  }
  // which step each part first appears in, and each step's focus (rig frame)
  STEPS.forEach((st, si) => {
    st.moves.forEach((m, mi) => {
      m.parts = m.parts.filter(n => parts.has(n));
      if (!m.joined) for (const n of m.parts) { const p = parts.get(n); if (p.firstStep === 99) { p.firstStep = si; p.firstMove = mi; } }
    });
    const b = new THREE.Box3();
    for (const m of st.moves) for (const n of m.parts) if (!m.joined || st.moves.length === 1) b.expandByObject(parts.get(n).obj);
    if (b.isEmpty()) for (const m of st.moves) for (const n of m.parts) b.expandByObject(parts.get(n).obj);
    st.box = b.clone().applyMatrix4(new THREE.Matrix4().copy(rig.matrixWorld).invert());
    st.focus = st.box.getCenter(new THREE.Vector3());
    const size = st.box.getSize(new THREE.Vector3());
    st.zoom = THREE.MathUtils.clamp(0.42 / Math.max(size.x, size.y, size.z, 0.05), 1.6, 4.5);
    // left (robot's left = rig -z) and right foci for the two workers
    const fl = new THREE.Box3(), fr = new THREE.Box3();
    for (const m of st.moves) for (const n of m.parts) (parts.get(n).right ? fr : fl).expandByObject(parts.get(n).obj);
    const toRig = new THREE.Matrix4().copy(rig.matrixWorld).invert();
    st.focusL = fl.isEmpty() ? null : fl.applyMatrix4(toRig).getCenter(new THREE.Vector3());
    st.focusR = fr.isEmpty() ? null : fr.applyMatrix4(toRig).getCenter(new THREE.Vector3());
    // close-up looks at one side when the step works on both
    const cb = !fl.isEmpty() && !fr.isEmpty() ? fl : st.box;
    st.closeFocus = cb.getCenter(new THREE.Vector3());
    const cs = cb.getSize(new THREE.Vector3());
    st.zoom = THREE.MathUtils.clamp(0.4 / Math.max(cs.x, cs.y, cs.z, 0.05), 1.6, 3.5);
  });

  buildScrews();
  buildStand(box);
  buildWorkers();
  STEPS.forEach((st, si) => { TL[si] = timeline(st); });
  let acc = 0; STEPS.forEach((st, si) => { totalScrewsBefore[si] = acc; acc += st.scr.length; });

  status.style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  S.ready = true;
  placeRig(true);
  go(0, false);
  for (const w of workers) w.snap();
}

// ---------------------------------------------------------------- screws (instanced, in the CAD frame)
function screwGeometry(size, len, csk) {
  const head = csk ? new THREE.CylinderGeometry(size, size / 2, size * 0.6, 16) : new THREE.CylinderGeometry(size * 0.85, size * 0.85, size, 16);
  head.translate(0, csk ? -size * 0.3 + size * 0.6 : size / 2, 0);   // head above the contact point
  if (csk) head.translate(0, -size * 0.6, 0);
  const shaft = new THREE.CylinderGeometry(size / 2, size / 2, len, 10); shaft.translate(0, -len / 2, 0);
  const g = mergeGeoms([head, shaft]);
  return g;
}
function mergeGeoms(list) {
  // small local merge (non-indexed) to avoid pulling in BufferGeometryUtils
  const pos = [], nor = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
function buildScrews() {
  const groups = new Map();
  STEPS.forEach((st, si) => st.scr.forEach((s, k) => {
    const [ax, ay, az, dx, dy, dz, size, len, csk, under, mi] = s;
    const key = `${size}-${len}-${csk}`;
    if (!groups.has(key)) groups.set(key, { size, len, csk, list: [] });
    const sc = { at: new THREE.Vector3(ax, ay, az), dir: new THREE.Vector3(dx, dy, dz).normalize(), size, len, under, step: si, k, n: st.scr.length, right: ay < -1 };
    sc.q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), sc.dir);
    groups.get(key).list.push(sc); screws.push(sc);
  }));
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.7, roughness: 0.35 });
  for (const g of groups.values()) {
    const im = new THREE.InstancedMesh(screwGeometry(g.size, g.len, g.csk), mat, g.list.length);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    g.list.forEach((sc, i) => { sc.im = im; sc.i = i; im.setColorAt(i, SCREW_DARK); });
    modelRoot.add(im);
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), ZERO = new THREE.Vector3(0, 0, 0);
function setScrew(sc, k, spin, color) {
  // k: 0 = waiting above its hole, 1 = seated; null hides it
  if (k === null) { _m.makeScale(0, 0, 0); sc.im.setMatrixAt(sc.i, _m); return; }
  const p = parts.get(sc.under);
  _v.copy(sc.at).addScaledVector(sc.dir, -(1 - k) * (sc.len + 14));
  if (p) _v.add(p.off);
  _q.setFromAxisAngle(_s.set(0, 1, 0), spin).premultiply(sc.q);
  _m.compose(_v, _q, _s.set(1, 1, 1));
  sc.im.setMatrixAt(sc.i, _m);
  sc.im.setColorAt(sc.i, color);
}

// ---------------------------------------------------------------- stand, workers, tools
function buildStand(box) {
  const steel = new THREE.MeshStandardMaterial({ color: 0xffc233, metalness: 0.3, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x30363d, metalness: 0.5, roughness: 0.5 });
  const H = HANG + 1.32 + 0.45, X = -0.42, Z = 0.95;
  for (const z of [-Z, Z]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, H, 0.07), steel); post.position.set(X, H / 2, z); stand.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.1), steel); foot.position.set(X + 0.1, 0.025, z); stand.add(foot);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2 * Z + 0.07), steel); beam.position.set(X, H, 0); stand.add(beam);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.06), steel); arm.position.set(X + 0.21, H - 0.02, 0); stand.add(arm);
  const hoist = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.12), dark); hoist.position.set(-0.02, H - 0.12, 0); stand.add(hoist);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 6), dark); line.position.set(-0.02, H - 0.34, 0); stand.add(line);
}

function makeTool() {
  // an L-shaped hexagon key: the short leg goes into the screw (along -Y), the long leg is held
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: 0.8, roughness: 0.3 });
  const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.035, 6), m); shortLeg.position.y = 0.0175; g.add(shortLeg);
  const longLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 6), m); longLeg.rotation.z = Math.PI / 2; longLeg.position.set(0.06, 0.035, 0); g.add(longLeg);
  const grip = new THREE.Object3D(); grip.position.set(0.11, 0.035, 0); g.add(grip);
  g.userData.grip = grip; g.visible = false;
  return g;
}

function buildWorkers() {
  workers = [new Worker({ vest: 0xff7a1a, hat: 0xffd21f, skin: 0xc68a62, side: 1 }), new Worker({ vest: 0x9be15d, hat: 0xffffff, skin: 0x8d5a3b, side: -1 })];
  for (const w of workers) workSpace.add(w.root);
  tools = [makeTool(), makeTool()];
  for (const t of tools) workSpace.add(t);
}

// ---------------------------------------------------------------- timeline of a step
function timeline(st) {
  const acts = []; let t = 0.6;
  st.moves.forEach((m, mi) => {
    const d = m.joined ? 3.0 : m.path ? 2.2 : 1.5;
    acts.push({ kind: 'move', mi, t0: t, d, hold: m.joined ? 0.42 : 0.3 }); t += d;
  });
  if (st.scr.length) { const d = Math.min(7, 2.0 + st.scr.length * 0.07); acts.push({ kind: 'screw', t0: t, d }); t += d; }
  acts.push({ kind: 'check', t0: t, d: 1.8 }); t += 1.8;
  return { acts, total: t };
}
const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const clamp01 = x => Math.min(1, Math.max(0, x));

// offset after s (0..1) of the way out along a path of mm vectors (mirrored for the right side)
function leave(path, s, mirror, out) {
  out.set(0, 0, 0);
  if (!path) path = [[0, 0, 140]];
  let total = 0; for (const v of path) total += Math.hypot(v[0], v[1], v[2]);
  let go = s * total;
  for (const v of path) {
    const l = Math.hypot(v[0], v[1], v[2]); const k = go > 0 ? Math.min(1, go / l) : 0;
    out.x += v[0] * k; out.y += v[1] * k * (mirror ? -1 : 1); out.z += v[2] * k; go -= l * k;
  }
  return out;
}

// s for a move at progress u: how far out along the path its parts are
function moveS(act, m, u) {
  if (m.joined) {
    if (u < act.hold * 0.45) return 0;
    if (u < act.hold) return ease((u - act.hold * 0.45) / (act.hold * 0.55));
    return 1 - ease(clamp01((u - act.hold) / (0.9 - act.hold)));
  }
  if (u < act.hold) return 1;
  return 1 - ease(clamp01((u - act.hold) / (0.9 - act.hold)));
}

function highlight(p, on) {
  for (const m of p.meshes) {
    if (!on) { m.material = m.userData.orig; continue; }
    let h = hlCache.get(m.userData.orig);
    if (!h) { h = m.userData.orig.clone(); h.emissive = TEAL.clone(); h.emissiveIntensity = 0.35; hlCache.set(m.userData.orig, h); }
    m.material = h;
  }
}

// ---------------------------------------------------------------- applying a moment of the build
let screwsDone = 0, statusText = '', yourTurn = false;
const events = [];
function apply(prevT) {
  const si = S.step, st = STEPS[si], { acts } = TL[si], t = S.t;
  for (const p of parts.values()) {
    p.off.set(0, 0, 0);
    let vis = p.firstStep < si;
    if (p.firstStep === si) { const a = acts.find(a => a.kind === 'move' && a.mi === p.firstMove); vis = t >= a.t0; }
    p.obj.visible = vis;
    if (p.cur !== (p.firstStep === si)) { p.cur = p.firstStep === si; highlight(p, p.cur); }
  }
  statusText = ''; yourTurn = false;
  let active = null;
  for (const a of acts) {
    if (a.kind !== 'move') continue;
    const m = st.moves[a.mi];
    if (t < a.t0) {
      if (m.joined) for (const n of m.parts) leave(m.path, 0, parts.get(n).right, parts.get(n).off);
      continue;
    }
    const u = clamp01((t - a.t0) / a.d);
    const s = moveS(a, m, u);
    for (const n of m.parts) { const p = parts.get(n); leave(m.path, s, p.right, _v); p.off.copy(_v); }
    if (u < 1) active = { a, m, u, s };
    // seat event
    const tSeat = a.t0 + 0.9 * a.d;
    if (prevT < tSeat && t >= tSeat) events.push({ kind: 'seat', heavy: m.joined || m.parts.length > 3 });
  }
  // grabbed part in do-it mode follows the hand
  if (S.grab) for (const n of S.grab.m.parts) { const p = parts.get(n); p.off.copy(S.grab.off); if (p.right) p.off.y = -p.off.y; if (p.right !== S.grab.right) { /* keep each side mirrored */ } }
  for (const p of parts.values()) p.obj.position.copy(p.base).add(p.off);

  // screws
  const sa = acts.find(a => a.kind === 'screw');
  screwsDone = totalScrewsBefore[si];
  let cur = [null, null];
  for (const sc of screws) {
    if (sc.step < si) { setScrew(sc, 1, 0, SCREW_DARK); continue; }
    if (sc.step > si || !sa) { setScrew(sc, null); continue; }
    const start = sa.t0 + (sa.d - 0.9) * (sc.k / Math.max(1, sc.n)), k = clamp01((t - start) / 0.8);
    if (t < start) { setScrew(sc, null); continue; }
    setScrew(sc, ease(k), k * Math.PI * 6, SCREW_COLOR);
    if (k >= 1) screwsDone++;
    else cur[sc.right ? 1 : 0] = { sc, k };
    if (prevT < start + 0.8 && t >= start + 0.8) events.push({ kind: 'screw' });
  }
  for (const sc of screws) { sc.im.instanceMatrix.needsUpdate = true; if (sc.im.instanceColor) sc.im.instanceColor.needsUpdate = true; }

  // what the workers do
  driveWorkers(st, active, cur, sa && t >= sa.t0 && t < sa.t0 + sa.d);

  // status line
  const ca = acts.find(a => t >= a.t0 && t < a.t0 + a.d);
  if (S.waitingDo) { statusText = 'Your turn: grab the glowing part and push it in along the line'; yourTurn = true; }
  else if (!ca) statusText = t >= TL[si].total ? '✓ Step done' : 'Getting ready…';
  else if (ca.kind === 'move') statusText = (st.moves[ca.mi].joined ? 'Joining the ' : 'Fitting the ') + nice(st.moves[ca.mi]);
  else if (ca.kind === 'screw') statusText = `Driving the screws: ${screwsDone - totalScrewsBefore[si]} of ${st.scr.length}`;
  else statusText = '✓ Check: ' + st.check;
  floatLabel.draw(active && !S.waitingDo ? nice(active.m) : S.waitingDo ? 'Grab me' : '', '#ffffff');
  if (active) {
    const c = groupCenter(active.m.parts.filter(n => !parts.get(n).right), _v);
    floatLabel.mesh.position.copy(rig.worldToLocal(c)).add(_s.set(0, 0.12, 0));
    floatLabel.mesh.visible = true;
  } else floatLabel.mesh.visible = false;
}

function nice(m) {
  const names = [...new Set(m.parts.map(n => n.replace(/_(left|right)$/, '')))];
  let t = m.joined ? m.unit === 'pelvis' ? 'sub-assembly to the body' : 'sub-assembly' : names.slice(0, 2).join(', ');
  if (!m.joined && names.length > 2) t = names[0] + ` and ${names.length - 1} more`;
  return t.replace(/actuator_/g, 'motor: ').replace(/_/g, ' ');
}

function groupCenter(names, out) {
  out.set(0, 0, 0); let n = 0;
  for (const nm of names) { const p = parts.get(nm); if (!p) continue; out.add(_s.copy(p.center).add(p.off)); n++; }
  if (n) out.multiplyScalar(1 / n);
  return modelRoot.localToWorld(out);
}

// ---------------------------------------------------------------- workers
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _w = new THREE.Vector3();
function driveWorkers(st, active, cur, screwing) {
  const [A, B] = workers;
  const f = st.focus, fl = st.focusL || f, fr = st.focusR;
  // stand beside the robot, a little behind the front, on each side (robot's left is rig -z)
  const zL = Math.min(fl.z - 0.56, -0.5), zR = Math.max((fr || f).z + 0.56, 0.5);
  A.setGoal(THREE.MathUtils.clamp(fl.x - 0.3, -0.5, -0.1), zL, fl.x, fl.z, fl.y);
  if (fr) B.setGoal(THREE.MathUtils.clamp(fr.x - 0.3, -0.5, -0.1), zR, fr.x, fr.z, fr.y);
  else B.setGoal(-0.45, 0.7, 0.2, 0.0, 1.0);
  for (const w of workers) { w.setHand('L', null); w.setHand('R', null); }
  tools[0].visible = tools[1].visible = false;
  if (active && !S.waitingDo && !S.grab) {
    const { a, m, u } = active;
    const reach = m.joined ? a.hold * 0.45 : a.hold;
    const hold = u > reach * 0.55 && u < 0.93;
    const sides = [m.parts.filter(n => !parts.get(n).right), m.parts.filter(n => parts.get(n).right)];
    sides.forEach((names, i) => {
      if (!names.length || !hold) return;
      const w = workers[i];
      const c = rig.worldToLocal(groupCenter(names, _w)).clone();
      if (m.joined || names.length > 2) {
        // both hands, on either side of the unit, across the worker
        const side = _a.set(1, 0, 0).applyAxisAngle(_b.set(0, 1, 0), w.yaw).multiplyScalar(0.09);
        w.setHand('L', c.clone().add(side)); w.setHand('R', c.clone().sub(side));
      } else w.setHand(i === 0 ? 'R' : 'L', c);
    });
  }
  if (screwing) {
    cur.forEach((cs, i) => {
      if (!cs) return;
      const tool = tools[i], sc = cs.sc;
      _a.copy(sc.at).addScaledVector(sc.dir, -(1 - ease(cs.k)) * (sc.len + 14)); const p = parts.get(sc.under); if (p) _a.add(p.off);
      modelRoot.localToWorld(_a); rig.worldToLocal(_a);
      tool.position.copy(_a);
      _q.setFromUnitVectors(_b.set(0, -1, 0), _w.copy(sc.dir).transformDirection(modelRoot.matrixWorld).transformDirection(new THREE.Matrix4().copy(rig.matrixWorld).invert()));
      tool.quaternion.copy(_q).multiply(new THREE.Quaternion().setFromAxisAngle(_b.set(0, 1, 0), cs.k * Math.PI * 6));
      tool.visible = true;
      tool.updateMatrixWorld(true);
      const g = tool.userData.grip.getWorldPosition(new THREE.Vector3());
      workers[i].setHand(i === 0 ? 'R' : 'L', rig.worldToLocal(g));
    });
  }
}

// ---------------------------------------------------------------- navigation
function go(i, play = true) {
  if (!S.ready) return;
  S.step = THREE.MathUtils.clamp(i, 0, STEPS.length - 1);
  S.t = 0; S.grab = null; S.waitingDo = false;
  S.playing = play; if (!play) S.auto = false;
  apply(0); refreshUI(); placeRig();
}
function goChapter(c) { const i = STEPS.findIndex(s => s.chapter === c); if (i >= 0) { S.auto = false; go(i); } }
function togglePlay() {
  if (S.t >= TL[S.step].total) { go(S.step + (S.auto ? 1 : 0)); return; }
  S.playing = !S.playing; refreshUI();
}
function wholeBuild() { S.auto = true; setMode('watch'); go(0); refreshUI(); }
function setMode(m) { S.mode = m; S.waitingDo = false; S.grab = null; refreshUI(); }
function setClose(on) { S.close = on; refreshUI(); }
function cycleSpeed() { S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 0.5 : 1; refreshUI(); }

function refreshUI() {
  if (!S.ready) return;
  const st = STEPS[S.step];
  bPlay.set(S.playing ? '❚❚ Pause' : '▶ Play', S.playing);
  bMode.set(S.mode === 'watch' ? 'Mode: Watch' : 'Mode: Do it yourself', S.mode === 'do');
  bClose.set(S.close ? 'Close-up: on' : 'Close-up: off', S.close);
  bSpeed.set(`Speed ${S.speed}×`);
  bAll.set(S.auto ? 'Whole build: playing' : 'Watch whole build', S.auto);
  chapterButtons.forEach((b, i) => b.set(undefined, CHAPTERS[i] === st.chapter));
  drawPanel();
  // desktop HUD
  document.getElementById('h-chapter').textContent = `${st.chapter} · Step ${st.n} of ${STEPS.length}${st.times === 2 ? ' · left and right' : ''}`;
  document.getElementById('h-title').textContent = st.title;
  document.getElementById('h-text').textContent = st.text;
  document.getElementById('h-screws').innerHTML = st.screws.map(s => `${s.count} × ${s.size.replace(' x ', '×')} ${s.head} · ${s.key} mm key · ${s.torque} N·m`).join('<br>') + (st.note ? (st.screws.length ? '<br>' : '') + '• ' + st.note : '');
  document.getElementById('h-check').textContent = '✓ Check: ' + st.check;
  document.getElementById('d-play').textContent = S.playing ? '❚❚ Pause' : '▶ Play';
  document.getElementById('d-mode').textContent = S.mode === 'watch' ? 'Mode: Watch' : 'Mode: Do it yourself';
  document.getElementById('d-close').textContent = S.close ? 'Close-up: on' : 'Close-up: off';
  document.getElementById('d-speed').textContent = `Speed ${S.speed}×`;
  document.getElementById('d-all').textContent = S.auto ? 'Whole build: playing' : 'Watch whole build';
  const sel = document.getElementById('d-step');
  if (!sel.options.length) STEPS.forEach((s, i) => sel.add(new Option(`${s.n}. ${s.title}`, i)));
  sel.value = S.step;
}
let lastPanel = 0;
function drawPanel() {
  const st = STEPS[S.step];
  const done = S.step + Math.min(1, S.t / TL[S.step].total);
  panel.draw({
    mode: S.mode === 'watch' ? 'WATCH' : 'DO IT YOURSELF', chapter: st.chapter, n: st.n, total: STEPS.length, times: st.times,
    title: st.title, text: st.text, screws: st.screws, note: st.note, check: st.check,
    status: statusText, yourTurn, stepFrac: Math.min(1, S.t / TL[S.step].total), buildFrac: done / STEPS.length, screwsDone,
  });
  document.getElementById('h-status').textContent = statusText;
  document.getElementById('h-bar').style.width = (Math.min(1, S.t / TL[S.step].total) * 100) + '%';
  document.getElementById('h-build').style.width = (done / STEPS.length * 100) + '%';
}

// desktop controls
const $ = id => document.getElementById(id);
$('d-prev').onclick = () => go(S.step - 1);
$('d-next').onclick = () => go(S.step + 1);
$('d-play').onclick = () => togglePlay();
$('d-replay').onclick = () => go(S.step);
$('d-all').onclick = () => wholeBuild();
$('d-mode').onclick = () => setMode(S.mode === 'watch' ? 'do' : 'watch');
$('d-close').onclick = () => setClose(!S.close);
$('d-speed').onclick = () => cycleSpeed();
$('d-step').onchange = e => { S.auto = false; go(+e.target.value); };
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') go(S.step + 1); else if (e.key === 'ArrowLeft') go(S.step - 1);
  else if (e.key === ' ') { togglePlay(); e.preventDefault(); } else if (e.key === 'c') setClose(!S.close);
});

// ---------------------------------------------------------------- rig placement (normal / close-up), turning
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3();
function placeRig(snap) {
  if (snap) S.c = S.close ? 1 : 0;
}
function updateRig(dt) {
  const goal = S.close ? 1 : 0;
  S.c += (goal - S.c) * Math.min(1, dt * 3);
  const st = STEPS[S.step];
  const k = THREE.MathUtils.lerp(1, st.zoom, S.c);
  rig.rotation.set(0, -Math.PI / 2 + S.yaw, 0);
  rig.scale.setScalar(k);
  _p0.set(0, 0, ROBOT_Z);
  // in close-up, bring the step's focus to chest height just in front of the viewer
  const target = _p1.set(0, 1.2, -0.75);
  const fw = st.closeFocus.clone().multiplyScalar(k).applyEuler(rig.rotation);
  const closePos = target.sub(fw);
  rig.position.lerpVectors(_p0, closePos, S.c);
  stand.visible = S.c < 0.5;
  for (const w of workers) w.setCloseUp(S.c > 0.5);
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

function activeMove() {
  const st = STEPS[S.step];
  for (const a of TL[S.step].acts) if (a.kind === 'move' && S.t >= a.t0 && S.t < a.t0 + a.d) return { a, m: st.moves[a.mi] };
  return null;
}

function onSelectStart(c, squeeze) {
  if (!S.ready) return;
  if (!squeeze && c.userData.hover) { c.userData.hover.onClick(); pulse(c, 0.25, 20); return; }
  if (S.waitingDo && !S.grab) {
    const am = activeMove(); if (!am) return;
    const meshes = am.m.parts.flatMap(n => parts.get(n).meshes);
    aim(c);
    const hit = ray.intersectObjects(meshes, false)[0];
    const cw = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
    const center = groupCenter(am.m.parts.filter(n => !parts.get(n).right), new THREE.Vector3());
    if (hit || cw.distanceTo(center) < 0.18 * rig.scale.x) {
      const first = parts.get(am.m.parts.find(n => !parts.get(n).right) || am.m.parts[0]);
      S.grab = { c, m: am.m, a: am.a, off: first.off.clone(), right: first.right, start: first.off.clone(), handStart: modelRoot.worldToLocal(cw.clone()) };
      if (first.right) S.grab.off.y = -S.grab.off.y, S.grab.start.y = -S.grab.start.y;
      pulse(c, 0.6, 40);
    }
  }
}
function onSelectEnd(c) {
  if (S.grab && S.grab.c === c) { S.grab = null; }
}

function updateGrab() {
  const g = S.grab; if (!g) return;
  const hand = modelRoot.worldToLocal(new THREE.Vector3().setFromMatrixPosition(g.c.matrixWorld));
  g.off.copy(g.start).add(hand.sub(g.handStart));
  const d = g.off.length(), d0 = Math.max(1, g.start.length());
  const close = 1 - Math.min(1, d / d0);
  if (Math.random() < 0.5) pulse(g.c, 0.05 + 0.35 * close * close, 18);    // hum grows as it nears its place
  if (d < 22 / rig.scale.x + 10) {
    // seated: jump to the end of the move
    S.t = g.a.t0 + 0.9 * g.a.d; S.grab = null; S.waitingDo = false; S.playing = true;
    pulse(g.c, 1.0, 110); events.push({ kind: 'cheer' });
  }
}

const _ndc = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', e => {
  // desktop: click the glowing part to place it in do-it mode
  if (!S.waitingDo) return;
  _ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(_ndc, camera);
  const am = activeMove(); if (!am) return;
  const hit = ray.intersectObjects(am.m.parts.flatMap(n => parts.get(n).meshes), false)[0];
  if (hit) { S.waitingDo = false; S.playing = true; }
});

function pollGamepads(dt) {
  for (const c of ctrls) {
    const src = c.userData.source; if (!src || !src.gamepad) continue;
    const gp = src.gamepad, prev = c.userData.prevButtons;
    const pressed = i => gp.buttons[i] && gp.buttons[i].pressed && !prev[i];
    if (pressed(4)) { if (src.handedness === 'right') go(S.step + 1); else togglePlay(); }       // A / X
    if (pressed(5)) { if (src.handedness === 'right') go(S.step - 1); else setClose(!S.close); }  // B / Y
    if (pressed(3)) setMode(S.mode === 'watch' ? 'do' : 'watch');                                  // stick click
    const ax = gp.axes[2] || 0;
    if (Math.abs(ax) > 0.25) S.yaw -= ax * dt * 1.6;                                               // turn the robot
    c.userData.prevButtons = gp.buttons.map(b => b.pressed);
  }
}

function updatePointers() {
  if (!renderer.xr.isPresenting) return;
  const targets = buttons.map(b => b.mesh);
  const hovered = new Set();
  for (const c of ctrls) {
    if (!c.userData.source || c.userData.source.hand) { c.userData.line.visible = !!c.userData.source; }
    aim(c);
    const hit = ray.intersectObjects(targets, false)[0];
    const b = hit ? hit.object.userData.button : null;
    if (b && b !== c.userData.hover) pulse(c, 0.12, 12);
    c.userData.hover = b; if (b) hovered.add(b);
    c.userData.line.scale.z = hit ? hit.distance : 3;
    c.userData.dot.visible = !!hit && renderer.xr.isPresenting; if (hit) c.userData.dot.position.copy(hit.point);
  }
  for (const b of buttons) b.setHover(hovered.has(b));
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let panelTimer = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (S.ready) {
    pollGamepads(dt);
    const prevT = S.t;
    if (S.playing && !S.waitingDo && !S.grab) {
      S.t += dt * S.speed;
      // do-it mode: stop when a part is ready to be taken
      if (S.mode === 'do') {
        for (const a of TL[S.step].acts) {
          if (a.kind !== 'move' || !STEPS[S.step].moves[a.mi].path) continue;
          const th = a.t0 + a.hold * a.d;
          if (prevT < th && S.t >= th) { S.t = th; S.waitingDo = true; pulseAll(0.3, 30); break; }
        }
      }
      if (S.t >= TL[S.step].total) {
        S.t = TL[S.step].total;
        if (S.auto && S.step < STEPS.length - 1) { go(S.step + 1); }
        else { S.playing = false; refreshUI(); }
      }
    }
    updateGrab();
    updateRig(dt);
    rig.updateMatrixWorld(true);
    apply(prevT);
    for (const ev of events.splice(0)) {
      if (ev.kind === 'seat') pulseAll(ev.heavy ? 0.9 : 0.55, ev.heavy ? 120 : 60);
      else if (ev.kind === 'screw') pulseAll(0.18, 12);
      else if (ev.kind === 'cheer') pulseAll(0.4, 40);
    }
    for (const w of workers) w.update(dt);
    // the floating label faces the viewer
    const camPos = renderer.xr.isPresenting ? renderer.xr.getCamera().getWorldPosition(new THREE.Vector3()) : camera.position;
    floatLabel.mesh.lookAt(camPos);
    updatePointers();
    panelTimer += dt; if (panelTimer > 0.1) { panelTimer = 0; drawPanel(); }
  }
  if (!renderer.xr.isPresenting) orbit.update();
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});

// VR entry
const vrb = VRButton.createButton(renderer, { optionalFeatures: ['hand-tracking', 'local-floor', 'bounded-floor'] });
vrb.id = 'vr-button';
document.body.appendChild(vrb);
renderer.xr.addEventListener('sessionstart', () => { document.getElementById('hud').style.opacity = 0; });
renderer.xr.addEventListener('sessionend', () => { document.getElementById('hud').style.opacity = 1; });

window.__app = { S, go, STEPS: () => STEPS, parts, camera, orbit, setClose, setMode };
