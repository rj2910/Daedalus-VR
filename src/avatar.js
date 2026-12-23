// A realistic technician: a Microsoft Rocketbox avatar (MIT) with motion-captured body animation,
// arm IK layered on top so her hands really hold the parts, head look-at, blinking and lip-sync from her voice.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _e = new THREE.Vector3(), _end = new THREE.Vector3(), _n = new THREE.Vector3(), _g = new THREE.Vector3(), _m4 = new THREE.Matrix4();

function solve(s, t, a, b, pole, outMid, outEnd) {
  const dir = _d.subVectors(t, s);
  let d = dir.length();
  if (d < 1e-5) { dir.set(0, -1, 0); d = 1e-5; } else dir.multiplyScalar(1 / d);
  const dc = Math.min(Math.max(d, Math.abs(a - b) + 1e-3), a + b - 1e-4);
  const cosA = (a * a + dc * dc - b * b) / (2 * a * dc), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _n.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (_n.lengthSq() < 1e-8) _n.set(0, 0, 1);
  _n.normalize();
  outMid.copy(s).addScaledVector(dir, a * cosA).addScaledVector(_n, a * sinA);
  outEnd.copy(s).addScaledVector(dir, dc);
}

// rotate a bone (in world terms) so that world vector `cur` turns into `des`, blended by w
function turnBone(bone, cur, des, w) {
  if (cur.lengthSq() < 1e-10 || des.lengthSq() < 1e-10) return;
  _q.setFromUnitVectors(_a.copy(cur).normalize(), _b.copy(des).normalize());
  bone.getWorldQuaternion(_q2);
  _q2.premultiply(_q);
  bone.parent.getWorldQuaternion(_q3).invert();
  _q3.multiply(_q2);
  bone.quaternion.slerp(_q3, w);
  bone.updateMatrixWorld(true);
}
function deltaBone(bone, q, w) {
  bone.getWorldQuaternion(_q2);
  _q2.premultiply(q);
  bone.parent.getWorldQuaternion(_q3).invert();
  _q3.multiply(_q2);
  bone.quaternion.slerp(_q3, w);
  bone.updateMatrixWorld(true);
}

const CLIPS = { idle: 'f_idle_neutral_01', idle2: 'f_idle_neutral_02', walk: 'f_walk_neutral', crouch: 'f_crouch_idle', work: 'f_work_table', talk: 'f_gestic_talk_neutral_01', cheer: 'f_cheer_03' };

export class Avatar {
  constructor(gltf, { name, hardHat = false }) {
    this.name = name;
    this.root = new THREE.Group();
    this.model = gltf.scene;
    this.offset = new THREE.Group();          // lifts her so her feet stay on the floor (crouching lowers the hips)
    this.offset.add(this.model);
    this.root.add(this.offset);
    this.meshes = [];
    this.model.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        const m = o.material;
        if (m.transparent || m.alphaMap || (m.map && /opacity/i.test(m.name))) { m.transparent = false; m.alphaTest = 0.45; m.side = THREE.DoubleSide; m.depthWrite = true; }
        m.envMapIntensity = 0.6;
        if (o.morphTargetDictionary) this.meshes.push(o);
      }
    });
    const bone = n => this.model.getObjectByName('Bip01_' + n.replace(/ /g, '_')) || this.model.getObjectByName('Bip01 ' + n);
    this.b = {
      pelvis: bone('Pelvis'), spine: bone('Spine1'), spine2: bone('Spine2'), neck: bone('Neck'), head: bone('Head'),
      L: { up: bone('L UpperArm'), fore: bone('L Forearm'), hand: bone('L Hand') },
      R: { up: bone('R UpperArm'), fore: bone('R Forearm'), hand: bone('R Hand') },
    };
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const [k, n] of Object.entries(CLIPS)) {
      const clip = gltf.animations.find(c => c.name === n);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); a.time = Math.random() * clip.duration;
      this.actions[k] = a;
    }
    this.weights = { idle: 1, idle2: 0, walk: 0, crouch: 0, work: 0, talk: 0, cheer: 0 };
    this.hands = { L: { w: 0, t: new THREE.Vector3(), has: false, cur: new THREE.Vector3(), init: false }, R: { w: 0, t: new THREE.Vector3(), has: false, cur: new THREE.Vector3(), init: false } };
    this.look = new THREE.Vector3(); this.lookW = 0;
    this.blink = 0; this.nextBlink = 1 + Math.random() * 3; this.mouth = 0; this.visemeT = 0;
    this.speaking = false; this.level = 0;
    this.time = Math.random() * 10;
    this.pelvisBind = this.b.pelvis ? this.b.pelvis.position.clone() : null;
    this.feet = []; this.model.traverse(o => { if (/(L|R)_(Toe0|Foot)$/.test(o.name)) this.feet.push(o); });
    this.lift = null;
    this.mixer.update(0); this.holdPelvis(); this.ground(1);
    if (hardHat) this.addHardHat();
  }

  // the lowest foot rests on the floor; smoothed so walking never bobs
  ground(k) {
    if (!this.feet.length) return;
    this.root.updateMatrixWorld(true);
    const inv = _m4.copy(this.root.matrixWorld).invert();
    let lo = 1e9;
    for (const f of this.feet) lo = Math.min(lo, f.getWorldPosition(_g).applyMatrix4(inv).y);
    const want = this.offset.position.y - lo + 0.03;
    this.lift = this.lift === null ? want : this.lift + (want - this.lift) * k;
    this.offset.position.y = this.lift;
    this.root.updateMatrixWorld(true);
  }

  // keep her on her mark: the clips drift the hips sideways, the app moves her instead
  holdPelvis() {
    const p = this.b.pelvis; if (!p || !this.pelvisBind) return;
    p.position.x = this.pelvisBind.x; p.position.z = this.pelvisBind.z;
  }

  addHardHat() {
    const head = this.b.head; if (!head) return;
    const hat = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.32 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.118, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m); dome.scale.set(1, 0.95, 1.12); hat.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.13, 0.01, 40), m); brim.scale.set(1, 1, 1.18); brim.position.z = 0.012; hat.add(brim);
    const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.008, 24, 1, false, -Math.PI / 2, Math.PI), m); peak.position.set(0, 0.002, 0.13); hat.add(peak);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.22), m); ridge.position.y = 0.105; hat.add(ridge);
    hat.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // place the hat on the skull in the head bone's frame: measure from the bind pose
    this.model.updateMatrixWorld(true);
    const hp = head.getWorldPosition(new THREE.Vector3());
    const rootInv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const top = hp.clone().applyMatrix4(rootInv).add(new THREE.Vector3(0, 0.072, 0.018));
    const holder = new THREE.Group(); holder.position.copy(top); hat.scale.setScalar(0.9); holder.add(hat);
    // attach keeping the root-space placement
    head.attach(holder);
  }

  setHand(k, v) { const h = this.hands[k]; if (v) { h.t.copy(v); h.has = true; } else h.has = false; }

  // mode: 'walk' | 'crouch' | 'work' | 'talk' | 'idle' | 'cheer'; walkSpeed m/s
  update(dt, { mode = 'idle', walkSpeed = 0, look = null }) {
    this.time += dt;
    // body animation weights
    const want = { idle: 0, idle2: 0, walk: 0, crouch: 0, work: 0, talk: 0, cheer: 0 };
    want[mode in want ? mode : 'idle'] = 1;
    for (const k in this.weights) {
      this.weights[k] += (want[k] - this.weights[k]) * Math.min(1, dt * 5);
      const a = this.actions[k]; if (a) a.setEffectiveWeight(this.weights[k]);
    }
    if (this.actions.walk) this.actions.walk.setEffectiveTimeScale(THREE.MathUtils.clamp(walkSpeed / 1.05, 0.4, 1.6));
    this.mixer.update(dt);
    this.holdPelvis();
    this.ground(Math.min(1, dt * 6));

    // head and eyes follow the work (or the viewer)
    if (look) { this.look.copy(look); this.lookW += (1 - this.lookW) * Math.min(1, dt * 4); } else this.lookW += (0 - this.lookW) * Math.min(1, dt * 3);
    if (this.lookW > 0.01 && this.b.head) {
      const hp = this.b.head.getWorldPosition(_c);
      const fwd = _e.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(_q3)).normalize();
      const des = _end.subVectors(this.look, hp).normalize();
      const ang = fwd.angleTo(des), lim = 1.05;
      if (ang > lim) des.lerpVectors(fwd, des, lim / ang).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(fwd, des);
      const qNeck = new THREE.Quaternion().slerp(q, 0.4);
      if (this.b.neck) deltaBone(this.b.neck, qNeck, this.lookW);
      const qHead = new THREE.Quaternion().slerp(q, 0.6);
      deltaBone(this.b.head, qHead, this.lookW);
    }

    // arms: IK toward hand targets, blended over the animation
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rq), left = new THREE.Vector3(1, 0, 0).applyQuaternion(rq);
    for (const k of ['L', 'R']) {
      const h = this.hands[k], b = this.b[k];
      h.w += ((h.has ? 1 : 0) - h.w) * Math.min(1, dt * 6);
      if (!b.up || h.w < 0.01) { h.init = false; continue; }
      if (!h.init) { b.hand.getWorldPosition(h.cur); h.init = true; }
      if (h.has) h.cur.lerp(h.t, Math.min(1, dt * 10));
      const s = b.up.getWorldPosition(new THREE.Vector3()), e0 = b.fore.getWorldPosition(new THREE.Vector3()), w0 = b.hand.getWorldPosition(new THREE.Vector3());
      const la = s.distanceTo(e0), lb = e0.distanceTo(w0);
      const pole = new THREE.Vector3(0, -1, 0).addScaledVector(left, k === 'L' ? 0.7 : -0.7).addScaledVector(fwd, -0.5);
      solve(s, h.cur, la, lb, pole, _e, _end);
      turnBone(b.up, _a.subVectors(e0, s), _b.subVectors(_e, s), h.w);
      const e1 = b.fore.getWorldPosition(new THREE.Vector3()), w1 = b.hand.getWorldPosition(new THREE.Vector3());
      turnBone(b.fore, _a.subVectors(w1, e1), _b.subVectors(_end, e1), h.w);
    }

    // face: blinking, a soft smile, and the mouth driven by her voice
    this.nextBlink -= dt;
    if (this.nextBlink < 0) { this.blink = 1; this.nextBlink = 2 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const lvl = this.speaking ? this.level : 0;
    this.mouth += (lvl - this.mouth) * Math.min(1, dt * 18);
    this.visemeT += dt * (6 + 6 * lvl);
    const vis = [Math.max(0, Math.sin(this.visemeT)), Math.max(0, Math.sin(this.visemeT * 1.37 + 2)), Math.max(0, Math.sin(this.visemeT * 0.83 + 4))];
    for (const m of this.meshes) {
      const d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
      const set = (n, v) => { const i = d[n]; if (i !== undefined) inf[i] = v; };
      const bl = this.blink > 0.5 ? (1 - this.blink) * 2 : this.blink * 2;
      set('AK_09_EyeBlinkLeft', Math.min(1, bl)); set('AK_10_EyeBlinkRight', Math.min(1, bl));
      set('AK_44_MouthSmileLeft', 0.22); set('AK_45_MouthSmileRight', 0.22);
      set('AK_25_JawOpen', this.mouth * 0.38);
      set('AA_VI_10_aa', this.mouth * vis[0] * 0.7); set('AA_VI_13_O', this.mouth * vis[1] * 0.6); set('AA_VI_11_E', this.mouth * vis[2] * 0.6);
    }
  }

  handWorld(k, out) { return this.b[k].hand.getWorldPosition(out); }
}
