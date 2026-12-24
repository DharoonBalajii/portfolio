// Drives by itself: weighs up every line across the road and takes the cheapest.
import { edge, island, heading, curvature, smooth, GAP, PORT } from '../track.js';
import { HOLES } from './plan.js';
import { HW, wrap } from './car.js';
export class Pilot {
  constructor(dir) { this.dir = dir; this.reset(); }
  reset() { this.want = -2.6; this.out = { steer: 0, gas: 1, brake: 0, drift: 0, boost: 0, back: 0 }; this.side = -1; }
  read(car, T, near) {
    const s = car.s, v = Math.max(car.v, 20), W = edge(Math.min(s + v * 0.7, 4880)) - 1.25, L = this.dir.e.pearls.list, P = [], reach = v * 1.7 + 14; for (const q of L) if (q.s > s + 6 && q.s < s + v * 1.5 && this.dir.e.pearls.taken(q) > 1e8 && !q.air) { P.push(q); if (P.length > 5) break; }
    const obs = []; for (const o of this.dir.solids) { if (o.s < s - 4) continue; if (o.s > s + reach) break; if (o.mass > 0.09 && o.q.h < 1.5 && Math.abs(o.d) < W + 3 && this.dir.e.props.hitTime(o.q) > T) obs.push(o); } const holes = HOLES.filter((h) => h.s < s + v * 2.3 && h.s + h.len > s - 3), isl = Math.max(island(s + 20), island(s + v * 0.8)); if (isl < 1.2) this.side = Math.sign(car.d) || -1; const heaps = this.dir.piles(s - 2, s + reach, T);
    let best = 1e9, pick = this.want; for (let d = -W; d <= W; d += 0.6) {
      let c = Math.abs(d - car.d) * 0.30 + Math.abs(d - this.want) * 0.5 + Math.abs(d + 2.6) * 0.04; if (isl > 0.6 && (Math.abs(d) < isl + 1.9 || Math.sign(d) !== this.side)) c += 90; P.forEach((q, i) => { c += Math.min(5, Math.abs(d - q.d)) * (q.big ? 2.2 : 0.8) * (1 - i * 0.12); });
      for (const o of obs) { const gap = Math.abs(o.d - d) - o.ed - HW; if (gap < 0.75) c += (gap < 0.2 ? 46 : 16) * Math.min(1.4, 0.35 + o.mass) * (1.15 - (o.s - s) / reach); } holes.forEach((h, i) => { if (d * h.side > -1.5) c += i ? 9 : 130; }); for (const h of heaps) if (d * h.sd > h.lim - 0.2) c += 60; if (c < best) { best = c; pick = d; }
    }
    this.want += (pick - this.want) * 0.5; const rel = wrap(car.yaw - heading(s)), e = this.want - car.d, aim = Math.max(-0.26, Math.min(0.26, e * 2.4 / (v * 0.62))), o = this.out; o.steer = Math.max(-1, Math.min(1, (aim - rel) * 9)); o.gas = 1; o.brake = 0; o.drift = 0;
    const calm = Math.abs(curvature(s)) < 0.0035 && best < 26; if (o.boost ? car.charge < 0.06 || !calm : car.charge > (near < 70 ? 0.25 : 0.62) && calm) o.boost = o.boost ? 0 : 1; if (s > 2770 && s < GAP[0]) o.boost = car.v < 84 && car.charge > 0.02 ? 1 : 0; if (near > 135 && s < 2700) o.boost = 0; void smooth; void PORT; return o;
  }
}
