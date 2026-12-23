// Panels and buttons drawn on canvases, for use inside VR.
import * as THREE from 'three';

const FONT = '"Inter", "Helvetica Neue", Helvetica, Arial, sans-serif';

export class CanvasPlane {
  constructor(w, h, ppm = 1100) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(w * ppm); this.canvas.height = Math.round(h * ppm);
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false }));
    this.ppm = ppm;
  }
}

export function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export class Button extends CanvasPlane {
  constructor(label, w, h, onClick, { accent = false } = {}) {
    super(w, h, 900);
    this.label = label; this.onClick = onClick; this.hover = false; this.active = false; this.accent = accent; this.enabled = true;
    this.mesh.userData.button = this;
    this.draw();
  }
  set(label, active) {
    if (label !== undefined) this.label = label;
    if (active !== undefined) this.active = active;
    this.draw();
  }
  setHover(h) { if (h !== this.hover) { this.hover = h; this.draw(); } }
  draw() {
    const { ctx, canvas } = this, W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    rounded(ctx, 3, 3, W - 6, H - 6, H * 0.28);
    ctx.fillStyle = this.active ? '#0aa0a4' : this.accent ? '#16324a' : '#1d2630';
    if (this.hover) ctx.fillStyle = this.active ? '#13c3c7' : '#2c3c4c';
    ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = this.hover ? '#7fe3e6' : 'rgba(255,255,255,0.18)'; ctx.stroke();
    ctx.fillStyle = this.enabled ? '#f2f6f9' : '#6b7884';
    ctx.font = `600 ${Math.round(H * 0.4)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.label, W / 2, H / 2 + 2);
    this.tex.needsUpdate = true;
  }
}

export class InfoPanel extends CanvasPlane {
  constructor(w, h) { super(w, h, 1000); }
  draw(info) {
    const { ctx, canvas } = this, W = canvas.width, H = canvas.height, P = 44;
    ctx.clearRect(0, 0, W, H);
    rounded(ctx, 2, 2, W - 4, H - 4, 36);
    ctx.fillStyle = 'rgba(14,20,27,0.92)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(127,227,230,0.35)'; ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    let y = P + 18;
    ctx.fillStyle = '#7fe3e6'; ctx.font = `600 22px ${FONT}`;
    ctx.fillText(info.brand || 'DAEDALUS · VR BUILD', P, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#9fb0bf';
    ctx.fillText(info.mode, W - P, y);
    ctx.textAlign = 'left';
    y += 50;
    ctx.fillStyle = '#c9d4dd'; ctx.font = `500 30px ${FONT}`;
    ctx.fillText(`${info.chapter}  ·  Step ${info.n} of ${info.total}${info.times === 2 ? '  ·  left and right' : ''}`, P, y);
    y += 60;
    ctx.fillStyle = '#ffffff'; ctx.font = `700 50px ${FONT}`;
    for (const l of wrap(ctx, info.title, W - 2 * P)) { ctx.fillText(l, P, y); y += 58; }
    y += 6;
    ctx.fillStyle = '#dfe7ee'; ctx.font = `400 29px ${FONT}`;
    for (const l of wrap(ctx, info.text, W - 2 * P).slice(0, 7)) { ctx.fillText(l, P, y); y += 39; }
    y += 14;
    if (info.screws.length || info.note) {
      ctx.fillStyle = '#ffb35c'; ctx.font = `600 27px ${FONT}`;
      for (const s of info.screws) { ctx.fillText(`▪ ${s.count} × ${s.size.replace(' x ', '×')} ${s.head} · ${s.key} mm key · ${s.torque} N·m`, P, y); y += 37; }
      if (info.note) { ctx.fillText(`•  ${info.note}`, P, y); y += 37; }
      y += 8;
    }
    ctx.fillStyle = '#8ee6a0'; ctx.font = `500 27px ${FONT}`;
    if (info.draft) { ctx.fillStyle = '#ffd166'; ctx.fillText('Draft order: the arm has no official step guide yet', P, y); y += 36; ctx.fillStyle = '#8ee6a0'; }
    for (const l of wrap(ctx, '✓ Check: ' + info.check, W - 2 * P).slice(0, 3)) { ctx.fillText(l, P, y); y += 36; }

    // status line and progress bars at the bottom
    const by = H - 118;
    ctx.fillStyle = info.yourTurn ? '#ffd166' : '#7fe3e6'; ctx.font = `600 30px ${FONT}`;
    ctx.fillText(info.status, P, by);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; rounded(ctx, P, by + 24, W - 2 * P, 14, 7); ctx.fill();
    ctx.fillStyle = '#0aa0a4'; rounded(ctx, P, by + 24, Math.max(14, (W - 2 * P) * info.stepFrac), 14, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; rounded(ctx, P, by + 52, W - 2 * P, 8, 4); ctx.fill();
    ctx.fillStyle = '#ff9f43'; rounded(ctx, P, by + 52, Math.max(8, (W - 2 * P) * info.buildFrac), 8, 4); ctx.fill();
    ctx.fillStyle = '#9fb0bf'; ctx.font = `500 21px ${FONT}`;
    ctx.fillText(`Whole build: ${Math.round(info.buildFrac * 100)}%   ·   screws in so far: ${info.screwsDone} of ${info.screwsTotal}`, P, by + 90);
    this.tex.needsUpdate = true;
  }
}

export class Label extends CanvasPlane {
  constructor(w, h) { super(w, h, 800); }
  draw(text, color = '#ffffff', bg = 'rgba(10,15,20,0.8)') {
    const { ctx, canvas } = this, W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!text) { this.tex.needsUpdate = true; return; }
    ctx.font = `600 ${Math.round(H * 0.5)}px ${FONT}`;
    const tw = Math.min(W - 8, ctx.measureText(text).width + H * 0.8);
    rounded(ctx, (W - tw) / 2, 4, tw, H - 8, (H - 8) / 2);
    ctx.fillStyle = bg; ctx.fill();
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2 + 2);
    this.tex.needsUpdate = true;
  }
}
