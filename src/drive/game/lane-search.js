// Finds the lane the camera flies back through, and prints it for lane.js. Only the development page loads this:
// open /drive/?dev and run await __lane() after anything over or beside the road has changed.
import { locate, height, smooth, lerp, edge, PARK } from '../track.js';
import { MARKS } from '../world/glass.js';
import { STEP } from './lane.js';

const D0 = -12, ND = 49, H0 = 1.5, NH = 34, U = 0.5, ROOM = 3.8;   // a grid of places across the road, half a metre apart
const wish = (s) => [lerp(3.4, 2.6 * Math.sin(s / 150), smooth(100, 330, s)), lerp(1.7, 9.6 + 1.4 * Math.sin(s / 210 + 1), smooth(108, 330, s))];
export const blur = (a, n, r) => { const out = new Float64Array(n); let sum = 0; for (let i = -r; i <= r; i++) sum += a[Math.min(n - 1, Math.max(0, i))]; for (let i = 0; i < n; i++) { out[i] = sum / (2 * r + 1); sum += a[Math.min(n - 1, i + r + 1)] - a[Math.max(0, i - r)]; } return out; };

export class Search {
  constructor(engine) { this.e = engine; }
  /** Every solid thing over or beside the road, as points: s, d, h, how much room it wants. */
  things() {
    const out = [], add = (s, d, h, r) => { if (Math.abs(d) < 16.5 && h > 0.7 && h < 24 && s > -20 && s < 4600) out.push([s, d, h, r]); }, G = this.e.props.groups, P = this.e.plan;
    for (const [k, L] of Object.entries(P.items)) {
      const geo = G[k]?.hi.m.geometry; if (!geo) continue; const p = geo.getAttribute('position'), ix = geo.index, seen = new Map(), n = ix ? ix.count : p.count, at = (i) => (ix ? ix.getX(i) : i);
      for (let i = 0; i < n; i += 3) { const V = [0, 1, 2].map((j) => at(i + j)).map((q) => [p.getX(q), p.getY(q), p.getZ(q)]), m = Math.min(24, Math.max(1, Math.ceil(Math.max(...[0, 1, 2].map((j) => Math.hypot(...[0, 1, 2].map((c) => V[j][c] - V[(j + 1) % 3][c])))) / 0.9))); for (let a = 0; a <= m; a++) for (let b = 0; b <= m - a; b++) { const q = [0, 1, 2].map((c) => V[0][c] + (V[1][c] - V[0][c]) * a / m + (V[2][c] - V[0][c]) * b / m); seen.set(q.map((x) => Math.round(x / 0.8)).join(), q); } }
      const pts = [...seen.values()]; for (const q of L) { if (q.h <= -90 || Math.abs(q.d) > 80) continue; const c = Math.cos(q.yaw), s = Math.sin(q.yaw); for (const [x0, y0, z0] of pts) { const x = x0 * q.sc[0], z = z0 * q.sc[2]; add(q.s + s * x + c * z, q.d - c * x + s * z, y0 * q.sc[1] + q.h, 0.4); } }
    }
    for (const w of P.wires) { const [a, b] = [w.a, w.b], n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); for (let i = 0; i <= n; i++) { const t = i / n; add(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t) - 4 * w.sag * t * (1 - t) - (w.flags ? 0.2 : 0), -1.8); } }
    this.e.marks.marks.forEach((g, m) => { if (g.ball) return; for (const { geometry: q } of g.meshes) { const c = q.getAttribute('i3').array, x = q.getAttribute('i0').array, y = q.getAttribute('i1').array; for (let i = 0; i < c.length; i += 4) { const [s, d] = locate(c[i], c[i + 2], MARKS[m].s), r = Math.max(Math.hypot(x[i], x[i + 1], x[i + 2]), Math.hypot(y[i], y[i + 1], y[i + 2])); add(s, d, c[i + 1] - height(s), Math.min(1.2, r)); } } });
    for (const q of this.e.pearls.list) add(q.s, q.d, q.h ?? 1, q.big ? -0.6 : -1.4); return out;
  }
  /** Finds the lane once: the cheapest way through the grid, then rounded off. */
  lane() {
    const n = Math.ceil(PARK / STEP) + 12, bins = Array.from({ length: n }, () => []); for (const o of this.things()) for (let i = Math.max(0, Math.floor((o[0] - 5) / STEP)); i <= Math.min(n - 1, Math.ceil((o[0] + 5) / STEP)); i++) bins[i].push(o);
    const C = ND * NH, cost = new Float32Array(n * C), from = new Int16Array(n * C); let was = new Float64Array(C), now = new Float64Array(C);
    for (let i = 0; i < n; i++) {
      const s = i * STEP, [wd, wh] = wish(s), room = lerp(1.2, ROOM, smooth(80, 300, s)); for (let a = 0; a < ND; a++) for (let b = 0; b < NH; b++) { const d = D0 + a * U, h = H0 + b * U; let c = 0.05 * (d - wd) ** 2 + 0.06 * (h - wh) ** 2 + 6 * Math.max(0, Math.abs(d) - edge(s) + 1) ** 2, near = room; for (const o of bins[i]) { const y = o[2] - h, x = o[1] - d; if (y > near + 2 || y < -near - 2 || x > near + 2 || x < -near - 2) continue; const z = o[0] - s, g = Math.sqrt(x * x + y * y + z * z) - o[3]; if (g < near) near = g; } c += near < room ? 60 * (room - near) ** 2 + (near < 1 ? 900 : 0) : 0; if (Math.abs(s - 1990) < 16 && h > 6) c += 900; /* under the stair, not between its steps */ cost[i * C + a * NH + b] = c; }
      for (let a = 0; a < ND; a++) for (let b = 0; b < NH; b++) { let best = 1e18, k = 0; if (i) for (let x = Math.max(0, a - 2); x <= Math.min(ND - 1, a + 2); x++) for (let y = Math.max(0, b - 2); y <= Math.min(NH - 1, b + 2); y++) { const v = was[x * NH + y] + ((x - a) ** 2 + (y - b) ** 2) * 0.9; if (v < best) { best = v; k = x * NH + y; } } else best = 0; now[a * NH + b] = best + cost[i * C + a * NH + b]; from[i * C + a * NH + b] = k; } [was, now] = [now, was];
    }
    let k = 0; for (let j = 1; j < C; j++) if (was[j] < was[k]) k = j; let D = new Float64Array(n), H = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { D[i] = D0 + Math.floor(k / NH) * U; H[i] = H0 + (k % NH) * U; k = from[i * C + k]; } for (let q = 0; q < 3; q++) { D = blur(D, n, 3); H = blur(H, n, 3); } return { D: [...D].map((x) => Math.round(x * 20)), H: [...H].map((x) => Math.round(x * 20)) };
  }
}
