// Decides which building stands where. Pure data, no graphics.
import { island, edge, walk, at, heading, height, rng, CROSS, CITY_END, lerp, smooth } from '../track.js';

export const W = 3.6, H = 3.5, H0 = 4.6;
const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const pal = (...a) => a.map(hex);
// ground, storeys, top, texture layer, wall colours
export const STYLES = {
  arcade: { g: ['a0'], m: ['a1', 'a2'], top: 'a9', topH: 1.75, layer: 1, wall: pal('#e9cfa0', '#e8b89a', '#d8dccb', '#ead9bd', '#c9d8d6', '#e3a98c'), trim: pal('#f3ecdd', '#efe6d2'), floors: [2, 4] },
  stone: { g: ['a0'], m: ['a2', 'a1'], top: 'a9', topH: 1.75, layer: 0, wall: pal('#efe2c8', '#e6d3b1', '#f1e8d6'), trim: pal('#f4ecdc'), floors: [3, 5] },
  painted: { g: ['b0'], m: ['b1', 'b2'], top: 'b9', topH: 1.15, layer: 1, wall: pal('#e2b04a', '#7fb7b0', '#e58d6f', '#d9d2bf', '#a9c28c', '#d98ea0', '#8fb3cf', '#efd9a7'), trim: pal('#f2ead9', '#d9cdb6', '#fbf4e6'), floors: [2, 5] },
  brick: { g: ['c0'], m: ['c1'], top: 'c9', topH: 1.6, layer: 2, wall: pal('#ffffff', '#e9d6c8', '#d8b9a6'), trim: pal('#d9cdb8', '#c9b99d'), floors: [2, 5] },
  deco: { g: ['b0'], m: ['d1', 'd2'], top: 'd9', topH: 2, layer: 1, wall: pal('#f0dcc0', '#f2b8a2', '#bfe0d6', '#f3e3a9', '#d7e6ea'), trim: pal('#fbf3e2', '#7ab8b0', '#e98b6d'), floors: [3, 6] },
  glass: { g: ['e0'], m: ['e1'], top: 'e9', topH: 2.4, layer: 3, wall: pal('#cfd4d2', '#b8c4c6'), trim: pal('#dcdcd6'), floors: [7, 13] },
  precast: { g: ['e0'], m: ['e2'], top: 'e9', topH: 2.4, layer: 3, wall: pal('#d9d2c4', '#cfc3b2', '#e4dccd'), trim: pal('#dcdcd6'), floors: [5, 9] },
};
const FRAMES = pal('#12494f', '#7a2a18', '#2c5a3c', '#23262b', '#f1ead8', '#1f4d7a', '#5a3a22', '#c98a1d'), CLOTH = pal('#d8432a', '#0f6f73', '#e0a12c', '#e8e0cf', '#7c2c4a', '#2f6b46', '#e87a5d');
const LAYER_TILE = { 0: 3.2, 1: 4, 2: 1.6, 3: 4 };

/** What each district leans towards, by distance along the route. */
function mix(s) {
  if (s < 470) return [['arcade', 5], ['stone', 4], ['painted', 2], ['deco', 1]];
  if (s < 900) return [['stone', 3], ['arcade', 3], ['deco', 3], ['precast', 2]];
  if (s < 1420) return [['painted', 6], ['deco', 3], ['arcade', 2], ['brick', 1]];
  if (s < 2050) return [['deco', 3], ['painted', 3], ['precast', 3], ['glass', 3], ['stone', 1]];
  if (s < 2500) return [['glass', 3], ['precast', 3], ['brick', 3], ['deco', 2]];
  return [['brick', 6], ['painted', 2]];
}
export function layout() {
  const r = rng(20260), pick = (a) => a[Math.floor(r() * a.length)], blds = [], ins = {}; const put = (t, b, x, y, z, rot = 0, sx = 1, sy = 1, sz = 1, o = {}) => (ins[t] ||= []).push({ b: b.i, s: b.s, x, y, z, rot, sx, sy, sz, seed: r(), sign: o.sign ?? 0, row: o.row ?? 0 });
  const rows = { 1: [], '-1': [] }; let sign = 0, last = '';
  for (const sd of [1, -1]) {
    let s = 6;
    while (s < CITY_END - 34) {
      const c = CROSS.find((q) => s < q + 8 && s + 26 > q - 8); let room = c ? c - 8 - s : 60; if (room < 9) { s = c + 8.4; continue; }
      if (s > 2705) { s += 26; continue; }                    // open waterfront before the bridge
      const w = mix(s), tot = w.reduce((a, b) => a + b[1], 0); let k = r() * tot, name = w[0][0]; for (const [n, q] of w) { k -= q; if (k <= 0) { name = n; break; } } if (name === last && r() < 0.6) name = pick(w)[0]; last = name;
      const S = STYLES[name]; let bays = Math.min(name === 'glass' ? 5 : 3 + Math.floor(r() * 3), Math.max(2, Math.floor((room - 0.2) / W))); const sx = 1, width = bays * W, sc = s + width / 2 + 0.08;
      // the sunny side of the street gets the tall fronts, the other side stays low enough to let light in
      const tall = sd < 0 ? 1 : 0.55, gate = Math.abs(sc - 610) < 150 ? 0.7 : 1; let fl = Math.max(1, Math.round(lerp(S.floors[0], S.floors[1], r()) * tall * gate)); if (name === 'glass' && sd > 0 && r() < 0.5) fl = 4;
      const deep = 3 + Math.floor(r() * 2), dF = edge(sc) + walk(sc), ang = heading(sc) - (sd * Math.PI) / 2, O = at(sc, sd * dF, 0.2), tall0 = H0 + fl * H;
      const b = { i: blds.length, s: sc, sd, d: sd * dF, O: [O.x, O.y, O.z], ang, w: width, h: tall0 + S.topH, body: tall0, dep: deep * W, layer: S.layer, tile: LAYER_TILE[S.layer], wall: pick(S.wall), trim: pick(S.trim), frame: name === 'glass' || name === 'precast' ? hex('#2b3134') : pick(FRAMES), cloth: pick(CLOTH), seed: r(), style: name, bays, fl, first: true }; blds.push(b); rows[sd].push(b);
      const g = pick(S.g), a = pick(S.m), alt = pick(S.m), pat = Math.floor(r() * 3);
      for (let i = 0; i < bays; i++) {
        const x = (i - (bays - 1) / 2) * W; put(g, b, x, 0, 0, 0, sx, 1, 1, { sign: sign++ % 32 });
        for (let f = 0; f < fl; f++) { const m = S.m.length < 2 ? a : pat === 0 ? S.m[f % S.m.length] : pat === 1 ? S.m[(i + f) % S.m.length] : f === 0 ? alt : a; put(m, b, x, H0 + f * H, 0, 0, sx, 1, 1, { row: f + 1 }); put('fl', b, x, H0 + f * H, 0, 0, sx, 1, 1, { row: f + 1 }); }
        put(S.top, b, x, tall0, 0, 0, sx, 1, 1, { row: fl + 1 });
      }
      for (let i = 0; i < bays; i++) for (let j = 0; j < deep; j++) put('rf', b, (i - (bays - 1) / 2) * W, tall0 + 0.02, -j * W, 0, 1, 1, 1, { row: fl + 1 });
      const back = -b.dep, R = r();
      if (name === 'glass') { put('acs', b, (r() - 0.5) * (width - 5), tall0, back * 0.55, 0, 1, 1, 1, { row: fl + 1 }); if (r() < 0.5) put('mast', b, (r() - 0.5) * (width - 4), tall0, back * 0.7, 0, 1.2, 1.4, 1.2, { row: fl + 1 }); }
      else { if (R < 0.75) put('stair', b, (r() - 0.5) * (width - 4), tall0, back * 0.62, 0, 1, 1, 1, { row: fl + 1 }); if (r() < 0.8) put('tank', b, (r() < 0.5 ? -1 : 1) * (width / 2 - 1.6), tall0, back * (0.3 + 0.4 * r()), r() * 6, 1, 1, 1, { row: fl + 1 }); if (r() < 0.35) put('acs', b, (r() - 0.5) * (width - 4), tall0, back * 0.35, 0, 0.8, 0.8, 0.8, { row: fl + 1 }); if (r() < 0.16) put('mast', b, (r() - 0.5) * (width - 3), tall0, back * 0.5, r(), 0.8, 0.9, 0.8, { row: fl + 1 }); if (r() < 0.15 && bays > 2) { b.poster = Math.floor(r() * 6); put('bill', b, 0, tall0 + S.topH * 0.6, -1.2, 0, 1, 1, 1, { sign: 100 + b.poster, row: fl + 1 }); } }
      b.gap = c && room - width < 9; s += width + (r() < 0.12 && !b.gap ? 3.2 : 0.16);
    }
  }
  // side walls only where a neighbour does not hide them
  for (const sd of [1, -1]) rows[sd].forEach((b, k) => {
    for (const q of [-1, 1]) {
      const o = rows[sd][k + q], near = o && Math.abs(Math.abs(o.s - b.s) - (o.w + b.w) / 2) < 1, from = near ? o.h : 0, side = q * (sd > 0 ? -1 : 1);   // local x runs backwards on the right
      for (let f = -1; f < b.fl; f++) { const y = f < 0 ? 0 : H0 + f * H, h = f < 0 ? H0 : H; if (y + h < from) continue; for (let i = 0; i < Math.round(b.dep / W); i++) { const z = -(i + 0.5) * W, glassy = b.style === 'glass'; put(glassy ? (f < 0 ? 'e0' : 'e1') : f < 0 || (i * 7 + f * 3 + b.i) % 5 === 0 ? 's0' : 's1', b, (side * b.w) / 2, y, z, side, 1, glassy ? 1 : h / H, 1, { row: f + 1 }); } }
    }
  });
  // a second line of plain blocks fills the skyline
  const far = [];
  for (const sd of [1, -1]) for (const [d0, d1, step, h0, h1, n] of [[34, 52, 23, 12, 34, 1], [66, 100, 31, 16, 52, 1], [130, 210, 46, 14, 66, 1]]) for (let s = 0; s < CITY_END - 60; s += step * (0.8 + r() * 0.5)) {
    if (CROSS.some((c) => Math.abs(c - s) < 11) && d0 < 60) continue; if (s > 2690) continue; const d = edge(s) + walk(s) + lerp(d0, d1, r()), O = at(s, sd * d, -0.6), mid = 0.55 + 0.75 * smooth(1300, 2100, s) * (1 - smooth(2350, 2650, s)), h = lerp(h0, h1, r() ** 2.2) * mid * (sd > 0 ? 0.72 : 1) + 7, S = STYLES[pick(['painted', 'painted', 'deco', 'precast', 'glass', 'brick'])];
    far.push({ s, sd, d: sd * d, O: [O.x, O.y, O.z], ang: heading(s) - (sd * Math.PI) / 2 + (r() - 0.5) * 0.3, w: 11 + r() * 13, h, body: h, dep: 11 + r() * 9, layer: S.layer, tile: LAYER_TILE[S.layer], wall: pick(S.wall), trim: pick(S.trim), frame: pick(FRAMES), cloth: pick(CLOTH), seed: r(), style: 'far', first: false });
  }
  blds.sort((a, b) => a.s - b.s); const map = new Map(); blds.forEach((b, k) => { map.set(b.i, k); }); for (const L of Object.values(ins)) { for (const q of L) q.b = map.get(q.b); L.sort((a, b) => a.s - b.s); } blds.forEach((b, k) => { b.i = k; });
  far.sort((a, b) => a.s - b.s); far.forEach((b, k) => { b.i = blds.length + k; });
  return { blds, far, ins };
}
export { height, island };
