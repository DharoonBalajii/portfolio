// The road, pavements and lots, cut into plates that crack, tilt and drop when the break reaches them.
import { Delaunay } from 'd3-delaunay';
import { BufferGeometry, BufferAttribute, Mesh, Sphere, DoubleSide } from 'three';
import { LEN, CITY_END, PORT, COAST, GAP, island, edge, walk, at, rng, CROSS, height } from '../track.js';
import { world } from '../gl/material.js';


export const CHUNK = 80;
export const LOT = 30;   // how far the breakable ground reaches past the pavement
const lots = (s) => s < CITY_END - 6 ? LOT : s > PORT[0] + 36 && s < COAST - 10 ? LOT : 0;

/** Voronoi cells for one strip lo(s) < d < hi(s), appended to per-chunk lists. */
function strip(out, zone, s0, s1, lo, hi, step, split, thick, r) {
  const pts = []; const max = Math.max(...Array.from({ length: 60 }, (_, i) => hi(s0 + ((s1 - s0) * i) / 59))), min = Math.min(...Array.from({ length: 60 }, (_, i) => lo(s0 + ((s1 - s0) * i) / 59)));
  const nd = Math.max(1, Math.round((max - min) / step)), dd = (max - min) / nd;
  for (let i = 0, n = Math.round((s1 - s0) / step); i < n; i++) for (let k = 0; k < nd; k++) {
    const s = s0 + (i + 0.5 + (k % 2) * 0.4 + (r() - 0.5) * 0.8) * step, d = min + (k + 0.5 + (r() - 0.5) * 0.8) * dd; pts.push(s, d);
    if (r() < split) for (let q = 0; q < 3; q++) pts.push(s + (r() - 0.5) * step * 1.1, d + (r() - 0.5) * dd * 1.1);
  }
  const v = new Delaunay(new Float64Array(pts)).voronoi([s0, min - 0.5, s1, max + 0.5]);
  for (let i = 0; i < pts.length / 2; i++) {
    const c = v.cellPolygon(i); if (!c || c.length < 4) continue; const P = []; let ok = false;
    for (let k = 0; k < c.length - 1; k++) { const s = c[k][0], a = lo(s), b = hi(s), d = Math.min(b, Math.max(a, c[k][1])); if (b - a < 0.05) continue; if (P.length && Math.hypot(P[P.length - 1][0] - s, P[P.length - 1][1] - d) < 0.03) continue; P.push([s, d]); }
    if (P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.03) P.pop(); if (P.length < 3) continue;
    let A = 0, cs = 0, cd = 0; for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k + 1) % P.length], x = p[0] * q[1] - q[0] * p[1]; A += x; cs += (p[0] + q[0]) * x; cd += (p[1] + q[1]) * x; } ok = Math.abs(A) > 0.06; if (!ok) continue;
    cs /= 3 * A; cd /= 3 * A; if (A < 0) P.reverse(); if (cs > GAP[0] - 0.5 && cs < GAP[1] + 0.5) continue;
    const rim = P.map(([s, d], k) => { const [s2, d2] = P[(k + 1) % P.length], on = (f) => Math.abs(d - f(s)) < 0.02 && Math.abs(d2 - f(s2)) < 0.02; return on(lo) || on(hi); }); // sides on the outline of the strip, such as a kerb, can be seen before anything breaks
    (out[Math.min(out.length - 1, Math.max(0, Math.floor(cs / CHUNK)))] ||= []).push({ P, cs, cd, zone, thick, rim, seed: Math.floor(r() * 256) });
  }
}

export function plates() {
  const r = rng(77), out = Array.from({ length: Math.ceil(LEN / CHUNK) }, () => []);
  const END = 4519; for (let s = 0; s < END; s += 700) {
    const e = Math.min(END, s + 700);
    for (const sg of [1, -1]) {
      const road = sg > 0 ? [island, edge] : [(x) => -edge(x), (x) => -island(x)], w = (x) => edge(x) + walk(x), pave = sg > 0 ? [edge, w] : [(x) => -w(x), (x) => -edge(x)], lot = sg > 0 ? [w, (x) => w(x) + lots(x)] : [(x) => -w(x) - lots(x), (x) => -w(x)];
      strip(out, 0, s, e, ...road, 2.5, 0.32, 0.5, r); strip(out, 1, s, e, ...pave, 1.9, 0.12, 0.42, r); strip(out, 2, s, e, ...lot, 5.6, 0.1, 0.9, r);
    }
    strip(out, 2, s, e, (x) => -island(x), island, 3.4, 0.2, 0.7, r);
  }
  return out;
}

const vs = /* glsl */`
in vec4 a0; in vec4 a1; out vec4 vR; out vec3 vN, vP; flat out vec4 vI; out float vFall;
vec3 plate(float T, float tb, vec4 h, out mat3 R, out float fall) {
  float a, b; vec3 C = road(vec3(a0.z, a0.w, 0.), a), p = road(vec3(a0.x, a0.y, 0.), b); float z = a1.w * 255.; float base = z < .5 ? -.018 * abs(a0.y) + .10 : .20;
  float thick = z < .5 ? .5 : z < 1.5 ? .42 : .9; p.y += base - (1. - a1.x) * thick * (.8 + .5 * h.w); vec3 o = p - C; R = mat3(1.); fall = 0.;
  float w = T - tb; if (w < -1.3) return p;
  // before: the ground heaves and the cracks open. after: it hangs for a moment, then goes
  float pre = smoothstep(-1.3, 0., w), hold = .12 + .75 * h.x * h.x, f = max(w - hold, 0.); vec3 ax = normalize(vec3(h.y - .5, .05, h.z - .5)); float bump = sin(w * (9. + 6. * h.w) + h.x * 6.) * .5 + .5;
  float ang = pre * (.015 + .035 * h.w) * (.6 + .4 * bump) + smoothstep(0., hold, w) * .11 * h.w + f * (.35 + 1.5 * h.w) + f * f * .5 * h.y; R = axisRot(ax, ang * (h.z > .5 ? 1. : -1.)); fall = f;
  float drop = .5 * G * 1.15 * f * f + smoothstep(0., hold, w) * .10; vec3 c = C; c.y += pre * (.05 + .16 * h.x) * (.5 + .5 * bump) * (1. - smoothstep(0., hold, w)) - drop; c.xz += (h.yz - .5) * f * 1.7;
  float bed = C.y - 13. - 5. * h.y; if (c.y < bed) { c.y = bed; float ts = sqrt(max(C.y - bed, 0.) / (.5 * G * 1.15)); R = axisRot(ax, (ts * (.35 + 1.5 * h.w) + ts * ts * .5 * h.y) * (h.z > .5 ? 1. : -1.)); c.xz = C.xz + (h.yz - .5) * ts * 1.7; }
  float sh = 1. - .03 * pre; return c + R * (o * vec3(sh, 1., sh));
}
void main() {
  float sd = a1.z * 255.; vec4 h = vec4(h11(sd * 1.7 + a0.z), h11(sd * 3.1 + a0.w * 7.), h11(sd * 5.3 + a0.z * 3.), h11(sd * 7.7 + 2.)); float tb = breakAt(a0.zw) + h.z * .30; mat3 R, Q; float f, g;
  vec3 p = plate(uT, tb, h, R, f), q = plate(uPT, tb, h, Q, g); vR = vec4(a0.xy, a1.x, a1.y); vI = vec4(a1.w * 255., tb, h.xy); vFall = f; vP = p; float z = a1.w * 255.; vN = R * normalize(roadUp(a0.x) + (z < .5 ? .018 * sign(a0.y) : 0.) * vec3(-cos(0.), 0., 0.)); place(p, q);
}`;

const fs = /* glsl */`
in vec4 vR; in vec3 vN, vP; flat in vec4 vI; in float vFall; uniform sampler2D uPaint; uniform float uWet;
float isl(float s) { return 9.5 * smoothstep(478., 556., s) * (1. - smoothstep(668., 752., s)); }
float hf(float s) { return s < 2905. ? 8.4 - .6 * smoothstep(470., 560., s) * (1. - smoothstep(668., 752., s)) : s < 3004. ? 7.2 : s < 3760. ? 8.6 : 6.4; }
float bar(float x, float w, float e) { return smoothstep(w + e, w - e, abs(x)); }
const float CR[10] = float[10](236., 436., 862., 1110., 1330., 1636., 1838., 2206., 2408., 2622.);
void main() {
  float s = vR.x, d = vR.y, z = vI.x, dist = length(vP - uCam), top = step(.999, vR.z); vec3 V = (uCam - vP) / dist, gN = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(gN, V) < 0.) gN = -gN; vec3 N = top > .5 ? normalize(vN) : gN;
  Surf f; f.p = vP; f.v = V; f.metal = 0.; f.ao = 1.; f.open = 1.; f.f0 = vec3(.04); float refl = 0.; vec2 uv = vec2(d, s);
  float crack = smoothstep(-1.4, .1, uT - vI.y), px = fwidth(d) + fwidth(s) * .5;
  if (top > .5) {
    float w1 = fbm(vec2(s * .043, d * .16)), w2 = fbm(vec2(s * .21 + 9., d * .34)), ad = abs(d), is = isl(s), ed = is + hf(s), gut = smoothstep(1.6, .1, ed - ad);
    if (z < .5) {
      vec2 t = uv / 2.4; vec4 A = texture(uA, vec3(t, 4.)), A2 = texture(uA, vec3(t.yx * .37 + .31, 4.)), B = texture(uB, vec3(t, 4.)); vec3 al = A.rgb * A.rgb * mix(.8, 1.25, A2.g * 2.); float hh = A.a;
      // patches of newer tarmac, sealed joints, polished wheel tracks
      vec2 pc = floor(vec2(s / 11., (d + 20.) / 4.2)); float pr = h21(pc + 3.), patchy = step(.80, pr); vec2 pf2 = abs(fract(vec2(s / 11., (d + 20.) / 4.2)) - .5) * vec2(11., 4.2); float seam = patchy * bar(max(pf2.x - 3.6 - pr, pf2.y - 1.5), .035, .02 + px); al = mix(al, al * .62, patchy * step(pf2.x, 3.6 + pr) * step(pf2.y, 1.5)); al = mix(al, vec3(.012), seam * .8);
      float lane = abs(fract((ad - is) / 4.2) - .5) * 4.2, track = bar(lane - .82, .30, .25); al *= mix(1., .80, track * .6); float j = bar(ad - is - 4.2, .03, .015 + px) * smoothstep(.45, .6, vn(vec2(s * .6, 3.))); al = mix(al, vec3(.01), j * .7);
      // paint, worn where tyres run
      float wear = smoothstep(.28, .62, fbm(vec2(s * 1.7, d * 2.3)) + hh * .25 + .06 - track * .10), pt = 0.; vec3 pcx = vec3(.74, .72, .66);
      if (s < 2940. || s > 3010.) {
        float dash = smoothstep(.02, .05, .5 - abs(fract(s / 9.) - .28) * 1.9); pt = max(pt, bar(ad - is - 4.2, .065, .01 + px) * dash); pt = max(pt, bar(ed - ad - .42, .065, .01 + px)); float cl = is < .4 ? bar(ad - .16, .055, .01 + px) : bar(ad - is - .35, .065, .01 + px); pt = max(pt, cl); if (cl > .5 && is < .4) pcx = vec3(.78, .50, .10);
        for (int i = 0; i < 10; i++) { float q = s - CR[i]; if (abs(q) > 17.) continue; pt *= smoothstep(7.4, 7.8, abs(q)); float zb = bar(abs(q) - 10., 1.5, .02 + px) * step(ad, ed - .7) * smoothstep(.0, .03 + px, .25 - abs(fract(d / 1.1) - .5)); float st = bar(q + 13., .22, .02 + px) * step(0., d) + bar(q - 13., .22, .02 + px) * step(d, 0.); pt = max(pt, max(zb, st * step(ad, ed - .6))); pcx = mix(pcx, vec3(.74, .72, .66), max(zb, st)); }
      }
      al = mix(al, pcx * (.7 + .3 * hh), pt * wear * .9);
      // iron covers and gullies
      vec2 mc = vec2(mod(s, 47.) - 23.5, d - (h11(floor(s / 47.)) > .5 ? 2.6 : -5.9)); float md = length(mc), man = smoothstep(.40, .385, md); float rg = bar(md - .40, .035, .01 + px); vec2 mg = abs(fract(mc * 11.) - .5); float stud = smoothstep(.16, .24, max(mg.x, mg.y)); al = mix(al, vec3(.055, .05, .045) * (1.2 - stud * .5), man); al = mix(al, vec3(.012), rg); vec2 gg = vec2(mod(s, 23.) - 11.5, ed - ad - .30); float gu = step(abs(gg.x), .30) * step(abs(gg.y), .20); al = mix(al, vec3(.03) * (.2 + step(.5, fract(gg.x * 14.))), gu);
      float pud = smoothstep(.50, .60, w1 * .62 + w2 * .34 + gut * .13 + track * .035 - hh * .05), damp = smoothstep(.18, .62, w1 * .55 + w2 * .4 + gut * .3); damp *= uWet; pud *= uWet * (1. - .7 * smoothstep(2.6, 3.4, 0.));
      vec3 tn = B.xyz * 2. - 1.; float close = smoothstep(16., 5., dist); if (close > 0.) { vec4 G = texture(uB, vec3(uv.yx / .71 + .37, 4.)), H = texture(uA, vec3(uv.yx / .71 + .37, 4.)); tn.xy = mix(tn.xy, tn.xy * .55 + (G.xy * 2. - 1.) * .85, close); al *= mix(1., .62 + .76 * smoothstep(.15, .75, H.a), close * .75); } // from near by, the single stones in the tarmac
      N = bump(N, vP, uv, tn.xy * 3. * mix(.62, .16, damp) * (1. - pud), 1.); if (man > .5) N = bump(N, vP, uv, vec2(stud - .5) * .1, 1.);
      al *= mix(1., .52, damp); f.rough = mix(mix(B.z * .0 + .86, .34, damp), .20, damp * .5); f.rough = mix(f.rough, .045, pud); f.rough = mix(f.rough, f.rough * .75, pt * wear); f.alb = mix(al, al * .72, pud); f.f0 = vec3(mix(.035, .026, pud)); refl = damp > .02 ? f.f0.x * mix(.65, 1., pud) : 0.; if (pud > .02) { vec2 rp = vec2(vn(uv * 9. + uT * .7), vn(uv * 9. - uT * .6 + 5.)) - .5; N = normalize(N + vec3(rp.x, 0., rp.y) * .012 * pud); }
      if (refl > 0.) refl = max(refl, .0045); f.ao = mix(1., .72, smoothstep(.35, .0, ed - ad));
    } else {
      float Lr = z < 1.5 ? 5. : 3., ts = z < 1.5 ? 2.4 : 4.; vec2 t = uv / ts; vec4 A = texture(uA, vec3(t, Lr)), B = texture(uB, vec3(t, Lr)); vec3 al = A.rgb * A.rgb; float kb = z < 1.5 ? smoothstep(.34, .32, ad - ed) : 0.; vec4 Kc = texture(uA, vec3(uv.yx / vec2(4., 4.), 0.)); float kj = bar(abs(fract(s / 1.2) - .5) - .5, .008, .004 + px * .6); al = mix(al, Kc.rgb * Kc.rgb * .62 * (1. - kj * .6), kb); if (z < 1.5) { float tac = bar(ad - ed - .85, .30, .01) * smoothstep(8., 9., abs(mod(s, 1.) + 100.)); al *= 1. - .0 * tac; }
      float damp = uWet * smoothstep(.30, .60, w1 * .6 + w2 * .4), pud = uWet * smoothstep(.56, .62, w1 * .55 + w2 * .5) * (1. - kb); vec3 tn = B.xyz * 2. - 1.; N = bump(N, vP, uv, tn.xy * 3. * (1. - pud * .9), 1.); al *= mix(1., .58, damp) * mix(vec3(1.), vec3(.93, .86, .78), smoothstep(.4, .7, w2)); f.alb = al; f.rough = mix(mix(B.z, .36, damp), .06, pud); refl = damp > .05 ? .035 : 0.; f.f0 = vec3(.035);
      f.ao = z < 1.5 ? 1. : mix(.72, 1., smoothstep(0., 3., ad - ed - 3.));
    }
    f.alb *= 1. - .85 * crack * smoothstep(1. - .05 - .05 * crack, 1., vR.w);
  } else {
    float dep = (1. - vR.z); vec2 q = abs(gN.x) > abs(gN.z) ? vP.zy : vP.xy; vec4 g1 = texture(uA, vec3(q / 1.4, 8.)), a1 = texture(uA, vec3(q / 2.4, 4.)), c1 = texture(uA, vec3(q / 3., 3.)); vec3 al = z < .5 ? mix(a1.rgb * a1.rgb, g1.rgb * g1.rgb, smoothstep(.22, .30, dep + g1.a * .1)) : mix(c1.rgb * c1.rgb * .8, g1.rgb * g1.rgb, smoothstep(.3, .4, dep)); al = mix(al, vec3(.17, .11, .07) * (.6 + g1.a), smoothstep(.68, .85, dep)); f.alb = al; f.rough = .92; f.ao = mix(1., .55, dep); if (vR.z <= .001) f.alb = vec3(.13, .09, .06);
    if (z > .5 && z < 1.5 && uT < vI.y) { vec4 Kc = texture(uA, vec3(q / 4., 0.)); f.alb = Kc.rgb * Kc.rgb * .5; f.ao = .8; f.rough = .7; }
  }
  f.n = N; f.sh = shadowAt(vP, gN, gl_FragCoord.xy); f.alb = min(f.alb, vec3(.9)); f.open = mix(1., .35, sat(vFall * .9)); vec4 c = shade(f, refl > 0. ? 0. : 1.); emit(c.rgb, c.a, N, f.rough, refl);
}`;

export function buildRoad(U) {
  const cells = plates(), mat = world(U, { vs, fs, side: DoubleSide, uniforms: { uWet: { value: 1 } } }), list = [];
  cells.forEach((cs, ci) => {
    let nv = 0, ni = 0; for (const c of cs) { nv += 2 * c.P.length + 2; ni += 12 * c.P.length; } if (!nv) return;
    const A = new Float32Array(nv * 4), B = new Uint8Array(nv * 4), I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); let v = 0, i = 0; const rest = [], tri = (seen, a, b, c) => { if (seen) { I[i++] = a; I[i++] = b; I[i++] = c; } else rest.push(a, b, c); };
    for (const c of cs) {
      const n = c.P.length, b = v, put = (s, d, top, e) => { A.set([s, d, c.cs, c.cd], v * 4); B.set([top, e, c.seed, c.zone], v * 4); v++; };
      put(c.cs, c.cd, 255, 0); for (const p of c.P) put(p[0], p[1], 255, 255); for (const p of c.P) put(p[0], p[1], 0, 255); put(c.cs, c.cd, 0, 0);
      for (let k = 0; k < n; k++) { const x = b + 1 + k, y = b + 1 + ((k + 1) % n); tri(true, b, x, y); tri(c.rim[k], x, x + n, y); tri(c.rim[k], y, x + n, y + n); tri(false, b + 2 * n + 1, y + n, x + n); }
    }
    const whole = i; I.set(rest, i); i += rest.length;
    const g = new BufferGeometry(); g.setAttribute('a0', new BufferAttribute(A, 4)); g.setAttribute('a1', new BufferAttribute(B, 4, true)); g.setIndex(new BufferAttribute(I, 1)); const m = at(ci * CHUNK + CHUNK / 2); g.boundingSphere = new Sphere(m, 78);
    const mesh = new Mesh(g, mat.color), sh = new Mesh(g, mat.depth); mesh.matrixAutoUpdate = sh.matrixAutoUpdate = false; mesh.userData = sh.userData = { s0: ci * CHUNK, s1: (ci + 1) * CHUNK, whole, all: i, gap: (ci + 1) * CHUNK > GAP[0] - 12 && ci * CHUNK < GAP[1] + 12 }; list.push({ mesh, sh });
  });
  /** Ground that has not begun to move is drawn without the faces nobody can see. */
  const B = U.uBreak.value.image.data, first = (s0, s1) => { let t = Infinity; const a = Math.max(0, Math.floor((s0 / LEN) * 2048) - 1), b = Math.min(2047, Math.ceil((s1 / LEN) * 2048) + 1); for (let k = 0; k < 16; k++) for (let i = a; i <= b; i++) { const v = B[(k * 2048 + i) * 2]; if (v < t) t = v; } return t; };
  function view(T) { for (const { mesh, sh } of list) { if (!mesh.visible && !sh.visible) continue; const u = mesh.userData; mesh.geometry.setDrawRange(0, u.gap || first(u.s0 - 6, u.s1 + 6) - 1.5 < T ? u.all : u.whole); } }
  return { list, mat, view };
}
