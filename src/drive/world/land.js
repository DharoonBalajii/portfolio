// Ground beyond the street, the pit under it, the harbour edge, the salt pans and the sea.
import { BufferGeometry, BufferAttribute, Mesh, Sphere, Vector3, DoubleSide } from 'three';
import { at, hill, edge, walk, smooth, lerp, locate, rng, CITY_END, PORT, COAST, LEN } from '../track.js';
import { LOT } from './road.js';
import { world } from '../gl/material.js';

const line = (P) => (s) => { let i = 0; while (i < P.length - 2 && P[i + 1][0] <= s) i++; const [a, b] = [P[i], P[i + 1]], t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * t; };
/** How far the land reaches to each side before the water starts. */
const RIGHT = line([[0, 1400], [1400, 900], [2100, 420], [2600, 190], [2820, 120], [2890, 90], [2908, -40], [3030, -40], [3044, 78], [3716, 78], [3764, 250], [4440, 240], [4500, 40], [4640, -60], [4900, -260]]);
const LEFT = line([[0, 1800], [1500, 1500], [2500, 900], [2760, 420], [2880, 140], [2908, -40], [3030, -40], [3048, 270], [3700, 310], [3800, 340], [4440, 330], [4500, 40], [4640, -60], [4900, -260]]);
export const trench = (s) => edge(s) + walk(s) + (s < CITY_END - 6 || (s > PORT[0] + 36 && s < COAST - 10) ? LOT : 0);
const H = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return lerp(lerp(H(i, j), H(i + 1, j), a), lerp(H(i, j + 1), H(i + 1, j + 1), a), b); };
const fb = (x, y) => vn(x, y) * 0.55 + vn(x * 2.1 + 7, y * 2.1) * 0.28 + vn(x * 4.3, y * 4.3 + 3) * 0.17;

const vs = /* glsl */`in vec3 position; in vec3 normal; in vec3 aK; out vec3 vP, vN; out vec2 vR; flat out int vK; void main() { vP = position; vN = normal; vR = aK.yz; vK = int(aK.x + .5); place(position, position); }`;
const fs = /* glsl */`
in vec3 vP, vN; in vec2 vR; flat in int vK; uniform float uSwell;
vec3 T(vec2 p, float L, out vec3 b) { vec4 A = texture(uA, vec3(p, L)); b = texture(uB, vec3(p, L)).xyz; return A.rgb * A.rgb; }
void main() {
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (dot(N, V) < 0. && vK != 0 && vK != 1) N = -N; Surf f; f.p = vP; f.v = V; f.metal = 0.; f.f0 = vec3(.035); f.ao = 1.; f.open = 1.; f.rough = .92; float refl = 0., spec = .5; vec3 an = abs(N), b = vec3(.5, .5, .9), em = vec3(0.); vec2 q = an.y > .6 ? vP.xz : an.x > an.z ? vP.zy : vP.xy; float n1 = fbm(q * .021), n2 = fbm(q * .13 + 3.), k = smoothstep(90., 20., dist);
  if (vK == 0) { vec3 a = T(q / 3., 8., b), c = T(q / 4., 3., b); f.alb = mix(a * vec3(1.1, .95, .8), c * .75, smoothstep(.42, .56, n1)); f.alb = mix(f.alb, vec3(.105, .12, .045) * (.6 + .9 * n2), smoothstep(.50, .62, n2) * .8); }
  else if (vK == 1) { vec3 a = T(q / 3., 8., b); float slope = 1. - N.y; vec3 grass = mix(vec3(.17, .15, .06), vec3(.085, .115, .035), smoothstep(.35, .6, n1)) * (.65 + .8 * n2), sand = vec3(.44, .34, .22) * (.75 + .5 * n2); f.alb = mix(grass, sand, smoothstep(3.6, 1.6, vP.y + n2 * 2.)); f.alb = mix(f.alb, a, .22 + .5 * smoothstep(.12, .3, slope)); float wet = smoothstep(.9, .15, vP.y + n2 * .5); f.alb *= 1. - .5 * wet; f.rough = mix(.94, .18, wet); refl = wet > .3 ? .025 : 0.; }
  else if (vK == 2) { vec3 b2, a = T(q / vec2(5., 4.2), 7., b), c = T(q / 1.9 + .3, 7., b2); float st = vn(vec2(q.x * .05, vP.y * .9)), up = smoothstep(-2.2, -.4, vR.y); f.alb = mix(a, c, .45) * mix(vec3(1.15, .86, .62), vec3(.72, .74, .76), smoothstep(.3, .7, st)); vec3 d = T(q / 2.4, 4., b2); f.alb = mix(f.alb, mix(vec3(.16, .10, .065), d * .7, step(.0, vR.y + .55)), up); float wet = smoothstep(1.6, -.2, vP.y); f.alb *= 1. - .55 * wet; f.rough = mix(.93, .30, wet); b = mix(b, b2, .4); f.open = .62; f.ao = mix(.62, 1., up); }
  else if (vK == 3) { vec3 c = T(q / 4., 3., b); float j = smoothstep(.03, .0, abs(abs(fract(vR.x / 6.) - .5) - .5) * 6.) + smoothstep(.03, .0, abs(abs(fract(vR.y / 6.) - .5) - .5) * 6.); f.alb = c * mix(vec3(.92, .86, .78), vec3(.6, .56, .5), smoothstep(.4, .7, n2)) * (1. - .5 * min(j, 1.) * step(.6, an.y)); float w = smoothstep(.50, .60, n1 * .6 + n2 * .45); if (an.y > .6) { f.rough = mix(.8, .10, w); refl = w > .05 ? .03 : 0.; f.alb *= mix(1., .6, w); b = mix(b, vec3(.5, .5, 1.), w); float ln = smoothstep(.14, .11, abs(abs(vR.y) - 78.)) + smoothstep(.10, .07, abs(abs(vR.y) - 58.)) + smoothstep(.10, .07, abs(abs(vR.y) - 74.)); f.alb = mix(f.alb, vec3(.60, .40, .06), min(ln, 1.) * .7); } else { float t = smoothstep(2.2, .1, vP.y); f.alb = mix(f.alb, vec3(.035, .045, .025), t * .85); f.rough = mix(.85, .3, t); f.alb = mix(f.alb, vec3(.012), step(abs(fract(vR.x / 7.) - .5), .055) * step(.3, vP.y)); } }
  else if (vK == 4) { vec3 b2, a = T(q / 2.6, 7., b), c = T(q / 3., 8., b2); f.alb = mix(a, c, .4) * vec3(.95, .88, .8); float salt = smoothstep(2.0, 1.45, vP.y + n2 * .4); f.alb = mix(f.alb, vec3(.72, .68, .62), salt * .7); }
  else if (vK == 5) {
    vec2 c = vR / vec2(38., 24.), id = floor(c), u = (fract(c) - .5) * vec2(38., 24.); float e = min(19. - abs(u.x), 12. - abs(u.y)), h = h21(id + 3.), cr = fbm(vR * .35 + id * 7.), rim = smoothstep(1.9 + cr * 2.4, .7, e); float dry = step(.80, h); rim = max(rim, dry * smoothstep(.30, .52, cr));
    vec3 deep = h < .22 ? vec3(.34, .10, .115) : h < .40 ? vec3(.23, .055, .05) : h < .60 ? vec3(.035, .115, .12) : vec3(.075, .12, .12); f.alb = mix(deep, vec3(.80, .78, .75) * (.75 + .35 * vn(vR * 3.)), rim); f.rough = mix(.022, .72, rim); refl = rim < .75 ? .024 : 0.; f.f0 = vec3(.024); spec = 0.; vec2 rp = (vec2(vn(vR * .9 + uT * .5), vn(vR * .9 - uT * .43 + 9.)) - .5) * .010 + (vec2(vn(vR * 5. + uT), vn(vR * 5. - uT + 4.)) - .5) * .007 * k; N = normalize(vec3(rp.x * (1. - rim), 1., rp.y * (1. - rim))); if (rim > .5 && k > 0.) { vec4 B = texture(uB, vec3(vR / 2., 8.)); N = normalize(N + vec3(B.x - .5, 0., B.y - .5) * .5 * k); } b = vec3(.5, .5, 1.); }
  else { vec3 b2, a = T(q / 3.4, 7., b), c = T(q / 1.7, 8., b2); f.alb = mix(a, c, smoothstep(.4, .6, n2)) * vec3(.78, .66, .55); f.open = .42; float w = smoothstep(.45, .58, n1); f.alb *= 1. - .5 * w; f.rough = mix(.92, .25, w); refl = w > .4 ? .02 : 0.; }
  f.n = bump(N, vP, q, (b.xy * 2. - 1.) * 3., vK == 5 ? 0. : .35 + .65 * k); f.sh = shadowAt(vP, N, gl_FragCoord.xy); f.alb = min(f.alb, vec3(.9)); vec4 c = shade(f, refl > 0. ? 0. : spec); emit(c.rgb, c.a, f.n, f.rough, refl);
}`;

const seaVs = /* glsl */`in vec3 position; out vec3 vP; float w(vec2 p, float T) { return sin(p.x * .31 + p.y * .12 + T * 1.1) * .16 + sin(p.x * -.17 + p.y * .37 + T * 1.35) * .13 + sin((p.x + p.y) * .73 + T * 2.1) * .05; } void main() { vec3 p = vec3(position.x + floor(uCam.x / 4.) * 4., 0., position.z + floor(uCam.z / 4.) * 4.); float f = exp(-length(position.xz) * .006); vP = p; vP.y = w(p.xz, uT) * f; vec3 q = p; q.y = w(p.xz, uPT) * f; place(vP, q); }`;
const seaFs = /* glsl */`
in vec3 vP; uniform vec4 uPlop[6]; // where something fell in: x, z, when, how big
void main() {
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec2 p = vP.xz; float T = uT, far = smoothstep(30., 900., dist), k = 1. - .55 * far; vec2 d = vec2(0.); float a = .5, s = .11; vec2 dir = vec2(.8, .6);
  for (int i = 0; i < 4; i++) { vec2 q = p * s + dir * T * (.22 + .12 * float(i)); vec2 e = vec2(.35, 0.); float h0 = vn(q); d += vec2(vn(q + e) - h0, vn(q + e.yx) - h0) * a; dir = vec2(-dir.y, dir.x) * .96 + .1; s *= 2.35; a *= .72; }
  float foam = 0.; for (int i = 0; i < 6; i++) { float t = T - uPlop[i].z, S = uPlop[i].w; vec2 r = p - uPlop[i].xy; float l = length(r), R = S * (.20 + 1.0 * (1. - exp(-t * .9))); if (t < 0. || t > 6. || l > R * 1.4 + 3.) continue; float on = 1. - t / 6., w = fbm(p * 1.3 + float(i) * 9.) * .5 + fbm(p * 4.6 - T * .2) * .3 + fbm(p * 13.) * .2; l += (fbm(p * .34 + float(i) * 5.) - .47) * S * .62; vec2 u = r / max(l, .1); d += u * cos((l - R) * 2.6) * exp(-abs(l - R) * .55) * .55 * on;
    foam = max(foam, on * max(smoothstep(1.5, .0, abs(l - R + (w - .47) * 3.)) * smoothstep(.40, .60, w) * .8, (1. - smoothstep(R * .3, R, l)) * smoothstep(.40 + t * .05, .60 + t * .05, w))); }
  vec3 N = normalize(vec3(-d.x * .85 * k, 1., -d.y * .85 * k)); Surf f; f.p = vP; f.v = V; f.n = N; f.metal = 0.; f.ao = 1.; f.open = 1.; f.f0 = vec3(.02); f.rough = mix(.07, .24, far); float crest = smoothstep(.28, .55, length(d)) * smoothstep(.55, .8, fbm(p * .09 + T * .05)); crest = max(crest, foam * 1.35); f.alb = mix(vec3(.010, .052, .058), vec3(.75), crest * .55); f.sh = shadowAt(vP, vec3(0., 1., 0.), gl_FragCoord.xy); vec4 c = shade(f, 0.);
  c.rgb += vec3(.012, .075, .070) * uSunCol * .11 * pow(sat(dot(-V, vec3(uSun.x, 0., uSun.z)) * .5 + .5), 2.) * f.sh * (1. - crest); f.rough = mix(f.rough, .7, crest); emit(c.rgb, c.a, N, f.rough, .02);
}`;

/** Collects quads of one material into a mesh. */
class Build {
  constructor() { this.p = []; this.n = []; this.k = []; this.i = []; }
  v(p, n, k, s = 0, d = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.k.push(k, s, d); return this.p.length / 3 - 1; }
  /** grid of points f(u, v) → [Vector3, s, d], smooth normals from differences */
  grid(nu, nv, f, k, flip = 1) {
    const b = this.p.length / 3, P = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(f(i / nu, j / nv, i, j)); const g = (i, j) => P[Math.min(nu, Math.max(0, i)) * (nv + 1) + Math.min(nv, Math.max(0, j))][0], a = new Vector3(), c = new Vector3();
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { a.subVectors(g(i + 1, j), g(i - 1, j)); c.subVectors(g(i, j + 1), g(i, j - 1)); a.cross(c).normalize().multiplyScalar(flip); const q = P[i * (nv + 1) + j]; this.v(q[0], a, q[3] ?? k, q[1], q[2]); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const x = b + i * (nv + 1) + j; this.i.push(x, x + 1, x + nv + 1, x + 1, x + nv + 2, x + nv + 1); }
  }
  mesh(mat) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute('aK', new BufferAttribute(new Float32Array(this.k), 3)); g.setIndex(new BufferAttribute(this.p.length / 3 < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i), 1)); g.computeBoundingSphere(); const m = new Mesh(g, mat); m.matrixAutoUpdate = false; return m; }
}

export function landHeight(x, z, s, d) {
  const a = Math.abs(d), D = d > 0 ? RIGHT(s) : LEFT(s), e = D - a, r = hill(Math.min(s, LEN - 1)); let base = r - 0.35; const pan = smooth(3740, 3800, s) * (1 - smooth(4450, 4490, s)); base = lerp(base, 3 + 13 * fb(x * 0.0031, z * 0.0031) + (r - 5) * 0.4, smooth(190, 640, a)); base = lerp(base, 0.55, pan);
  if (a < trench(s) + 13 && s < COAST) return s > 2896 && s < 3036 ? -9 : -30; if (pan > 0.5 && a < 13) return -8; if (e > 0) return lerp(-1.4, base + (a > 190 ? (fb(x * 0.02, z * 0.02) - 0.5) * 3 : 0), smooth(0, a > 100 ? 46 : 16, e)); return Math.max(-14, -1.4 + e * 0.08);
}

/** Height of the ground as it is drawn: the same 20 m grid and triangles as the terrain below. */
export function groundAt(s, d) {
  const p = at(s, d), C = 20, i = Math.floor((p.x + 4500) / C), j = Math.floor((p.z + 1000) / C), f = (p.x + 4500) / C - i, g = (p.z + 1000) / C - j, y = (a, b) => { const x = -4500 + (i + a) * C, z = -1000 + (j + b) * C, [q, e] = locate(x, z, s); return landHeight(x, z, q, e); };
  const a = Math.abs(d), strip = a < trench(s) + 33 && s < CITY_END - 4 ? hill(s) + 0.17 : -99; return Math.max(strip, f + g < 1 ? y(0, 0) + (y(1, 0) - y(0, 0)) * f + (y(0, 1) - y(0, 0)) * g : y(1, 1) + (y(0, 1) - y(1, 1)) * (1 - f) + (y(1, 0) - y(1, 1)) * (1 - g));
}

export function buildLand(U) {
  const mat = world(U, { vs, fs, side: DoubleSide, uniforms: { uSwell: { value: 1 } } }), out = { terrain: [], strips: [], pits: [] };
  // broad terrain
  const C = 20, X0 = -4500, Z0 = -1000, NX = 272, NZ = 192, hs = new Float32Array((NX + 1) * (NZ + 1)), kind = new Uint8Array(hs.length), samples = []; for (let s = 0; s < LEN; s += 45) { const p = at(s); samples.push([p.x, p.z, s]); }
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) { const x = X0 + i * C, z = Z0 + j * C; let b = 1e18, g = 0; for (const q of samples) { const D = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (D < b) { b = D; g = q[2]; } } const [s, d] = locate(x, z, g), k = i * (NZ + 1) + j; hs[k] = landHeight(x, z, s, d); kind[k] = s < CITY_END + 10 && Math.abs(d) < 230 ? 0 : 1; }
  const at2 = (i, j) => hs[Math.min(NX, Math.max(0, i)) * (NZ + 1) + Math.min(NZ, Math.max(0, j))], Q = 34; for (let ci = 0; ci < NX; ci += Q) for (let cj = 0; cj < NZ; cj += Q) { const nu = Math.min(Q, NX - ci), nv = Math.min(Q, NZ - cj); let top = -99; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) top = Math.max(top, at2(ci + i, cj + j)); if (top < -1) continue; const b = new Build(); for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const I = ci + i, J = cj + j, n = new Vector3(at2(I - 1, J) - at2(I + 1, J), 2 * C, at2(I, J - 1) - at2(I, J + 1)).normalize(); b.v(new Vector3(X0 + I * C, at2(I, J), Z0 + J * C), n, kind[I * (NZ + 1) + J]); if (i < nu && j < nv) { const x = b.p.length / 3 - 1; b.i.push(x, x + 1, x + nv + 1, x + 1, x + nv + 2, x + nv + 1); } } const m = b.mesh(mat.color); m.frustumCulled = true; out.terrain.push(m); }
  // strips that follow the road, in 240 m pieces so they can be left out when far away
  const step = 240; for (let s0 = 0; s0 < 4480; s0 += step) {
    const s1 = Math.min(4480, s0 + step), b = new Build(), pit = new Build(), cut = (a, c) => [Math.max(a, s0), Math.min(c, s1)], n = (a, c, m) => Math.max(1, Math.round((c - a) / m));
    for (const sd of [-1, 1]) for (const [a, c, w0, w1] of [[0, CITY_END - 4, 34, 34], [PORT[0] + 34, COAST - 6, sd > 0 ? 0 : 60, sd > 0 ? 0 : 60]]) {
      const [p, q] = cut(a, c); if (q <= p) continue; const L = (u) => p + (q - p) * u, quay = a > 3000 && sd > 0;
      b.grid(n(p, q, 8), 2, (u, v) => { const s = L(u), D = trench(s) - 0.4, d = sd * (quay ? lerp(D, 78.3, v) : D + (v < 0.5 ? v * 8 : 4 + (v - 0.5) * 2 * (w0 || 34))); return [at(s, d, 0.17), s, d]; }, a > 3000 ? 3 : 0, -sd);
      if (quay) b.grid(n(p, q, 8), 3, (u, v) => { const s = L(u); return [at(s, 78.3, 0.17 - v * 11), s, v * 11]; }, 3, 1);
      pit.grid(n(p, q, 3), 9, (u, v, i, j) => { const s = L(u), h = -0.75 - v * 21, j0 = j ? 1 : 0, d = sd * (trench(s) - 0.35 + j0 * (vn(s * 0.13, v * 5 + sd * 9) * 2.6 + vn(s * 0.5, v * 11) * 0.8 - 0.4 - v * 3)); return [at(s, d, h), s, h]; }, 2, 1);
    }
    for (const [a, c] of [[0, CITY_END + 6], [PORT[0] + 30, COAST - 6]]) { const [p, q] = cut(a, c); if (q > p) pit.grid(n(p, q, 5), 18, (u, v) => { const s = p + (q - p) * u, d = (v * 2 - 1) * (trench(s) + 3), r = fb(s * 0.09, d * 0.09), e = 1 - smooth(0.7, 1, Math.abs(v * 2 - 1)); return [at(s, d, -17.5 + r * 5.5 - e * 1.5), s, d]; }, 6, 1); }
    for (const sd of [-1, 1]) { const [p, q] = cut(COAST - 14, 4480); if (q > p) { b.grid(n(p, q, 5), 4, (u, v) => { const s = p + (q - p) * u, w = edge(s) + walk(s) - 0.25; return [at(s, sd * (w + v * 4.6 + (v > 0 ? vn(s * 0.6, v * 9) * 0.7 : 0)), -0.05 - v * v * 1.6 - v * 0.5), s, v]; }, 4, -sd); b.grid(n(p, q, 5), 3, (u, v) => { const s = p + (q - p) * u, w = edge(s) + walk(s) - 0.25; return [at(s, sd * (w - vn(s * 0.4, v * 3) * 1.2 * v), -0.3 - v * 6), s, -0.3 - v * 6]; }, 2, 1); } }
    { const [p, q] = cut(3880, 4464); if (q > p) for (const sd of [-1, 1]) { const W = sd > 0 ? 226 : 316; b.grid(n(p, q, 20), 16, (u, v) => { const s = p + (q - p) * u, d = sd * lerp(edge(s) + walk(s) + 3.4, W, v), y = 1.32; const P = at(s, d); P.y = y; return [P, s, d]; }, 5, 1);
      const bar = (sa, da, sb, db) => { const A = at(sa, da), B = at(sb, db), t = B.clone().sub(A).setY(0).normalize(), o = new Vector3(-t.z, 0, t.x), m = Math.max(1, Math.round(A.distanceTo(B) / 9)); b.grid(m, 4, (u, v) => { const x = (v - 0.5) * 2, P = A.clone().lerp(B, u).addScaledVector(o, x * (1.05 + 0.2 * vn(u * m, v * 7 + sa))); P.y = 1.18 + 0.62 * (1 - Math.abs(x) ** 2.2) * (0.8 + 0.4 * vn(u * m * 0.7 + da, sa)); return [P, sa, da]; }, 4, -1); };
      for (let d = 24; d < W; d += 24) bar(p, sd * d, q, sd * d); for (let s = Math.ceil(p / 38) * 38; s < q; s += 38) bar(s, sd * 11, s, sd * W); } }
    const m = b.p.length ? b.mesh(mat.color) : null, sh = m && s0 > 3600 ? new Mesh(m.geometry, mat.depth) : null; if (sh) sh.matrixAutoUpdate = false; if (m) out.strips.push({ mesh: m, sh, s0: s0 - 10, s1: s1 + 10 }); if (pit.p.length) out.pits.push({ mesh: pit.mesh(mat.color), s0, s1 });
  }
  // the two cut faces of land at the bridge
  const ends = new Build(); for (const [s, f] of [[CITY_END - 5, 1], [PORT[0] + 35.5, -1]]) ends.grid(40, 7, (u, v) => { const d = (u - 0.5) * 150, k = vn(d * 0.2, v * 6) * 2.4 * (v > 0 ? 1 : 0), P = at(s + f * (k - 0.2 + v * 2.5), d, -0.45 - v * 14); return [P, d, -0.45 - v * 14]; }, 2, 1); out.strips.push({ mesh: ends.mesh(mat.color), s0: 2880, s1: 3050 });
  // the point where the lighthouse stands
  const pt = new Build(), c = at(4560, 0), R = 96; pt.grid(64, 22, (u, v) => { const a = u * Math.PI * 2, r = v * R, k = fb(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + v * 4), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = 3.35 - 0.35 * smooth(0, 0.3, v) - smooth(0.42 + 0.12 * k, 1, v) * 9 + (v > 0.4 ? (fb(x * 0.12, z * 0.12) - 0.5) * 5 * smooth(0.4, 0.6, v) : 0); return [new Vector3(x, y, z), 0, -3, v > 0.46 ? 2 : 1]; }, 1, 1); out.strips.push({ mesh: pt.mesh(mat.color), s0: 4300, s1: 4700, far: 2600 });
  // sea: rings that grow with distance and follow the camera
  const sm = world(U, { vs: seaVs, fs: seaFs, side: DoubleSide }), g = new BufferGeometry(), sp = [], si = [], K = 72, RR = [0]; let r = 3; while (r < 9000) { RR.push(r); r *= 1.17; } RR.forEach((q) => { for (let i = 0; i < K; i++) sp.push(Math.cos((i / K) * 6.28319) * q, 0, Math.sin((i / K) * 6.28319) * q); }); for (let j = 0; j < RR.length - 1; j++) for (let i = 0; i < K; i++) { const a = j * K + i, b = j * K + ((i + 1) % K); si.push(a, a + K, b, b, a + K, b + K); } g.setAttribute('position', new BufferAttribute(new Float32Array(sp), 3)); g.setIndex(si); g.boundingSphere = new Sphere(new Vector3(), 1e6); out.sea = new Mesh(g, sm.color); out.sea.matrixAutoUpdate = false; out.sea.frustumCulled = false; out.sea.renderOrder = 60;
  // far hills on the land side
  const hl = new Build(), r2 = rng(8), ph = [r2() * 9, r2() * 9]; for (const [rad, hh, o] of [[3400, 190, 0], [4600, 330, 5]]) hl.grid(90, 3, (u, v) => { const a = lerp(-0.35, 2.5, u), y = v === 0 ? -20 : lerp(-20, hh * (fb(a * 5 + o + ph[0], 1.5) * 1.15 - 0.12) * [0, 0.55, 0.85, 1][Math.round(v * 3)], smooth(0, 0.14, u) * (1 - smooth(0.86, 1, u))), q = rad + v * 500; return [new Vector3(-1500 + Math.sin(a) * q * -0.2 + Math.cos(a) * -0 + Math.sin(a - 1.1) * q, y, 1000 + Math.cos(a - 1.1) * q), 0, -3]; }, 1, 1); out.hills = hl.mesh(mat.color); out.hills.frustumCulled = false; return out;
}
