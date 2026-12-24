// The drive between the two pages: where the car stands on the portfolio, its run through the glass into the game, and its way back out.
import { Matrix4, Vector3, Quaternion } from 'three';
import { loadCar } from './car.js';

const { min, max, floor, sin, cos, tan, atan, exp, abs, random, PI } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
const UP = new Vector3(0, 1, 0);

/** A smooth curve through [time, value, slope] marks. */
function curve(marks, t) {
  let i = 0; while (i < marks.length - 2 && t > marks[i + 1][0]) i++;
  const [t0, a, da] = marks[i], [t1, b, db] = marks[i + 1], w = t1 - t0, x = clamp((t - t0) / w), y = 1 - x;
  return a * y * y * (1 + 2 * x) + da * w * x * y * y + b * x * x * (3 - 2 * x) - db * w * x * x * y;
}

/** The camera of the game's start screen, seen from the car. The same numbers as Rig.pose in the game before it starts to turn. */
export function home(aspect) {
  const wide = aspect > 1.05, a = PI - 2.52, far = wide ? 6.7 : 7.6, fov = wide ? 44 : 52 * (aspect < 1 ? min(1.5, 1 + (1 - aspect) * 0.75) : 1);
  const eye = new Vector3(sin(a) * far, 1.02, -cos(a) * far), to = new Vector3(cos(a) * (wide ? 1.7 : 0) - sin(a) * 0.3, wide ? 0.95 : 0.35, sin(a) * (wide ? 1.7 : 0) + cos(a) * 0.3);
  return { view: new Matrix4().lookAt(eye, to, UP).setPosition(eye).invert(), fov };
}

/** The baked picture of the empty street, and how much of it one screen shows, so that it lies exactly where the game draws the street. */
export function gate(aspect) {
  const wide = aspect > 1.05, v = tan((home(aspect).fov * PI) / 360);
  return wide ? { src: 'gate-wide.webp', fit: aspect > 2.2 ? [1, 2.2 / aspect] : [aspect / 2.2, 1] } : { src: 'gate-tall.webp', fit: [(v * aspect) / ((0.76 * 1010) / 1500), v / 0.76] };
}

/* Metres along the road over seconds. 0 is the parking place, RUN is where the street of the game takes over. */
const RUN = 17;
const AWAY = [[0, 0, 0], [0.26, 0, 0], [0.74, 5.4, 22], [1.58, RUN, 0]]; // parked, wheelspin, gone
const PAST = [[0, -13, 34], [0.42, 0.4, 30], [0.72, 7.8, 19], [1.58, RUN, 0]]; // nobody parked here yet: it comes from behind the visitor
const HOME = [[0, RUN, 0], [0.2, RUN, 0], [0.86, 6.6, -16], [1.22, 1.1, -9], [1.56, 0, 0]]; // backwards out of the street
const MEND = [[0, 0, 1.25], [0.58, 0.5, 0], [1.54, -0.02, -0.42]]; // the pieces fly out, hang for a moment and come back: their flight time over seconds
const LEN = 2.35, HALF = 0.98, TALL = 1.14; // half its length, half its width, its height
const NEAR = 5.4; // how close the view comes to the pane while it is inside

export function createRide(place, { lite, base, say }) {
  const smoke = [], P = new Vector3(), Q = new Quaternion(), X = new Vector3(), S = new Vector3(), V = new Matrix4(), W = new Matrix4(), IN_GAME = { p: new Vector3(), q: new Quaternion(), s: new Vector3() };
  const body = { heave: 0, pitch: 0, roll: 0, hv: 0, pv: 0, spin: 0, spinF: 0, steer: 0, wing: [0, 0] };
  let car, loading, spot = null, road = [], end = 0, from = null, mode = 'none', marks = AWAY, t = 0, d = 0, v = 0, yaw = 0, contact = 0, blend = 0, tilt = 0, seen = 1, lamps = 0, lit = false, speed = 1, puff = 0, whenDone = null, finished = null, baked = null;

  /* The road starts at the parking angle and straightens out, sooner on a narrow screen, so the car stays in view. */
  function lay(turn) {
    const bend = place.aspect() > 1.05 ? 18 : 3.4; let x = 0, z = 0; road = [];
    for (let m = 0; m <= 64; m += 0.25) { const a = turn * exp(-m / bend); road.push([x, z, a]); x -= sin(a) * 0.25; z -= cos(a) * 0.25; }
    end = road[RUN * 4][2];
  }
  /** [right, towards the viewer, heading] at m metres, measured from the parking place in the car's own metres. */
  function along(m) {
    if (m <= 0) return [-sin(spot.turn) * m, -cos(spot.turn) * m, spot.turn];
    const k = min(m / 0.25, road.length - 1.001), i = floor(k), f = k - i, a = road[i], b = road[i + 1]; return [0, 1, 2].map((n) => lerp(a[n], b[n], f));
  }
  /** How far the car reaches beyond its middle, seen from the front of the page. */
  const reach = (a) => LEN * cos(a) + HALF * abs(sin(a));
  function firstTime(list, test) { for (let x = 0; x < 2; x += 1 / 240) { const [, z, a] = along(curve(list, x)); if (test(spot.z + z * spot.g, reach(a) * spot.g)) return x; } return 0.5; }
  /** The next ride, out of the street or into it: its marks, when the car meets the glass, and the name of its sound. */
  const plan = (out) => { const list = out ? HOME : mode === 'park' && d < 0.5 ? AWAY : PAST; return [list, firstTime(list, out ? (z, r) => z + r >= 0 : (z, r) => z - r <= 0), out ? 'home' : list === AWAY ? 'away' : 'past']; };

  const ride = {
    car: null, layer: 0, window: 0, full: 0, glass: 1, go: 1, z: undefined, city: 0, shade: 0, mirror: 0, hit: null, smoke,
    get busy() { return mode === 'in' || mode === 'out'; }, get parked() { return mode === 'park'; }, /** 2: on its way here, 1: it stands here, -1: leaving, 0: no car. */ get here() { return mode === 'out' ? 2 : mode === 'park' ? 1 : mode === 'in' ? -1 : 0; }, get spot() { return spot; }, get contact() { return contact; }, get metres() { return d; },

    /** Fetches the car and the picture of the street. Safe to call again and again. */
    ready() {
      return (loading ||= (async () => {
        const g = gate(place.aspect()), pic = new Image(); pic.src = base + g.src;
        const [c, sun] = await Promise.all([loadCar(base + (lite ? 'car-lo.bin' : 'car.bin'), place.shared), fetch(`${base}gate-light.bin`).then((r) => r.json()), pic.decode()]);
        car = c; baked = [pic, g.fit, sun]; await ride.street(...baked); await Promise.all([car.compile(place.renderer), place.warm()]); return ride;
      })().catch((e) => { loading = null; throw e; }));
    },
    /** What lies behind the glass: a picture, how much of it one screen shows, and its light. */
    async street(image, fit, light) { place.street(image, fit); if (light) await car.light(light); },
    paint(id) { car?.setPaint(id); },

    /** Chooses the parking place: the largest gap the words, the button and the bar at the bottom leave open. rooms: [left, right, top, ground] in pixels. */
    park(rooms) {
      const unit = innerHeight / place.height, D = place.dist, wide = place.aspect() > 1.05; let best = null;
      for (const [x0, x1, y0, y1] of rooms) { const g = min(1.2, (x1 - x0) / unit / 4.15, (y1 - y0) / unit / 1.72); if (g > 0.2 && (!best || g > best.g * 1.12)) best = { g, x: (x0 + x1) / 2, y: y1, mid: (x0 + x1) / 2, room: x1 - x0 }; }
      if (!best) { spot = null; return; }
      // it stands a little before the pane and looks larger there, so solve for the size that still fills the gap
      const turn = wide ? 0.54 : 0.62, r = reach(turn); let z;
      // its near end looks larger than the far one, so see where it comes to stand on the screen and move it to the middle of the gap
      for (let pass = 0; pass < 3; pass++) {
        const g = (best.g * (D - 0.35)) / (D + best.g * r), low = g * (1.32 * cos(turn) + 0.84 * sin(turn)), w = place.toWorld(best.x, best.y);
        z = g * r + 0.35; spot = { g, turn, z, x: (w.x * (D - z)) / D, y: w.y, tilt: 0 };
        // high up on the page the ground is tipped towards the viewer, so the car is never seen from below; its near tyre still stands where the gap ends
        for (let i = 0; i < 4; i++) { spot.y = (w.y * (D - z - low * cos(spot.tilt))) / D + low * sin(spot.tilt); spot.tilt = clamp(0.17 - atan(-spot.y / (D - z)), 0, 0.2); }
        const [left, , long] = ride.box(); best.x += best.mid - left - long / 2; best.g *= min(1, best.room / long);
      }
      const { g } = spot; lay(turn); spot.hit = { x: spot.x - (sin(turn) * z) / cos(turn), y: spot.y + 0.55 * g + z * sin(spot.tilt) };
    },
    /** The parked car on the screen: left, top, width, height in pixels. */
    box() {
      const D = place.dist, unit = innerHeight / place.height, a = [], b = [];
      for (const x of [-HALF, HALF]) for (const y of [0, TALL]) for (const z of [-LEN, LEN]) {
        const c = cos(PI + spot.turn), s = sin(PI + spot.turn), px = (x * c + z * s) * spot.g, pz = (-x * s + z * c) * spot.g, py = y * spot.g, k = D / (D - spot.z - (pz * cos(spot.tilt) + py * sin(spot.tilt)));
        a.push(innerWidth / 2 + (spot.x + px) * k * unit); b.push(innerHeight / 2 - (spot.y + py * cos(spot.tilt) - pz * sin(spot.tilt)) * k * unit);
      }
      return [min(...a), min(...b), max(...a) - min(...a), max(...b) - min(...b)];
    },
    /** It simply stands there. soft: it fades in, for a page that is already open. */
    show(soft) { mode = 'park'; t = d = v = 0; seen = soft ? 0 : 1; },
    hide() { mode = 'none'; ride.car = null; ride.window = 0; ride.hit = null; ride.z = undefined; smoke.length = 0; },
    /** Through the glass and away. then: called with the last frame on the canvas. */
    leave(then) {
      let kind; [marks, contact, kind] = plan(false); mode = 'in'; t = 0; seen = 1; whenDone = then; from = home(place.aspect()); say?.(kind, contact);
    },
    /** Out of the street and onto the page. o: the camera the game had, if it told us. */
    arrive(o, then) {
      let kind; [marks, contact, kind] = plan(true); mode = 'out'; t = 0; seen = speed = 1; whenDone = then; from = o?.view ? { view: new Matrix4().fromArray(o.view), fov: o.fov } : home(place.aspect()); say?.(kind, contact);
    },
    /** Someone is already scrolling: get out of the way. */
    hurry() { if (mode === 'out') speed = 2.6; },
    glow(on) { lit = on; },
    /** The sound of the next ride and the moment of the crash in it, to have it ready in time. */
    cue: (out) => { const [, at, kind] = plan(out); return [kind, at]; },
    /** Call once the frame is on the canvas: whoever waits for the end of a ride may want its last picture. */
    after() { const f = finished; finished = null; f?.(); },
    /** How far the hole of one piece has opened, given how long that piece has been flying. */
    open(gone) { return mode === 'in' ? clamp(gone * 22) : mode === 'out' ? (t < contact + 0.6 ? 1 : clamp(gone * 9)) : 0; },

    /** One step. q: how far the first scene has been scrolled. Returns null while there is no car to draw. */
    frame(dt, q) {
      if (!car || !spot || mode === 'none') return null;
      const step = dt * (mode === 'out' ? speed : 1), d0 = d, v0 = v; t += step;
      if (mode === 'park') {
        d = 46 * clamp((q - 0.015) / 0.5) ** 1.7; seen = min(1, seen + dt * 2.4); if (d > 45) { ride.car = null; return null; } // scrolling sends it off, scrolling back brings it back
      } else d = curve(marks, t);
      ride.car = car; v = step > 0 ? (d - d0) / step : 0; if (mode === 'park') v = clamp(v, -30, 30);

      /* wheels, springs, wing */
      const slip = marks === AWAY && mode === 'in' ? ease(0, 0.12, t) * (1 - ease(0.3, 0.62, t)) : mode === 'out' ? -ease(0.02, 0.12, t) * (1 - ease(0.3, 0.6, t)) : 0; // the rear tyres break loose first
      const push = clamp((v - v0) / max(step, 0.004), -60, 60), calm = mode === 'in' ? 1 - ease(1.2, 1.6, t) : 1, idle = lit && mode === 'park' ? 1 : 0, fast = clamp(abs(v) / 25);
      body.spinF += (d - d0) / 0.345; body.spin += (d - d0) / 0.365 + slip * 58 * step;
      for (let left = min(step, 0.05); left > 1e-5; left -= 0.008) {
        const h = min(left, 0.008), pitch = clamp(push * 0.0011 + slip * 0.012, -0.034, 0.03) * calm;
        body.pv += ((pitch - body.pitch) * 150 - body.pv * 11) * h; body.pitch += body.pv * h; body.hv += ((-abs(slip) * 0.014 - body.heave) * 240 - body.hv * 14) * h; body.heave += body.hv * h;
      }
      body.roll = idle * sin(t * 88) * 0.0016;
      body.steer = 0.34 * (mode === 'park' ? 1 - clamp(d / 2) : mode === 'out' ? ease(1.45, 1.9, t) : marks === AWAY ? 1 - ease(0, 0.3, t) : 0);
      body.wing[0] += (fast * 0.09 - body.wing[0]) * min(1, step * 7); body.wing[1] += (0.03 + fast * 0.08 + (push < -18 && v > 3 ? 0.5 : 0) - body.wing[1]) * min(1, step * 9);

      /* the glass, and how deep the view has gone in: 0 on the page, 1 in the street */
      const since = t - contact; let deep = 0; ride.hit = null; ride.window = ride.full = 0; ride.glass = 1; ride.z = undefined; blend = 0;
      if (mode === 'in') { ride.window = 1; ride.full = ease(contact + 0.4, contact + 0.5, t); ride.hit = { ...spot.hit, dir: -1, tau: max(0, since) }; deep = ease(contact + 0.1, contact + 1.08, t); blend = ease(contact + 0.34, 1.62, t); }
      if (mode === 'out') {
        ride.window = 1; ride.full = since < 0.6 ? 1 : 0; ride.glass = ease(0.05, 0.6, t); if (since > 0) ride.hit = { ...spot.hit, dir: 1, tau: max(0, curve(MEND, since)) };
        deep = 1 - ease(0.02, 0.98, t); blend = 1 - ease(0.1, 0.84, t);
      }
      if (ride.busy) { ride.z = lerp(place.dist, NEAR, deep); ride.go = lerp(1.14, 1, deep); }

      /* the car */
      const [x, z, a] = along(d), g = spot.g, r = reach(a) * g; yaw = a; P.set(spot.x + x * g, spot.y, spot.z + z * g);
      ride.layer = P.z - r > 0.02 ? 0 : P.z + r < 0 || blend > 0 ? 2 : 1; // before the glass, behind it, or right in it
      ride.city = mode === 'in' ? ease(contact, contact + 0.7, t) : mode === 'out' ? 1 - ease(contact - 0.1, contact + 0.75, t) : 0;
      tilt = spot.tilt * (mode === 'park' ? 1 - ease(0, 4, d) : mode === 'out' ? ease(contact, 1.7, t) : marks === AWAY ? 1 - ease(0.26, contact + 0.2, t) : 0);
      ride.shade = lerp(0.66, 0.8, ride.city) * (1 - clamp((d - 20) / 20)) * seen; ride.mirror = 0.34 * (1 - ride.city) * (1 - clamp(d / 6)) * seen;
      const brake = mode === 'in' ? (t < 0.3 && marks === AWAY ? 1 : ease(1.1, 1.2, t) * (1 - ease(1.5, 1.68, t))) : mode === 'out' ? ease(1.18, 1.25, t) * (1 - ease(1.75, 2.1, t)) : 0, reverse = mode === 'out' ? ease(0, 0.1, t) * (1 - ease(1.7, 2.2, t)) : 0;
      lamps += ((lit || ride.busy ? 1 : 0) - lamps) * min(1, step * 9);
      // on the street its lamps shine as they do in the game
      car.uni.uFx.value.set(max(brake, lamps * 0.3 * (1 - ride.city)), lerp(lamps, 0.35, ride.city), reverse * (1 - brake), 0); car.uni.uCity.value = ride.city; car.uni.uSeen.value = seen;
      blow(step, slip);

      if (whenDone && ((mode === 'in' && t >= 1.72) || (mode === 'out' && since >= 1.1))) { finished = whenDone; whenDone = null; } // on the way home the words come in while the last pieces find their place
      if (mode === 'out' && since >= 1.56) { mode = 'park'; ride.window = 0; ride.hit = null; ride.z = undefined; ride.street(...baked); }
      return ride;
    },

    /** Puts the car before the camera of this frame: this page's camera, the game's, or anything between the two. */
    place(camera) {
      if (!ride.car) return;
      Q.setFromAxisAngle(UP, PI + yaw); X.copy(P).sub(camera.position); V.compose(X, Q, S.setScalar(spot.g));
      if (tilt) V.premultiply(W.makeTranslation(-X.x, -X.y, -X.z)).premultiply(W.makeRotationX(tilt)).premultiply(W.makeTranslation(X.x, X.y, X.z));
      let fov = camera.fov;
      if (blend > 0) {
        const b = IN_GAME, q = Q.clone(); from.view.decompose(b.p, b.q, b.s); V.decompose(X, q, S); V.compose(X.lerp(b.p, blend), q.slerp(b.q, blend), S.lerp(b.s, blend));
        fov = (atan(lerp(tan((camera.fov * PI) / 360), tan((from.fov * PI) / 360), blend)) * 360) / PI;
      }
      const c = car.cam; if (c.fov !== fov || c.aspect !== camera.aspect) { c.fov = fov; c.aspect = camera.aspect; c.updateProjectionMatrix(); }
      car.uni.uPane.value = -camera.position.z; body.way = yaw - end; car.pose(V, body);
      for (const s of smoke) { s.x = s.wx - camera.position.x; s.y = s.wy - camera.position.y; s.z = s.wz - camera.position.z; }
    },
  };

  /* tyre smoke: born at the rear wheels, dragged along, rising and thinning out */
  function blow(dt, slip) {
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i], k = (s.age += dt) / s.life, drag = exp(-dt * 2.2); if (k > 1) { smoke.splice(i, 1); continue; }
      s.wx += s.vx * dt; s.wy += s.vy * dt; s.wz += s.vz * dt; s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag + dt * 0.35;
      s.size = lerp(s.small, s.large, 1 - (1 - k) ** 2.2); s.alpha = s.a * min(1, k * 9) * (1 - k) ** 1.4; s.turn += s.w * dt;
    }
    puff += dt * (mode === 'in' && marks === AWAY && t < 0.62 ? 60 * abs(slip) : mode === 'out' && t > contact - 0.05 && t < 1.5 ? 34 : 0);
    for (; puff > 1; puff--) {
      if (smoke.length >= 60) continue;
      const g = spot.g, c = cos(PI + yaw), s = sin(PI + yaw), side = random() < 0.5 ? -0.84 : 0.84, back = -1.35 - random() * 0.4, k = mode === 'in' ? 1 : -0.5, fast = (1.3 + random() * 2) * g * k;
      smoke.push({
        wx: P.x + (side * c + back * s) * g, wy: P.y + 0.16 * g, wz: P.z + (-side * s + back * c) * g, vx: sin(yaw) * fast + (random() - 0.5) * 1.2, vy: 0.35 + random() * 0.7, vz: cos(yaw) * fast + random() - 0.5,
        a: mode === 'in' ? 0.42 : 0.26, age: 0, life: (mode === 'in' ? 0.8 : 0.5) + random() * 0.7, small: 0.16 * g, large: (0.9 + random() * 0.8) * g, seed: random(), turn: random() * 6.28, w: (random() - 0.5) * 1.6, size: 0, alpha: 0, x: 0, y: 0, z: 0,
      });
    }
  }
  return ride;
}
