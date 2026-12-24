// Decides what stands where. Everything is in road coordinates.
import { edge, island, walk, half, heading, height, at, rng, CROSS, CITY_END, PORT, COAST, GAP, PARK, smooth } from '../track.js';

import { HOLES } from '../game/plan.js';
import { trench, groundAt } from './land.js';

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2); };
const CARS = ['#d9d6cd', '#b9bcbd', '#7d1f22', '#1d5a63', '#c98f2b', '#e6e1d4', '#2b3440', '#5e7a68', '#b5492f'].map(hex), CRATES = ['#a4382a', '#1b6a6d', '#c88a24', '#24406a', '#8f9594', '#dcd8cc', '#33663f', '#c4602f', '#6d2438'].map(hex), PAINT = ['#12343b', '#2f5a3c', '#5c1420', '#1f2f4d'].map(hex);
const yellow = hex('#f0ad14'), black = hex('#1b1d1f'), cream = hex('#efe4cd'), red = hex('#b5301e'), teal = hex('#12747a'), white = hex('#ece8df');

export function street() {
  const r = rng(2026), pick = (a) => a[Math.floor(r() * a.length)], items = {}, wires = [], solids = [], taken = [];
  const put = (type, s, d, o = {}) => { const q = { type, s, d, h: o.h || 0, yaw: o.yaw || 0, sc: o.sc || [1, 1, 1], a: o.a || white, b: o.b || cream, c: o.c || red, sign: o.sign ?? 0, haz: o.haz || 0, stay: o.stay, seed: 0.05 + r() * 0.9 }; (items[type] ||= []).push(q); if (o.solid) solids.push({ q, s, d, hw: o.solid[0], hl: o.solid[1], yaw: q.yaw, mass: o.solid[2], soft: o.solid[3] || 0 }); return q; };
  const free = (s, w) => !CROSS.some((c) => Math.abs(c - s) < w + 8.4), face = (sd) => (-sd * Math.PI) / 2, clear = (s, d, w) => !taken.some((t) => Math.abs(t[0] - s) < w + t[2] && Math.abs(t[1] - d) < 1.4), claim = (s, d, w) => taken.push([s, d, w]);
  const gant = [[395, 240, 246], [1040, 241, 247], [1575, 242, 248], [1978, 243, 249], [2668, 244, 250], [2842, 252, 253], [3318, 245, 251]]; for (const [s] of gant) for (const sd of [-1, 1]) claim(s, sd * (edge(s) + 2.8), 1.5);
  const sky = [[812, 254], [1512, 255]]; for (const [s] of sky) for (const sd of [-1, 1]) claim(s + 3, sd * (edge(s) + 1), 7);
  for (const c of CROSS) for (const sd of [-1, 1]) { const s = c - 8.7; put('signal', s, sd * (edge(s) + 0.6), { yaw: Math.PI, sc: [sd, 1, 1], solid: [0.25, 0.25, 0.5] }); claim(s, sd * (edge(s) + 0.6), 2); for (const q of [-8.6, -7.4, 7.4, 8.6]) put('boll', c + q + (q < 0 ? 0 : 0.4), sd * (edge(c) + 0.45)); }
  // lamps, then trees between them
  for (let s = 30, i = 0; s < 2890; s += 13, i++) for (const sd of [-1, 1]) {
    const e = edge(s), d = sd * (e + 0.62), old = s < 1420; if (!free(s, 2) || !clear(s, sd * (e + 1), 1)) continue;
    if ((i + (sd > 0 ? 1 : 0)) % 2 === 0) put(old ? 'lampa' : 'lampb', s, d, { yaw: old ? 0 : face(sd), solid: [0.2, 0.2, 0.6] });
    else if (s < 2780 && r() < 0.86 && !(s > 1138 && s < 1386) && Math.abs(s - 604) > 12 && Math.abs(s - 1990) > 16) { const k = s < 480 ? (i % 4 < 2 ? 'palm' : 'tree') : s < 1000 ? pick(['tree', 'treeb', 'tree']) : s < 1500 ? pick(['palmyra', 'palm', 'treeb']) : s < 2050 ? pick(['tree', 'treeb']) : pick(['palm', 'palm', 'tree']); const z = 0.82 + r() * 0.36; if (free(s, 5)) put(k, s, sd * (e + 1.05), { yaw: r() * 6.28, sc: [z, z * (0.9 + r() * 0.25), z], solid: [0.3, 0.3, 3] }); }
  }
  // the island gardens
  for (let s = 512; s < 726; s += 9) { const w = island(s); if (w < 2.4) continue; put(pick(['palm', 'palmyra', 'tree']), s + r() * 4, (r() - 0.5) * w * 0.7 * (Math.abs(s - 612) < 46 ? 0 : 1) + (Math.abs(s - 612) < 46 ? (r() < 0.5 ? -1 : 1) * (w - 1.4) : 0), { yaw: r() * 6.28 }); for (const sd of [-1, 1]) put('hedge', s + 3, sd * (w - 0.7), { yaw: Math.PI / 2 }); }
  // pavement life
  for (let s = 24; s < 2700; s += 7.5) for (const sd of [-1, 1]) {
    const e = edge(s); if (!free(s, 3)) continue; const k = r(), d = sd * (e + 1.5);
    if (k < 0.10 && clear(s, sd * (e + 2), 2)) { put('bench', s, sd * (e + 1.3), { yaw: face(sd) + Math.PI, a: pick(PAINT), solid: [0.35, 1, 0.12, 1] }); }
    else if (k < 0.18) put('bin', s, sd * (e + 0.7), { b: pick(PAINT), solid: [0.25, 0.25, 0.04, 1] });
    else if (k < 0.24 && clear(s, sd * (e + 2), 3)) { put('kiosk', s, sd * (e + 2.35), { yaw: face(sd), b: pick(PAINT), sign: 221 + Math.floor(r() * 5), solid: [0.9, 1.3, 0.5, 1] }); claim(s, sd * (e + 2), 3); }
    else if (k < 0.32) { put('cart', s, sd * (e + 1.7), { yaw: face(sd) + Math.PI / 2, b: pick([teal, yellow, red]), solid: [0.65, 0.95, 0.12, 1] }); }
    else if (k < 0.42) for (let i = 0; i < 4; i++) put('scoot', s + i * 0.75, sd * (e + 0.95), { yaw: face(sd) + 0.25 + r() * 0.1, a: pick(CARS), solid: [0.3, 0.8, 0.12, 1] });
    else if (k < 0.45) put('post', s, sd * (e + 0.65), { solid: [0.25, 0.25, 0.1, 1] });
    else if (k < 0.52 && s > 480) put('hedge', s, sd * (e + 0.9), { yaw: face(sd), solid: [0.35, 1.1, 0.4, 1] });
    if (r() < 0.012 && clear(s, sd * (e + 2), 5)) { put('stop', s, sd * (e + 1.6), { yaw: face(sd), sign: 100 + Math.floor(r() * 6), solid: [0.8, 2, 0.5, 1] }); claim(s, sd * (e + 2), 4); }
  }
  // parked along both kerbs, with gaps
  const vehicle = (s, d, yaw, haz, big) => {
    const k = r(), t = big || (k < 0.30 ? 'hatch' : k < 0.56 ? 'sedan' : k < 0.82 ? 'auto' : k < 0.95 ? 'van' : 'truck'), size = { hatch: [0.85, 1.86, 1], sedan: [0.9, 2.2, 1.25], auto: [0.7, 1.35, 0.42], van: [0.8, 1.75, 1.15], truck: [1.2, 3.7, 5], bus: [1.3, 5.3, 8] }[t];
    const o = t === 'auto' ? { a: yellow, b: pick([black, hex('#1d4a35'), black, yellow, hex('#1d4a35')]) } : t === 'bus' ? { a: pick([teal, red, hex('#2f6a45')]), sign: 216 + Math.floor(r() * 3) } : t === 'truck' ? { a: pick([hex('#d06a1e'), teal, hex('#24406a')]), b: yellow, c: red, sign: 219 + Math.floor(r() * 2) } : { a: pick(CARS) }; put(t, s, d, { ...o, yaw, haz, solid: size });
  };
  for (const sd of [-1, 1]) for (let s = 70 + r() * 20; s < 2760;) { const e = edge(s); if (free(s, 4) && !(s > 2700) && r() < 0.62) { vehicle(s, sd * (e - 1.15), (sd > 0 ? Math.PI : 0) + (r() - 0.5) * 0.06, 0); s += 5.4 + r() * 1.6; } else s += 6 + r() * 14; }
  // left in the lanes with their hazards on. There is always a way past.
  const lanes = []; let last = 0; for (let s = 190; s < 2740; s += 46 + r() * 44) {
    if (HOLES.some((h) => s > h.s - 20 && s < h.s + h.len + 16) || gant.some((g) => Math.abs(g[0] - s) < 18) || Math.abs(s - 1240) < 70 || (s > 2040 && s < 2520 && r() < 0.45)) continue; const is = island(s), w = half(s), n = s > 900 && r() < 0.34 ? 2 : 1, side = r() < 0.5 ? -1 : 1, lane = -last || side; last = lane;
    for (let i = 0; i < n; i++) { const sd = i ? -lane : lane, d = is > 3 ? sd * (is + 1.6 + r() * (w - 4.6)) : sd * (1.4 + r() * (w - 5.0)); const big = r() < 0.13 && s > 800 ? (r() < 0.55 ? 'bus' : 'truck') : null; vehicle(s + i * (9 + r() * 7), d, (sd > 0 ? Math.PI : 0) + (r() - 0.5) * (big ? 0.5 : 1.3), 1, big); lanes.push(s); }
  }
  for (const [s, a, b] of gant) put('gantry', s, 0, { yaw: Math.PI, sign: a, c: [b, 0, 0] });
  for (const [s, sg] of sky) for (const sd of [-1, 1]) { const x = sd * (edge(s) + 2.6); put('skyw', s, x, { yaw: Math.PI, sc: [sd, 1, 1], sign: sg, a: teal }); put('skyp', s, x, { yaw: Math.PI, sc: [sd, 1, 1], a: teal }); }
  { const s = 1330, sd = 1; put('mastt', s, sd * (edge(s) + walk(s) + 13), {}); }
  // the bridge is closed. You are not stopping
  for (let i = 0; i < 9; i++) put('cone', 2858 + Math.abs(i - 4) * 1.4, (i - 4) * 1.55, { c: hex('#e0571c'), solid: [0.25, 0.25, 0.02, 1] }); for (const d of [-5.4, -1.8, 1.8, 5.4]) put('jersey', 2878, d, { yaw: Math.PI / 2, c: red, solid: [1.5, 0.3, 0.08, 1] });
  // poles and what hangs from them
  const ropes = (s0, s1, d, step) => { let p = null; for (let s = s0; s < s1; s += step) { if (!free(s, 0)) continue; const x = d * (edge(s) + 1.9); put('pole', s, x, { solid: [0.25, 0.25, 3] }); if (p) for (const [o, h] of [[-1, 8.35], [-0.45, 8.35], [0.45, 8.35], [1, 8.35], [-0.8, 7.65], [0.8, 7.65]]) wires.push({ a: [p[0], p[1] - o * 1.02, h], b: [s, x - o * 1.02, h], sag: 0.55 + r() * 0.5, w: 0.014 }); if (r() < 0.8) wires.push({ a: [s, x, 6.4], b: [s + 6 * (r() - 0.3), -d * (edge(s) + walk(s)), 6.2 + r() * 2.5], sag: 0.7, w: 0.011 }); p = [s, x]; } };
  ropes(66, 470, -1, 31); ropes(880, 1500, 1, 29); ropes(2070, 2660, -1, 30);
  for (let s = 92; s < 2660; s += 37 + r() * 40) { if (Math.abs(s - 1240) < 120 || (s > 470 && s < 760) || (s > 2030 && s < 2500 && r() < 0.6)) continue; const w = edge(s) + walk(s) - 0.1, h = 6.6 + r() * 2.6; wires.push({ a: [s, -w, h], b: [s + (r() - 0.5) * 9, w, h + (r() - 0.5) * 1.6], sag: 1.1 + r() * 0.5, w: 0.012, flags: r() < 0.72 ? 1 : 2 }); }
  bridge(put, r, wires); port(put, r, pick, wires); shore(put, r, pick); beach(put, r, pick);
  return { items, wires, solids };
}

function bridge(put, r, wires) {
  const steel = hex('#1d6f78'); for (let s = CITY_END + 13; s < GAP[0]; s += 12) put('deck', Math.min(s, GAP[0] - 6.2), 0, { a: steel }); for (let s = GAP[1] + 6.2; s < PORT[0] + 38; s += 12) put('deck', s, 0, { a: steel });
  for (const [s, f] of [[2924, -1], [3026, 1]]) { put('pylon', s, 0, { a: steel }); for (const x of [-1, 1]) for (let i = 1; i < 9; i++) { const c = s + f * i * 4.6; wires.push({ a: [s, x * 3.1, 39 - i * 1.05], b: [c, x * 7.9, 0.4], sag: 0.25, w: 0.045 }); const g = s - f * i * 3.1, over = f < 0 ? g > GAP[0] - 1 : g < GAP[1] + 1; wires.push({ a: [s, x * 3.1, 39 - i * 1.05], b: over ? [s - f * (6 + i * 2.2), x * (7 + r() * 2), 6 - i * 2.6 - r() * 6] : [g, x * 7.9, 0.4], sag: over ? 3 + r() * 4 : 0.25, w: 0.045 }); } }
}
function port(put, r, pick, wires) {
  const [a, b] = PORT, F = Math.PI / 2;
  for (const sd of [-1, 1]) for (let s = a + 92; s < COAST - 40; s += 12.75) {
    if (sd > 0 && s > 3600) continue; if (Math.abs(s - 3318) < 7 || Math.abs(((s - a) % 118) - 60) < 9) continue; const near = edge(s) + walk(s) + 2.1, far = 8;
    for (let k = 0; k < far; k++) { const top = Math.max(1, Math.round((k < 2 ? 1.2 : 2.4) + r() * (k < 2 ? 2.2 : 3))); for (let h = 0; h < top; h++) if (r() < 0.86) put('box40', s + (r() - 0.5) * 0.12, sd * (near + k * 2.62), { h: h * 2.6 + 0.12, yaw: r() < 0.5 ? 0 : Math.PI, a: pick(CRATES), sign: 200 + Math.floor(r() * 16) }); else { put('box20', s - 3.1, sd * (near + k * 2.62), { h: h * 2.6 + 0.12, a: pick(CRATES), sign: 200 + Math.floor(r() * 16) }); put('box20', s + 3.1, sd * (near + k * 2.62), { h: h * 2.6 + 0.12, yaw: Math.PI, a: pick(CRATES), sign: 200 + Math.floor(r() * 16) }); } }
  }
  for (const [s, d] of [[3166, -24], [3284, 24], [3402, -24], [3520, 24]]) put('rtg', s, d, { a: hex('#e2a022') });
  for (const [s, c] of [[3230, '#1c6f8a'], [3318, '#c9512a'], [3398, '#1c6f8a'], [3520, '#c9512a']]) put('crane', s, 66, { a: hex(c) }); put('ship', 3360, 92.5, { a: hex('#22405f'), b: hex('#8c2a1c'), c: hex('#d06a1e'), yaw: 0 }); put('ship', 3560, -230, { a: hex('#6d2438'), b: hex('#22405f'), yaw: 2.6 });
  for (const [s, sd, sg] of [[3074, -1, 211], [3074, 1, 226], [3645, 1, 228], [3664, 1, 231]]) put('ware', s, sd * 28, { yaw: -sd * F, a: pick(CRATES), sign: sg === 211 ? 227 : sg }); for (const [s, d] of [[3618, 62], [3634, 62], [3650, 62], [3626, 77], [3642, 77]]) put('silo', s, d);
  for (let s = a + 50; s < COAST; s += 27) for (const sd of [-1, 1]) put('lampb', s, sd * (edge(s) + 1), { yaw: -sd * F, solid: [0.2, 0.2, 0.6] }); for (let i = 0; i < 7; i++) put('tug', 3090 + i * 88 + r() * 30, 112 + r() * 60, { h: -99, a: pick(CRATES), b: pick(PAINT), yaw: r() * 6.28 });
}
// the fishing beach between the last house and the bridge
const HULLS = ['#0f6f8a', '#c8432a', '#e0a12c', '#2f7a52', '#e8e0cf', '#1d3f73', '#d96a4a', '#5aa7a0'].map(hex);
function beach(put, r, pick) {
  const down = (type, s, d, o = {}) => { const gone = Math.abs(d) < trench(s); put(type, s, d, { ...o, h: (gone ? 0 : groundAt(s, d) - height(s) - (Math.abs(d) < 60 ? 0.2 : 0.05)) + (o.h || 0), stay: !gone }); };
  for (const sd of [-1, 1]) {
    // boats in rows, bows to the water, each a little out of line
    for (const [d, a, b, step] of sd > 0 ? [[19, 2714, 2866, 6.4], [30.5, 2722, 2872, 5.8], [47, 2706, 2868, 6.6], [59, 2730, 2858, 7]] : [[20, 2742, 2868, 7.4], [33, 2726, 2860, 6.6], [52, 2712, 2850, 7.6]]) for (let s = a + r() * 4; s < b; s += step * (0.8 + r() * 0.5)) { if (r() < 0.2) continue; const z = 1.05 + r() * 0.75; down('vallam', s, sd * (d + (r() - 0.5) * 3.4), { h: 0.24 * z, yaw: (sd * Math.PI) / 2 + (r() - 0.5) * 0.5, sc: [z, z, z], a: pick(HULLS), b: pick(HULLS) }); }
    // stalls facing the road, with a cart or a bench beside them
    for (let s = 2720 + r() * 10; s < 2850; s += 24 + r() * 16) { const d = sd * (edge(s) + walk(s) + 2.4); down('kiosk', s, d, { yaw: (-sd * Math.PI) / 2 + (r() - 0.5) * 0.2, b: pick(PAINT), sign: 221 + Math.floor(r() * 5) }); if (r() < 0.6) down('cart', s + 4.2, d + sd * 0.4, { yaw: r() * 6.28, b: pick([teal, yellow, red]) }); else down('bench', s + 3.6, d, { yaw: (sd * Math.PI) / 2, a: pick(PAINT) }); if (r() < 0.5) for (let i = 0; i < 3; i++) down('scoot', s - 3 - i * 0.8, d - sd * 0.6, { yaw: (-sd * Math.PI) / 2 + 0.2 + r() * 0.2, a: pick(CARS) }); }
    // palms in loose clumps
    for (let i = 0; i < 13; i++) { const s = 2708 + r() * 172, d = sd * (r() < 0.5 ? 15.5 + r() * 9 : 40 + r() * 32), n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) { const z = 0.75 + r() * 0.55; down(r() < 0.75 ? 'palm' : 'palmyra', Math.min(2888, s + (r() - 0.5) * 8), d + (r() - 0.5) * 7, { yaw: r() * 6.28, sc: [z, z * (0.9 + r() * 0.3), z] }); } }
    // boulders where the land ends at the bridge, and along the water
    for (let i = 0; i < 46; i++) { const z = 0.6 + r() ** 2 * 2.3; down('rock', 2872 + r() * 27, sd * (12.5 + r() * 27), { h: -0.1 - z * 0.2, sc: [z, z * (0.6 + r() * 0.4), z], yaw: r() * 6 }); }
    // and a few still out at work
    for (let i = 0; i < 9; i++) { const s = 2770 + r() * 420, d = sd * (s < 2900 ? (sd > 0 ? 175 : 420) + r() * 120 : 60 + r() * 190), z = 1.3 + r() * 0.6; if (sd > 0 && s > 3010) continue; put('vallam', s, d, { h: -99, yaw: r() * 6.28, sc: [z, z, z], a: pick(HULLS), stay: true }); }
  }
}
function shore(put, r, pick) {
  for (let s = 3930; s < 4470; s += 34 + r() * 16) for (const sd of [-1, 1]) { const z = 0.55 + r() * 0.7; put('mound', s + r() * 16, sd * (19 + r() * 16), { h: -1.1, sc: [z, z, z], yaw: r() * 3, a: white }); if (r() < 0.7) put('mound', s + r() * 20, sd * (50 + r() * 60), { h: -1.1, sc: [z * 1.3, z * 1.3, z * 1.3], yaw: r() * 3 }); }
  for (let i = 0; i < 17; i++) { const sd = i % 3 === 0 ? 1 : -1, s = 3820 + i * 62 + r() * 30, d = sd * (150 + r() * 420), ph = r(); put('turb', s, d, { h: -2 }); put('rotor', s, d, { h: 77.3, yaw: 2.3 + r() * 0.2, haz: ph }); }
  for (let s = 3745; s < 4460; s += 15 + r() * 22) for (const sd of [-1, 1]) if (r() < 0.62) { const z = 0.8 + r() * 0.5; put(r() < 0.7 ? 'palmyra' : 'palm', s, sd * (edge(s) + 1.7 + r() * 2.2), { h: -0.6, yaw: r() * 6.28, sc: [z, z, z] }); } for (let i = 0; i < 9; i++) put('vallam', 3900 + i * 62 + r() * 30, (r() < 0.5 ? -1 : 1) * (12.5 + r() * 3), { h: -1.0, yaw: r() * 6.28, a: pick(CRATES) });
  for (let i = 0; i < 90; i++) { const a = r() * 6.283, q = 46 + r() * 26, z = 0.7 + r() * 2.6; if (Math.abs(Math.sin(a)) * q < 13 && Math.cos(a) < 0) continue; put('rock', 4560 + Math.cos(a) * q, Math.sin(a) * q, { h: -1.6 - (q - 46) * 0.12, sc: [z, z * (0.6 + r() * 0.5), z], yaw: r() * 6 }); }
  for (let s = 3060; s < 3712; s += 13) put('boll', s, 77.6, { sc: [2, 1.3, 2] });
  put('light', 4560, 0, { h: 0.6, yaw: Math.PI, a: hex('#efe9dc'), b: hex('#b3301f') });
}
export { hex };
