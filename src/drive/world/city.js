// Draws the city. Modules read their place from data textures, so one draw call covers a whole stretch of street.
import { DataTexture, RGBAFormat, FloatType, NearestFilter, InstancedBufferGeometry, BufferGeometry, BufferAttribute, Mesh, DoubleSide, BoxGeometry, Vector2 } from 'three';
import { layout, W, H, H0 } from './layout.js';
import { signAtlas } from './signs.js';
import { thin } from '../gl/lod.js';
import { world } from '../gl/material.js';
import { sight } from '../gl/sight.js';
import { NEVER } from './env.js';

const DIM = { a0: [2, 3, H0], b0: [2, 3, H0], c0: [2, 3, H0], e0: [2, 3, H0], a9: [2, 2, 1.75], b9: [2, 1, 1.15], c9: [2, 2, 1.6], d9: [2, 2, 2.2], e9: [2, 1, 2.4], fl: [2, 2, 3], rf: [1, 1, 0.1], tank: [1, 1, 2.9], acs: [1, 1, 1.4], stair: [2, 2, 2.8], mast: [1, 3, 9], bill: [3, 2, 5.1] };

/** How buildings come down. Works in building space: x along the front, y up, z towards the street. */
export const collapse = /* glsl */`
uniform sampler2D uBld, uBst;
vec4 bl(int i, int k) { return texelFetch(uBld, ivec2(k, i), 0); }
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
// whole-building motion at time tau after it starts to go
vec3 rigid(float tau, vec3 p, vec3 dim, vec4 st, float lag, out mat3 R) {
  float ty = st.y, k = 1.15 * sqrt(14.7 / max(dim.y, 8.)); R = mat3(1.); if (tau <= 0.) return p;
  if (ty < 1.5) { float a = min(.03 * (cosh(min(k * tau, 6.)) - 1.) + .018 * tau, 1.62); R = rx(a); vec3 v = vec3(0., 0., -.8); p = R * (p - v) + v; p.y -= max(0., a - .5) * 1.5; }
  else if (ty < 2.5) { float t = max(tau - lag * .9, 0.); R = rz(st.z * min(.10 * tau * .5, .16)) * rx(min(tau * tau * .010, .12)); p = R * p; p.y -= .5 * 6.4 * t * t; p.x += .10 * sin(tau * 31.) * exp(-tau); }
  else if (ty < 3.5) { float t = max(tau - 1.5 - lag * .5, 0.); R = rz(st.z * min(t * .05, .10)); p = R * p; p.y -= .5 * 5.2 * t * t; }
  else { float a = min(.03 * (cosh(min(k * tau, 6.)) - 1.) + .018 * tau, 1.60) * st.z; R = rz(-a); vec3 v = vec3(st.z * dim.x * .5, 0., 0.); p = R * (p - v) + v; }
  return p;
}
vec3 turnBy(vec3 v, vec3 a, float g) { float c = cos(g); return v * c + cross(a, v) * sin(g) + a * dot(a, v) * (1. - c); }
vec3 held(float tau, float td, vec3 p, vec4 h, vec3 dim, vec4 st, float lag, out mat3 R) { vec3 q = rigid(tau, p, dim, st, lag, R); if (tau > td - .5) { float s = (tau - td + .5) * 2.; q += (h.yzw - .5) * .05 * s * sin(tau * 40.); } return q; }
/** Where a point of the building is at time T, and where it was at time P. The way a piece breaks loose is worked out once for both. */
vec3 fallen(float T, float P, vec3 p, vec3 c, vec4 h, vec3 dim, vec4 st, float core, bool nigh, out mat3 R, out vec3 was, out vec4 mid) { // mid: where the middle of the piece has got to
  float tau = T - st.x, tp = P - st.x; R = mat3(1.); was = p; mid = vec4(0.); if (max(tau, tp) <= 0.) return p; float ky = clamp(c.y / dim.y, 0., 1.), ty = st.y, k = 1.15 * sqrt(14.7 / max(dim.y, 8.)), td; vec3 kick = vec3(0.);
  if (ty < 1.5 || ty > 3.5) { float a = .22 + .50 * h.x + .55 * (1. - ky) + core * .3; td = acosh(a / .03 + 1.) / k; kick = vec3(h.y - .5, h.z * .6, h.w * .5) * 4.; if (h.w > .86) { td = .5 + h.x * 2.; kick = vec3((h.y - .5) * 3., 0., 1.5 + 2. * h.z); } }
  else if (ty < 2.5) { td = .1 + (1. - ky) * .5 + h.x * 1.1 + core * .5; kick = vec3((h.y - .5) * 5., 2. * h.z, 1. + 6. * h.w * h.w); }
  else { td = .05 + (1. - ky) * 1.1 + abs(c.x / dim.x * st.z + .5) * .7 + .8 * h.x + core * 1.6; kick = vec3((h.y - .5) * 2.6, .8 * h.z, .8 + 4.2 * h.w * h.w); }
  float lag = 1. - ky * .3; mat3 Q; if (max(tau, tp) < td) { was = T == P ? p : held(tp, td, p, h, dim, st, lag, Q); vec3 q = held(tau, td, p, h, dim, st, lag, R); if (T == P) was = q; if (nigh) mid = vec4(rigid(tau, c, dim, st, lag, Q), 1.); return q; }
  mat3 R0; vec3 c0 = rigid(td, c, dim, st, lag, R0), cm = rigid(td - .03, c, dim, st, lag, Q), v = (c0 - cm) / .03 + kick * (1. - core * .7), ax = normalize(h.wyx - .5 + vec3(.01, .02, .0)), arm = R0 * (p - c), o; float yg = .35 + .7 * h.x, w = (1.2 + 3.4 * h.y) * (1. - core * .6);
  float th = (v.y + sqrt(max(v.y * v.y + 2. * G * (c0.y - yg), 0.))) / G, vb = min(abs(v.y - G * th) * .24, 4.5), tb = 2. * vb / G;
  for (int i = 0; i < 2; i++) {
    float at = i == 0 ? tau : tp, t = at - td, ang; vec3 q; if (t < 0.) { mat3 H; q = held(at, td, p, h, dim, st, lag, H); if (i == 0) { o = q; R = H; } else was = q; continue; }
    if (c0.y < yg) { q = c0; q.y -= .5 * G * t * t * .6; ang = w * t * .3; }
    else if (t < th) { q = c0 + v * t; q.y -= .5 * G * t * t; ang = w * t; }
    else { float u = min(t - th, tb); q = c0 + v * th; q.y = yg + max(0., vb * u - .5 * G * u * u); q.xz += v.xz * .42 * u; ang = w * th + w * .8 * u; }
    float g = (i == 0 ? T : P) - st.w - h.z * .5; if (g > 0.) q.y -= .5 * G * g * g;
    if (i == 0) mid = vec4(q, 1.); q += turnBy(arm, ax, ang); if (i == 1) { was = q; break; } o = q; R = axisRot(ax, ang) * R0; if (T == P) { was = q; break; }
  }
  return o;
}`;

const vs = /* glsl */`
in vec3 position; in vec4 normal, aux; in vec2 uv; uniform sampler2D uIns; uniform int uBase; uniform vec4 uPc; uniform vec2 uDeep; // uDeep: nearest and farthest the shape reaches in depth
float away(vec3 e, vec2 hs, vec2 z) { return length(vec3(max(abs(e.xy) - hs, 0.), max(max(z.x - e.z, e.z - z.y), 0.))); }
${collapse}
out vec3 vP, vN, vL, vLN, vM; out vec2 vUv; out float vAo; flat out ivec4 vI; flat out vec4 vS; flat out float vA, vBroke;
ivec2 ia(int i, int k) { return ivec2((i & 511) * 3 + k, i >> 9); }
void main() {
  int id = gl_InstanceID + uBase; vec4 a = texelFetch(uIns, ia(id, 0), 0), b = texelFetch(uIns, ia(id, 1), 0), c = texelFetch(uIns, ia(id, 2), 0); int bi = int(b.w + .5); vec4 o = bl(bi, 0), dm = bl(bi, 1), st = texelFetch(uBst, ivec2(bi & 255, bi >> 8), 0);
  vBroke = step(0., uT - st.x);
#ifdef FLOOR
  if (vBroke < .5) { gl_Position = vec4(0., 0., -9., 1.); vCur = vPrev = vec4(0., 0., 0., 1.); return; }
#endif
  float ra = a.w * 1.5707963; vec3 m = position * b.xyz, p = turn(m, -ra) + a.xyz; int pid = int(aux.z + .5), pc = int(uPc.x); vec3 pm = vec3(((float(pid % pc) + .5) / uPc.x - .5) * uPc.w, (float(pid / pc) + .5) / uPc.y * uPc.z, 0.) * b.xyz, pp = turn(pm, -ra) + a.xyz;
  vec4 h = vec4(h11(c.x * 91.7 + float(pid) * 3.1), h11(c.x * 57.3 + float(pid) * 7.7), h11(c.x * 23.9 + float(pid) * 1.9), h11(c.x * 71.1 + float(pid) * 5.3)); float core = 0.;
#ifdef CORE
  core = 1.;
#endif
  mat3 R; vec4 mid; bool nigh = false;
#ifndef DEPTH
  nigh = vBroke > .5 && dot(o.xz - uEye.xz, o.xz - uEye.xz) < 2000.;
#endif
  vec3 q1, q0 = fallen(uT, uPT, p, pp, h, dm.xyz, st, core, nigh, R, q1, mid);
  if (nigh && mid.w > 0.) { // a piece about to come between the camera and the car folds away
    mat3 B = transpose(R); vec3 e = turn(B * (turn(uEye - o.xyz, -o.w) - mid.xyz), ra), to = turn(B * turn(uAim, -o.w), ra); vec2 hs = vec2(uPc.w / uPc.x * b.x, uPc.z / uPc.y * b.y) * .5, dz = uDeep * b.z; dz = vec2(min(dz.x, dz.y), max(dz.x, dz.y));
    float k = smoothstep(.5, 1.9, min(away(e, hs, dz), min(away(e + to, hs, dz), away(e + to * 2., hs, dz)))); vec3 z = (mid.xyz - q0) * (1. - k); q0 += z; q1 += z; }
  vec3 n = turn(normal.xyz / b.xyz, -ra);
  vP = o.xyz + turn(q0, o.w); vN = turn(R * n, o.w); vec3 w1 = o.xyz + turn(q1, o.w); vL = p; vLN = n; vM = position; vUv = uv; vAo = aux.x / 255.; vI = ivec4(int(aux.y + .5), int(dm.w + .5), int(c.y + .5), bi); vS = vec4(c.x, bl(bi, 2).w, c.z, dm.y); vA = o.w - ra; place(vP, w1);
}`;

const fs = /* glsl */`
in vec3 vP, vN, vL, vLN, vM; in vec2 vUv; in float vAo; flat in ivec4 vI; flat in vec4 vS; flat in float vA, vBroke; uniform sampler2D uBld, uSigns; uniform float uLod;
vec4 bl(int i, int k) { return texelFetch(uBld, ivec2(k, i), 0); }
vec3 turn(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.z, v.y, s * v.x + c * v.z); }
// a furnished room behind every pane
vec3 room(vec3 o, vec3 d, float sd, out float lit) {
  vec3 bx = vec3(1.78, 3.1, 4.6); float tx = (sign(d.x) * bx.x - o.x) / d.x, ty = ((d.y > 0. ? bx.y : .02) - o.y) / d.y, tz = (-bx.z - o.z) / min(d.z, -.001); float t = min(tx, min(ty, tz)); vec3 p = o + d * t; vec3 wall = mix(vec3(.62, .52, .40), vec3(.42, .52, .50), step(.5, fract(sd * 7.))); vec3 c = wall; float dep = clamp(-p.z / bx.z, 0., 1.);
  if (t == ty) c = d.y > 0. ? vec3(.72, .70, .64) : mix(vec3(.30, .18, .10), vec3(.35, .32, .28), step(.6, fract(sd * 13.)));
  else if (t == tz) { vec2 q = p.xy; float pic = step(abs(q.x - (fract(sd * 5.) - .5) * 2.), .45) * step(abs(q.y - 1.7), .35); c = mix(c, vec3(.15, .10, .09) + .5 * h13(sd * 91.), pic); c = mix(c, vec3(.13, .09, .06), step(q.y, .95) * step(abs(q.x - .3), .9)); }
  else { c = mix(c, vec3(.16, .11, .08), step(p.y, 2.0) * step(abs(p.z + 2.6), .55)); }
  lit = step(.66, fract(sd * 17.3)); float win = 1. / (1. + dep * dep * 9.); vec3 L = irr(vec3(0., .3, 1.)) * .34 * win; vec3 lp = vec3(0., 2.7, -2.2); float ld = length(p - lp); L += lit * vec3(1., .62, .30) * 1.5 / (.6 + ld * ld * .55); return c * L;
}
void main() {
  int mt = vI.x, bi = vI.w; vec3 V = normalize(uCam - vP), N = normalize(vN), G0 = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(N, V) < 0.) N = -N; float dist = length(uCam - vP);
  vec4 b2 = bl(bi, 2), b3 = bl(bi, 3), b4 = bl(bi, 4), b5 = bl(bi, 5); Surf f; f.p = vP; f.v = V; f.n = N; f.ao = vAo; f.metal = 0.; f.f0 = vec3(.04); f.rough = .8; f.alb = vec3(.5); float refl = 0.; vec3 em = vec3(0.); f.open = mix(.38, 1., smoothstep(0., 14., vL.y)) * mix(.6, 1., vAo);
  vec3 an = abs(vLN); vec2 q = an.x > .7 ? vL.zy : an.y > .7 ? vL.xz : vL.xy; float grime = fbm(vec2(q.x * .55 + vS.y * 40., q.y * .16)), streak = smoothstep(.45, .85, vn(vec2(q.x * 3.1 + vS.y * 31., q.y * .22)) * .7 + grime * .5) * (1. - an.y);
  if (mt == 0 || mt == 5 || mt == 1 || mt == 10) {
    float Lr = mt == 0 ? float(vI.y) : mt == 5 ? 3. : mt == 1 ? 1. : 5., ts = mt == 0 ? b3.w : mt == 10 ? 2.4 : 4.; vec2 t = q / ts; vec4 A = texture(uA, vec3(t, Lr)), B = texture(uB, vec3(t, Lr)); vec3 tint = mt == 0 ? b2.rgb : mt == 1 ? b3.rgb : mt == 10 ? vec3(.62, .30, .19) : mix(vec3(.62, .60, .56), b2.rgb, .25); vec3 al = A.rgb * A.rgb; al = mt == 0 && vI.y == 2 ? al * tint * 1.15 : al * tint * 1.12;
    float low = smoothstep(2.2, .0, vL.y) * (1. - an.y); vec3 dirt = vec3(.42, .34, .27); al *= mix(vec3(1.), dirt, streak * .55); al *= mix(vec3(1.), dirt * .9, low * (.35 + .5 * grime)); al *= mix(dirt * .75, vec3(1.), smoothstep(.0, .75, vAo)); al *= .90 + .22 * grime;
    f.alb = al; f.rough = B.z; float k = smoothstep(70., 20., dist); if (k > 0.) f.n = bump(N, vP, q, (B.xy * 2. - 1.) * 3., k);
  }
  else if (mt == 2) {
    float ga = vS.x; vec3 d = turn(-V, -vA), o = vM; float lit; if (vBroke < .5) { vec3 dd = d; dd.z = -abs(dd.z); vec3 c = room(vec3(o.x, o.y, -.1), dd, ga + vS.y, lit); float cu = h11(ga * 77. + 3.); vec2 w = o.xy; float fold = .5 + .5 * sin(w.x * 46. + sin(w.y * 3.) * .8); float cv = cu > .52 ? step(.24 + .5 * h11(ga * 33.), abs(w.x)) : cu > .36 ? step(1.7 + .5 * cu, w.y) : 0.; vec3 cc = mix(vec3(.72, .64, .50), b5.rgb, .55) * (.55 + .45 * fold); c = mix(c, cc * (irr(vec3(0., .2, 1.)) * .30 + lit * vec3(1., .58, .28) * .55), cv * .92); em = c * .8; }
    f.alb = vec3(.012); f.rough = .035; f.n = normalize(N + (vec3(vn(vM.xy * 1.3 + ga * 9.), vn(vM.xy * 1.3 + 7. + ga * 5.), .5) - .5) * .012); refl = .055; f.f0 = vec3(.055);
  }
  else if (mt == 3) { f.alb = b4.rgb * (.75 + .5 * vn(q * 9.)); f.rough = .42; }
  else if (mt == 4) { f.alb = vec3(.028, .027, .026) + vec3(.12, .045, .015) * smoothstep(.55, .8, vn(q * 7.)); f.rough = .5; f.f0 = vec3(.06); }
  else if (mt == 6) { float st = step(.5, fract(vM.x * 1.39 + .25)); vec3 a = b5.rgb, w = vec3(.80, .74, .62); f.alb = mix(a, vS.y > .45 ? w : a * .82, st) * (.82 + .3 * grime); f.rough = .9; float back = sat(dot(-N, uSun)) * shadowAt(vP, N, gl_FragCoord.xy); em = f.alb * uSunCol * back * .32; }
  else if (mt == 7) { int k = vI.z; vec2 u = vec2(vUv.x, 1. - vUv.y); vec2 a = k >= 100 ? vec2(.5, float(k - 100) * 341. / 2048.) + u * vec2(.5, 341. / 2048.) : vec2(float(k & 1) * .25, float(k >> 1) * .0625) + (u * .97 + .015) * vec2(.25, .0625); vec3 c = texture(uSigns, a).rgb; f.alb = pow(c, vec3(2.2)) * (.8 + .25 * grime) * (1. - .3 * streak); f.rough = .45; em = f.alb * vec3(1., .82, .6) * (k >= 100 ? .16 : .10); }
  else if (mt == 8) { f.alb = b4.rgb * mix(.7, 1.15, vn(vec2(q.x * 30., q.y * 2.))); f.rough = .6; }
  else if (mt == 9) { em = vec3(1., .08, .03) * (2. + 5. * step(.5, fract(uT * .8 + vS.y))); }
  else if (mt == 11) { f.alb = mix(vec3(.62, .62, .60), vec3(.36, .20, .12), smoothstep(.60, .82, grime + .15 * streak)); f.f0 = vec3(.35); f.rough = .42; f.metal = .35; }
  else if (mt == 12) { f.alb = mix(vec3(.035, .10, .02), vec3(.12, .20, .04), h11(floor(vM.x * 40.) + floor(vM.y * 37.))); f.rough = .7; em = f.alb * uSunCol * sat(dot(-N, uSun)) * .35; }
  else if (mt == 13) { f.alb = vec3(.012); f.rough = .9; }
  else if (mt == 14) { f.alb = vec3(.018, .019, .021); f.rough = .42; f.f0 = vec3(.05); }
  else { em = vec3(1., .66, .32) * 5.; }
  f.sh = shadowAt(vP, N, gl_FragCoord.xy); vec4 c = shade(f, refl > 0. ? 0. : mix(1., .55, step(.5, f.rough))); c.rgb += em; emit(c.rgb, c.a * (refl > 0. ? 0. : 1.), f.n, f.rough, refl);
}`;

// the skyline: plain blocks whose fronts are drawn entirely in the shader
const tvs = /* glsl */`
in vec3 position, normal; uniform int uBase; ${collapse} out vec3 vP, vN, vL, vLN; flat out int vB; flat out float vBr;
void main() { int bi = gl_InstanceID + uBase; vec4 o = bl(bi, 0), dm = bl(bi, 1), st = texelFetch(uBst, ivec2(bi & 255, bi >> 8), 0); vec3 p = vec3(position.x, position.y + .5, position.z - .5) * dm.xyz * vec3(1., 1., 1.);
  p.z = (position.z - .5) * dm.z; mat3 R, Q; float lag = .3; vec3 a = rigid(uT - st.x, p, dm.xyz, st, lag, R), b = rigid(uPT - st.x, p, dm.xyz, st, lag, Q); vP = o.xyz + turn(a, o.w); vN = turn(R * normal, o.w); vL = p; vLN = normal; vB = bi; vBr = uT - st.x; place(vP, o.xyz + turn(b, o.w)); }`;
const tfs = /* glsl */`
in vec3 vP, vN, vL, vLN; flat in int vB; flat in float vBr; uniform sampler2D uBld; vec4 bl(int i, int k) { return texelFetch(uBld, ivec2(k, i), 0); }
void main() {
  vec4 dm = bl(vB, 1), b2 = bl(vB, 2), b3 = bl(vB, 3), b4 = bl(vB, 4), b5 = bl(vB, 5); vec3 V = normalize(uCam - vP), N = normalize(vN), an = abs(vLN); Surf f; f.p = vP; f.v = V; f.n = N; f.metal = 0.; f.f0 = vec3(.04); f.rough = .8; f.ao = 1.; f.open = mix(.4, 1., smoothstep(0., 18., vL.y)); vec2 q = an.x > .5 ? vL.zy : an.y > .5 ? vL.xz : vL.xy; float sd = b2.w;
  float Lr = dm.w; vec4 A = texture(uA, vec3(q / b3.w, Lr)); vec3 al = A.rgb * A.rgb * b2.rgb * 1.05; float g = fbm(vec2(q.x * .35 + sd * 50., q.y * .12)); al *= mix(vec3(1.), vec3(.5, .42, .34), smoothstep(.4, .8, g) * .55); vec3 em = vec3(0.); float refl = 0.;
  if (an.y < .5) {
    bool gl = Lr > 2.5; vec2 cell = gl ? vec2(1.5, 3.4) : vec2(2.7 + sd * .8, 3.3); vec2 c = (q + vec2(sd * 9., 0.)) / cell, i = floor(c), u = fract(c); float px = max(fwidth(c.x), fwidth(c.y)); vec2 w = gl ? vec2(.045, .22) : vec2(.24 + .06 * sd, .27); float win = smoothstep(w.x - px, w.x + px, u.x) * smoothstep(w.x - px, w.x + px, 1. - u.x) * smoothstep(w.y - px, w.y + px, u.y) * smoothstep(.12 - px, .12 + px, 1. - u.y); win *= step(vL.y, dm.y - 1.4) * step(1.2, vL.y); win = mix(win, .42, smoothstep(.35, .9, px));
    float band = smoothstep(.06 + px, .06, abs(u.y - .02)); al = mix(al, b3.rgb * .8, band * .6 * float(!gl)); float sill = smoothstep(.05 + px, .05, abs(u.y - w.y + .03)) * step(w.x - .04, u.x) * step(u.x, 1.04 - w.x); al = mix(al, b3.rgb * .85, sill * .7); al *= 1. - .45 * smoothstep(.20, .0, 1. - u.y - .0) * step(w.x, u.x) * step(u.x, 1. - w.x) * float(!gl);
    float r = h21(i + sd * 91.); vec3 inw = mix(vec3(.030, .036, .040), vec3(.10, .085, .065), r * r); if (r > .86) em += vec3(1., .60, .28) * .55 * win; if (h21(i + 7. + sd) > .7) inw = mix(inw, b5.rgb * .22, .7); al = mix(al, inw, win); f.rough = mix(.82, .06, win); f.f0 = mix(vec3(.04), vec3(.06), win); refl = win > .35 ? .055 * win : 0.;
  } else { al = vec3(.30, .27, .24) * (.7 + .5 * g); }
  f.alb = al; f.sh = shadowAt(vP, N, gl_FragCoord.xy); vec4 c = shade(f, refl > 0. ? 0. : .6);
#ifdef PROXY
  oCol = vec4(c.rgb + em, 1.);
#else
  emit(c.rgb + em, c.a, N, f.rough, refl);
#endif
}`;

const tex = (d, w, h) => { const t = new DataTexture(d, w, h, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t; };

export function buildCity(U, kit, tier) {
  const { blds, far, ins } = layout(), all = [...blds, ...far], NB = 1024, bd = new Float32Array(8 * NB * 4), sd = new Float32Array(256 * 8 * 4);
  all.forEach((b, i) => { bd.set([...b.O, b.ang, b.w, b.h, b.dep, b.layer, ...b.wall, b.seed, ...b.trim, b.tile, ...b.frame, 0, ...b.cloth, 0], i * 32); sd.set([NEVER, 2, 1, NEVER], i * 4); });
  const uBst = { value: tex(sd, 256, 8) }, uni = { uBld: { value: tex(bd, 8, NB) }, uBst, uSigns: { value: signAtlas(tier.tex > 600 && !tier.lean) } };
  const fine = tier.lod === 'hi'; let total = 0; for (const L of Object.values(ins)) total += L.length; const rows = Math.ceil(total / 512), id = new Float32Array(1536 * rows * 4), draws = []; let base = 0; uni.uIns = { value: null };
  const cityMesh = (geo, key, lo, start) => {
    const g = new InstancedBufferGeometry(); g.index = geo.index; for (const k of ['position', 'normal', 'uv', 'aux']) g.setAttribute(k, geo.getAttribute(k)); g.instanceCount = 0; const [pc, pr, ph] = DIM[key] || [2, 3, H], bb = geo.boundingBox, w = DIM[key]?.[0] === 1 || key === 'bill' ? bb.max.x - bb.min.x : W, defines = {}; if (key === 'fl') defines.FLOOR = 1; if (['fl', 'rf', 's0', 's1', 'tank', 'acs', 'stair', 'mast', 'bill'].includes(key)) defines.CORE = 1;
    const u = { ...uni, uBase: { value: start }, uPc: { value: { x: pc, y: pr, z: ph, w, isVector4: true, toArray(a, o = 0) { a[o] = pc; a[o + 1] = pr; a[o + 2] = ph; a[o + 3] = w; return a; } } }, uDeep: { value: new Vector2(bb.min.z, bb.max.z) }, uLod: { value: lo } }, m = world(U, { vs, fs, uniforms: u, defines, side: DoubleSide }), mesh = new Mesh(g, m.color), sh = new Mesh(g.clone(), m.depth); sh.geometry.index = geo.index; for (const k of ['position', 'normal', 'uv', 'aux']) sh.geometry.setAttribute(k, geo.getAttribute(k)); sh.material = world(U, { vs, fs, uniforms: { ...u, uBase: { value: start } }, defines, side: DoubleSide }).depth;
    for (const x of [mesh, sh]) { x.frustumCulled = false; x.matrixAutoUpdate = false; } return { mesh, sh, ub: u.uBase, us: sh.material.uniforms.uBase };
  };
  for (const [key, L] of Object.entries(ins)) {
    L.forEach((q, k) => { const o = (base + k) * 12, r = Math.floor((base + k) / 512), c = (base + k) % 512; id.set([q.x, q.y, q.z, q.rot, q.sx, q.sy, q.sz, q.b, q.seed, q.sign, q.row, 0], (r * 1536 + c * 3) * 4); });
    const S = Float32Array.from(L, (q) => q.s); if (!kit[key]) { console.warn('kit is missing', key); continue; } draws.push({ key, S, of: Uint16Array.from(L, (q) => q.b), base, hi: cityMesh(kit[key], key, 0, base), mid: fine ? cityMesh(thin(kit[key], 0.13), key, 0, base) : null, lo: cityMesh(kit[key + '_l'], key, 1, base), cast: fine ? cityMesh(thin(kit[key], 0.2, true), key, 0, base) : null }); base += L.length;
  }
  uni.uIns.value = tex(id, 1536, rows); for (const d of draws) for (const x of [d.hi, d.mid, d.lo, d.cast]) if (x) { x.mesh.material.uniforms.uIns = uni.uIns; x.sh.material.uniforms.uIns = uni.uIns; }
  // skyline blocks, also used as stand-ins inside the car's reflections
  const box = new BoxGeometry(1, 1, 1), bs = Float32Array.from(blds, (b) => b.s), fsx = Float32Array.from(far, (b) => b.s), blocks = (start, defines) => { const g = new InstancedBufferGeometry(); g.index = box.index; g.setAttribute('position', box.getAttribute('position')); g.setAttribute('normal', box.getAttribute('normal')); const ub = { value: start }, m = world(U, { vs: tvs, fs: tfs, uniforms: { ...uni, uBase: ub }, defines }), mesh = new Mesh(g, m.color), sh = new Mesh(g, m.depth); for (const x of [mesh, sh]) { x.frustumCulled = false; x.matrixAutoUpdate = false; } return { mesh, sh, ub }; };
  const sky = blocks(blds.length), proxy = blocks(0, { PROXY: 1 }), proxyFar = blocks(blds.length, { PROXY: 1 });
  const find = (S, v) => { let a = 0, b = S.length; while (a < b) { const m = (a + b) >> 1; if (S[m] < v) a = m + 1; else b = m; } return a; };
  // the ball around each house: standing it is tight, once it goes it covers everywhere its pieces may get to
  const seen = new Uint8Array(all.length), ball = all.map((b) => { const c = Math.cos(b.ang), n = Math.sin(b.ang), k = -b.dep / 2; return { x: b.O[0] - n * k, y: b.O[1] + (b.h + 10) / 2, z: b.O[2] + c * k, r: Math.hypot(b.w / 2 + 1.5, (b.h + 10) / 2, b.dep / 2 + 2), R: Math.hypot(b.w / 2, b.h, b.dep / 2) + 22 }; });
  const watch = (i0, i1) => { const T = U.uT.value + 0.1; for (let i = i0; i < i1; i++) { const q = ball[i]; seen[i] = sight.ball(q.x, q.y, q.z, sd[i * 4] < T ? q.R : q.r) ? 1 : 0; } };
  const range = (x, S, b0, s0, s1, sh, of) => { let a = find(S, s0), b = find(S, s1); const m = sh ? x.sh : x.mesh; if (of) { while (a < b && !seen[of[a]]) a++; while (b > a && !seen[of[b - 1]]) b--; } m.visible = b > a; if (b > a) { m.geometry.instanceCount = b - a; (sh ? x.us : x.ub).value = b0 + a; } };
  const see = (x, d, s0, s1) => range(x, d.S, d.base, s0, s1, false, d.of);
  const NEAR = fine ? 118 : 46, CLOSE = 46, dirty = { v: false };
  const last = () => { const T = U.uT.value + 0.1; for (let i = blds.length - 1; i >= 0; i--) if (sd[i * 4] < T) return blds[i].s + 30; return -1e9; };
  /** Pick what to draw for this camera position. look: 1 facing along the route, -1 facing back. */
  function view(s, look) {
    const f = tier.far, a = look > 0.45 ? s - 30 : s - NEAR, b = look < -0.45 ? s + 30 : s + NEAR, A = look > 0.45 ? s - 34 : s - f, B = look < -0.45 ? s + 34 : s + f, end = last(); watch(find(bs, Math.min(A, s - f) - 1), find(bs, Math.max(B, s + f) + 1));
    for (const d of draws) { const inner = d.key === 'fl', small = inner ? 0.62 : 1, cut = (v) => inner ? Math.min(v, end) : v, m0 = look > 0.45 ? a : s - NEAR * small, m1 = look < -0.45 ? b : s + NEAR * small; if (!d.mid) see(d.hi, d, m0, cut(m1)); else if (look > 0.45) { see(d.hi, d, m0, cut(Math.min(m1, s + CLOSE))); see(d.mid, d, Math.min(m1, s + CLOSE), cut(m1)); } else if (look < -0.45) { see(d.hi, d, Math.max(m0, s - CLOSE), cut(m1)); see(d.mid, d, m0, cut(Math.max(m0, s - CLOSE))); } else { see(d.hi, d, m0, cut(m1)); d.mid.mesh.visible = false; } if (look > 0.45) see(d.lo, d, m1, cut(inner ? s + 330 : B)); else if (look < -0.45) see(d.lo, d, inner ? s - 330 : A, cut(m0)); else see(d.lo, d, m1, cut(s + 260)); }
    const x = find(fsx, look > 0.45 ? s - 70 : s - f), y = find(fsx, look < -0.45 ? s + 70 : s + f * 1.25); sky.mesh.visible = y > x; sky.mesh.geometry.instanceCount = y - x; sky.ub.value = blds.length + x; sky.sh.visible = false;
    const p0 = find(bs, s - 80), p1 = find(bs, s + 190); proxy.mesh.geometry.instanceCount = p1 - p0; proxy.mesh.visible = p1 > p0; proxy.ub.value = p0; const q0 = find(fsx, s - 90), q1 = find(fsx, s + 240); proxyFar.mesh.geometry.instanceCount = q1 - q0; proxyFar.mesh.visible = q1 > q0; proxyFar.ub.value = blds.length + q0;
    if (dirty.v) { uBst.value.needsUpdate = true; dirty.v = false; }
  }
  function cast(i, s) { const r = [26, 100, 330][i], k = i ? 'lo' : fine ? 'cast' : 'hi'; for (const d of draws) { d.hi.sh.visible = d.lo.sh.visible = false; if (d.cast) d.cast.sh.visible = false; const inner = d.key === 'fl'; if (inner && i > 1) continue; range(d[k], d.S, d.base, s - r * 0.8, Math.min(s + r * (i === 2 ? 1.5 : 1.7), inner ? last() : 1e9), true); } }
  return { blds, far, all, draws, sky, proxy, proxyFar, view, cast, state: sd, set(i, t0, type, dir, tg = NEVER) { sd.set([t0, type, dir, tg], i * 4); dirty.v = true; }, get: (i) => sd.subarray(i * 4, i * 4 + 4), touch() { dirty.v = true; }, uni };
}
