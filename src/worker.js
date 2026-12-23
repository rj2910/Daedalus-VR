// A technician built from simple shapes, with two-bone IK for arms and legs.
// Everything is computed in the worker root's own frame, so the worker can live inside a scaled group.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();

const ARM_A = 0.29, ARM_B = 0.27, LEG_A = 0.44, LEG_B = 0.43;

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.0, ...opts });
}

function capsule(r, len, m) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), m);
  mesh.userData.len = len;
  return mesh;
}

// Place a capsule of fixed length between a and b (both in the same frame as the capsule's parent).
function between(mesh, a, b) {
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  tmp.subVectors(b, a);
  const l = tmp.length();
  if (l > 1e-6) mesh.quaternion.setFromUnitVectors(UP, tmp.multiplyScalar(1 / l));
}

// Two-bone IK: returns the middle joint for root s, target t, lengths a, b and a pole hint.
function solve(s, t, a, b, pole, outMid, outEnd) {
  const dir = tmp2.subVectors(t, s);
  let d = dir.length();
  if (d < 1e-5) { dir.set(0, -1, 0); d = 1e-5; } else dir.multiplyScalar(1 / d);
  const dc = Math.min(Math.max(d, Math.abs(a - b) + 1e-3), a + b - 1e-4);
  const cosA = (a * a + dc * dc - b * b) / (2 * a * dc);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const n = tmp3.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
  n.normalize();
  outMid.copy(s).addScaledVector(dir, a * cosA).addScaledVector(n, a * sinA);
  outEnd.copy(s).addScaledVector(dir, dc);
}

export class Worker {
  constructor({ vest = 0xff7a1a, hat = 0xffd21f, skin = 0xc68a62, side = 1 } = {}) {
    this.side = side;
    this.root = new THREE.Group();
    this.body = new THREE.Group();      // hidden in close-up
    this.hands = new THREE.Group();     // always shown
    this.root.add(this.body, this.hands);

    const trousers = mat(0x2b3442), shirt = mat(0x33445c), vestM = mat(vest, { roughness: 0.6 });
    const stripe = mat(0xe8eef2, { emissive: 0x444b50, roughness: 0.3, metalness: 0.4 });
    const skinM = mat(skin, { roughness: 0.6 }), hatM = mat(hat, { roughness: 0.35 });
    const glove = mat(0x2f7fd8, { roughness: 0.5, transparent: true }), boot = mat(0x3a2a1e, { roughness: 0.9 });
    const dark = mat(0x111418, { roughness: 0.2, metalness: 0.5 });
    this.glove = glove;

    // torso pivot sits at the hips; it leans and turns toward the work
    this.torso = new THREE.Group();
    this.body.add(this.torso);
    const chest = capsule(0.165, 0.30, vestM); chest.position.y = 0.33; chest.scale.set(1, 1, 0.72); this.torso.add(chest);
    for (const y of [0.24, 0.40]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.028, 24, 1, true), stripe);
      s.position.y = y; s.scale.set(1, 1, 0.73); this.torso.add(s);
    }
    const belly = capsule(0.15, 0.1, trousers); belly.position.y = 0.05; belly.scale.set(1, 1, 0.75); this.torso.add(belly);
    const neck = capsule(0.05, 0.06, skinM); neck.position.y = 0.6; this.torso.add(neck);
    this.head = new THREE.Group(); this.head.position.y = 0.72; this.torso.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 16), skinM); skull.scale.set(0.92, 1.05, 1); this.head.add(skull);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), skinM); nose.position.set(0, -0.005, 0.102); this.head.add(nose);
    const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.03), dark); glasses.position.set(0, 0.025, 0.088); this.head.add(glasses);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), hatM); dome.position.y = 0.03; this.head.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.012, 28), hatM); brim.position.set(0, 0.03, 0.015); brim.scale.set(1, 1, 1.15); this.head.add(brim);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.22), hatM); ridge.position.y = 0.15; this.head.add(ridge);

    this.shoulderL = new THREE.Object3D(); this.shoulderL.position.set(0.2, 0.47, 0); this.torso.add(this.shoulderL);
    this.shoulderR = new THREE.Object3D(); this.shoulderR.position.set(-0.2, 0.47, 0); this.torso.add(this.shoulderR);
    this.hipL = new THREE.Object3D(); this.hipL.position.set(0.1, 0, 0); this.body.add(this.hipL);
    this.hipR = new THREE.Object3D(); this.hipR.position.set(-0.1, 0, 0); this.body.add(this.hipR);
    this.pelvis = capsule(0.13, 0.12, trousers); this.pelvis.rotation.z = Math.PI / 2; this.body.add(this.pelvis);

    this.arm = {};
    for (const k of ['L', 'R']) {
      const up = capsule(0.055, ARM_A - 0.06, shirt), lo = capsule(0.047, ARM_B - 0.05, shirt);
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), vestM);
      this.body.add(up, lo, sh);
      const hand = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.10, 0.035), glove); palm.position.y = -0.05; hand.add(palm);
      const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.06, 3, 8), glove);
      fingers.scale.set(2.4, 1, 1); fingers.position.set(0, -0.12, 0.01); fingers.rotation.x = 0.35; hand.add(fingers);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.045, 3, 8), glove);
      thumb.position.set(k === 'L' ? -0.045 : 0.045, -0.06, 0.025); thumb.rotation.z = k === 'L' ? -0.6 : 0.6; hand.add(thumb);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.05, 0.04, 12), glove); hand.add(cuff);
      this.hands.add(hand);
      this.arm[k] = { up, lo, sh, hand, mid: new THREE.Vector3(), end: new THREE.Vector3(), target: new THREE.Vector3(), cur: new THREE.Vector3(), has: false, w: 0 };
    }
    this.leg = {};
    for (const k of ['L', 'R']) {
      const th = capsule(0.075, LEG_A - 0.07, trousers), sh = capsule(0.062, LEG_B - 0.06, trousers);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.27), boot);
      this.body.add(th, sh, foot);
      this.leg[k] = { th, sh, foot, mid: new THREE.Vector3(), end: new THREE.Vector3() };
    }

    this.pos = new THREE.Vector2(0, 0);       // where it stands (parent frame, x/z)
    this.goal = new THREE.Vector2(0, 0);
    this.yaw = 0; this.yawGoal = 0;
    this.hip = 0.93; this.hipGoal = 0.93;
    this.lean = 0; this.leanGoal = 0;
    this.walk = 0; this.time = Math.random() * 10;
    this.look = new THREE.Vector3(0, 1.2, 1);
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.userData.worker = true; } });
  }

  // goal: standing point in the parent frame; face: point to face; workY: height of the work
  setGoal(x, z, faceX, faceZ, workY) {
    this.goal.set(x, z);
    this.yawGoal = Math.atan2(faceX - x, faceZ - z);
    const shoulder = THREE.MathUtils.clamp(workY + 0.3, 0.98, 1.42);
    this.hipGoal = THREE.MathUtils.clamp(shoulder - 0.5, 0.5, 0.93);
    this.workY = workY;
  }

  // targets are in the parent frame (or null to rest). Smoothly blended.
  setHand(k, v) {
    const a = this.arm[k];
    if (v) { a.target.copy(v); a.has = true; } else a.has = false;
  }

  snap() {
    this.pos.copy(this.goal); this.yaw = this.yawGoal; this.hip = this.hipGoal;
  }

  update(dt) {
    this.time += dt;
    const r = this.root;
    // walking toward the goal
    const dx = this.goal.x - this.pos.x, dz = this.goal.y - this.pos.y, d = Math.hypot(dx, dz);
    const moving = d > 0.02;
    if (moving) {
      const step = Math.min(d, 0.9 * dt);
      this.pos.x += dx / d * step; this.pos.y += dz / d * step;
      this.walk += dt * 7.5;
    }
    const yawTarget = moving && d > 0.15 ? Math.atan2(dx, dz) : this.yawGoal;
    let dy = yawTarget - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 5);
    this.hip += ((moving ? 0.93 : this.hipGoal) - this.hip) * Math.min(1, dt * 3);
    r.position.set(this.pos.x, 0, this.pos.y);
    r.rotation.y = this.yaw;
    r.updateMatrixWorld(true);

    // hands: blend toward target or rest
    const inv = new THREE.Matrix4().copy(r.matrix).invert();   // parent frame -> root frame
    const breathe = Math.sin(this.time * 1.6) * 0.006;
    const hip = this.hip + breathe * 0.3;

    // lean toward the work: depends on where the hands go
    let reachZ = 0, reachY = 1.2, n = 0;
    for (const k of ['L', 'R']) {
      const a = this.arm[k];
      a.w += ((a.has ? 1 : 0) - a.w) * Math.min(1, dt * 6);
      if (a.has) {
        tmp.copy(a.target).applyMatrix4(inv);
        reachZ += tmp.z; reachY += tmp.y; n++;
      }
    }
    if (n) { reachZ /= n; reachY = (reachY - 1.2) / n; }
    const leanGoal = n ? THREE.MathUtils.clamp((reachZ - 0.3) * 1.2 + Math.max(0, hip + 0.5 - reachY) * 0.6, 0, 0.5) : 0.04;
    this.lean += (leanGoal - this.lean) * Math.min(1, dt * 4);

    this.body.position.y = hip;
    this.hands.position.y = 0;
    this.torso.rotation.x = this.lean;
    this.pelvis.position.set(0, 0, 0);
    this.body.updateMatrixWorld(true);

    // head looks at the work
    const look = n ? tmp.set(0, 0, 0) : null;
    if (n) {
      for (const k of ['L', 'R']) if (this.arm[k].has) look.add(tmp2.copy(this.arm[k].target).applyMatrix4(inv));
      look.multiplyScalar(1 / n);
      const hp = this.head.getWorldPosition(tmp3).applyMatrix4(new THREE.Matrix4().copy(r.matrixWorld).invert());
      const v = look.sub(hp);
      const yaw = THREE.MathUtils.clamp(Math.atan2(v.x, v.z), -1.0, 1.0);
      const pitch = THREE.MathUtils.clamp(Math.atan2(-v.y, Math.hypot(v.x, v.z)) - this.lean, -0.4, 0.9);
      this.head.rotation.y += (yaw - this.head.rotation.y) * Math.min(1, dt * 5);
      this.head.rotation.x += (pitch - this.head.rotation.x) * Math.min(1, dt * 5);
    } else {
      this.head.rotation.y += (Math.sin(this.time * 0.4) * 0.25 - this.head.rotation.y) * Math.min(1, dt * 2);
      this.head.rotation.x += (0.15 - this.head.rotation.x) * Math.min(1, dt * 2);
    }

    // arms (in root frame)
    const rootInvW = new THREE.Matrix4().copy(r.matrixWorld).invert();
    for (const k of ['L', 'R']) {
      const a = this.arm[k], sgn = k === 'L' ? 1 : -1;
      const s = (k === 'L' ? this.shoulderL : this.shoulderR).getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInvW);
      const rest = tmp.set(sgn * 0.24, hip + 0.02 + Math.sin(this.walk + (k === 'L' ? 0 : Math.PI)) * (moving ? 0.03 : 0), 0.06 + (moving ? Math.sin(this.walk + (k === 'L' ? Math.PI : 0)) * 0.12 : 0));
      const want = a.has ? tmp2.copy(a.target).applyMatrix4(inv) : rest;
      if (!a.init) { a.cur.copy(want); a.init = true; }
      a.cur.lerp(want, Math.min(1, dt * (a.has ? 9 : 5)));
      const pole = new THREE.Vector3(sgn * 0.7, -1, -0.5);
      solve(s, a.cur, ARM_A, ARM_B, pole, a.mid, a.end);
      a.sh.position.copy(s);
      between(a.up, s, a.mid);
      between(a.lo, a.mid, a.end);
      a.hand.position.copy(a.end);
      tmp3.subVectors(a.end, a.mid).normalize();
      a.hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tmp3);
    }

    // legs (in root frame): feet planted, or swinging while walking
    for (const k of ['L', 'R']) {
      const g = this.leg[k], sgn = k === 'L' ? 1 : -1;
      const h = new THREE.Vector3(sgn * 0.1, hip - 0.02, 0);
      const crouch = THREE.MathUtils.clamp((0.93 - hip) / 0.43, 0, 1);
      const ph = this.walk + (k === 'L' ? 0 : Math.PI);
      const foot = new THREE.Vector3(sgn * (0.12 + crouch * 0.08), 0.05 + (moving ? Math.max(0, Math.sin(ph)) * 0.07 : 0),
        (moving ? Math.cos(ph) * 0.16 : 0.03) + (k === 'L' ? crouch * 0.12 : -crouch * 0.05));
      solve(h, foot, LEG_A, LEG_B, new THREE.Vector3(sgn * 0.15, 0, 1), g.mid, g.end);
      between(g.th, h, g.mid);
      between(g.sh, g.mid, g.end);
      g.foot.position.set(g.end.x, 0.04 + (g.end.y - 0.05), g.end.z + 0.05);
    }
    // the leg and arm meshes are children of body (which is offset by hip): undo that offset
    for (const k of ['L', 'R']) {
      for (const m of [this.arm[k].up, this.arm[k].lo, this.arm[k].sh, this.leg[k].th, this.leg[k].sh, this.leg[k].foot]) m.position.y -= hip;
    }
  }

  setCloseUp(on) {
    if (this.closeUp === on) return;
    this.closeUp = on;
    this.body.visible = !on;
    this.glove.opacity = on ? 0.28 : 1; this.glove.depthWrite = !on; this.glove.needsUpdate = true;
  }
}
