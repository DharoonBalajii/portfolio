// Runs the disaster. It decides when each patch of road, building and vehicle goes, always timed to the car.
import { Vector3 } from 'three';
import { at, edge, walk, island, height, smooth, lerp, rng, heading, forward, rightOf, LEN, FINISH, GAP, CITY_END, PORT, COAST } from '../track.js';
import { NEVER } from '../world/env.js';
import { MARKS, BALL_R, BALL_HOME } from '../world/glass.js';
import { HOLES, RINGS } from './plan.js';
import { HL, HW, wrap, wall } from './car.js';
import { FRONT, N } from './history.js';

const COL = LEN / 2048, h2 = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Seconds a tree needs to go from standing to lying, for its speed k: the shader in world/props.js turns it by the same formula. */
const lean = (k, e) => Math.min(0.035 * (Math.cosh(Math.min(k * e, 6)) - 1) + 0.02 * e, 1.52), topple = (k) => { let a = 0, b = 4; while (b - a > 0.002) { const m = (a + b) / 2; if (lean(k, m) < 1.52) a = m; else b = m; } return b; };
const BEHIND = 18;   // metres behind the car a palm comes down if the car keeps its speed: the camera is past it by then
/** How far a building that goes over into the street has tipped after e seconds, by the same formula as rigid() in world/city.js. At SHUT / quick(h) there is no way under it any more. */
const quick = (h) => 1.15 * Math.sqrt(14.7 / Math.max(h, 8)), tip = (h, e) => Math.min(0.03 * (Math.cosh(Math.min(quick(h) * e, 6)) - 1) + 0.018 * e, 1.62), SHUT = 4.2;
/** Metres covered after each quarter second by someone who starts at speed v and keeps his foot down, without boost. */
const STEPS = 34, ahead = (v, out, gas = 1) => { let x = 0; for (let i = 0; i < STEPS; i++) { out[i] = x; const w = v + (gas ? (v < 70 ? 19 * (1 - (v / 70) ** 1.7) : -(v - 70) * 0.7) : -12) * 0.25; x += Math.max(0, v + w) * 0.125; v = Math.max(1, w); } return out; };
const arrive = (tab, x) => { if (x <= 0) return 0; for (let i = 1; i < STEPS; i++) if (tab[i] >= x) return (i - (tab[i] - x) / (tab[i] - tab[i - 1])) * 0.25; return 99; };
const tint = (s) => s < CITY_END ? [0.62, 0.50, 0.38] : s < COAST ? [0.52, 0.49, 0.45] : [0.74, 0.70, 0.64];

export class Director {
  constructor(e) {
    this.e = e; this.brk = e.U.uBreak.value; this.B = this.brk.image.data; const r = rng(4242), blds = e.city.blds; this.ev = []; this.fx = e.fx; this.done = new Map(); this.v = new Vector3(); this.ease = 1; this.mercy = new Set(); this.fellIn = {}; this.caughtBy = {};
    this.plan = blds.map((b) => { const p = lerp(0.10, 0.60, smooth(120, 900, b.s)), k = r(), early = k < p && b.s > 130, q = r(), type = q < 0.44 && b.h > 11 ? 1 : q < 0.70 ? 3 : q < 0.88 ? 2 : 4; return { early, type, eta: { 1: 3.05 + r() * 0.45, 2: 1.35 + r() * 0.5, 3: 1.9 + r() * 0.6, 4: 2.3 + r() * 0.6 }[type], late: [1, 2, 3, 3, 2, 4][Math.floor(r() * 6)], dir: r() < 0.5 ? -1 : 1, fire: r() < 0.24, r: r() }; });
    this.far = e.city.far.map((f, j) => ({ f, i: blds.length + j, early: r() < 0.16 && f.s > 260, eta: 3 + r() * 1.4, stay: Math.abs(f.d) > 120 && r() < 0.4, type: r() < 0.55 ? 2 : r() < 0.6 ? 4 : 1, dir: r() < 0.5 ? -1 : 1, r: r() }));
    const S = e.plan.solids; this.solids = S.map((o) => { const c = Math.abs(Math.cos(o.yaw)), s = Math.abs(Math.sin(o.yaw)); return { ...o, es: c * o.hl + s * o.hw, ed: c * o.hw + s * o.hl }; }).sort((a, b) => a.s - b.s);
    this.bombs = this.solids.filter((o) => o.q.haz && (o.q.type === 'bus' || o.q.type === 'truck' || r() < 0.40)).map((o) => ({ o, eta: 0.95 + r() * 0.35 })); this.mains = []; for (let s = 236, i = 0; s < 2760; s += 84 + r() * 90, i++) if (Math.abs(s - 604) > 60 && !(s > 1140 && s < 1380)) this.mains.push({ s, sd: i % 2 ? 1 : -1, size: 6 + r() * 4.5, h: 1.5 + r() * 5, eta: 0.95 + r() * 0.6 }); for (const [s, sd, size] of [[3140, 1, 9], [3302, -1, 8], [3450, 1, 11], [3610, -1, 9], [3690, 1, 9]]) this.mains.push({ s, sd, size, h: 2, eta: 1.1 });
    const I = e.plan.items; this.items = I; this.cranes = (I.crane || []).map((q) => q); this.tops = [...(I.box40 || []), ...(I.box20 || [])].filter((q) => q.h > 2 && Math.abs(q.d) < edge(q.s) + 7 && r() < 0.42); this.palms = [...(I.palmyra || []), ...(I.palm || [])].filter((q) => q.s > COAST && q.s < FINISH + 10 && Math.abs(q.d) < 12 && r() < 0.7).map((q) => { const k = 1.9 + r() * 0.4; return { q, k, t: topple(k), len: (I.palm || []).includes(q) ? 8 * q.sc[1] : 9.4 * q.sc[1] }; }); this.rtg = I.rtg || []; this.fair = new Float64Array(STEPS); this.real = new Float64Array(STEPS); this.reset();
  }
  reset() { this.caught = false; this.hurry = 0; this.told = -9; this.heaps = []; for (let i = 0; i < this.B.length; i += 2) this.B[i] = NEVER; this.brk.needsUpdate = true; const st = this.e.city.state; for (let i = 0; i < st.length; i += 4) { st[i] = NEVER; st[i + 3] = NEVER; } this.e.city.touch(); this.e.props.clear(); this.e.pearls.clear(); for (let i = 0; i < 6; i++) this.e.marks.set(i, NEVER, NEVER); this.fx.clear(); this.done.clear(); this.F = -70; this.vF = 0; this.quake = 0; this.ball = [...BALL_HOME, 0]; this.bv = 0; this.bh = 0; this.nextDust = 0; this.got = new Set(); this.small = 0; this.last = 0; this.rung = 0; this.e.broken = this.F; }
  /** Put the world back to how it was at time T. */
  restore(T, row, gap) {
    this.caught = false; this.palms.forEach((o, i) => { const t = this.done.get('palm' + i); if (t !== undefined && o.q.s > row.s - 4 && T > t + o.t * 0.6) { this.done.delete('palm' + i); this.e.props.hit(o.q, NEVER, 0, 0, 0); } }); this.hurry = 0; this.told = T; for (const b of this.e.city.blds) { const o = b.i * 4, t0 = this.e.city.state[o]; if (t0 < T - 1.6 && b.s + b.w / 2 > row.s && this.e.city.state[o + 1] === 1) this.e.city.state[o] = NEVER; } if (row.s < 1330 && this.done.get('mast') < T - 1.6) { this.done.delete('mast'); this.e.props.hit(this.items.mastt[0], NEVER, 0, 0, 0); } const st = this.e.city.state, hit = this.e.props.uni.uHit.value.image.data; for (let i = 0; i < this.B.length; i += 2) if (this.B[i] > T + 0.02) this.B[i] = NEVER; for (let i = 0; i < st.length; i += 4) { if (st[i] > T) st[i] = NEVER; if (st[i + 3] > T) st[i + 3] = NEVER; } this.e.city.touch(); for (let i = 0; i < hit.length; i += 4) if (hit[i] > T) hit[i] = NEVER; this.e.props.uni.uHit.dirty = true;
    for (const g of this.e.marks.marks) { if (g.time[0] > T) g.time[0] = NEVER; if (g.time[1] > T) g.time[1] = NEVER; } for (const q of this.e.pearls.list) if (this.e.pearls.taken(q) > T && this.e.pearls.taken(q) < NEVER) this.e.pearls.take(q, NEVER); this.small = this.e.pearls.list.filter((q) => !q.big && this.e.pearls.taken(q) <= T).length; this.fx.trim(T); this.q = null; for (const [k, t] of this.done) if (t > T) this.done.delete(k);
    this.F = Math.min(row.front, row.s - gap); for (let i = Math.max(0, Math.ceil(this.F / COL)); i < 2048; i++) if (i * COL > this.F && !HOLES.some((h) => i * COL > h.s - 6 && i * COL < h.s + h.len + 6)) for (let k = 0; k < 16; k++) this.B[(k * 2048 + i) * 2] = NEVER; this.brk.needsUpdate = true; this.ball = [...row.ball]; this.bv = this.ball[4] === 1 ? row.v : 0; this.bh = 0; this.nextDust = T; this.vF = row.v * 0.9; this.e.broken = this.F;
  }
  /** For the way back: whatever went early now goes when the break passes it, so in reverse everything stands again before the camera gets there. */
  settle(log) {
    const F = new Float64Array(2049).fill(-1), C = (s) => F[Math.min(2048, Math.max(0, Math.round(s / COL)))], late = (t, s, x = 0) => { const c = C(s); return t < NEVER && c > 0 ? Math.max(t, c + x) : t; };
    for (let i = 1; i < log.n; i++) { const a = log.d[(i - 1) * N + FRONT], b = log.d[i * N + FRONT]; for (let c = Math.max(0, Math.ceil(a / COL)); c <= b / COL && c < 2049; c++) F[c] = log.t[i]; }
    for (let i = 0; i < 2048; i++) if (F[i] > 0) for (let k = 0; k < 16; k++) { const o = (k * 2048 + i) * 2; if (this.B[o] < NEVER) this.B[o] = Math.max(this.B[o], F[i]); } this.brk.needsUpdate = true;
    const st = this.e.city.state, go = (i, s, r) => { const o = i * 4; st[o] = late(st[o], s, r); if (st[o + 3] < NEVER) st[o + 3] = Math.max(st[o + 3], st[o] + 1.5); }; for (const b of this.e.city.blds) go(b.i, b.s - 5, this.plan[b.i].r * 0.45); for (const o of this.far) go(o.i, o.f.s + 8, o.r); this.e.city.touch();
    const u = this.e.props.uni.uHit, hit = u.value.image.data; for (const L of Object.values(this.items)) for (const q of L) if (q.id !== undefined) hit[q.id * 4] = late(hit[q.id * 4], q.s); u.dirty = true;
    this.e.marks.marks.forEach((g, i) => { if (MARKS[i]) g.time[1] = late(g.time[1], i === 3 ? 2486 : MARKS[i].s + 20); });
  }
  breakTime(s, d) { return this.B[(Math.min(15, Math.max(0, Math.trunc(d / 4 + 8))) * 2048 + Math.min(2047, Math.max(0, Math.trunc((s / LEN) * 2048)))) * 2]; }
  once(key, T, fn) { if (this.done.has(key)) return; this.done.set(key, T); fn(); }
  floor(s) { return height(s) + 0.1; }
  update(dt, T, car, run) {
    const e = this.e, fx = this.fx, sp = Math.max(car.v, 26), eta = (s) => (s - car.s) / sp, ev = this.ev;
    // the edge of the break
    const gap = car.s - this.F, hard = smooth(150, 3000, car.s), goal = lerp(104, 66, hard) * this.ease; if (run) { const want = car.v + (gap - goal) * 0.75; this.vF += (Math.min(98, Math.max(22 + 12 * hard, want)) - this.vF) * Math.min(1, dt * 2.6); } else this.vF *= Math.exp(-dt); const F0 = this.F; this.F = Math.min(FINISH, this.F + this.vF * dt); this.advance(F0, this.F, T); e.broken = Math.max(e.broken, this.F);
    const bank = e.U.uBank.value, bc = at(Math.max(0, this.F - 62), 0, 12); bank.set(bc.x, bc.y, bc.z, 0.020 * smooth(-60, 20, this.F) * (1 - smooth(4180, 4260, this.F)));
    if (run && this.F > -40 && this.F < FINISH - 2 && T > this.nextDust) { this.nextDust = T + 0.075; const s = this.F + this.fx.rnd(7), W = edge(s) + walk(s), d = fx.rnd(W + (s < CITY_END ? 16 : 6)), wet = s > CITY_END - 10 && s < PORT[0] + 30; if (!(s > GAP[0] - 6 && s < GAP[1] + 6)) { fx.dust(T, at(s, d, -1), 11 + fx.r() * 9, 2, { tint: tint(s), v: [0, 2.2, 0], over: 0.15 }); if (fx.r() < 0.6) fx.chunks(T, at(s, d, 0.2), 5, 6, 0.34, this.floor(s) - 9, { spread: 3 }); } if (s > COAST || wet) if (fx.r() < 0.5) fx.splash(T + 0.9, at(s, d).setY(0.3), 5 + fx.r() * 4); }
    this.quake = Math.max(this.quake * Math.exp(-dt * 2.4), run ? 0.16 * smooth(110, 25, gap) : 0);
    if (!run) return this.after(dt, T, car); ahead(Math.max(car.v, lerp(30, 50, smooth(150, 1500, car.s)) * (2 - this.ease)), this.fair); ahead(car.v, this.real, car.brake < 0.4);
    // holes in the road ahead
    HOLES.forEach((h, i) => { if (eta(h.s) < 2.35 * (0.4 + 0.6 * this.ease) && h.s > car.s && !this.mercy.has(i)) this.once('hole' + i, T, () => this.hole(h, T)); });
    // buildings
    const st = e.city.state; for (const b of e.city.blds) { const t0 = st[b.i * 4], p = this.plan[b.i], x = eta(b.s); if (t0 >= NEVER) { if (p.early && p.type === 1) { const n = this.ease >= 1.6 ? 2 : this.caughtBy['b' + b.i] || 0, end = b.s + b.w / 2 + 2 - car.s; if (end > -6 && (n > 1 ? end < -2 : end > 0 && arrive(this.fair, end) < Math.min(4.6, SHUT / quick(b.h)) - 0.56 - p.r * 0.35 - n * 0.5)) this.fell(b, T, 1, p, NEVER); else if (this.F > b.s - 5) this.fell(b, T + p.r * 0.45, p.late, p, T + 1.5 + p.r); } else if (p.early && x > 0 && x < p.eta * (car.v > 30 ? 1 : 0.7)) this.fell(b, T, p.type, p, NEVER); else if (this.F > b.s - 5) this.fell(b, T + p.r * 0.45, p.late, p, T + 1.5 + p.r); } else if (this.F > b.s && st[b.i * 4 + 3] >= NEVER) { st[b.i * 4 + 3] = T + 0.3 + p.r * 0.9; e.city.touch(); } }
    for (const o of this.far) { if (o.stay || st[o.i * 4] < NEVER) continue; const x = eta(o.f.s); if ((o.early && x > 0.5 && x < o.eta) || this.F > o.f.s + 8) { e.city.set(o.i, T + o.r * 1.3, o.type, o.dir, T + 4 + o.r * 2); const p = at(o.f.s, o.f.d, 2); fx.dust(T + 0.4 + o.r, p, Math.min(30, 12 + o.f.h * 0.4), 2, { over: 1.4, life: 5, spread: 8 }); } }
    // things that blow up
    for (let i = 0; i < this.bombs.length; i++) { const { o, eta: q } = this.bombs[i], x = eta(o.s); if (x < q && x > 0.45) this.once('bomb' + i, T, () => { const p = at(o.s, o.d, 1), side = Math.sign(o.d - car.d) || 1, f = forward(o.s), R = rightOf(o.s), k = 2.5 + fx.r() * 3, big = o.mass > 3; fx.fireball(T, p, big ? 10.5 : 7.5, this.floor(o.s)); if (e.props.hitTime(o.q) > T) e.props.hit(o.q, T, f.x * k + R.x * side * 3.4, big ? 8.5 : 11, f.z * k + R.z * side * 3.4); this.shake(0.55, o.s, car); }); }
    this.mains.forEach((m, i) => { const x = eta(m.s); if (x < m.eta && x > 0.3) this.once('main' + i, T, () => { const p = at(m.s, m.sd * (edge(m.s) + walk(m.s) + 0.5), m.h); fx.fireball(T, p, m.size, this.floor(m.s), { paper: 16 }); this.shake(0.5, m.s, car); for (const o of this.near(m.s, 9)) if (o.soft && Math.sign(o.d) === m.sd && e.props.hitTime(o.q) > T) this.fling(o, T, fx.rnd(5), 7 + fx.r() * 4, -m.sd * (2 + fx.r() * 4)); }); });
    // set pieces
    for (const s of [812, 1512]) if (eta(s) < 0.60 && eta(s) > 0) this.once('skyw' + s, T, () => { for (const q of this.items.skyw) if (Math.abs(q.s - s) < 3) e.props.hit(q, T, 1, 0, 0); fx.sparks(T, at(s, 0, 6.4), 90, [0, -0.2, 0], 9, this.floor(s), { cone: 1, life: 1.2, spread: 1.2 }); fx.dust(T + 0.1, at(s, 0, 5), 6, 4, { tint: tint(s), over: 0.4 }); fx.chunks(T, at(s, 0, 6), 24, 4, 0.22, this.floor(s), { spread: 3 }); fx.dust(T + 0.8, at(s, 0, 0.3), 12, 5, { spread: 7 }); ev.push(['snap', s]); this.shake(0.5, s, car); });
    if (this.items.mastt && ((this.caughtBy.mast || 0) > 1 ? car.s > 1338 : arrive(this.fair, 1336 - car.s) < 3.12 - (this.caughtBy.mast || 0) * 0.5)) this.once('mast', T, () => { const q = this.items.mastt[0], R = rightOf(q.s), Ti = T + 3.62; e.props.hit(q, T, -R.x, -1.24, -R.z); ev.push(['groan', q.s]); fx.sparks(T, at(q.s, q.d, 1), 60, [0, 0.5, 0], 10, this.floor(q.s), { life: 1 }); for (let i = 0; i < 7; i++) { const p = at(q.s, q.d - 9 - i * 6.5, 0.3); fx.dust(Ti - 0.1 + i * 0.03, p, 9, 2, { over: 0.1 }); fx.sparks(Ti - 0.1 + i * 0.03, p, 30, [0, 0.7, 0], 9, this.floor(q.s), { life: 0.9 }); } this.later(Ti, () => { ev.push(['impact', q.s, 1]); this.shake(0.9, q.s, car); }); });
    this.cranes.forEach((q, i) => { if (eta(q.s) < 3.7 && eta(q.s) > 0 && i % 2 === 0) this.once('crane' + i, T, () => { const R = rightOf(q.s), Ti = T + 4.0; e.props.hit(q, T, -R.x, -1.13, -R.z); ev.push(['groan', q.s]); for (let j = 0; j < 8; j++) { const p = at(q.s, q.d - 12 - j * 8, 0.3); fx.dust(Ti - 0.15 + j * 0.03, p, 12, 2, { tint: tint(q.s), over: 0.15 }); fx.sparks(Ti - 0.15 + j * 0.03, p, 26, [0, 0.8, 0], 11, this.floor(q.s), { life: 1 }); } this.later(Ti, () => { ev.push(['impact', q.s, 1.3]); this.shake(1, q.s, car); }); }); });
    this.tops.forEach((q, i) => { const x = eta(q.s); if (x < 0.75 && x > -0.6) this.once('box' + i, T, () => { const R = rightOf(q.s), f = forward(q.s), k = -Math.sign(q.d) * (3 + fx.r() * 3.5); e.props.hit(q, T, R.x * k + f.x * 2, 0.6 + fx.r() * 1.5, R.z * k + f.z * 2); ev.push(['clang', q.s]); const p = at(q.s, q.d - Math.sign(q.d) * 4, 0.4); fx.dust(T + 1.0, p, 8, 2, { tint: tint(q.s) }); fx.sparks(T + 1.0, p, 26, [0, 0.6, 0], 7, this.floor(q.s)); }); });
    this.fellPalms(T, car);
    // the glass
    MARKS.forEach((m, i) => { if (i === 3) return; if (car.s > m.from || eta(m.s) < 4.6) this.once('build' + i, T, () => { this.e.marks.set(i, T, NEVER); ev.push(['build', i]); }); const x = m.s - car.s; if (i === 1 ? car.s > RINGS[0] + 3 : i === 4 ? car.s > 2972 : i === 2 ? x < 16 : x < 26) this.once('smash' + i, T, () => { this.e.marks.set(i, this.e.marks.marks[i].time[0], T + (i === 1 ? 0.25 : 0)); ev.push(['glass', i]); this.shake(0.4, car.s, car); }); }); if (car.s > 1700) this.once('build3', T, () => this.e.marks.set(3, T, NEVER));
    while (this.rung < RINGS.length && car.s > RINGS[this.rung]) { const n = this.rung++; this.once('ring' + n, T, () => { car.charge = Math.min(1, car.charge + 0.06); ev.push(['ring', n]); }); } if (this.rung && car.s < RINGS[this.rung - 1]) this.rung = RINGS.findIndex((s) => s > car.s);
    this.rollBall(dt, T, car); this.queue(T); this.touch(dt, T, car); this.crush(T, car); this.rubble(dt, T, car); this.warn(dt, T, car); this.pickups(T, car);
  }
  after(dt, T, car) { this.queue(T); this.touch(dt, T, car); this.pickups(T, car); }
  later(t, fn) { (this.q ||= []).push([t, fn]); } queue(T) { if (!this.q) return; const go = this.q.filter((x) => x[0] <= T); if (go.length) { this.q = this.q.filter((x) => x[0] > T); for (const x of go) if (T - x[0] < 0.5) x[1](); } }
  shake(k, s, car) { this.quake = Math.max(this.quake, k * Math.exp(-Math.abs(s - car.s) / 70)); }
  advance(a, b, T) {
    let hit = false; for (let i = Math.max(0, Math.ceil(a / COL)); i <= Math.min(2047, Math.floor(b / COL)); i++) { const s = i * COL, e = edge(s); for (let k = 0; k < 16; k++) { const d = Math.abs((k - 8) * 4 + 2), o = (k * 2048 + i) * 2, t = T + 0.40 * h2(i, k) + (d < e ? 0.24 * (1 - d / e) : 0); if (this.B[o] > t) { this.B[o] = t; hit = true; } } } if (hit) this.brk.needsUpdate = true;
  }
  hole(h, T) {
    const t0 = T + 0.95; for (let i = Math.floor(h.s / COL); i <= (h.s + h.len) / COL; i++) { const s = i * COL, end = Math.min(s - h.s, h.s + h.len - s), W = edge(s) + walk(s) + 3; for (let k = 0; k < 16; k++) { const d = (k - 8) * 4 + 2; if (Math.sign(d) !== h.side || Math.abs(d) > W) continue; if (end < 5 && h2(i, k) > 0.35 + end * 0.13) continue; const o = (k * 2048 + i) * 2; this.B[o] = Math.min(this.B[o], t0 + h2(i, k + 40) * 0.35 + (s - h.s) * 0.006); } } this.brk.needsUpdate = true;
    const fl = this.floor(h.s); for (let j = 0; j < 4; j++) { const p = at(h.s + (j + 0.5) * h.len / 4, h.side * 5, -1.2); this.fx.dust(t0 + 0.12 + j * 0.05, p, 8, 2, { tint: tint(h.s), v: [0, 3, 0], over: 0.3, life: 2.6, alpha: 0.62 }); this.fx.chunks(t0 + j * 0.05, p, 8, 6, 0.26, fl - 8, { spread: 3 }); if (h.s > COAST) this.fx.splash(t0 + 0.7, p.clone().setY(0.4), 6); } this.ev.push(['crack', h.s, h.side]);
  }
  fell(b, t0, type, p, tg) {
    const e = this.e, fx = this.fx; e.city.set(b.i, t0, type, p.dir, tg); const s = b.s, W = edge(s) + walk(s), fl = this.floor(s), R = rightOf(s), out = -b.sd, v = [R.x * out * 3.2, 0.8, R.z * out * 3.2], c = tint(s), side = (x, d, h) => at(s + x, b.sd * d, h), half = b.w * 0.42, office = b.style === 'glass' || b.style === 'precast';
    for (let i = 0; i < 2; i++) fx.puff(2, t0 + 0.05 + i * 0.2, side(fx.rnd(half), W - 0.4, b.h * (0.35 + 0.35 * i)), v, { life: 2, s0: 3, s1: 9, tint: c, alpha: 0.6 }); fx.chunks(t0 + 0.05, side(0, W - 0.6, b.h * 0.6), 16, 3.5, 0.24, fl, { spread: half, over: 1.3, v: [v[0], 0, v[2]] });
    if (office) { fx.paper(t0 + 0.2, side(0, W - 1, b.h * 0.6), 26, fl, [v[0] * 1.5, 2, v[2] * 1.5]); fx.chunks(t0 + 0.05, side(0, W - 0.8, b.h * 0.6), 22, 4, 0.42, fl, { spread: half, over: 1.0, kind: 3, v: [v[0], 0, v[2]] }); }
    if (type === 1) { const k = 1.15 * Math.sqrt(14.7 / Math.max(b.h, 8)), Ti = t0 + Math.acosh(1.45 / 0.03 + 1) / k; for (let i = 0; i < 5; i++) fx.dust(Ti - 0.12 + i * 0.03, side(fx.rnd(half), W - 3 - i * b.h * 0.18, 0.2), 12, 1, { tint: c, over: 0.1, v: [0, 1.6, 0] }); fx.chunks(Ti - 0.1, side(0, W - b.h * 0.5, 0.6), 26, 9, 0.3, fl, { spread: 5 }); fx.dust(t0 + 0.7, side(0, W - 1, 0), 9, 2, { tint: c }); this.later(Ti - 0.05, () => { this.ev.push(['impact', s, 0.8]); this.quake = Math.max(this.quake, 0.8 * Math.exp(-Math.abs(s - this.carS) / 60)); }); }
    else fx.dust(t0 + (type === 3 ? 0.9 : 0.55), side(0, W - 1.5, 0), 11.5, 4, { tint: c, v, over: 1.1, spread: half });
    if (p.fire && type !== 1 && s > 200) this.later(t0 + 0.25, () => { fx.fireball(t0 + 0.27, side(fx.rnd(half * 0.6), W - 0.5, 2 + p.r * 4), 5.5 + p.r * 3, fl, { paper: office ? 20 : 6 }); }); this.ev.push(['crumble', s, b.sd, type]);
  }
  rollBall(dt, T, car) {
    const b = this.ball, fx = this.fx; if (b[4] === 0) { if ((1990 - car.s) / Math.max(car.v, 30) < 1.15 && car.s < 1996) { b[4] = 0.5; this.bh = 0; this.ev.push(['loose']); } else return; }
    if (b[4] === 0.5) { this.bh -= 20 * dt; b[2] += this.bh * dt; b[0] += 23 * dt; b[3] += 1.2 * dt; if (b[2] <= BALL_R) { b[2] = BALL_R; b[4] = 1; this.bv = Math.max(38, car.v * 0.8); this.bh = 8; const p = at(b[0], 0, 0.2); fx.dust(T, p, 15, 8, { spread: 7 }); fx.chunks(T, p, 50, 12, 0.36, this.floor(b[0]), { spread: 3 }); this.shake(1.1, b[0], car); this.ev.push(['slam', b[0]]); } return; }
    if (b[4] !== 1) return; const g = car.s - b[0], want = car.v + (g - 24) * 0.8; this.bv += (Math.min(96, Math.max(20, want)) - this.bv) * Math.min(1, dt * 2.2); b[0] += this.bv * dt; b[3] += (this.bv * dt) / BALL_R; const lim = edge(b[0]) - 1.5; b[1] += Math.max(-7, Math.min(7, (Math.max(-lim, Math.min(lim, car.d * 0.9)) - b[1]) * 1.1)) * dt; if (b[2] > BALL_R || this.bh > 0) { this.bh -= 20 * dt; b[2] = Math.max(BALL_R, b[2] + this.bh * dt); if (b[2] === BALL_R && this.bh < -1.5) { this.bh *= -0.36; this.shake(0.5, b[0], car); this.ev.push(['thud', b[0]]); } else if (b[2] === BALL_R) this.bh = 0; }
    this.quake = Math.max(this.quake, 0.30 * smooth(70, 12, g)); if (fx.r() < dt * 26) { const p = at(b[0] - 3, b[1] + fx.rnd(4), 0); fx.dust(T, p, 7, 1, { over: 0.05 }); fx.chunks(T, p, 3, 8, 0.2, this.floor(b[0])); }
    for (const o of this.near(b[0] + 2, 5)) if (Math.abs(o.d - b[1]) < 5.4 && this.e.props.hitTime(o.q) > T) this.fling(o, T, 16 + fx.r() * 10, 4 + fx.r() * 6, Math.sign(o.d - b[1] || 1) * (4 + fx.r() * 5));
    if (g < 11.8 && car.s > 2050) { car.v += 9; b[0] = car.s - 12.4; this.bv *= 0.72; this.ev.push(['bump']); this.quake = 1; } if (b[0] > 2486) { b[4] = 2; this.e.marks.set(3, this.e.marks.marks[3].time[0], T); const f = this.e.marks.marks[3]; f.time[2] = 2.2; this.ev.push(['glass', 3]); this.shake(0.8, b[0], car); fx.dust(T, at(b[0], b[1], 0), 12, 5, {}); }
  }
  near(s, w) { let a = 0, b = this.solids.length; while (a < b) { const m = (a + b) >> 1; if (this.solids[m].s < s - w - 5) a = m + 1; else b = m; } const out = []; for (; a < this.solids.length && this.solids[a].s < s + w + 5; a++) if (Math.abs(this.solids[a].s - s) < w + this.solids[a].es) out.push(this.solids[a]); return out; }
  fling(o, T, along, up, across) { const f = forward(o.s), R = rightOf(o.s); this.e.props.hit(o.q, T, f.x * along + R.x * across, up, f.z * along + R.z * across); }
  /** The car against everything that stands. Nothing stops it dead. */
  touch(dt, T, car) {
    this.carS = car.s; if (car.falling || (car.air && car.y > height(car.s) + 1.6)) return; for (const o of this.near(car.s, 3)) {
      const ds = o.s - car.s, dd = o.d - car.d, gs = Math.abs(ds) - o.es - HL, gd = Math.abs(dd) - o.ed - HW; if (this.e.props.hitTime(o.q) <= T || o.q.h > 1.5) continue; if (this.breakTime(o.s, o.d) < T + 0.2) continue;
      if (gs < 0 && gd < 0) {
        const m = o.mass, sd = Math.sign(dd) || 1, v = car.v, graze = gd > -0.5 && m > 0.3, k = 1.4 / (1.4 + m); const p = at(o.s - Math.sign(ds) * o.es * 0.8, o.d - sd * o.ed * 0.8, 0.7), fl = this.floor(o.s);
        if (o.q.type === 'pole' || /^(palm|tree|palmyra)/.test(o.q.type)) { const f = forward(o.s), R = rightOf(o.s); this.e.props.hit(o.q, T, f.x + R.x * sd * 0.6, -2.4, f.z + R.z * sd * 0.6); car.v *= 0.66; car.shove(-sd * 0.4, -sd * 4); }
        else if (graze) { this.fling(o, T, v * k * 0.22, 0.8 + v * 0.012, sd * (1.5 + v * 0.05 * k)); car.v *= 1 - 0.09 * Math.min(1, m); car.shove(sd * gd, -sd * 3.2 * Math.min(1, m)); }
        else { this.fling(o, T, v * (0.35 + 0.75 * k), Math.min(11, 1.6 + v * 0.10 * k), sd * v * 0.16 * k + this.fx.rnd(1.5)); car.v *= 1 - Math.min(0.46, 0.30 * m / (m + 0.7) + (m > 3 ? 0.16 : 0)); if (m > 0.8) car.shove(-sd * 0.3, -sd * 5); car.hv += Math.min(2.4, m * 1.4); }
        const w = Math.min(1.6, 0.25 + m); this.fx.sparks(T, p, 18 * w, [0, 0.5, 0], 6 + v * 0.16, fl, { cone: 0.9 }); if (m > 0.3) this.fx.chunks(T, p, 10 * w, 4 + v * 0.06, 0.13, fl, { kind: m > 0.4 && o.q.haz !== undefined ? 3 : 0 }); this.quake = Math.max(this.quake, Math.min(1, 0.18 + m * 0.5)); this.ev.push(['hit', m, graze, o.q.type, sd]);
      } else if (gs < 0 && gd < 1.0 && car.v > 38 && o.mass > 0.4 && ds < -o.es * 0.2) this.once('near' + o.q.type + o.q.id, T, () => { car.charge = Math.min(1, car.charge + 0.05); this.ev.push(['near', Math.sign(dd)]); });
    }
  }
  /** Palms come down across the road just behind a car that keeps its speed. One that slows down is under them. */
  fellPalms(T, car) {
    if (car.s < COAST - 200) return; const fx = this.fx, v = Math.max(car.v, 26); if (car.s > 3540) this.once('palms', T, () => this.ev.push(['palms']));
    this.palms.forEach((o, i) => {
      const { q, k, t } = o, x = q.s - car.s, n = this.caughtBy[i] || 0; if (x < -4 || this.done.has('palm' + i) || this.e.props.hitTime(q) < T) return;
      const go = v > 70 ? 70 * t + (v - 70) * (1 - Math.exp(-0.7 * t)) / 0.7 : v * t; if (x > (n > 1 ? 1 : (go - BEHIND * this.ease) * (n ? 0.55 : 1))) return;   // a boost may run out on the way. A tree that has caught someone waits longer, and from the third try until the car is past
      this.once('palm' + i, T, () => {
        const R = rightOf(q.s), f = forward(q.s), sd = -Math.sign(q.d), fl = this.floor(q.s); this.e.props.hit(q, T, R.x * sd - f.x * 0.15, -k, R.z * sd - f.z * 0.15); this.ev.push(['creak', q.s, -sd]);
        for (let j = 1; j < 5; j++) { const p = at(q.s, q.d + sd * o.len * j * 0.26, 0.3); fx.dust(T + t - 0.04, p, 6 + j, 2, { tint: tint(q.s), over: 0.1 }); fx.chunks(T + t, p, 12, 6, 0.15, fl, { spread: 1.6 }); }
        this.later(T + t - 0.28, () => { const g = this.carS - q.s; if (q.s > 4010 && g > -14 && g < 30) this.ev.push(['timber']); });
        this.later(T + t, () => { const g = this.carS - q.s; this.ev.push(['thud', q.s]); this.quake = Math.max(this.quake, 0.65 * Math.exp(-Math.abs(g) / 60)); if (g > 2 && g < 34) { car.charge = Math.min(1, car.charge + 0.05); this.ev.push(['near', -sd]); } });
      });
    });
  }
  /** Is the car under a trunk, or driving into one that lies there? Past its tip the road is free. */
  crush(T, car) {
    if (this.caught || car.air || car.falling || car.s < COAST) return; for (let i = 0; i < this.palms.length; i++) {
      const { q, k, len } = this.palms[i]; if (Math.abs(q.s - car.s) > 6 || !this.done.has('palm' + i)) continue; const g = lean(k, T - this.done.get('palm' + i)), u = (car.d - q.d) * -Math.sign(q.d) - HW + 0.15; if (u < 0) continue;
      const r = u / Math.max(0.01, Math.sin(g) * 0.989); if (r > len || r * Math.cos(g) - 0.6 > 1.05 || Math.abs(q.s - 0.15 * u - car.s) > HL + 0.2) continue;
      return this.wreck(T, car, i, this.done.get('palm' + i), 'palm', -Math.sign(q.d));
    }
  }
  /** The car has run into something it cannot pass. */
  wreck(T, car, key, t0, what, side) {
    const p = at(car.s + 1.6, car.d, 0.8), fl = this.floor(car.s); this.fx.sparks(T, p, 90, [0, 0.5, 0], 11, fl, { cone: 1 }); this.fx.chunks(T, p, 40, 8, 0.2, fl, { kind: 3 }); this.fx.dust(T, p, 7, 5, { tint: tint(car.s) }); this.quake = 1; this.caught = t0; this.caughtBy[key] = (this.caughtBy[key] || 0) + 1; this.ev.push(['crush', side, what]);
  }
  /** What lies on the road is solid: a building across the street stops the car, the heap at the foot of one pushes it back onto the road. */
  rubble(dt, T, car) {
    if (this.caught || car.falling || (car.air && car.y > height(car.s) + 2.2)) return; const st = this.e.city.state;
    for (const b of this.e.city.blds) {
      const half = b.w / 2 + HL - 0.7; if (b.s < car.s - half) continue; if (b.s - 12 > car.s + half) break; if (Math.abs(b.s - car.s) > half) continue; const o = b.i * 4, e = T - st[o]; if (e <= 0.4 || st[o + 3] < T) continue;
      const type = st[o + 1], k = quick(b.h) * e, front = Math.abs(b.d), u = front - b.sd * car.d; let over = -1;   // u: how far the car is out from the front of the house
      if (type === 1 && k < 4.75) { const a = tip(b.h, e), y0 = (u + 0.8 - 0.8 * Math.cos(a)) / Math.sin(a); if (a > 0.7 && y0 < b.h && y0 * Math.cos(a) - 0.8 * Math.sin(a) - Math.max(0, a - 0.5) * 1.5 < 1.1) over = 9; }
      else over = (type === 1 ? b.h + 1.2 : type === 2 ? (e > 1.1 ? 5.4 : 0) : type === 3 ? (e > 2.1 ? 5.4 : 0) : k > 3.9 ? 3.6 : 0) + HW - u;
      if (over > (type === 1 ? 1.7 : 2.1) && (over === 9 || (this.ease < 1.6 && (this.caughtBy['b' + b.i] || 0) < 2))) return this.wreck(T, car, 'b' + b.i, st[o], type === 1 ? 'house' : 'heap', b.sd);
      if (over > 0) { car.shove(-b.sd * Math.min(over, (over > 2 ? 30 : 13) * dt), -b.sd * 3); car.v *= Math.exp(-dt * 0.9); if (!(this.rubT > T)) { this.rubT = T + 0.12; this.ev.push(['scrape', b.sd, 4 + over * 3]); } }
    }
    if (Math.abs(car.s - 1330) < HL + 1.9 && this.done.has('mast') && T > this.done.get('mast') + 3.42) return this.wreck(T, car, 'mast', this.done.get('mast'), 'mast', 1);
    for (const s of [812, 1512]) if (Math.abs(car.s - s) < HL + 1.4 && Math.abs(car.d) < 3.5 + HW && T > (this.done.get('skyw' + s) ?? 1e9) + 0.78) return this.wreck(T, car, 'skyw' + s, this.done.get('skyw' + s), 'bridge', Math.sign(car.d) || 1);
  }
  /** Which parts of the road ahead are heaped up: side, and how far out on that side one can still drive. */
  piles(s0, s1, T) {
    const out = [], st = this.e.city.state; for (const b of this.e.city.blds) { if (b.s < s0 - 9) continue; if (b.s > s1 + 9) break; const t0 = st[b.i * 4]; if (t0 > T || st[b.i * 4 + 3] < T) continue; const type = st[b.i * 4 + 1]; out.push({ s: b.s, w: b.w / 2 + HL, sd: b.sd, lim: Math.abs(b.d) - HW - 0.35 - (type === 1 ? (b.h < 14 && quick(b.h) * (T - t0) > 4 ? b.h + 1.2 : 0) : type === 4 ? 3.6 : 5.4) }); } return out;
  }
  /** Someone who will not make it at this speed hears about it while a boost still helps, and always has some boost left for it. */
  warn(dt, T, car) {
    let late = 0; const st = this.e.city.state, x = car.s, slow = (end, t) => end > 0 && end < 420 && arrive(this.real, end) > t - T - 0.08; if (!car.air && !car.falling && !this.caught) {
      for (const b of this.e.city.blds) { if (b.s < x - 12) continue; if (b.s > x + 420) break; const t0 = st[b.i * 4]; if (t0 < NEVER && st[b.i * 4 + 1] === 1 && st[b.i * 4 + 3] >= NEVER && Math.abs(b.d) - b.sd * car.d < b.h + 1 && slow(b.s + b.w / 2 + 1 - x, t0 + (SHUT + 0.12) / quick(b.h))) late = 1; }
      if (this.done.has('mast') && slow(1334 - x, this.done.get('mast') + 3.42)) late = 1;
      if (x > COAST - 200) this.palms.forEach((o, i) => { const t0 = this.done.get('palm' + i); if (t0 !== undefined && slow(o.q.s + 3 - x, t0 + o.t - 0.12)) late = 1; });
      if (x > 260 && x - this.F < 36 && this.vF > car.v - 1) late = 2;
    }
    this.lag = late ? (this.lag || 0) + dt : 0; if (this.lag < (car.brake > 0.3 ? 0.03 : 0.12)) late = 0; this.hurry = late; if (late && T > this.told + 1.5 && car.boosting < 0.3) { this.told = T; car.charge = Math.max(car.charge, 0.5); car.push = 3; this.ev.push(['hurry', late]); }
  }
  pickups(T, car) {
    const L = this.e.pearls.list; for (const q of L) { if (q.s < car.s - 6) continue; if (q.s > car.s + 7) break; if (this.e.pearls.taken(q) < NEVER) continue; const dy = q.pos[1] - (car.y + 0.8), ds = Math.abs(q.s - car.s), dd = Math.abs(q.d - car.d); if (q.big ? ds < 4 && dd < 5.4 && Math.abs(dy) < 9 : ds < 2.9 && dd < 1.75 && Math.abs(dy) < (q.air ? 3.4 : 1.8)) { this.e.pearls.take(q, T); const p = this.v.set(...q.pos).clone(); if (q.big) { for (const x of L) if (x.big === q.big && x !== q) this.e.pearls.take(x, T); const again = this.got.has(q.big - 1); this.got.add(q.big - 1); car.charge = Math.min(1, car.charge + 0.34); this.fx.sparks(T, p, 120, [0, 0.3, 0], 13, this.floor(q.s), { cone: 1, g: 0.25, life: 1.6, w: 0.022, col: [7, 5.2, 4.8] }); this.ev.push(['project', q.big - 1, again]); } else { this.small++; car.charge = Math.min(1, car.charge + 0.036); this.fx.sparks(T, p, 9, [0, 0.4, 0], 5, this.floor(q.s), { cone: 0.9, g: 0.4, life: 0.5, col: [5, 4, 3.8] }); this.ev.push(['pearl']); } } }
  }
}
void wrap; void wall; void island; void heading;
