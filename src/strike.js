// The pearl breaks the glass. While the button is held it bounces off the back of the pane, twice, each time from further away.
// Then it takes a long run, comes through, falls onto the bar at the bottom of the page and bounces until it lies still.
import { Quaternion, Vector3 } from 'three';

const { min, max, exp, sin, cos, sqrt, abs, sign, PI } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
const HIT = [0.52, 1.08, 1.86], BACK = [4.4, 9, 27], CRACK = [0.3, 0.6, 1], FORCE = [0.55, 0.85]; // seconds, how far back it goes before each hit, how far the cracks have run after it
const TOUCH = 0.075, SKIN = 0.09, SURE = HIT[1] + 0.3; // how long it stays on what it hits, the glass between them, and from when on it can no longer be called back
/** Where on the pane it hits, as the viewer sees it: right in front of its middle. */
export const mark = (p, dist) => { const k = dist / (dist + max(p.s, 0.45) + SKIN); return { x: p.x * k, y: p.y * k }; };
const FALL = 34, UP = 4.4, KEEP = 0.58; // gravity, the little hop out of the glass, how much speed a bounce keeps

/** say: { knock(n), run(), land(force) }, broke(): the glass is through. */
export function createStrike({ say, broke, landing }) {
  let phase = 'rest', t = 0, base = null, from = null, off = 0, cold = false, path = [], land = null, done = 0, offX = 0, offY = 0, vz = 0, told = 0, x = 0, y = 0, z = 0, r = 0, heal = 0, dip = 0, dipV = 0, lean = 0, leanV = 0;
  const dir = new Vector3(0, 0, 1), was = new Vector3(), axis = new Vector3(), turn = new Quaternion(), spin = new Quaternion();
  const strike = {
    /** Nobody is holding the button: the tour does it. */ alone: false, ring: 0, crack: 0, rate: 1, k: 1, dir, spin, floor: null, /** The last blow against the pane: how hard, and how long ago. */ blow: { force: 0, since: 9 }, bursts: [],
    get dip() { return dip; }, get lean() { return lean; },
    get idle() { return phase === 'rest'; }, get busy() { return phase === 'wind' || phase === 'back'; }, get sure() { return phase === 'wind' && t > SURE; },

    /** The pearl has done its work and the page may move on. */
    get watched() { return phase === 'rest' || (phase === 'out' && t > done * 0.8); },

    hold(alone = false) { if (!base || phase === 'wind' || phase === 'out') return; setOff(); t = told = 0; cold = false; strike.alone = alone; },
    /** One blow without any holding, for a plain click from assistive technology. */
    go() { if (!base || phase === 'wind' || phase === 'out') return; setOff(); t = HIT[1] + TOUCH; told = 2; cold = true; strike.alone = false; },
    release(alone = false) { if (phase !== 'wind' || t > SURE || strike.alone !== alone) return; phase = 'back'; heal = strike.crack; },
    /** Back to where it floats, through the open frame, while the pieces find each other again. */
    home() { if (phase === 'rest') return; phase = 'home'; t = 0; from = { x, y, z, r }; strike.crack = 0; },
    reset() { phase = 'rest'; t = off = heal = dip = dipV = lean = leanV = 0; strike.ring = strike.crack = 0; strike.k = strike.rate = 1; strike.floor = null; strike.bursts.length = 0; strike.blow.since = 9; },
    /** The bar has moved, because the window has another size. */
    refit() { if (phase === 'out') { land = landing(); if (t > done) x = land.x; } },

    step(dt) {
      if (!base) return;
      was.set(x, y, z); strike.blow.since += dt; strike.rate = 1; strike.k = 1;
      heal = max(0, heal - dt / 0.45);
      const R = max(base.s, 0.45);
      if (phase === 'rest') { x = base.x; y = base.y; z = base.z; r = base.s; vz = 0; strike.ring = strike.crack = 0; }
      if (phase === 'wind') wind(dt, R);
      else if (phase === 'back') {
        t += dt; strike.ring = max(0, strike.ring - dt / 0.35); strike.crack = heal; r += (base.s - r) * min(1, dt * 6);
        vz += ((base.z - z) * 120 - vz * 13) * dt; z += vz * dt; if (z > -r - SKIN) { z = -r - SKIN; vz *= -0.3; }
        if (abs(z - base.z) < 0.01 && abs(vz) < 0.05 && !heal) phase = 'rest';
      }
      if (phase === 'out') out(dt);
      if (phase === 'home') {
        t += dt; const e = smooth(clamp(t / 0.75)); x = lerp(from.x, base.x, e); y = lerp(from.y, base.y, e) + sin(e * PI) * 0.7; z = lerp(from.z, base.z, e); r = lerp(from.r, base.s, e); strike.floor = null; strike.ring = 0;
        if (e >= 1) phase = 'rest';
      }
      /* the bar is on springs */
      for (let left = min(dt, 0.05); left > 1e-5; left -= 0.008) { const h = min(left, 0.008); dipV += (-dip * 620 - dipV * 17) * h; dip += dipV * h; leanV += (-lean * 460 - leanV * 15) * h; lean += leanV * h; }
      /* it turns the way it travels, so the grain in it moves */
      const dx = x - was.x, dy = y - was.y, dz = z - was.z, far = sqrt(dx * dx + dz * dz); if (far > 1e-4 && far < 6 && phase !== 'rest') spin.premultiply(turn.setFromAxisAngle(axis.set(dz + abs(dy) * 0.3, 0, -dx).normalize(), min(0.5, (far / max(r, 0.3)) * 0.7))).normalize();
      if (phase === 'rest') return;
      /* and it is drawn out along its way when it is fast */
      const v = sqrt(dx * dx + dy * dy + dz * dz) / max(dt * strike.rate, 1e-3); if (strike.k === 1 && v > 2) { dir.set(dx, dy, dz).normalize(); strike.k = 1 + min(0.24, (v - 2) * 0.011); }
    },
    /** Where stage.js has to draw it. */
    pose(o, spot) { base = spot; if (phase === 'rest') { z = spot.z; x = spot.x; y = spot.y; r = spot.s; } o.p.set(x, y, z); o.s = r; },
  };

  const rest = () => -max(base.s, 0.45) - SKIN;
  /** Sets off from wherever it is just now. */
  const setOff = () => { phase = 'wind'; off = z - rest(); offX = x - base.x; offY = y - base.y; heal = strike.crack; };
  /** Its shape while it pushes against something: flat on contact, then ringing out. */
  const press = (u, force) => 1 - 0.36 * force * sin(u * PI), ringing = (since, force) => 1 + 0.13 * force * exp(-since * 8) * cos(since * 38);

  function wind(dt, R) {
    t += dt; strike.ring = cold ? 0 : clamp(t / HIT[2]); const slip = exp(-t * 7) * (cold ? exp((HIT[1] + TOUCH) * 7) : 1); x = base.x + offX * slip; y = base.y + offY * slip; r = lerp(base.s, R, smooth(clamp(t / 0.3)));
    if (told < 3 && t >= HIT[told]) {
      if (told === 2) return through(R);
      const n = told++; strike.blow = { force: FORCE[n], since: 0 }; strike.bursts.push({ ...mark(base, 16), z: 0.05, r, n: n ? 18 : 10, power: FORCE[n] }); say.knock(n);
    }
    if (told === 2 && t > HIT[2] - 0.36 && t - dt <= HIT[2] - 0.36) say.run();
    const n = t < HIT[0] ? 0 : t < HIT[1] ? 1 : 2, t0 = n ? HIT[n - 1] : 0, on = t - t0; let back = 0;
    if (n && on < TOUCH && !cold) { dir.set(0, 0, 1); strike.k = press(on / TOUCH, FORCE[n - 1]); } else {
      const u = (on - (n ? TOUCH : 0)) / (HIT[n] - t0 - (n ? TOUCH : 0)), top = [0.54, 0.5, 0.6][n], a = clamp(u / top), b = clamp((u - top) / (1 - top));
      back = BACK[n] * (u < top ? (n ? 1 - (1 - a) ** (n === 1 ? 2 : 2.6) : smooth(a)) : 1 - b ** (n === 2 ? 2.3 : 2));
      if (n && !cold && on < 0.4) { dir.set(0, 0, 1); strike.k = ringing(on - TOUCH, FORCE[n - 1]); }
    }
    const z0 = z; z = -r * min(1, strike.k) - SKIN - back + off * slip; vz = clamp((z - z0) / max(dt, 1e-3), -30, 30);
    let run = 0; if (!cold) for (let i = 0; i < told; i++) run += (CRACK[i] - (CRACK[i - 1] || 0)) * (1 - exp(-(t - HIT[i]) * 16)); strike.crack = max(run, heal);
  }

  function through(R) {
    phase = 'out'; t = 0; told = 0; land = landing(); z = -R - SKIN; r = R; strike.crack = 1; strike.ring = 1; strike.blow = { force: 1.6, since: 0 }; strike.bursts.push({ ...mark(base, 16), z: 0.1, r: R, n: 84, power: 1.5 });
    /* the whole way in advance: every arc starts where the last one ended */
    const small = R * land.scale, zl = 0.5, k = (16 - zl) / 16, ground = land.y * k + small, side = sign(x - land.x) || 1, reach = min(land.half * k * 0.62, abs(x - land.x * k) * 0.7), stops = [1, 0.42, 0.14, 0.03, 0].map((f) => land.x * k + side * reach * f);
    path = []; let at = 0, v = UP, y0 = y, x0 = x;
    for (let i = 0; i < stops.length; i++) {
      const long = (v + sqrt(max(0, v * v + 2 * FALL * (y0 - ground)))) / FALL, hard = abs(v - FALL * long); path.push({ at, long, v, y0, x0, x1: stops[i], hard, stay: i < stops.length - 1 ? TOUCH * (1 - i * 0.16) : 0 });
      at += long + path[i].stay; v = hard * KEEP; y0 = ground; x0 = stops[i]; if (v < 1.1) break;
    }
    done = at; Object.assign(land, { small, zl, z0: z, ground, end: x0, r0: R }); broke();
  }
  function out(dt) {
    strike.rate = t < 0.02 ? 0.18 : lerp(0.18, 1, smooth(clamp((t - 0.02) / 0.07))); t += dt * strike.rate; // a blink of slow motion as it comes through
    const first = path[0], e = clamp(t / first.long), g = land; strike.floor = g.floor ? { y: g.ground - g.small, x, near: 0, z: g.zl } : null;
    z = lerp(g.z0 + 5 * (1 - exp(-t * 8.5)), g.zl, smooth(clamp((t - 0.1) / (first.long - 0.1)))); r = lerp(g.r0, g.small, smooth(e));
    let i = 0; while (i < path.length - 1 && t >= path[i + 1].at) i++;
    const p = path[i], s = t - p.at; while (told < path.length && t >= path[told].at + path[told].long) { const q = path[told++], f = clamp(q.hard / 17); if (f > 0.06) { say.land(f); if (!g.floor) { dipV += 430 * f; leanV += (clamp((q.x1 - g.x) / g.half, -1, 1) * 46) * f; } } }
    if (t >= done) { x = g.x * ((16 - g.zl) / 16); y = g.y * ((16 - g.zl) / 16) + r; strike.k = ringing(t - done + 0.1, 0.3); dir.set(0, 1, 0); }
    else if (s < p.long) { x = lerp(p.x0, p.x1, s / p.long); y = p.y0 + p.v * s - (FALL * s * s) / 2; if (i && s < 0.16) { dir.set(0, 1, 0); strike.k = ringing(s, clamp(path[i - 1].hard / 17)); } }
    else { x = p.x1; dir.set(0, 1, 0); strike.k = press((s - p.long) / p.stay, clamp(p.hard / 17)); y = g.ground - r * (1 - strike.k); }
    const edge = (g.wide * (16 - z)) / 16 - r - 0.12; x = clamp(x, -edge, edge); // it never leaves the picture
    if (strike.floor) strike.floor.near = clamp(1 - (y - g.ground) / 3.2), strike.floor.x = x;
    if (!g.floor) y -= (dip / innerHeight) * g.tall * clamp(1 - (y - g.ground) / 0.25); // while it touches the bar it goes down with it
  }
  return strike;
}
