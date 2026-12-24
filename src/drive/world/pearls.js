// Pearls: strings of small ones that charge the boost, and one large one per project.
import { InstancedBufferGeometry, InstancedBufferAttribute, IcosahedronGeometry, Mesh, FrontSide, DynamicDrawUsage } from 'three';
import { at, edge, island, rng, CROSS, curvature } from '../track.js';
import { world } from '../gl/material.js';
import { MARKS } from './glass.js';
import { NEVER } from './env.js';
import { safeSide } from '../game/plan.js';
const vs = /* glsl */`
in vec3 position; in vec4 i0; in vec4 i1; out vec3 vP, vN, vO; flat out vec2 vS; // i0: centre, radius | i1: time taken, seed, big, 0
vec3 pose(float T, out float k) { float t = T - i1.x; k = t > 0. ? 1. - smoothstep(0., mix(.22, .045, i1.z), t) : 1.; float r = i0.w * (t > 0. ? 1. + 1.2 * smoothstep(0., .12, t) : 1.); vec3 c = i0.xyz; c.y += sin(T * 2.1 + i1.y * 20.) * .10 * (1. + i1.z); if (t > 0.) c.y += t * 7.; float tb = i1.w; if (T > tb) { float f = T - tb; c.y -= 4.9 * f * f; } vec3 p = position; p.xz = rot(p.xz, T * .8 + i1.y * 6.); return c + p * r * k * smoothstep(1.4, 4.4, distance(uCam, c)); }
void main() { float k, j; vec3 p = pose(uT, k), q = pose(uPT, j); vP = p; vec3 n = position; n.xz = rot(n.xz, uT * .8 + i1.y * 6.); vN = n; vO = position; vS = i1.yz; if (k <= 0.) { gl_Position = vec4(0., 0., -9., 1.); vCur = vPrev = vec4(0., 0., 0., 1.); return; } place(p, q); }`;
const fs = /* glsl */`
in vec3 vP, vN, vO; flat in vec2 vS;
void main() {
  Surf f; f.p = vP; f.v = normalize(uCam - vP); f.n = normalize(vN); f.metal = 0.; f.ao = 1.; f.open = 1.; float nv = sat(dot(f.n, f.v)), w = fbm(vO.xy * 2.2 + vO.z * 3. + vS.x * 9.); vec3 film = .5 + .5 * cos(6.2832 * (nv * .9 + w * .7 + vec3(.02, .30, .60)));
  f.alb = mix(vec3(.86, .80, .77), vec3(.80, .86, .84), film.y) * (.86 + .14 * film); f.f0 = mix(vec3(.06), film * .22, .6); f.rough = .13; f.sh = shadowAt(vP, f.n, gl_FragCoord.xy); vec4 c = shade(f, 1.); c.rgb += vec3(1., .86, .78) * (.10 + .24 * vS.y) + film * pow(1. - nv, 2.5) * (.45 + .5 * vS.y); emit(c.rgb, c.a, f.n, .2, 0.); }`;

export function pearlPlan() {
  const r = rng(9), L = []; const big = (i, s, d, h) => L.push({ s, d, h, r: 1.15, big: i + 1 }); MARKS.forEach((m, i) => m.pearls.forEach(([s, d, h]) => big(i, s, d, h)));
  let lane = -2.6; for (let s = 105; s < 4250;) { const n = 7 + Math.floor(r() * 6), near = L.some((q) => q.big && Math.abs(q.s - s - 25) < 40) || (s > 2790 && s < 3050) || (s > 470 && s < 520) || (s > 700 && s < 770); if (near) { s += 26; continue; } const is = island(s + 20), w = edge(s + 20) - is, next = is > 2 ? (r() < 0.5 ? -1 : 1) * (is + 2 + r() * (w - 4)) : (r() - 0.5) * 2 * (w - 2.6), bend = Math.sign(curvature(s)) * 1.5, end = s + n * 4.4, safe = [s, s + 14, s + 28, end].map((q) => safeSide(q, 16, 12)).find(Boolean); let to = next; if (safe) { lane = safe * 3.3; to = safe * (3 + r()); } for (let i = 0; i < n; i++) { const t = i / (n - 1), e = t * t * (3 - 2 * t); L.push({ s: s + i * 4.4, d: lane + (to - lane) * e + (safe ? 0 : bend * Math.sin(t * 3.14)), h: 0.72, r: 0.30, big: 0 }); } lane = to; s += n * 4.4 + 42 + r() * 60; }
  for (let i = 0; i < 9; i++) { const t = (i + 1) / 10; L.push({ s: 2946 + 58 * t, d: 0, h: 5.2 + 9 * t - 11 * t * t, r: 0.3, big: 0, air: 1 }); } void CROSS; return L.sort((a, b) => a.s - b.s).map((q, id) => ({ ...q, id }));
}
export function buildPearls(U, list) {
  const g = new InstancedBufferGeometry(), b = new IcosahedronGeometry(1, 4); g.setAttribute('position', b.getAttribute('position')); const A = new Float32Array(list.length * 4), B = new Float32Array(list.length * 4), r = rng(3); list.forEach((q, i) => { const y = q.air ? 14.4 : 0, p = at(q.s, q.d, q.h); if (q.air || q.big === 5) p.y = (q.air ? y - 5 : 9.4 + 13.2 - 9.4) + q.h - (q.big === 5 ? 0 : 0); q.pos = [p.x, p.y, p.z]; A.set([p.x, p.y, p.z, q.r], i * 4); B.set([NEVER, r(), q.big ? 1 : 0, NEVER], i * 4); });
  const a0 = new InstancedBufferAttribute(new Float32Array(list.length * 4), 4), a1 = new InstancedBufferAttribute(new Float32Array(list.length * 4), 4); a0.usage = a1.usage = DynamicDrawUsage; g.setAttribute('i0', a0); g.setAttribute('i1', a1); const m = new Mesh(g, world(U, { vs, fs, side: FrontSide, defines: { CUBE: 1 } }).color); m.frustumCulled = false; m.matrixAutoUpdate = false; const S = list.map((q) => q.s), find = (v) => { let i = 0, j = S.length; while (i < j) { const k = (i + j) >> 1; if (S[k] < v) i = k + 1; else j = k; } return i; }; g.instanceCount = 0; let from = -1, to = -1;
  return {
    mesh: m, list, take(q, t) { B[q.id * 4] = t; from = -1; }, drop(q, t) { B[q.id * 4 + 3] = t; from = -1; }, taken: (q) => B[q.id * 4], clear() { for (let i = 0; i < list.length; i++) B[i * 4] = B[i * 4 + 3] = NEVER; from = -1; },
    /** Only the pearls around the camera go to the graphics card. look: 1 facing along the route, -1 facing back. */
    view(s, look) { const i = find(s - (look > 0.45 ? 30 : 420)), j = find(s + (look < -0.45 ? 30 : 420)); if (i === from && j === to) return; from = i; to = j; a0.array.set(A.subarray(i * 4, j * 4)); a1.array.set(B.subarray(i * 4, j * 4)); a0.needsUpdate = a1.needsUpdate = true; g.instanceCount = j - i; m.visible = j > i; },
  };
}
