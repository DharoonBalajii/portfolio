// The camera: chase, the jump, the slow turn round the car, the finish and the way back.
import { Vector3, Matrix4 } from 'three';
import { at, heading, height, smooth, lerp, edge, walk, island, locate, rightOf, GAP } from '../track.js';
import { wrap } from './car.js';
const A = new Vector3(), B = new Vector3(), C = new Vector3(), M = new Matrix4(), UP = new Vector3(0, 1, 0);
const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10);
const TOP = { auto: 1.9, van: 2.1, sedan: 1.5, hatch: 1.6, truck: 3.2, bus: 3.3, scoot: 1.3, bench: 1, bin: 1.1, hedge: 1.3, cone: 0.8, jersey: 1, cart: 2.3, kiosk: 2.9, stop: 2.9 };   // how high the lens has to go to pass over a thing
export class Rig {
  constructor(cam) { this.cam = cam; this.yaw = 0; this.p = new Vector3(); this.l = new Vector3(); this.y = 0; this.fov = 58; this.t = 0; this.shot = ''; this.cut = true; this.orb = 0; this.lag = 0; this.calm = false; this.keep = 30; this.rise = 0; this.near = () => []; }
  /** Point the camera from p to l, with roll. */
  put(p, l, fov, roll = 0) { const c = this.cam; c.position.copy(p); M.lookAt(p, l, UP); c.quaternion.setFromRotationMatrix(M); if (roll) c.rotateZ(roll); c.fov = fov * (c.aspect < 1 ? Math.min(1.5, 1 + (1 - c.aspect) * 0.75) : 1); }
  shake(k, p, l) { if (this.calm || k <= 0) return 0; const t = this.t; A.set(Math.sin(t * 41) + Math.sin(t * 67 + 1), Math.sin(t * 47 + 2) + Math.sin(t * 73), Math.sin(t * 39 + 4)).multiplyScalar(0.045 * k); p.add(A); l.addScaledVector(A, -3.2); return Math.sin(t * 53) * 0.008 * k; }
  /** Keeps the camera on the street side of the walls. */
  street(P, s0) { const [s, d] = locate(P.x, P.z, s0), over = Math.abs(d) - (edge(s) + walk(s) - 0.5); if (over > 0) P.addScaledVector(rightOf(s), -Math.sign(d) * over); }
  /** On a turn round the car the lens goes between the car and whatever stands beside it, or over it where there is no room, never through it. near: finds solid things around a place on the road. */
  clear(dt, P, o, turning) {
    const [s, d] = locate(P.x, P.z, o[14]), side = d < o[15] ? -1 : 1, off = Math.abs(d - o[15]); let room = 30, top = 0;
    if (turning) for (const q of this.near(s + 11, 17)) { const u = (q.d - o[15]) * side, g = u - q.ed - 0.5, h = TOP[q.q.type]; if (g > 3.1) room = Math.min(room, g); else if (h && u + q.ed > 1.2) top = Math.max(top, h); }
    if (room < this.keep) this.keep = Math.min(this.keep, Math.max(room, off + 1.5)); this.keep += (room - this.keep) * (1 - Math.exp(-dt * (room < this.keep ? 15 : 2.2))); P.addScaledVector(rightOf(s), side * (this.keep - 0.5 * Math.log(1 + Math.exp((this.keep - off) / 0.5)) - off)); // eases up to the limit
    const want = top ? Math.max(0, height(s) + top + 1.2 - P.y) : 0; this.rise += (want - this.rise) * (1 - Math.exp(-dt * (want > this.rise ? 11 : 2.6))); P.y += this.rise;
  }
  axes(yaw) { B.set(-Math.sin(yaw), 0, Math.cos(yaw)); C.set(-Math.cos(yaw), 0, -Math.sin(yaw)); }
  /** Which side of the road is open enough to swing the camera out to. */
  open(dir, s, d) { const cost = (g) => { let c = Math.abs(d + g * 3.4) > edge(s + 14) - 0.6 ? 6 : 0; for (let x = 4; x < 34; x += 3) { const is = island(s + x); if (is > 0.6 && Math.abs(d + g * 3.4) < is + 0.8) c += 4; for (const o of dir.near(s + x, 1.6)) { const u = (o.d - d) * g; if (o.q.h < 1.5 && u > 0.4 - o.ed) c += u < 4.4 + o.ed ? 1 + o.mass : u < 6.2 + o.ed ? 0.5 : 0; } } return c; }; return cost(1) <= cost(-1) ? -1 : 1; }
  chase(dt, o, q, around = 0, back = 0) {
    this.t += dt; const v = o[13], b = o[12], first = this.shot !== 'chase'; if (first) { this.yaw = o[3]; this.y = o[1]; this.shot = 'chase'; this.cut = true; } this.yaw += wrap(o[3] - this.yaw) * (1 - Math.exp(-dt * 6.5)); this.y += (o[1] - this.y) * (1 - Math.exp(-dt * 13)); this.orb += (back - this.orb) * (1 - Math.exp(-dt * 11));
    const turn = around + this.orb * Math.PI, yaw = this.yaw + turn, near = smooth(0, 0.5, Math.abs(around)); this.axes(yaw); const dist = Math.min(Math.max(3.9, this.room ?? 99), lerp(5.75 + v * 0.009 + b * 0.8 - o[11] * 0.5, 5.7, near)), h = lerp(1.62 + v * 0.003, 1.42, near), P = this.p.set(o[0], this.y, o[2]).addScaledVector(B, -dist); P.y += h - Math.sin(o[4]) * dist * 0.72 * Math.cos(turn); const gy = Math.min(height(o[14]), height(Math.max(0, o[14] - 6))); P.y = Math.max(P.y, gy + 0.95); this.street(P, o[14]); if (near > 0 || this.keep < 20 || this.rise > 0.01) this.clear(dt, P, o, near > 0);
    const ah = lerp(9 + v * 0.10, 0.6, Math.max(near, this.orb * 0.7)), L = this.l.set(o[0], this.y + lerp(1.18, 0.72, near), o[2]).addScaledVector(B, ah); L.y += Math.sin(o[4]) * ah * 0.8 * Math.cos(turn); const r = this.shake(q * 1.5 + smooth(45, 95, v) * 0.16 + b * 0.22, P, L); const want = 56 + 11 * smooth(18, 78, v) + b * 8 - near * 14; this.fov += (want - this.fov) * (1 - Math.exp(-dt * 5)); this.put(P, L, this.fov, r - o[5] * 0.35 * (1 - near));
  }
  /** Beside the broken bridge, looking through the ring. */
  leap(dt, o, q) { this.t += dt; if (this.shot !== 'leap') { this.shot = 'leap'; this.cut = true; this.k = 0; this.l.set(o[0], o[1] + 1, o[2]); } this.k += dt; const k = Math.min(1, this.k / 3.4); at(lerp(2958, 2990, ease(k)), lerp(-17.5, -13.5, k), 0, this.p); this.p.y = lerp(13.6, 15.2, k); A.set(o[0], o[1] + 0.9, o[2]); this.l.lerp(A, 1 - Math.exp(-dt * 16)); const L = B.copy(this.l), P = C.copy(this.p); const r = this.shake(q * 0.5, P, L); this.put(P, L, lerp(46, 40, k), r + 0.05); }
  /** A slow look round the parked car. */
  still(dt, o, far = 0) { this.t += dt; if (this.shot !== 'still') { if (this.shot !== 'home') this.cut = true; this.shot = 'still'; this.a0 = 0; } this.a0 += dt; this.pose(o, far, this.p, this.l); this.put(this.p, this.l, this.wide() ? 44 : 52); }
  wide() { return this.cam.aspect > 1.05; }
  pose(o, far, P, L) { const t = this.a0, a = -2.52 + Math.sin(t * 0.115) * 0.52, wide = this.wide(); this.axes(o[3] + a + Math.PI); P.set(o[0], o[1] + 1.02 + 0.2 * Math.sin(t * 0.17), o[2]).addScaledVector(B, -((wide ? 6.7 : 7.6) + far)); L.set(o[0], o[1] + (wide ? 0.95 : 0.35), o[2]).addScaledVector(C, wide ? -1.7 : 0).addScaledVector(B, 0.3); }
  /** From the slow look into the chase. */
  swoop(dt, o, k, q) { if (!this.sw && this.shot !== 'still') { this.a0 ??= 0; this.pose(o, 0, this.p, this.l); this.cut = true; } const fresh = this.cut, p = this.p.clone(), l = this.l.clone(), f = this.cam.fov; this.shot = 'chase'; this.yaw = o[3]; this.y = o[1]; this.fov = 58; if (!this.sw) this.sw = { p, l, a: this.a0 }; const w = this.sw; this.chase(dt, o, q); const e = ease(k), a = lerp(-2.52 + Math.sin(w.a * 0.115) * 0.52, -Math.PI * 2, 0); void a; const from = w.p, ang = Math.atan2(from.x - o[0], from.z - o[2]), to = Math.atan2(this.p.x - o[0], this.p.z - o[2]), an = ang + wrap(to - ang) * e, r = lerp(Math.hypot(from.x - o[0], from.z - o[2]), Math.hypot(this.p.x - o[0], this.p.z - o[2]), e); A.set(o[0] + Math.sin(an) * r, lerp(from.y, this.p.y, e) + Math.sin(e * Math.PI) * 0.7, o[2] + Math.cos(an) * r); B.copy(w.l).lerp(this.l, e); this.put(A, B, lerp(44, 58, e)); this.cut = fresh; if (k >= 1) this.sw = null; void f; }
  /** The finish: beside the road and low, keeping pace with the car while it slides, its nose towards the lens. */
  drift(dt, o, V, stop, q) {
    this.t += dt; const wide = this.wide(); if (this.shot !== 'drift') { this.shot = 'drift'; this.cut = true; this.k = 0; this.cs = o[14] + 9.5; this.cv = V; this.ls = o[14]; this.lv = V; } this.k += dt; const k = this.k, r = ease(stop / 6), away = wide ? 1 : 1.12, to = o[14] + lerp(lerp(8.5, 0.3, smooth(0, 1.5, k)), -2.4, smooth(1.3, 3.8, k)) - 0.4 * r;
    this.cv += (V - this.cv) * (1 - Math.exp(-dt * 7)); this.cs += (this.cv + (to - this.cs) * 2.2) * dt; const P = at(this.cs, (lerp(-6.4, -6.0, smooth(0, 2.6, k)) - 0.9 * r) * away, 0, this.p); P.y = height(this.cs) + lerp(0.62, 0.86, smooth(0, 3, k)) + 0.55 * r;
    const L = at(o[14] + (wide ? -0.6 : 0.35) * (1 - r * 0.6), o[15] * 0.9, 0, this.l); L.y = o[1] + (wide ? 0.72 : 0.62) + 0.25 * r; const roll = this.shake(q * 0.5 + smooth(4, 40, V) * 0.35, P, L); this.put(P, L, lerp(wide ? 40 : 50, wide ? 45 : 54, r), roll * 0.6);
  }
  /** Time runs backwards. From beside the parked car up into the lane that was found, down the whole road, and round the car at the start. No cuts. */
  back(dt, o, fly, t, left) {
    this.t += dt; if (this.shot !== 'back') { this.go = this.shot === 'drift' ? { p: this.p.clone(), l: this.l.clone().sub(this.p).normalize(), f: this.cam.fov / (this.cam.aspect < 1 ? Math.min(1.5, 1 + (1 - this.cam.aspect) * 0.75) : 1) } : null; if (!this.go) this.cut = true; this.shot = 'back'; this.a0 = 0; }
    const s = fly.s, [d, h] = fly.over(s), P = at(s, d, 0, this.p); P.y = height(s) + h; const far = lerp(13, 92, smooth(95, 330, s)), ls = Math.max(-10, s - far), k = smooth(95, 330, s), L = at(ls, lerp(o[15], fly.over(Math.max(0, ls))[0] * 0.35, k), 0, this.l); L.y = height(Math.max(0, ls)) + lerp(0.9, 6, k); let fov = lerp(46, 62, k);
    const G = this.go; if (G) { const w = ease((t - 0.7) / 4.4), a = ease((t - 0.3) / 3.4); if (w < 1) { L.sub(P).normalize(); P.lerpVectors(G.p, P, w); L.lerpVectors(G.l, L, a).normalize().multiplyScalar(40).add(P); fov = lerp(G.f, fov, a); } }
    const e = ease(1 - left / 5.8); if (e > 0) { this.pose(o, 0, A2, B2); // round the car, never through it
      const x = P.x - o[0], z = P.z - o[2], x2 = A2.x - o[0], z2 = A2.z - o[2], a = Math.atan2(z, x); let da = Math.atan2(z2, x2) - a; da -= Math.round(da / 6.283185307) * 6.283185307; const q = smooth(0.12, 1, e), r1 = Math.hypot(x, z), r2 = Math.hypot(x2, z2), r = lerp(lerp(r1, 4.7, smooth(0, 0.4, e)), r2, smooth(0.62, 1, e)); P.set(o[0] + Math.cos(a + da * q) * r, lerp(P.y, A2.y, e), o[2] + Math.sin(a + da * q) * r); L.lerp(B2, e); fov = lerp(fov, this.wide() ? 44 : 52, e); } this.put(P, L, fov); if (left <= 0) this.shot = 'home';
  }
}
const A2 = new Vector3(), B2 = new Vector3();
void GAP;
