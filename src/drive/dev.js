// Test hooks, only in the development server.
import { Matrix4, Vector3 } from './engine.js';
import { at, forward, yaw, grade } from './track.js';
export function dev({ engine: e, game: g, hud, pace, sound, sheet, input, frame, begin, pause }) {
  const wheels = [0, 0, 0, 0].map(() => ({ y: 0, steer: 0, spin: 0 })); Object.assign(window, { __e: e, __g: g, __hud: hud, __pace: pace, __sound: sound, __sheet: sheet, __input: input, __frame: frame, __begin: begin, __pause: pause });
  window.__pose = ({ s = 60, d = 2.5, cam = [-6.4, 1.6, 0], look = [6, 0.9, 0], fov = 58, T = 0, frames = 24, brk = null, fall = [], marks = null, boom = [] }) => {
    e.broken = brk ?? -1e9; if (brk) { const t = e.U.uBreak.value, a = t.image.data; for (let i = 0; i < 2048; i++) for (let k = 0; k < 16; k++) a[(k * 2048 + i) * 2] = (i / 2048 * 4900 - brk) / 45; t.needsUpdate = true; }
    for (const b of e.city.blds) e.city.set(b.i, 1e9, 2, 1); for (const [bs, sd, t0, type, dir = 1] of fall) { const L = e.city.blds.filter((b) => b.sd === sd), b = L.reduce((x, y) => Math.abs(y.s - bs) < Math.abs(x.s - bs) ? y : x); e.city.set(b.i, t0, type, dir); }
    e.fx.clear(); for (const [bs, bd, t0, size, h = 1] of boom) e.fx.fireball(t0, at(bs, bd, h), size, at(bs, bd, 0.1).y); if (marks) marks.forEach(([a, b], i) => e.marks.set(i, a, b));
    const p = at(s, d, 0.09), b = new Matrix4().makeRotationY(yaw(s)).setPosition(p); b.multiply(new Matrix4().makeRotationX(-Math.atan(grade(s)))); void forward; const c = new Vector3(cam[2], cam[1], cam[0]).applyMatrix4(b), l = new Vector3(look[2], look[1], look[0]).applyMatrix4(b); e.cam.fov = fov; e.cam.position.copy(c); e.cam.lookAt(l); e.focus = p; e.s = s;
    for (let i = 0; i < frames; i++) { e.car.update(b, wheels, [0, 0], i === 0); e.frame(T, i === 0, p.clone().add(new Vector3(0, 0.8, 0))); } return { calls: e.pipe.calls, tris: e.pipe.tris, w: e.pipe.w, h: e.pipe.h };
  };
  const tape = window.__tape = []; g.on((...a) => tape.push([+g.T.toFixed(2), +g.car.s.toFixed(0), ...a.map((x) => typeof x === 'number' ? +x.toFixed(2) : x)]));
  // play with a fixed step and no waiting
  window.__run = (sec, fps = 60, draw = 0) => { const d = g.draw; for (let i = 0, n = Math.round(sec * fps); i < n; i++) { g.draw = draw && i % draw === 0 ? d : () => {}; g.frame(1 / fps); } g.draw = d; return { state: g.state, T: +g.T.toFixed(2), s: +g.car.s.toFixed(1), d: +g.car.d.toFixed(2), kmh: Math.round(g.car.v * 3.6), F: Math.round(g.dir.F), gap: Math.round(g.car.s - g.dir.F), got: [...g.dir.got], small: g.dir.small, fails: g.fails }; };
  window.__lane = async () => { const { Search } = await import('./game/lane-search.js'), q = new Search(e); return { ...q.lane(), things: q.things() }; };
  window.__yaw = yaw; window.ready = true;
}
