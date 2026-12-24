// The run, from the first look round the car to the city putting itself back together.
import { Matrix4, Vector3 } from 'three';
import { START, FINISH, PARK, GAP, smooth, lerp, height, heading, at } from '../track.js';
import { Car, dress, ROW } from './car.js';
import { Director } from './director.js';
import { History, FRONT, BALL, N } from './history.js';
import { Pilot } from './pilot.js';
import { Rig } from './rig.js';
import { HOLES } from './plan.js';
import { Flight } from './flight.js';

const easeIO = (t) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const SLIDE = 100;   // metres before the parking place where the car goes sideways
export class Game {
  constructor(engine, input) {
    this.e = engine; this.input = input; this.car = new Car(); this.dir = new Director(engine); this.log = new History(); this.pilot = new Pilot(this.dir); this.rig = new Rig(engine.cam); this.rig.near = (s, w) => this.dir.near(s, w).filter((o) => engine.props.hitTime(o.q) > this.T); this.fly = new Flight(); this.m = new Matrix4(); this.row = new Float32Array(N); this.T = 0; this.ts = 1; this.state = 'title'; this.t = 0; this.auto = false; this.easy = false; this.wheels = this.car.wheels; this.handlers = []; this.fails = 0; this.moment = 0; this.near = 99; this.refl = new Vector3(); this.focus = new Vector3(); this.dist = 0;
    engine.marks.ballAt = (T) => { const b = T >= this.T - 1e-4 && this.state !== 'rewind' && this.state !== 'rebuild' ? this.dir.ball : this.log.n ? this.log.at(T, this.bt ||= new Float32Array(N)).subarray(BALL, BALL + 4) : this.dir.ball; return b; }; this.title();
  }
  on(fn) { this.handlers.push(fn); }
  tell(...a) { for (const h of this.handlers) h(...a); }
  title(quiet) { this.dir.reset(); this.car.top = 0; this.car.charge = 0.35; this.car.reset(START, -2.6, 0); this.log.clear(); this.state = 'title'; this.t = 0; this.ts = 1; this.cut = true; if (!quiet) this.tell('state', 'title'); }
  start(auto = false) { this.auto = auto; this.e.tired = false; this.e.finer(false); this.dir.reset(); this.dir.mercy.clear(); this.dir.fellIn = {}; this.dir.caughtBy = {}; this.dir.ease = 1; this.hang = 0; this.car.top = this.car.flew = 0; this.car.charge = 0.35; this.car.reset(START, -2.6, 0); this.log.clear(); this.T0 = this.T; this.state = 'intro'; this.t = 0; this.fails = 0; this.moment = 0; this.told = this.timber = false; this.squash = 0; this.pilot.reset(); this.rig.sw = null; this.time = 0; this.input.active = true; this.tell('state', 'intro'); }
  /** No shake, no swings, no blur. */
  calm(on) { this.rig.calm = on; }
  skip() { if (this.state === 'rebuild') { this.t = this.dur; this.hop = true; } }
  /** Things the simulation reported: passed on to sound, HUD and camera. */
  drain() { const L = this.dir.ev; if (!L.length) return; this.dir.ev = []; for (const e of L) { const [k, a, b] = e; if (k === 'scrape') { const c = this.car, p = at(c.s + 0.6, c.d + a * 0.98, 0.55), f = Math.min(40, 8 + b * 3); this.dir.fx.sparks(this.T, p, f, [0, 0.35, 0], 6 + c.v * 0.12, this.dir.floor(c.s)); this.dir.quake = Math.max(this.dir.quake, Math.min(0.7, b * 0.05)); } else if (k === 'rub') { if (Math.random() < 0.5) this.dir.fx.sparks(this.T, at(this.car.s - 0.5, this.car.d + a * 0.98, 0.5), 5, [0, 0.4, 0], 9, this.dir.floor(this.car.s)); } else if (k === 'land') { if (b === undefined && a > 5) { this.dir.quake = Math.max(this.dir.quake, Math.min(1, a * 0.06)); const c = this.car; this.dir.fx.sparks(this.T, at(c.s, c.d, 0.15), 60, [0, 0.4, 0], 10, this.dir.floor(c.s)); this.dir.fx.dust(this.T, at(c.s, c.d, 0), 5, 4, { tint: [0.6, 0.56, 0.5] }); } } else if (k === 'project' && !b) this.look(2.5, 0.17, 2.55); else if (k === 'slam') this.look(2.3, 0.24, 2.92); else if (k === 'timber') { if (this.timber || this.moment > 0) continue; this.timber = true; this.look(2.4, 0.2, 2.92); } else if (k === 'crush') this.squash = 0.001; this.tell(...e); } }
  /** Slow the world down and turn the camera to what is behind the car. */
  look(dur, slow, angle) { this.moment = 1; this.md = dur; this.ms = slow; this.ma = this.rig.calm ? 0 : angle; this.side = this.rig.open(this.dir, this.car.s, this.car.d); }
  trails(dt) {
    const c = this.car, fx = this.dir.fx, T = this.T; if (c.falling || !c.wp) c.wp = []; if (c.falling) return; const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), P = (l, r, h) => [c.x - sn * l - cs * r, c.y + h, c.z + cs * l - sn * r]; const drag = !c.air && (c.slip > 2.6 || (c.brake > 0.5 && c.v > 22)); const now = [P(-1.32, 0.82, 0.018), P(-1.32, -0.82, 0.018), P(-2.2, 0.72, 0.68), P(-2.2, -0.72, 0.68), P(1.36, 0.82, 0.018), P(1.36, -0.82, 0.018)], was = c.wp, t0 = c.wt || T; if (T - t0 > 0.016 || !was.length) {
      if (was.length) { if (drag) for (const i of c.sl ? [0, 1, 4, 5] : [0, 1]) fx.skid.ev.push([...was[i], t0, ...now[i], T, Math.min(0.9, 0.35 + c.slip * 0.07 + c.brake * 0.3), c.s, c.d, 0.135]); if (c.boosting > 0.15) for (const i of [2, 3]) fx.trail.ev.push([...was[i], t0, ...now[i], T, c.boosting, 0.30, 0, 0.026]); } c.wp = now; c.wt = T; }
    if (c.sl) return this.smoke(dt, now); const wet = c.v > 26 && !c.air; this.mist = (this.mist || 0) + dt * (wet ? 14 + c.v * 0.34 : 0); while (this.mist > 1) { this.mist--; const i = fx.r() < 0.5 ? 0 : 1, p = this.v3 ||= new Vector3(); p.set(...now[i]); p.y += 0.25; fx.puff(2, T, p, [-sn * c.v * 0.42 + fx.rnd(1.2), 1.5 + fx.r(), cs * c.v * 0.42 + fx.rnd(1.2)], { life: 0.5 + fx.r() * 0.3, s0: 0.35, s1: 2.3, drag: 2.2, rise: 0.2, tint: drag ? [0.62, 0.60, 0.58] : [0.55, 0.52, 0.48], alpha: drag ? 0.34 : 0.085 }); if (fx.r() < 0.5) fx.sparks(T, p, 2, [-sn * 0.2, 0.32, cs * 0.2], 6 + c.v * 0.12, c.y, { cone: 0.35, life: 0.45, w: 0.008, col: [0.9, 0.8, 0.66], streak: 0.03 }); }
  }
  /** What the tyres give off in the last slide: thick, pale, and it stays hanging where it was made. */
  smoke(dt, now) {
    const c = this.car, fx = this.dir.fx, S = c.sl, hard = S.end ? 0 : Math.min(1, c.slip / 9) * Math.min(1, S.V / 5), p = this.v3 ||= new Vector3(); this.mist = Math.min(6, (this.mist || 0) + dt * 150 * hard); const a = heading(c.s), fx0 = -Math.sin(a), fz0 = Math.cos(a);
    while (this.mist > 1) { this.mist--; const r = fx.r(), i = r < 0.42 ? 0 : r < 0.84 ? 1 : r < 0.92 ? 4 : 5, big = i < 2 ? 1 : 0.55; p.set(...now[i]); const b = fx.r() * S.V * dt * 2; p.x -= fx0 * b; p.z -= fz0 * b; p.y += 0.22; const go = S.V * (0.16 + fx.r() * 0.40); fx.puff(2, this.T, p, [fx0 * go + fx.rnd(1.5), 0.7 + fx.r() * 1.5, fz0 * go + fx.rnd(1.5)], { life: 2.6 + fx.r() * 2.2, s0: 1.2 * big, s1: (4.6 + fx.r() * 4.2) * big, drag: 1.7, rise: 0.42, tint: [1.22, 1.19, 1.16], alpha: 0.5 + 0.22 * hard }); }
  }
  live(dt, inp, run) {
    const c = this.car; let left = dt; const ev = this.dir.ev; while (left > 1e-6) { const h = Math.min(left, 1 / 120); if (inp.slide) c.slide(h, PARK, ev); else c.step(h, inp, ev); left -= h; }
    if (this.wet) c.vy = Math.max(c.vy, -1.5); if (c.falling && !this.fell) { this.fallen = 0; this.crashed = false; } this.fell = c.falling; if (!c.falling) this.wet = false;
    if (c.falling) { const h = height(c.s) + 0.1, solid = [2.3, 4.8, 7.3].every((x) => this.dir.breakTime(c.s + x, c.d) > this.T) && !(c.s > GAP[0] - 3 && c.s < GAP[1] - 2.4); if (solid && c.y > h - 0.5 && this.fallen < 0.5) { c.falling = 0; c.y = h; c.vy = 0; c.hv += 3; ev.push(['kerb']); } else if (solid && c.v > 0) { c.v = 0; if (!this.crashed) { this.crashed = true; ev.push(['wallhit']); this.dir.quake = 1; this.dir.fx.sparks(this.T, at(c.s + 2.2, c.d, 0), 90, [0, 0.6, 0], 12, h - 6); } } else c.v *= Math.exp(-dt * 1.6); }
    this.rig.room = this.dir.ball[4] === 1 ? c.s - this.dir.ball[0] - 7.7 : 99; this.aid(dt, run); const gone = run && !c.air && !c.falling && this.dir.breakTime(c.s, c.d) + 0.34 < this.T, grip = gone ? this.ledge() : 0; this.hang = Math.max(0, (this.hang || 0) - dt);
    if (grip) { // half over the edge: the car scrapes along it and claws its way back
      if (!this.hang) { ev.push(['scrape', -grip, 7]); ev.push(['near', -grip]); } this.hang = 0.4; c.shove(grip * dt * 7.5, grip * 4); c.rv += -grip * dt * 9; this.dir.quake = Math.max(this.dir.quake, 0.5); this.dir.fx.sparks(this.T, at(c.s - 1, c.d + grip * 0.5, -0.05), 7, [0, 0.5, 0], 8 + c.v * 0.1, this.dir.floor(c.s) - 6);
    } else if (gone) { c.falling = 1; c.vy = -0.5; ev.push(['fall']); this.fallen = 0; this.crashed = false; HOLES.forEach((h, i) => { if (c.s > h.s - 6 && c.s < h.s + h.len + 6 && (this.dir.fellIn[i] = (this.dir.fellIn[i] || 0) + 1) > 1) this.dir.mercy.add(i); }); }
    if (run && !this.told && c.s > 2712) { this.told = true; ev.push(['bridge']); }
    this.dir.update(dt, this.T, c, run); this.trails(dt); const b = this.dir.ball; this.log.push(this.T, c, this.dir.F, b); c.row(this.row, 0); this.row[FRONT] = this.dir.F; this.drain(); this.near = c.s - this.dir.F;
  }
  /** Which way solid road is, when only the edge of the car's own line has gone. */
  ledge() { const c = this.car, D = this.dir; return [-1, 1].find((k) => [0, 3, 7].every((x) => D.breakTime(c.s + x, c.d + k * 1.3) > this.T + 0.12)) || 0; }
  /** Whoever keeps falling gets eased towards the side that holds. */
  aid(dt, run) { const c = this.car, k = Math.min(1, (this.fails - 1) / 3); if (!run || this.auto || k <= 0 || c.air || c.falling || c.v < 20) return; const h = HOLES.find((q, i) => c.s > q.s - c.v * 1.5 && c.s < q.s + q.len && this.dir.done.has('hole' + i)); if (h && c.d * h.side > -2.4) c.shove(-h.side * dt * 4.2 * k); }
  /** World time at t seconds into the way back; the flight knows where the camera is by then. */
  when(t) { if (t < 0.9) { this.fly.look(0); return lerp(this.TE, this.TS, smooth(0, 0.9, t)); } return this.fly.look(t - 0.9); }
  /** One displayed frame; real is seconds since the last. */
  frame(real) {
    const c = this.car, rig = this.rig, e = this.e, inp = this.auto ? this.pilot.read(c, this.T, this.near) : this.input.read(); this.t += real; let dt = 0; rig.cut = false;
    if (this.state === 'title' || this.state === 'end') { dt = real; this.T += dt; c.row(this.row, 0); rig.still(real, this.row); }
    else if (this.state === 'intro') { dt = real; this.T += dt; const k = this.t / 2.1; if (this.t > 0.55 && this.dir.F < -60) { this.dir.F = -30; this.dir.quake = 0.9; this.tell('quake'); } this.live(dt, { ...inp, steer: 0, gas: k > 0.75 ? 1 : 0, boost: 0, drift: 0, brake: 0 }, k > 0.45); rig.swoop(real, this.row, Math.min(1, k), this.dir.quake); if (k >= 1) { this.state = 'run'; this.t = 0; this.tell('state', 'run'); } }
    else if (this.state === 'run') {
      const over = c.s > GAP[0] - 2 && c.s < GAP[1] + 6, leap = over && ((c.air && c.takeoff > GAP[0] - 12) || (c.falling && rig.shot === 'leap')); if (this.moment > 0) this.moment = Math.max(0, this.moment - real / this.md); const m = this.moment, mk = m > 0 ? smooth(1, 0.84, m) * smooth(0, 0.22, m) : 0, slow = this.squash ? 0.3 : this.wet ? 0.65 : c.falling ? 0.45 : leap ? 0.30 : lerp(1, this.ms || 1, mk); this.ts += (slow - this.ts) * Math.min(1, real * (slow < this.ts ? 14 : 7)); dt = real * this.ts; this.T += dt; this.time += dt;
      if (this.squash) { this.squash += real; this.car.v *= Math.exp(-real * 14); if (this.squash > 0.95) return this.lose(); }
      let use = inp; if (this.squash) use = { ...inp, gas: 0, boost: 0, steer: 0 }; else if (m > 0.08 && !leap) use = { ...this.pilot.read(c, this.T, this.near), boost: 0, gas: 1 }; else if (!this.auto && c.s > 2790 && c.s < GAP[0] && c.v < 60 && inp.gas) c.v += dt * 16; this.live(dt, use, true); if (leap && c.y < 0.6 && !this.wet) { // short of the far side, into the water
        this.wet = true; const p = at(c.s, c.d, 0).setY(0.2); this.dir.fx.splash(this.T, p, 9, 7); this.dir.quake = 0.8; this.dir.ev.push(['splash', c.s]); Object.assign(c, { air: 0, falling: 1, v: c.v * 0.15, vy: -2.5 }); this.fell = 1; this.fallen = -0.3; }
      if (c.falling) { this.fallen += real; if (this.fallen > 1.05) return this.lose(); }
      if (leap) rig.leap(real, this.row, this.dir.quake); else rig.chase(real, this.row, this.dir.quake, mk * (this.ma || 0) * (this.side || 1), inp.back ? 1 : 0); if (c.s > FINISH) { this.state = 'finish'; this.t = 0; this.moment = 0; this.tell('finish', this.result()); this.tell('state', 'finish'); }
    } else if (this.state === 'finish') {
      this.ts += (1 - this.ts) * Math.min(1, real * 5); dt = real * this.ts; this.T += dt; const left = PARK - c.s, vd = Math.sqrt(50 * 50 + 2 * 25 * Math.max(0, left - SLIDE)), P = { ...this.pilot.read(c, this.T, 200), boost: 0, slide: left < SLIDE || !!c.sl }; this.pilot.want = -2.4; P.gas = c.v < vd - 1 ? 1 : 0; P.brake = c.v > vd + 0.5 ? Math.min(1, (c.v - vd) * 0.3) : 0; this.live(dt, P, false); if (left > SLIDE + 9 && !c.sl) rig.chase(real, this.row, this.dir.quake); else { if (rig.shot !== 'drift') this.e.finer(true); rig.drift(real, this.row, c.sl ? c.sl.V : c.v, this.stop || 0, this.dir.quake); } this.stop = c.sl?.end ? (this.stop || 0) + real : 0; if (this.stop > 5) { this.state = 'rebuild'; this.t = 0; this.TE = this.T; this.TS = this.T - this.stop + 0.4; this.dir.settle(this.log); this.dur = 0.9 + this.fly.plan(this.log, this.TS) + 3.4; this.tell('state', 'rebuild'); }
    } else if (this.state === 'rewind') {
      const k = Math.min(1, this.t / this.dur), g = easeIO(k); this.T = lerp(this.TA, this.TB, g); const o = this.log.at(this.T); this.row.set(o); this.dir.quake = 0; rig.room = o[BALL + 4] > 0.6 && o[BALL + 4] < 1.4 ? o[14] - o[BALL] - 7.7 : 99; rig.chase(real, this.row, 0.25 * (1 - k)); if (k >= 1) this.resume();
    } else if (this.state === 'rebuild') {
      const k = Math.min(1, this.t / this.dur); this.T = this.when(this.t); this.row.set(this.log.at(this.T)); this.dir.quake = 0; if (this.t > 0.2) this.e.finer(false); this.e.broken = this.row[FRONT]; this.e.fx.thin = true; /* no smoke in the lens */ rig.back(real, this.row, this.fly, this.t, this.dur - this.t); if (k >= 1) { this.T = this.T0; const r = this.last; this.title(true); this.state = 'end'; this.cut = !!this.hop; this.hop = false; this.last = r; this.tell('state', 'end'); }
    }
    this.draw();
  }
  draw() { const e = this.e; if (this.state !== 'rebuild') e.fx.thin = false; const o = this.row; dress(o, 0, this.m, this.wheels, this.car.wing); const cut = this.rig.cut || this.cut; e.close = this.rig.shot === 'drift' ? 5.5 : this.rig.shot === 'still' || this.rig.shot === 'home' ? 8 : 0; e.car.update(this.m, this.wheels, this.car.wing, cut); const f = e.car.fx, age = cut ? 9 : Math.min(9, Math.abs(this.T - (this.wasT ?? this.T))), want = Math.min(1, o[11] * Math.max(0, o[13]) / 26); this.wasT = this.T; e.car.heat.value += (want - e.car.heat.value) * (1 - Math.exp(-age * (want > e.car.heat.value ? 1.5 : 0.28))); f.x = o[11]; f.y = o[12]; f.w = 0.35; e.focus = this.focus.set(o[0], Math.max(o[1], height(o[14]) - 6), o[2]); this.refl.set(o[0], o[1] + 0.8, o[2]); this.cut = false; if (cut) e.s = o[14]; const rw = this.state === 'rewind'; e.look.fx.x = rw ? 0.016 : 0; e.look.carBlur = this.car.sl ? 0.22 : 0.35; const calm = this.rig.calm; e.look.spin = calm ? 0 : 1;
    // the drive itself is drawn sharp: only time running backwards and the camera that pans along with the slide are blurred
    e.look.blur = calm ? 0 : rw ? 0.07 : this.state === 'rebuild' ? 0.05 : this.state === 'finish' && this.car.sl ? 0.4 : 0; e.car.detail(this.state === 'rebuild' ? this.t < 3 || this.dur - this.t < 7 : this.rig.shot !== 'chase' || this.moment > 0.02 || this.state === 'intro'); e.frame(this.T, cut, this.refl); }
  lose() { this.fails++; this.squash = 0; const back = this.car.s > GAP[0] - 40 && this.car.s < GAP[1] + 30 ? 5.2 : 6; this.TA = this.T; this.TB = Math.max(this.T0 + 0.4, Math.min(this.T - back, (this.dir.caught || Infinity) - 0.6)); this.dur = 1.75; this.state = 'rewind'; this.t = 0; this.tell('state', 'rewind'); }
  resume() {
    const T = this.TB, o = this.log.at(T).slice(), c = this.car; this.T = T; this.log.cut(T); const v = Math.max(o[13], 52); c.reset(o[14], o[15], v); c.x = o[0]; c.z = o[2]; c.yaw = o[3]; c.spin = o[8]; c.charge = Math.max(c.charge, 0.6); this.dir.ease = Math.min(1.6, 1 + this.fails * 0.12); this.dir.restore(T, { front: o[FRONT], s: o[14], v, ball: [o[BALL], o[BALL + 1], o[BALL + 2], o[BALL + 3], o[BALL + 4] > 1.5 ? 2 : o[BALL + 4] > 0.75 ? 1 : o[BALL + 4] > 0.2 ? 0.5 : 0] }, 82 * this.dir.ease); this.pilot.reset(); this.pilot.want = c.d; this.state = 'run'; this.t = 0; this.moment = 0; this.ts = 0.6; if (c.s < 2712) this.told = false; this.tell('state', 'run'); this.tell('again');
  }
  result() { return (this.last = { time: this.time, top: this.car.top * 3.6, jump: this.car.flew, got: [...this.dir.got], pearls: this.dir.small, of: this.e.pearls.list.filter((q) => !q.big).length, fails: this.fails, auto: this.auto }); }
}
void ROW;
