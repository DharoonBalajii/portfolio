// The six project landmarks. Each is a cloud of glass shards that flies together as you come near and shatters behind you.
import { InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, Mesh, DoubleSide, Vector3, Matrix4, IcosahedronGeometry, Quaternion } from 'three';
import { at, heading, height, forward, rightOf, rng, lerp, smooth, GAP } from '../track.js';
import { world } from '../gl/material.js';
import { NEVER } from './env.js';

export const MARKS = [
  { id: 'gitpath', s: 604, from: 380, pearls: [[652, 13.4, 1.3], [652, -13.4, 1.3]] }, { id: 'raksha', s: 1262, from: 930, pearls: [[1366, 0, 1.3]] }, { id: 'learnflow', s: 1990, from: 1640, pearls: [[1994, 0, 1.4]] },
  { id: 'mindmate', s: 2260, from: 1700, pearls: [[2456, -2, 1.3]] }, { id: 'safestep', s: 2976, from: 2690, pearls: [[2976, 0, 9.4]] }, { id: 'socrates', s: 3560, from: 3240, pearls: [[3560, 0, 1.4]] },
];
export const BALL_R = 7.4;

const vs = /* glsl */`
in vec3 position; in float aE; in vec4 i0, i1, i2, i3; uniform mat4 uM, uMp; uniform vec4 uTime, uMid; // time: build start, shatter time, kick, spin | mid: centre xyz, scatter
out vec3 vP; out vec2 vE; flat out vec4 vS;
vec3 pose(float T, mat4 M, out float live) {
  vec3 x = i0.xyz, y = i1.xyz, z = i2.xyz, c = i3.xyz; float sd = i3.w, dl = i0.w; vec3 l = x * position.x + y * position.y + z * position.z, r3 = vec3(h11(sd * 91.3 + 1.), h11(sd * 57.1 + 2.), h11(sd * 23.7 + 3.));
  float k = clamp((T - uTime.x - dl * 1.5 - r3.x * .35) / 1.15, 0., 1.); k = 1. - pow(1. - k, 3.); live = k;
  vec3 ax = normalize(r3 - .5 + 1e-3), h = (M * vec4(c, 1.)).xyz; mat3 R = mat3(M); vec3 o = R * l;
  if (k < 1.) { float g = (1. - k), a = T * (.25 + .3 * r3.y) + sd * 6.283 + g * 2.6; vec3 d = h - uMid.xyz; d.xz = rot(d.xz, g * (1.6 + r3.x)); vec3 loose = uMid.xyz + d * (1.25 + r3.x) + vec3(cos(a), sin(a * .7) * .5 + .25, sin(a)) * uMid.w * (.35 + r3.z); h = mix(h, loose, g); o = axisRot(ax, g * (5. + 6. * r3.y) + g * T * .7) * o * mix(1., .62, g); }
  float t = T - uTime.y - r3.x * .22 - dl * .10;
  if (t > 0.) { vec3 v = normalize(h - uMid.xyz + (r3 - .5) * 3.) * (2. + 9. * r3.y) * uTime.z; v.y = abs(v.y) * .6 + 1.; float yg = uMid.y * 0. + i1.w, th = (v.y + sqrt(max(v.y * v.y + 2. * G * (h.y - yg), 0.))) / G, u = min(t, th), w = max(t - th, 0.); vec3 q = h + v * u; q.y = h.y + v.y * u - .5 * G * u * u; float vb = 2.4 * r3.z, tb = 2. * vb / G; if (w > 0.) { float e = min(w, tb); q.y = yg + max(vb * e - .5 * G * e * e, 0.); q.xz += v.xz * .35 * e; } o = axisRot(ax, (u + min(w, tb) * .5) * (3. + 9. * r3.x)) * o; float f = max(w - .4 - r3.y * .8, 0.); q.y -= .5 * G * f * f; h = q; }
  return h + o;
}
void main() { float a, b; vec3 p = pose(uT, uM, a), q = pose(uPT, uMp, b); vP = p; vE = vec2(aE, a); vS = vec4(i3.w, i2.w, uT - uTime.y, 0.); place(p, q); }`;
const fs = /* glsl */`
in vec3 vP; in vec2 vE; flat in vec4 vS; uniform sampler2D uPrev; uniform float uGlow; uniform vec3 uTone;
void main() {
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(N, V) < 0.) N = -N; float nv = sat(dot(N, V)), sd = vS.x; vec3 Nb = normalize(N + (vec3(vn(vP.xz * 1.7 + sd * 9.), vn(vP.yz * 1.7), vn(vP.xy * 1.7 + 5.)) - .5) * .16);
  // look through it: last frame, bent by the shard. Where that already shows glass, bend the sky instead
  vec2 u = vPrev.xy / vPrev.w * .5 + .5; vec4 pn = uVP * vec4(Nb, 0.); u += -pn.xy * (.055 + .03 * sd) / (1. + dist * .012); vec4 bg = texture(uPrev, clamp(u, .003, .997)); vec3 rd = refract(-V, Nb, .72), env = sky(normalize(vec3(rd.x, max(rd.y, .02), rd.z)), 2.5); vec3 c = mix(env * .7, bg.rgb, step(.5, bg.a) * step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.));
  vec3 tone = sd < .10 ? vec3(1., .50, .38) : sd < .20 ? vec3(1., .86, .70) : uTone; float th = .30 + .70 * (1. - nv); c *= mix(vec3(1.), tone, .62 * th + .26) * (.96 - .22 * th);
  vec3 film = .5 + .5 * cos(6.2832 * (nv * 1.35 + sd * .5 + vec3(.0, .33, .67))); float fr = pow(1. - nv, 3.); c += film * (.10 + .55 * fr) * lum(irr(N)) * .7;
  float sh = shadowAt(vP, N, gl_FragCoord.xy); Surf f; f.p = vP; f.v = V; f.n = Nb; f.alb = vec3(0.); f.f0 = vec3(.05); f.rough = .10; f.metal = 0.; f.ao = 1.; f.open = 1.; f.sh = sh; c += direct(f, uSun, uSunCol * sh) + points(f);
  float px = max(fwidth(vE.x), .004), edge = smoothstep(1. - .10 - px, 1. - .02, vE.x); c += edge * (tone * .8 + .2) * (irr(N) * .75 + uSunCol * sh * (.22 + .6 * pow(sat(dot(-V, uSun)), 3.))) * (1. + dist * .004); c += tone * uSunCol * sh * pow(sat(dot(-V, uSun)), 6.) * .35; c += (tone * .8 + film * .4) * uGlow * (.25 + edge);
  emit(c, 0., Nb, .05, 1.045);
}`;

const poly = (pts, th = 1) => { // prism over a polygon, z from -.5 to .5
  const P = [], E = [], n = pts.length, c = pts.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]); for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; for (const z of [0.5 * th, -0.5 * th]) { P.push(c[0], c[1], z, a[0], a[1], z, b[0], b[1], z); E.push(0, 1, 1); } P.push(a[0], a[1], 0.5 * th, a[0], a[1], -0.5 * th, b[0], b[1], 0.5 * th, b[0], b[1], 0.5 * th, a[0], a[1], -0.5 * th, b[0], b[1], -0.5 * th); E.push(1, 1, 1, 1, 1, 1); } return [new Float32Array(P), new Float32Array(E)];
};
const SHAPES = { slab: poly([[-1, -1], [1, -1], [1, 1], [-1, 1]]), tri: poly([[0, 0], [1, 0], [0, 1]]), shard: poly([[-1, -0.55], [-0.2, -1], [0.95, -0.35], [0.7, 0.75], [-0.55, 0.95]]), sliver: poly([[-1, -0.9], [0.6, -0.7], [1, 0.2], [-0.4, 1]]) };

class Cloud {
  constructor() { this.sets = {}; this.r = rng(41); }
  add(shape, x, y, z, c, delay = 0, seed = this.r()) { (this.sets[shape] ||= []).push([x.clone(), y.clone(), z.clone(), c.clone(), delay, seed]); }
  bar(p, q, w, t, dl = 0, step = 1.5) { const d = q.clone().sub(p), L = d.length(), n = Math.max(1, Math.round(L / step)), u = d.clone().normalize(), a = Math.abs(u.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0), v = u.clone().cross(a).normalize(), b = u.clone().cross(v); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const th = (k / 3) * 6.283 + this.r() * 0.9, f = v.clone().multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th)), g = u.clone().cross(f), c = p.clone().addScaledVector(d, (i + 0.5 + (this.r() - 0.5) * 0.4) / n).addScaledVector(f, w * 0.42); this.add(k ? 'sliver' : 'shard', u.clone().multiplyScalar((L / n) * (0.52 + this.r() * 0.22)), g.clone().multiplyScalar(w * (0.7 + 0.4 * this.r())), f.clone().multiplyScalar(t), c, dl); } }
  orb(c, R, det, t, dl = 0, gap = 0.94) { const g = new IcosahedronGeometry(1, det), p = g.getAttribute('position'), a = new Vector3(), b = new Vector3(), d = new Vector3(); for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i).multiplyScalar(R); b.fromBufferAttribute(p, i + 1).multiplyScalar(R); d.fromBufferAttribute(p, i + 2).multiplyScalar(R); const m = a.clone().add(b).add(d).divideScalar(3); a.lerp(m, 1 - gap); b.lerp(m, 1 - gap); d.lerp(m, 1 - gap); const n = m.clone().normalize(); this.add('tri', b.sub(a), d.sub(a), n.multiplyScalar(t), a.clone().add(c), dl); } }
  build(U, mid, scatter, ground, tone) {
    const uni = { uM: { value: new Matrix4() }, uMp: { value: new Matrix4() }, uTime: { value: [NEVER, NEVER, 1, 0] }, uMid: { value: [mid.x, mid.y, mid.z, scatter] }, uGlow: { value: 0.30 }, uTone: { value: tone } }, meshes = []; let mat;
    for (const [k, L] of Object.entries(this.sets)) { const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(SHAPES[k][0], 3)); g.setAttribute('aE', new BufferAttribute(SHAPES[k][1], 1)); const A = [0, 1, 2, 3].map(() => new Float32Array(L.length * 4)); L.forEach((q, i) => { A[0].set([...q[0].toArray(), q[4]], i * 4); A[1].set([...q[1].toArray(), ground], i * 4); A[2].set([...q[2].toArray(), 0], i * 4); A[3].set([...q[3].toArray(), q[5]], i * 4); }); A.forEach((a, i) => g.setAttribute('i' + i, new InstancedBufferAttribute(a, 4))); g.instanceCount = L.length; mat ||= world(U, { vs, fs, uniforms: uni, side: DoubleSide }); const m = new Mesh(g, mat.color); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; meshes.push(m); }
    return { meshes, uni, time: uni.uTime.value };
  }
}

/** The ball waits on top of the stair until the game knocks it off: s, d, height, roll. */
export const BALL_HOME = [1990, 0, 55, 0];

export function buildGlass(U) {
  const F = (s) => { const f = forward(s), r = rightOf(s); return (d, h, z = 0) => at(s, 0, h).addScaledVector(r, d).addScaledVector(f, z); }, up = new Vector3(0, 1, 0), out = [], aqua = [0.36, 0.86, 0.88], pearl = [1, 0.74, 0.66], teal = [0.22, 0.78, 0.78];
  { // Gitpath: a commit graph that branches over both roads
    const s = MARKS[0].s, P = F(s), c = new Cloud(), N = [[0, 6, 0], [0, 12.5, 0], [0, 19, 0], [0, 26, 0], [-7, 10.5, 1.5], [-11.5, 14.5, 2], [-11.5, 20.5, 1], [7, 15.5, -1.5], [12.5, 18.5, -2], [12.5, 25, -1], [17, 22.5, -3], [-16.5, 18.5, 3]].map((p) => P(...p)), E = [[-1, 0], [0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 6], [6, 3], [1, 7], [7, 8], [8, 9], [9, 3], [8, 10], [5, 11]]; const root = P(0, 0); c.bar(P(0, 0), N[0], 1.05, 0.22, 0); E.slice(1).forEach(([a, b], i) => c.bar(N[a], N[b], 0.62, 0.16, 0.15 + i * 0.05)); N.forEach((n, i) => c.orb(n, i === 3 ? 2.1 : 1.35, 1, 0.22, 0.2 + i * 0.06)); void root; out.push(c.build(U, P(0, 14), 11, height(s) + 0.3, aqua));
  }
  { // Raksha Thunai: seven waves of sound to drive through
    const c = new Cloud(); for (let i = 0; i < 7; i++) { const s = 1160 + i * 34, P = F(s), R = 10.6, n = 54, f = forward(s); for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, rd = P(Math.cos(a), 2.4 + Math.sin(a)).sub(P(0, 2.4)); if (2.4 + Math.sin(a) * R < 0.1) continue; const tg = rd.clone().cross(f), w = 0.55 + 0.45 * Math.abs(Math.sin(k * 1.7 + i)); c.add(k % 3 ? 'shard' : 'sliver', tg.multiplyScalar(0.60), rd.clone().multiplyScalar(w), f.clone().multiplyScalar(0.18).addScaledVector(rd, 0.05), P(Math.cos(a) * R, 2.4 + Math.sin(a) * R, (c.r() - 0.5) * 0.9), i * 0.10 + (k / n) * 0.3); } } out.push(c.build(U, at(1262, 0, 6), 7, height(1262) + 0.2, pearl));
  }
  { // LearnFlow: a stair that climbs out of the road at the top of the hill
    const s = MARKS[2].s, P = F(s), c = new Cloud(), N = 104; for (let i = 0; i < N; i++) { const a = i * 0.262, h = 8.4 + i * 0.36, rd = P(Math.cos(a), h, Math.sin(a)).sub(P(0, h)), tg = rd.clone().cross(up), dl = (i / N) * 1.1; for (const [r0, r1] of [[1.7, 4.9], [5.1, 8.4]]) c.add('slab', rd.clone().multiplyScalar((r1 - r0) / 2), tg.clone().multiplyScalar(0.10 * r1 + 0.32), up.clone().multiplyScalar(0.24), P(0, h).addScaledVector(rd, (r0 + r1) / 2), dl); c.add('sliver', up.clone().multiplyScalar(0.62), tg.clone().multiplyScalar(0.10), rd.clone().multiplyScalar(0.05), P(0, h + 0.62).addScaledVector(rd, 8.25), dl); }
    c.bar(P(0, 7), P(0, 46), 1.15, 0.24, 0.2, 2); for (const [d, z] of [[-10.4, -6], [10.4, -6], [-10.4, 6], [10.4, 6]]) c.bar(P(d, 0, z), P(0, 9, 0), 0.75, 0.2, 0); out.push(c.build(U, P(0, 26), 13, height(s) + 0.3, aqua));
  }
  { // MindMate: the ball
    const c = new Cloud(); c.orb(new Vector3(), BALL_R, 2, 0.5, 0, 0.955); const p = at(1990, 0, 55); const g = c.build(U, p, 10, height(2490) + 0.3, pearl); g.ball = true; out.push(g);
  }
  { // Safe Step: a band to fly through
    const s = MARKS[4].s, c = new Cloud(), P = F(s), f = forward(s), H = 9.4, R = 9.6; for (let k = 0; k < 60; k++) for (let j = 0; j < 3; j++) { const a = ((k + (j % 2) * 0.5) / 60) * 6.2832, rd = P(Math.cos(a), H + Math.sin(a)).sub(P(0, H)), tg = rd.clone().cross(f); c.add(j === 1 ? 'slab' : 'shard', tg.multiplyScalar(0.47), f.clone().multiplyScalar(0.62), rd.clone().multiplyScalar(0.34), P(Math.cos(a) * R, H + Math.sin(a) * R, (j - 1) * 1.28), k / 60); } c.orb(P(0, H + R + 0.6), 1.9, 1, 0.24, 0.5); out.push(c.build(U, P(0, H), 9, -1, teal));
  }
  { // Socrates Aid: it answers with a question
    const s = MARKS[5].s, P = F(s), c = new Cloud(), pts = []; for (let i = 0; i <= 26; i++) { const a = lerp(3.05, -1.05, i / 26); pts.push([Math.cos(a) * 7.2, 26 + Math.sin(a) * 7.2]); } pts.push([1.3, 17.6], [0.3, 15.6], [0, 13.2]); for (let i = 1; i < pts.length; i++) c.bar(P(...pts[i - 1]), P(...pts[i]), 1.45, 0.26, (i / pts.length) * 0.9, 1.1); c.orb(P(0, 9.0), 2.0, 1, 0.3, 0.95); out.push(c.build(U, P(0, 20), 12, height(s) + 0.3, teal));
  }
  const Q = new Quaternion(), ax = new Vector3(), one = new Vector3(1, 1, 1), place = ([s, d, h, roll], m) => { const p = at(s, d, h); ax.copy(rightOf(s)).multiplyScalar(-1); Q.setFromAxisAngle(ax, roll); return m.compose(p, Q, one); };
  const api = { marks: out, ball: new Vector3(),
    /** times: when each one starts to build, shatters, and when the ball is let go */
    set(i, build, shatter) { out[i].time[0] = build; out[i].time[1] = shatter; }, ballAt: () => BALL_HOME,
    update(T, PT, s) { out.forEach((g, i) => { const M = MARKS[i], on = T > g.time[0] - 60 && T < g.time[1] + 9 && s > M.from - 60 && s < M.s + (i === 3 ? 420 : i === 1 ? 260 : 190); for (const m of g.meshes) m.visible = on; }); const b = out[3]; place(api.ballAt(PT), b.uni.uMp.value); place(api.ballAt(T), b.uni.uM.value); api.ball.setFromMatrixPosition(b.uni.uM.value); const e = b.uni.uMid.value; e[0] = api.ball.x; e[1] = api.ball.y; e[2] = api.ball.z; },
  };
  void GAP; void heading; return api;
}
