// How the car moves. Arcade rules: it follows bends by itself, you choose the line.
import { Matrix4, Vector3, Quaternion } from 'three';
import { at, heading, height, curvature, grade, edge, walk, island, locate, smooth, lerp, GAP, CITY_END, PORT, COAST, START, LEN } from '../track.js';

export const GRAVITY = 25, HL = 2.25, HW = 0.98;
const GEARS = [0, 12, 22, 33, 45, 57, 68.5, 96];
/** Height of the driving surface above the centre line, or -Infinity where there is none. */
export function ground(s, d) { if (s > GAP[0] && s < GAP[1]) return -1e4; const a = Math.abs(d), e = edge(s), is = island(s), kerb = Math.max(smooth(e - 0.05, e + 0.25, a), is > 0.6 ? 1 - smooth(is - 0.25, is + 0.05, a) : 0); return height(s) + lerp(0.10 - 0.018 * a, 0.20, kerb); }
/** Farthest the middle of the car can go from the centre line. */
export const wall = (s) => s > CITY_END - 8 && s < PORT[0] + 44 ? edge(s) - 0.75 : edge(s) + walk(s) - (s > COAST - 20 ? 0.9 : 1.25);

export class Car {
  constructor() { this.m = new Matrix4(); this.p = new Vector3(); this.wheels = [0, 0, 0, 0].map(() => ({ y: 0, steer: 0, spin: 0 })); this.wing = [0, 0]; this.reset(START, -2.6, 0); }
  reset(s, d, v) { const p = at(s, d); this.sl = this.rl = null; this.push = 0; Object.assign(this, { s, d, x: p.x, z: p.z, y: ground(s, d), yaw: heading(s), v, w: 0, vy: 0, yr: 0, st: 0, air: 0, falling: 0, spin: 0, heave: 0, hv: 0, pitch: 0, pv: 0, roll: 0, rv: 0, tilt: Math.atan(grade(s)), bank: 0, charge: this.charge ?? 0.35, boosting: 0, brake: 0, gear: 1, rpm: 0.3, slip: 0, shift: 0, top: this.top ?? 0, flew: 0, takeoff: null, lat: 0, acc: 0, bumpT: 0 }); }
  get speed() { return Math.hypot(this.v, this.w); }
  /** One small step. ev receives things that happened, for sound and sparks. */
  step(dt, inp, ev) {
    const v0 = this.v, fast = smooth(6, 80, this.v), rel = wrap(this.yaw - heading(this.s)), k = curvature(Math.min(this.s, LEN - 2)), drifting = inp.drift && this.v > 18 && !this.air; this.st += (inp.steer - this.st) * Math.min(1, dt * (Math.abs(inp.steer) > Math.abs(this.st) || inp.steer * this.st < 0 ? 17 : 15));
    if (!this.air && !this.falling) {
      // the faster it goes the less it turns, so a lane change always takes about as long. Letting go straightens it, steering the other way does so at once
      const R = lerp(2.0, 1.45, fast) * (this.v / (this.v + 7)) * (drifting ? 1.4 : 1), lim = drifting ? lerp(0.62, 0.42, fast) : Math.min(0.48, 15.5 / Math.max(this.v, 10)), lock = Math.min(1, Math.abs(this.st) * 1.3), more = rel * this.st > 0;
      let want = this.st * R * (more ? Math.max(0, 1 - (rel / lim) ** 2) : 1) + k * this.v * 0.97 - rel * (more ? (1 - lock) * 5 : 5); if (more && Math.abs(rel) > lim) want -= (Math.abs(rel) - lim) * Math.sign(rel) * 7;
      this.yr += (want - this.yr) * Math.min(1, dt * (drifting ? 7 : 18)); const y0 = this.yaw; this.yaw += this.yr * dt; const t = this.yaw - y0, c = Math.cos(t), s = Math.sin(t); [this.v, this.w] = [this.v * c + this.w * s, this.w * c - this.v * s];
      const grip = drifting ? 2.2 : 15, w1 = this.w * Math.exp(-grip * dt), keep = this.w * this.w - w1 * w1; this.v = Math.sqrt(Math.max(0, this.v * this.v + keep * (drifting ? 0.82 : 0.9))) * Math.sign(this.v || 1); this.w = w1;
      const boost = inp.boost && this.charge > 0.004 && inp.gas > 0; this.boosting += ((boost ? 1 : 0) - this.boosting) * Math.min(1, dt * 6); if (boost) this.charge = Math.max(0, this.charge - dt * 0.27); this.push = Math.max(0, (this.push || 0) - dt); const hard = boost && this.push > 0 ? 14 : 0, vm = boost ? 88 + hard * 0.4 : 70; let a = 0;   // a boost that answers the warning pulls harder
      if (inp.gas) a += inp.gas * (this.v < vm ? (19 + (boost ? 15 + hard : 0)) * (1 - (Math.max(0, this.v) / vm) ** 1.7) + 0.4 : -(this.v - vm) * 0.7); else a -= 1.6 + this.v * 0.07; if (inp.brake) a -= this.v > 0.5 ? 34 * inp.brake : 0; a -= 9.8 * grade(this.s) * 0.35; if (drifting) { a -= 2.4; this.charge = Math.min(1, this.charge + dt * 0.10 * Math.min(1, Math.abs(this.w) / 5)); }
      if (this.shift > 0) { this.shift -= dt; a *= 0.35; } this.v = Math.max(0, this.v + a * dt); this.brake += ((inp.brake ? 1 : 0) - this.brake) * Math.min(1, dt * 14); this.slip = Math.abs(this.w);
    } else { this.boosting *= Math.exp(-dt * 3); this.yr *= Math.exp(-dt * 0.8); this.yaw += (this.air ? k * this.v * 0.9 - rel * 2 : this.yr) * dt; }
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); this.x += (-sn * this.v - cs * this.w) * dt; this.z += (cs * this.v - sn * this.w) * dt; [this.s, this.d] = locate(this.x, this.z, this.s);
    if (!this.falling) this.sides(dt, ev); this.vertical(dt, ev); this.body(dt, (this.v - v0) / dt);
    this.spin += (this.v / 0.355) * dt; this.top = Math.max(this.top, this.v); let g = this.gear; while (g < 7 && this.v > GEARS[g] * 1.0 + 0.6) g++; while (g > 1 && this.v < GEARS[g - 1] - 2.5) g--; if (g !== this.gear) { if (g > this.gear) { this.shift = 0.11; ev.push(['gear', g]); } this.gear = g; } const lo = GEARS[g - 1] * 0.62, rp = (this.v - lo) / (GEARS[g] - lo); this.rpm += (0.24 + 0.76 * Math.min(1.02, Math.max(0, rp)) - this.rpm) * Math.min(1, dt * 16);
  }
  /** The last hundred metres: a flick to the right, then the tail comes round and the car slides sideways to a stop at s1. */
  slide(dt, s1, ev) {
    const D = this.sl ||= { len: Math.max(20, s1 - this.s), rel: wrap(this.yaw - heading(this.s)), d: this.d, V: this.speed, spin: 0, was: 0 }, left = Math.max(0, s1 - this.s), u = 1 - Math.sqrt(left / D.len);   // u runs evenly in time from 0 to 1
    if (!D.end) { D.V = Math.max(0.25, D.V - Math.min(26, (1 + 0.12 * u) * D.V * D.V / (2 * Math.max(left, 0.05))) * dt); if (left < 0.02 || D.V <= 0.25) { D.end = 1; D.V = 0; ev.push(['stopped']); } }
    const V = D.V, turn = (t) => D.rel * (1 - smooth(0, 0.16, t)) + 0.15 * smooth(0, 0.07, t) * (1 - smooth(0.07, 0.2, t)) - 0.74 * smooth(0.07, 0.36, t) - 0.16 * smooth(0.36, 0.72, t) - 0.36 * smooth(0.66, 1, t), k = D.end ? 1 : u, rel = turn(k), s = Math.min(s1, this.s + V * dt), d = lerp(D.d, 0.3, smooth(0.04, 0.8, k)), dd = dt > 0 ? (d - this.d) / dt : 0, p = at(s, d), y0 = this.yaw;
    this.x = p.x; this.z = p.z; this.s = s; this.d = d; this.yaw = y0 + wrap(heading(s) + rel - y0); this.yr = dt > 0 ? (this.yaw - y0) / dt : 0; this.v = V * Math.cos(rel) + dd * Math.sin(rel); this.w = dd * Math.cos(rel) - V * Math.sin(rel); this.slip = D.end ? 0 : Math.abs(this.w); this.y = ground(s, d); this.vy = 0; this.air = 0;
    const hard = D.end ? 0 : Math.min(1, V / 9), lock = D.end ? 0.9 : Math.max(-1.7, Math.min(1.7, -rel * 2.1)); this.st += (lock - this.st) * Math.min(1, dt * 9); this.brake += ((u > 0.5 ? 1 : 0.2) - this.brake) * Math.min(1, dt * 10); this.boosting *= Math.exp(-dt * 6); D.spin += ((D.end ? 0 : V * 0.5 + 26 * (1 - smooth(0.55, 0.95, u))) - D.spin) * Math.min(1, dt * 7); this.spin += D.spin / 0.355 * dt;
    this.body(dt, -9 * hard * Math.cos(rel)); const r = this.rl ||= { x: this.roll, v: 0 }, to = -0.085 * Math.sin(rel) * hard; r.v += ((to - r.x) * 95 - r.v * 6.5) * dt; r.x += r.v * dt; this.roll = r.x; this.tilt = Math.atan(grade(s)) * Math.cos(rel); this.rpm += ((D.end ? 0.14 : 0.86 - 0.5 * smooth(0.6, 1, u) + 0.06 * Math.sin(u * 60)) - this.rpm) * Math.min(1, dt * 8); return D;
  }
  shove(dd, dv) { const a = heading(this.s); this.x -= Math.cos(a) * dd; this.z -= Math.sin(a) * dd; this.d += dd; if (dv !== undefined) { const r = wrap(this.yaw - a), side = this.v * Math.sin(r) + this.w * Math.cos(r); const j = dv - side; this.w += j * Math.cos(r); this.v += j * Math.sin(r) * 0.6; } }
  sides(dt, ev) {
    const W = wall(this.s), a = Math.abs(this.d), g = Math.sign(this.d) || 1, rel = wrap(this.yaw - heading(this.s)), side = this.v * Math.sin(rel) + this.w * Math.cos(rel);
    if (a > W) { const hard = Math.max(0, side * g); this.shove(-g * (a - W), -g * Math.min(3, hard * 0.3)); this.yaw -= rel * Math.min(1, dt * 16) * (rel * g > 0 ? 1 : 0); if (hard > 1.2) { this.v *= 1 - Math.min(0.24, hard * 0.018); ev.push(['scrape', g, hard]); } else if (this.v > 12) { this.v -= this.v * 0.10 * dt; ev.push(['rub', g]); } }
    const is = island(this.s); if (is > 0.4 && a < is + 1.05) { const push = is + 1.05 - a; this.shove(g * Math.min(push, 16 * dt), g * Math.max(0, side * g)); if (rel * g < 0) this.yaw -= rel * Math.min(1, dt * 8); }
  }
  vertical(dt, ev) {
    const gy = this.falling ? -1e4 : ground(this.s, this.d), slope = grade(this.s) * this.v; if (this.air) { this.vy -= GRAVITY * dt; this.y += this.vy * dt; if (this.y <= gy) { if (gy - this.y > 1.35 && this.s < GAP[1] + 9) { this.falling = 1; this.air = 0; this.v *= 0.15; ev.push(['wallhit']); return; } const hit = slope - this.vy; this.y = gy; this.vy = slope; this.air = 0; this.hv -= Math.min(4.6, hit * 0.40); this.pv -= hit * 0.03; if (this.takeoff) this.flew = Math.max(this.flew, this.s - this.takeoff); this.takeoff = null; ev.push(['land', hit]); } }
    else if (this.falling) { this.vy -= GRAVITY * 0.8 * dt; this.y += this.vy * dt; this.pitch -= dt * 0.5; }
    else { const next = gy; if (next < this.y + this.vy * dt - 0.16 || gy < -1e3) { this.air = 1; this.takeoff = this.s; this.y += this.vy * dt; ev.push(['air']); } else { const kerb = next - this.y - slope * dt; if (Math.abs(kerb) > 0.045) { this.hv += Math.sign(kerb) * Math.min(0.9, Math.abs(kerb) * 6); if (this.bumpT <= 0) { ev.push(['kerb']); this.bumpT = 0.18; } } this.y = next; this.vy = slope; } } this.bumpT -= dt;
  }
  /** Springs that make the body squat, dive and lean. */
  body(dt, acc) {
    this.acc += (acc - this.acc) * Math.min(1, dt * 9); this.lat += (this.yr * this.v - this.lat) * Math.min(1, dt * 9); const n = this.air ? 0 : Math.min(1, this.v / 60), t = (this.bt = (this.bt || 0) + dt * (4 + this.v * 0.4)), road = (Math.sin(t * 2.1) + Math.sin(t * 3.7 + 1)) * 0.0042 * n;
    const spring = (x, v, to, k, c) => { v += ((to - x) * k - v * c) * dt; return [x + v * dt, v]; }; [this.heave, this.hv] = spring(this.heave, this.hv, road - 0.012 * n + (this.air ? 0.05 : 0), 260, 17); this.heave = Math.max(-0.085, Math.min(0.12, this.heave));
    if (!this.falling) [this.pitch, this.pv] = spring(this.pitch, this.pv, this.air ? this.vy * 0.004 : Math.max(-0.035, Math.min(0.022, this.acc * 0.0011)), 120, 13); [this.roll, this.rv] = spring(this.roll, this.rv, Math.max(-0.07, Math.min(0.07, this.lat * 0.0016)), 110, 12);
    const tilt = this.air ? Math.atan2(this.vy * 0.62, Math.max(20, this.v)) : Math.atan(grade(this.s)); this.tilt += (tilt - this.tilt) * Math.min(1, dt * (this.air ? 2.6 : 14)); const lift = this.brake > 0.3 && this.v > 25 ? 1 : this.v > 30 ? 0.55 : 0; this.wing[0] += (lift * 0.15 - this.wing[0]) * Math.min(1, dt * 6); this.wing[1] += ((this.brake > 0.3 && this.v > 25 ? 0.72 : 0.03 + lift * 0.10) - this.wing[1]) * Math.min(1, dt * 8);
  }
  /** Numbers that describe one moment, so it can be played back. */
  row(o, i) { o[i] = this.x; o[i + 1] = this.y; o[i + 2] = this.z; o[i + 3] = this.yaw; o[i + 4] = this.tilt + this.pitch; o[i + 5] = this.roll; o[i + 6] = this.heave; o[i + 7] = this.st; o[i + 8] = this.spin; o[i + 9] = this.wing[0]; o[i + 10] = this.wing[1]; o[i + 11] = this.brake; o[i + 12] = this.boosting; o[i + 13] = this.v; o[i + 14] = this.s; o[i + 15] = this.d; }
}
export const ROW = 16;
const Q = new Quaternion(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), q2 = new Quaternion(), one = new Vector3(1, 1, 1), pos = new Vector3();
/** Turns such a row into the matrices the car mesh wants. */
export function dress(o, i, m, wheels, wing) {
  Q.setFromAxisAngle(Y, -o[i + 3]).multiply(q2.setFromAxisAngle(X, -o[i + 4])).multiply(q2.setFromAxisAngle(Z, o[i + 5])); pos.set(o[i], o[i + 1] + o[i + 6], o[i + 2]); m.compose(pos, Q, one); const h = o[i + 6], r = o[i + 5]; wheels.forEach((w, k) => { const right = k % 2 === 0; w.y = Math.max(-0.10, Math.min(0.09, -h + (right ? 1 : -1) * r * 0.55)); w.steer = k < 2 ? -o[i + 7] * 0.36 * (1 - Math.min(0.62, o[i + 13] * 0.009)) : 0; w.spin = o[i + 8]; }); wing[0] = o[i + 9]; wing[1] = o[i + 10]; return m;
}
export const wrap = (a) => { while (a > Math.PI) a -= 6.283185307; while (a < -Math.PI) a += 6.283185307; return a; };
