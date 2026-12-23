// Voices (pre-recorded neural TTS, played from each technician's head), workshop sounds made on the fly, and room tone.
import * as THREE from 'three';

export class Sound {
  constructor(camera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    this.voices = [];
    this.base = 'assets/voice/';
    this.pool = []; this.poolI = 0;
    this.started = false;
    this.buf = {
      clank: this.make(0.45, (t, r) => Math.exp(-t * 14) * (Math.sin(2 * Math.PI * 1180 * t) * 0.35 + Math.sin(2 * Math.PI * 2710 * t) * 0.22 + Math.sin(2 * Math.PI * 4130 * t) * 0.12) + Math.exp(-t * 30) * (Math.sin(2 * Math.PI * (130 - 70 * t) * t) * 0.8 + r() * 0.3)),
      thud: this.make(0.35, (t) => Math.exp(-t * 22) * Math.sin(2 * Math.PI * (150 - 60 * t) * t) * 0.8 + Math.exp(-t * 60) * Math.sin(2 * Math.PI * 620 * t) * 0.15),
      tick: this.make(0.05, (t) => Math.exp(-t * 110) * Math.sin(2 * Math.PI * 2400 * t) * 0.5),
      ratchet: this.make(0.25, (t, r) => { const k = (t * 40) % 1; return Math.exp(-k * 25) * r() * 0.35; }),
      step: this.make(0.12, (t, r) => Math.exp(-t * 45) * (r() * 0.25 + Math.sin(2 * Math.PI * 80 * t) * 0.5)),
      lift: this.make(0.3, (t, r) => Math.sin(Math.PI * t / 0.3) * r() * 0.12),
      click: this.make(0.03, (t, r) => Math.exp(-t * 200) * Math.sin(2 * Math.PI * 2000 * t) * 0.5),
    };
  }

  make(dur, fn) {
    const sr = this.ctx.sampleRate, n = Math.floor(sr * dur), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    let seed = 1; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
    let lp = 0;
    for (let i = 0; i < n; i++) { const v = fn(i / sr, r); lp += (v - lp) * 0.6; d[i] = lp; }
    return b;
  }

  setScene(scene) {
    for (let i = 0; i < 10; i++) { const o = new THREE.Object3D(); const a = new THREE.PositionalAudio(this.listener); a.setRefDistance(1.2); a.setRolloffFactor(1.2); o.add(a); scene.add(o); this.pool.push({ o, a }); }
  }

  unlock() {
    if (this.ctx.state !== 'running') this.ctx.resume();
    if (this.started) return;
    this.started = true;
  }

  attachVoices(avatars) {
    for (const av of avatars) {
      const el = new Audio(); el.preload = 'auto'; el.crossOrigin = 'anonymous';
      if ('preservesPitch' in el) el.preservesPitch = true;
      const pa = new THREE.Audio(this.listener);      // steady level wherever she stands: narration must be clear
      pa.setMediaElementSource(el);
      pa.setVolume(1.0);
      const an = new THREE.AudioAnalyser(pa, 128);
      this.voices.push({ el, pa, an, on: false });
    }
  }
  setBase(b) { this.base = b; }
  preload(ids) { for (const id of ids) fetch(this.base + id + '.m4a?v=' + (this.build || '')).catch(() => {}); }

  say(id, who, rate = 1) {
    const v = this.voices[who]; if (!v) return;
    this.unlock();
    v.el.src = this.base + id + '.m4a?v=' + (this.build || '');
    v.el.playbackRate = rate;
    v.on = true;
    v.el.play().catch(() => { v.on = false; });
  }
  isSpeaking(w) { const v = this.voices[w]; return !!v && v.on && !v.el.paused && !v.el.ended; }
  anySpeaking() { return this.voices.some((v, i) => this.isSpeaking(i)); }
  level(w) { const v = this.voices[w]; if (!v || !this.isSpeaking(w)) return 0; return Math.min(1, v.an.getAverageFrequency() / 70); }
  stopVoices() { for (const v of this.voices) { v.on = false; v.el.pause(); } }
  pauseVoices() { for (const v of this.voices) v.el.pause(); }
  resumeVoices(rate) { for (const v of this.voices) if (v.on && v.el.src && !v.el.ended) { v.el.playbackRate = rate; v.el.play().catch(() => {}); } }
  setRate(rate) { for (const v of this.voices) v.el.playbackRate = rate; }

  play(buf, pos, vol = 1, rate = 1) {
    if (!this.started || !this.pool.length || !pos) return;
    const p = this.pool[this.poolI++ % this.pool.length];
    if (p.a.isPlaying) p.a.stop();
    p.o.position.copy(pos);
    p.a.setBuffer(buf); p.a.setVolume(vol); p.a.setPlaybackRate(rate);
    p.a.play();
  }
  seat(pos, heavy) { this.play(this.buf.thud, pos, heavy ? 0.45 : 0.3); }
  screw(pos) { if (this.screwGate > performance.now()) return; this.screwGate = performance.now() + 260; this.play(this.buf.tick, pos, 0.22); }
  lift() {}
  footstep() {}
  click() { if (!this.started) return; const a = new THREE.Audio(this.listener); a.setBuffer(this.buf.click); a.setVolume(0.4); a.play(); }
}
