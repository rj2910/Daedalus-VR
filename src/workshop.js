// The workshop: room, lights, and the furniture the build happens on.
import * as THREE from 'three';

// in the rig's frame: +x points at the viewer, -z is the robot's left (the viewer's right)
export const BENCH = { x0: 0.0, x1: 0.7, z0: -2.5, z1: -1.15, top: 0.86 };   // workbench: sub-assemblies
export const CART = { x0: -0.3, x1: 0.4, z0: 1.55, z1: 2.45, top: 0.42 };     // low assembly table: tall sub-assemblies
export const ARM_TABLE = { x: 0, z: 0, w: 0.75, d: 0.75, top: 0.8 };        // the tabletop arm's own table

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function noise(g, w, h, n, a, b, alpha) {
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${a},${a},${b},${alpha * Math.random()})`; const r = Math.random() * 3 + 0.5; g.fillRect(Math.random() * w, Math.random() * h, r, r); }
}
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
function box(w, h, d, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function cyl(r, h, mat, x, y, z, parent, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

export function buildWorkshop(scene, ROBOT_Z) {
  // polished concrete floor
  const floorTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#8b8d8f'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 26000, 70, 72, 0.25); noise(g, w, h, 18000, 170, 172, 0.18);
    for (let i = 0; i < 14; i++) { const gr = g.createRadialGradient(Math.random() * w, Math.random() * h, 0, Math.random() * w, Math.random() * h, 120 + Math.random() * 200); gr.addColorStop(0, 'rgba(60,60,60,0.10)'); gr.addColorStop(1, 'rgba(60,60,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  }, [4, 4]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 7.5), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -1.25); floor.receiveShadow = true; scene.add(floor);

  // walls: light panels over a dark lower band, a high window band
  const wallTex = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#d9dcdf'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3d4650'; g.fillRect(0, h * 0.72, w, h * 0.28);
    g.fillStyle = '#e8b923'; g.fillRect(0, h * 0.7, w, h * 0.02);
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 3;
    for (let x = 0; x <= w; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h * 0.7); g.stroke(); }
    noise(g, w, h, 6000, 120, 124, 0.08);
  }, [4, 1]);
  const wallM = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
  const H = 3.4;
  const walls = [[9, 0, H / 2, -5.0, 0], [9, 0, H / 2, 2.5, Math.PI], [7.5, -4.5, H / 2, -1.25, Math.PI / 2], [7.5, 4.5, H / 2, -1.25, -Math.PI / 2]];
  for (const [w, x, y, z, r] of walls) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallM); m.position.set(x, y, z); m.rotation.y = r; m.receiveShadow = true; scene.add(m); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(9, 7.5), M(0x9aa1a8, { roughness: 0.95 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, -1.25); scene.add(ceil);
  // windows high on the back wall
  const winM = new THREE.MeshBasicMaterial({ color: 0xcfe6ff });
  for (let i = -3; i <= 3; i++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), winM); w.position.set(i * 1.15, 2.85, -4.99); scene.add(w); }
  // ceiling light panels
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const [x, z] of [[-1.6, -1.2], [0, -1.2], [1.6, -1.2], [0, -3.2], [-2.6, -3.2], [2.6, -3.2], [0, 0.6]]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 0.22), lampM); l.position.set(x, H - 0.02, z); scene.add(l);
  }

  // lighting: sky + a key light that casts soft shadows over the work area
  scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x5a5550, 0.9));
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.2);
  sun.position.set(1.8, 4.5, 1.2);
  sun.target.position.set(0.3, 0.6, ROBOT_Z - 0.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 0.5, far: 10 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xdde8ff, 0.6); fill.position.set(-3, 2.5, 1); scene.add(fill);

  // shelving with bins along the left wall
  const steel = M(0x5c6670, { metalness: 0.55, roughness: 0.45 }), binC = [0x2f6fb0, 0xd9482b, 0xe8b923, 0x3c8d4f];
  const rack = new THREE.Group(); rack.position.set(-4.15, 0, -2.2); rack.rotation.y = Math.PI / 2; scene.add(rack);
  for (const x of [-1.2, 1.2]) for (const z of [-0.22, 0.22]) box(0.04, 2.2, 0.04, steel, x, 1.1, z, rack);
  for (const y of [0.3, 0.85, 1.4, 1.95]) {
    box(2.45, 0.03, 0.48, steel, 0, y, 0, rack);
    for (let i = 0; i < 8; i++) box(0.24, 0.16, 0.36, M(binC[(i + Math.round(y * 3)) % 4], { roughness: 0.55 }), -1.05 + i * 0.3, y + 0.095, 0.02, rack);
  }
  // pegboard with tools behind the bench (to the viewer's right)
  const peg = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#b8936a'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(40,25,10,0.55)';
    for (let x = 16; x < w; x += 32) for (let y = 16; y < h; y += 32) { g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#2a2f35'; g.strokeStyle = '#2a2f35';
    const tool = (x, y, len, head) => { g.fillRect(x - 6, y, 12, len); g.fillRect(x - head / 2, y - 10, head, 22); };
    for (let i = 0; i < 9; i++) tool(110 + i * 90, 110 + (i % 3) * 20, 150 + (i % 4) * 25, 36 + (i % 3) * 10);
    g.fillStyle = '#c0392b'; for (let i = 0; i < 6; i++) g.fillRect(140 + i * 130, 360, 60, 90);
  });
  const pegboard = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshStandardMaterial({ map: peg, roughness: 0.8 }));
  pegboard.position.set(1.85, 1.55, -2.35); pegboard.receiveShadow = true; scene.add(pegboard);
  // fire extinguisher and a first-aid box near the door side
  const red = M(0xc0392b, { roughness: 0.35 });
  cyl(0.08, 0.5, red, 4.3, 0.25, 0.8, scene); cyl(0.03, 0.08, M(0x222222), 4.3, 0.54, 0.8, scene);
  box(0.4, 0.3, 0.12, M(0x2e9e57), 4.43, 1.5, 0.2, scene);
  return sun;
}

export function buildRigProps(rig, hang) {
  const yellow = M(0xffc233, { metalness: 0.3, roughness: 0.45 }), dark = M(0x30363d, { metalness: 0.5, roughness: 0.45 });
  const steel = M(0x6d7782, { metalness: 0.6, roughness: 0.4 });
  // hoist stand over the robot
  const stand = new THREE.Group(); rig.add(stand);
  const Ht = hang + 1.32 + 0.48, X = -0.62, Z = 0.95;
  for (const z of [-Z, Z]) { box(0.08, Ht, 0.08, yellow, X, Ht / 2, z, stand); box(0.34, 0.06, 0.12, yellow, X - 0.1, 0.03, z, stand); box(0.08, 0.06, 0.6, yellow, X, 0.03, z, stand); box(0.05, 0.45, 0.05, yellow, X - 0.12, 0.25, z, stand).rotation.z = -0.55; }
  box(0.1, 0.12, 2 * Z + 0.08, yellow, X, Ht, 0, stand);
  box(0.62, 0.08, 0.08, yellow, X + 0.31, Ht - 0.02, 0, stand);
  const block = box(0.12, 0.16, 0.12, dark, -0.02, Ht - 0.14, 0, stand);
  const chainM = M(0x8a8f95, { metalness: 0.8, roughness: 0.3 });
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), chainM); chain.castShadow = true; stand.add(chain);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 8, 16, Math.PI * 1.5), chainM); hook.castShadow = true; stand.add(hook);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 6, 24), M(0xff6a00, { roughness: 0.8 })); strap.rotation.x = Math.PI / 2; stand.add(strap);
  let loadTop = null;
  function setLoad(y) {
    const top = Ht - 0.22, bottom = y === null ? Ht - 0.55 : y + 0.06;
    chain.scale.y = Math.max(0.02, top - bottom); chain.position.set(-0.02, (top + bottom) / 2, 0);
    hook.position.set(-0.02, bottom - 0.01, 0);
    strap.visible = y !== null; if (y !== null) strap.position.set(-0.02, y - 0.03, 0);
    loadTop = y;
  }
  setLoad(null);
  // floor marking around the stand
  const ringTex = canvasTex(1024, 64, (g, w, h) => { for (let x = 0; x < w; x += 64) { g.fillStyle = (x / 64) % 2 ? '#1b1b1b' : '#f2c21b'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 64, 0); g.lineTo(x + 32, h); g.lineTo(x - 32, h); g.fill(); } }, [8, 1]);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.13, 128, 1), new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.7 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.003; ring.receiveShadow = true; rig.add(ring);
  const mat = new THREE.Mesh(new THREE.CircleGeometry(1.05, 96), M(0x2c3540, { roughness: 0.95 })); mat.rotation.x = -Math.PI / 2; mat.position.y = 0.002; mat.receiveShadow = true; rig.add(mat);

  // workbench: butcher-block top, steel frame, lower shelf, a vise
  const wood = new THREE.MeshStandardMaterial({ map: canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#b5895a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = `rgba(${90 + Math.random() * 40},${55 + Math.random() * 25},25,0.35)`; g.fillRect(0, y, w, 15); }
    for (let i = 0; i < 300; i++) { g.strokeStyle = 'rgba(80,45,15,0.12)'; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w / 3, y + 4, 2 * w / 3, y - 4, w, y); g.stroke(); }
  }), roughness: 0.55 });
  const bench = new THREE.Group(); rig.add(bench);
  const bw = BENCH.z1 - BENCH.z0, bd = BENCH.x1 - BENCH.x0, bx = (BENCH.x0 + BENCH.x1) / 2, bz = (BENCH.z0 + BENCH.z1) / 2;
  const top = box(bd, 0.05, bw, wood, bx, BENCH.top - 0.025, bz, bench);
  top.material.map.rotation = Math.PI / 2;
  for (const x of [BENCH.x0 + 0.04, BENCH.x1 - 0.04]) for (const z of [BENCH.z0 + 0.04, BENCH.z1 - 0.04]) box(0.05, BENCH.top - 0.05, 0.05, steel, x, (BENCH.top - 0.05) / 2, z, bench);
  box(bd - 0.08, 0.03, bw - 0.08, steel, bx, 0.18, bz, bench);
  for (let i = 0; i < 5; i++) box(0.3, 0.18, 0.22, M([0x2f6fb0, 0xd9482b, 0xe8b923][i % 3], { roughness: 0.55 }), bx, 0.29, BENCH.z0 + 0.2 + i * 0.27, bench);
  const vise = new THREE.Group(); vise.position.set(BENCH.x1 - 0.1, BENCH.top, BENCH.z0 + 0.12); bench.add(vise);
  box(0.12, 0.09, 0.1, M(0x2b5d8a, { metalness: 0.4 }), 0, 0.045, 0, vise); cyl(0.008, 0.18, steel, 0.1, 0.05, 0, vise).rotation.z = Math.PI / 2;
  const monitorMount = new THREE.Group(); monitorMount.position.set(BENCH.x0 + 0.12, BENCH.top + 0.33, BENCH.z0 + 0.12); monitorMount.rotation.y = Math.PI / 2; bench.add(monitorMount);
  box(0.53, 0.32, 0.025, M(0x111417, { roughness: 0.4 }), 0, 0, -0.016, monitorMount);
  box(0.04, 0.3, 0.04, M(0x111417), 0, -0.2, -0.04, monitorMount);
  // low assembly table with a rubber mat, for the tall sub-assemblies
  const cart = new THREE.Group(); rig.add(cart);
  const cw = CART.z1 - CART.z0, cd = CART.x1 - CART.x0, cx = (CART.x0 + CART.x1) / 2, cz = (CART.z0 + CART.z1) / 2;
  box(cd, 0.04, cw, steel, cx, CART.top - 0.03, cz, cart);
  box(cd - 0.02, 0.012, cw - 0.02, M(0x1d2226, { roughness: 0.95 }), cx, CART.top - 0.004, cz, cart);
  for (const x of [CART.x0 + 0.04, CART.x1 - 0.04]) for (const z of [CART.z0 + 0.04, CART.z1 - 0.04]) { box(0.04, CART.top - 0.08, 0.04, steel, x, (CART.top - 0.05) / 2 + 0.02, z, cart); cyl(0.03, 0.03, dark, x, 0.03, z, cart, 12).rotation.x = Math.PI / 2; }
  // the tabletop arm's own sturdy table (shown for the arm build)
  const armTable = new THREE.Group(); rig.add(armTable);
  const A = ARM_TABLE;
  box(A.d, 0.04, A.w, wood.clone(), A.x, A.top - 0.02, A.z, armTable);
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(0.05, A.top - 0.04, 0.05, steel, A.x + x * (A.d / 2 - 0.05), (A.top - 0.04) / 2, A.z + z * (A.w / 2 - 0.05), armTable);
  box(A.d - 0.1, 0.03, A.w - 0.1, steel, A.x, 0.15, A.z, armTable);
  armTable.visible = false;

  function setKit(kit) {
    const arm = kit === 'arm';
    stand.visible = !arm; armTable.visible = arm;
  }
  return { stand, bench, cart, armTable, setLoad, setKit, monitorMount, setHoistTop() {} };
}

export function makeTrolley(color) {
  const g = new THREE.Group();
  const frame = M(0x3a4048, { metalness: 0.5, roughness: 0.4 }), tray = M(color, { roughness: 0.45, metalness: 0.2 });
  const W = 0.36, D = 0.46;
  box(W, 0.03, D, tray, 0, 0.84, 0, g);
  box(W, 0.06, 0.02, tray, 0, 0.87, D / 2, g); box(W, 0.06, 0.02, tray, 0, 0.87, -D / 2, g);
  box(0.02, 0.06, D, tray, W / 2, 0.87, 0, g); box(0.02, 0.06, D, tray, -W / 2, 0.87, 0, g);
  box(W, 0.025, D, tray, 0, 0.42, 0, g);
  for (const x of [-W / 2 + 0.02, W / 2 - 0.02]) for (const z of [-D / 2 + 0.02, D / 2 - 0.02]) { box(0.025, 0.8, 0.025, frame, x, 0.44, z, g); cyl(0.025, 0.02, M(0x111111), x, 0.03, z, g, 12).rotation.z = Math.PI / 2; }
  const handle = cyl(0.012, W, frame, 0, 0.98, -D / 2 - 0.04, g, 10); handle.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) box(0.02, 0.14, 0.02, frame, s * (W / 2 - 0.02), 0.92, -D / 2 - 0.03, g);
  for (let i = 0; i < 3; i++) box(0.1, 0.05, 0.12, M([0x24272b, 0xff8a1f, 0x9aa4ae][i], { roughness: 0.5 }), -0.11 + i * 0.11, 0.455, 0.1, g);
  return g;
}

export function makeTool() {
  const g = new THREE.Group();
  const m = M(0x1b1e22, { metalness: 0.8, roughness: 0.3 });
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.035, 6), m); s.position.y = 0.0175; g.add(s);
  const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.12, 6), m); l.rotation.z = Math.PI / 2; l.position.set(0.06, 0.035, 0); g.add(l);
  const grip = new THREE.Object3D(); grip.position.set(0.11, 0.035, 0); g.add(grip);
  g.userData.grip = grip; g.visible = false;
  return g;
}
