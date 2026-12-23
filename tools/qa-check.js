// Quality checks for the choreography. In the browser console on the app:
//   const qa = await import('./tools/qa-check.js'); qa.run()
// Reports, for the loaded robot: technicians closer than 0.5 m, walking faster than 1.5 m/s (a jump),
// standing in furniture, the robot or the viewer's space, and parts trolleys parked in furniture.
export function run() {
  const a = window.__app, { BENCH, CART } = a, TL = a.TL(), ST = a.STEPS(), kit = a.S.kit;
  const out = { close: [], fast: [], inside: [], viewer: [], trolley: [] };
  const inBox = (p, B, m) => p.x > B.x0 - m && p.x < B.x1 + m && p.z > B.z0 - m && p.z < B.z1 + m;
  ST.forEach((st, si) => {
    const tl = TL[si]; let prev = null, md = 9;
    for (let t = 0; t <= tl.total; t += 0.05) {
      const p = [0, 1].map(w => a.posAt(tl, w, t));
      if (prev) for (const w of [0, 1]) { const v = Math.hypot(p[w].x - prev[w].x, p[w].z - prev[w].z) / 0.05; if (v > 1.5) out.fast.push([si + 1, +t.toFixed(2), w, +v.toFixed(1)]); }
      prev = p;
      md = Math.min(md, Math.hypot(p[0].x - p[1].x, p[0].z - p[1].z));
      for (const w of [0, 1]) {
        const q = p[w];
        if (inBox(q, BENCH, 0.05) || inBox(q, CART, 0.05)) out.inside.push([si + 1, +t.toFixed(1), w, 'table']);
        if (kit === 'humanoid' && Math.abs(q.z) < 0.3 && q.x > -0.32 && q.x < 0.32) out.inside.push([si + 1, +t.toFixed(1), w, 'robot']);
        if (kit === 'humanoid' && Math.abs(Math.abs(q.z) - 0.95) < 0.3 && q.x > -0.88 && q.x < -0.57) out.inside.push([si + 1, +t.toFixed(1), w, 'stand']);
        if (kit === 'arm' && Math.abs(q.z) < 0.47 && Math.abs(q.x) < 0.47) out.inside.push([si + 1, +t.toFixed(1), w, 'arm table']);
        if ((q.x > 1.0 && Math.abs(q.z) < 0.75) || (q.x > 0.8 && q.x < 1.25 && q.z > 0.65 && q.z < 1.35)) out.viewer.push([si + 1, +t.toFixed(1), w]);
      }
    }
    if (md < 0.5) out.close.push([si + 1, +md.toFixed(2)]);
    for (const act of tl.acts) if (act.info) for (const w of [0, 1]) {
      const t = act.info[w].trolley; if (!t) continue;
      const bad = inBox(t, BENCH, 0.25) || inBox(t, CART, 0.25) || (kit === 'humanoid' && Math.abs(t.z) < 0.55 && Math.abs(t.x) < 0.55) || (kit === 'arm' && Math.abs(t.z) < 0.62 && Math.abs(t.x) < 0.62);
      if (bad) out.trolley.push([si + 1, w, +t.x.toFixed(2), +t.z.toFixed(2)]);
    }
  });
  for (const k in out) { const seen = new Set(); out[k] = out[k].filter(x => { const key = x.slice(0, 2).join(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 12); }
  return out;
}
