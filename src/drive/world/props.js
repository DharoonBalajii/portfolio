// Draws everything that stands on the ground. One draw call per kind of object and level of detail.
import { DataTexture, RGBAFormat, FloatType, NearestFilter, InstancedBufferGeometry, BufferGeometry, BufferAttribute, Mesh, DoubleSide, Sphere } from 'three';
import { thin } from '../gl/lod.js';
import { world } from '../gl/material.js';
import { sight } from '../gl/sight.js';
import { at, heading, height, edge, island, COAST } from '../track.js';
import { trench } from './land.js';
import { NEVER } from './env.js';
import { boardAtlas, leafAtlas } from './boards.js';

// kind: 0 painted, 1 vehicle, 2 container, 3 masonry, 4 crane steel. hi/far: how far each version is drawn. cn: canopy centre for soft leaf light. w: half width without mirrors, for lying on its side
const T = {
  tree: { hi: 64, far: 460, cn: [0.2, 4.7, 0], sway: 1 }, treeb: { hi: 64, far: 460, cn: [0.2, 4.2, 0], sway: 1 }, palm: { hi: 80, far: 520, cn: [0.9, 7.6, 0], sway: 1.3 }, palmyra: { hi: 80, far: 700, cn: [0, 9, 0], sway: 0.7 }, hedge: { hi: 46, far: 160, cn: [0, 0.4, 0], sway: 0.15 },
  lampa: { hi: 60, far: 330 }, lampb: { hi: 70, far: 480 }, signal: { hi: 80, far: 330 }, pole: { hi: 70, far: 360 }, gantry: { hi: 150, far: 620 }, bench: { hi: 40, far: 130 }, bin: { hi: 40, far: 130 }, boll: { hi: 40, far: 130 }, post: { hi: 40, far: 130 }, cone: { hi: 60, far: 160 }, jersey: { hi: 60, far: 220 }, kiosk: { hi: 60, far: 220 }, stop: { hi: 60, far: 240 }, cart: { hi: 56, far: 190 }, scoot: { hi: 46, far: 170, kind: 1 },
  hatch: { hi: 62, far: 420, kind: 1, w: 0.85 }, sedan: { hi: 62, far: 420, kind: 1, w: 0.9 }, van: { hi: 62, far: 420, kind: 1, w: 0.8 }, auto: { hi: 62, far: 420, kind: 1, w: 0.7, hire: 1 }, bus: { hi: 90, far: 520, kind: 1, w: 1.3, hire: 1 }, truck: { hi: 80, far: 480, kind: 1, w: 1.2, hire: 1 }, skyw: { hi: 160, far: 620, hinge: 1 }, skyp: { hi: 90, far: 520 },
  box40: { hi: 42, far: 1500, kind: 2, back: 130, from: 2560 }, box20: { hi: 42, far: 1500, kind: 2, back: 130, from: 2560 }, rtg: { hi: 120, far: 1500, kind: 4, back: 90 }, crane: { hi: 240, far: 3000, kind: 4, back: 200 }, ware: { hi: 120, far: 1400, kind: 4, back: 90 }, silo: { hi: 130, far: 2000, back: 120 }, ship: { hi: 260, far: 3000, kind: 4, back: 260 }, tug: { hi: 150, far: 1200, kind: 4, back: 200 }, vallam: { hi: 60, far: 400, kind: 4 },
  mound: { hi: 90, far: 900, back: 90 }, turb: { hi: 200, far: 3600, back: 500 }, rotor: { hi: 260, far: 3600, back: 500, rotor: 1 }, light: { hi: 420, far: 5000, kind: 3, back: 200 }, mastt: { hi: 260, far: 1400, back: 120 }, deck: { hi: 90, far: 900, kind: 4, bend: 1 }, rock: { hi: 90, far: 900, kind: 5 }, pylon: { hi: 200, far: 1800, kind: 4 },
};

const vs = /* glsl */`
in vec3 position; in vec4 normal, aux; in vec2 uv; uniform sampler2D uPin, uHit; uniform int uBase; uniform vec4 uBox; uniform vec3 uCan; // uBox: half sizes, centre height
out vec3 vP, vN, vM; out vec2 vUv; out float vAo; flat out ivec3 vI; flat out vec4 vA, vB, vC; flat out vec3 vZ;
ivec2 ia(int i, int k) { return ivec2((i & 255) * 5 + k, i >> 8); }
float sB; vec4 sC; vec3 pose(float T, vec3 m, vec4 a, vec3 sc, float sd, vec4 h, float tb, out mat3 R) {
#ifdef HINGE
  { float x = T - h.x; if (x > 0.) { float g = min(.62 * x * x, .425 + .05 * exp(-3. * max(x - .83, 0.)) * abs(sin(9. * max(x - .83, 0.)))), c = cos(g), s = sin(g); m.y -= 6.; m.xy = vec2(c * m.x - s * m.y, s * m.x + c * m.y); m.y += 6.; } }
#endif
#ifdef ROTOR
  { float g = T * .85 + sd * 40.; m.xy = rot(m.xy, g); }
#endif
#ifdef SWAY
  { float k = m.y * m.y * .0011 * SWAY; m.xz += k * vec2(sin(T * 1.7 + sd * 31.) + .4 * sin(T * 4.1 + m.y + sd * 9.), cos(T * 1.3 + sd * 17.) * .7); }
#endif
#ifdef BEND
  float bh; vec3 b = a.xyz, o = road(vec3(sB + m.z, m.x * -1., m.y + .06), bh) - b;
#else
  vec3 o = turn(m * sc, a.w), b = a.xyz;
#endif
  R = mat3(1.); sC = vec4(0.); float hh = uBox.y; float e = T - h.x;
#ifndef HINGE
  if (e > 0. && h.z < 0.) { // topples about its foot
    vec2 dr = normalize(h.yw); vec3 ax = normalize(vec3(dr.y, 0., -dr.x)); float k = -h.z, g = min(.035 * (cosh(min(k * e, 6.)) - 1.) + .02 * e, 1.52); R = axisRot(ax, g); o = R * o; }
  else if (e > 0.) { // knocked away: flies, bounces once, slides to rest on a side it can lie on
    vec3 v = h.yzw; vec3 cm = vec3(0., uBox.w * sc.y, 0.), fx = turn(vec3(1., 0., 0.), a.w), fz = turn(vec3(0., 0., 1.), a.w), dr = normalize(v + 1e-3); float side = abs(dot(fx, dr)) > abs(dot(fz, dr)) ? 1. : 0.; vec3 ax = side > .5 ? fz * -sign(dot(fx, dr)) : fx * sign(dot(fz, dr));
    float th = 2. * v.y / G + .02, vb = v.y * .32, t2 = 2. * vb / G, t3 = .5 + length(v.xz) * .035, te = th + t2 + t3, n = floor(length(v) * .11 + sd * 1.2) * PI, u = min(e, te); float x = u < th + t2 ? u : th + t2 + t3 * (1. - pow(1. - (u - th - t2) / t3, 2.)) * .5; vec3 c = b + cm; c.xz += v.xz * (min(u, th) + max(min(u, th + t2) - th, 0.) * .62 + max(x - th - t2, 0.) * .62);
    if (u < th) c.y += v.y * u - .5 * G * u * u; else if (u < th + t2) { float w = u - th; c.y += vb * w - .5 * G * w * w; } float q = u / te, g = n * (1. - pow(1. - q, 1.7)) + sin(min(u, te) * 7.) * .06 * exp(-u * 1.5); float yw = (sd - .5) * 2.2 * (1. - exp(-u * 1.4)); R = axisRot(vec3(0., 1., 0.), yw) * axisRot(ax, g); c.y += (abs(sin(g)) * (side > .5 ? uBox.x : uBox.z) + abs(cos(g)) * hh - hh) * sc.y; o = R * (o - cm); b = c; sC.w = 1.; }
#endif
  float w = T - tb; if (w > -1.3) { // the ground goes
    float p = smoothstep(-1.3, 0., w), hold = .1 + .55 * h11(sd * 71.), f = max(w - hold, 0.); vec3 ax = normalize(vec3(h11(sd * 17.) - .5, 0., h11(sd * 37.) - .5) + 1e-3); float g = p * .03 * sin(w * 13. + sd * 9.) + f * (.18 + .7 * sd) + f * f * .32; mat3 Q = axisRot(ax, min(g, 2.6)); o = Q * o; R = Q * R; b.y -= min(.5 * G * 1.12 * f * f, 14. + 5. * sd); b.xz += (vec2(h11(sd * 5.), h11(sd * 6.)) - .5) * min(f, 1.8) * 2.2; }
  sC.xyz = b; return b + o;
}
void main() {
  int id = gl_InstanceID + uBase; vec4 a = texelFetch(uPin, ia(id, 0), 0), b = texelFetch(uPin, ia(id, 1), 0), c = texelFetch(uPin, ia(id, 2), 0), d = texelFetch(uPin, ia(id, 3), 0), e = texelFetch(uPin, ia(id, 4), 0), h = texelFetch(uHit, ivec2(id & 255, id >> 8), 0); float tb = e.w > 900. ? 1e8 : breakAt(vec2(d.w, e.w)); mat3 R, Q; float sd = abs(b.w); sB = d.w;
  vec3 p = pose(uT, position, a, b.xyz, sd, h, tb, R); vec4 mid = sC; vec3 q = uT == uPT ? p : pose(uPT, position, a, b.xyz, sd, h, tb, Q);
#ifndef DEPTH
  if (mid.w > 0.) { mat3 B = transpose(R); vec3 v = turn(B * (uEye - mid.xyz), -a.w), to = turn(B * uAim, -a.w), hs = uBox.xyz * abs(b.xyz); float k = smoothstep(.3, 1.4, min(length(max(abs(v) - hs, 0.)), length(max(abs(v + to) - hs, 0.)))); vec3 z = (mid.xyz - p) * (1. - k); p += z; q += z; } // nothing sweeps through the lens
#endif
  vec3 n = normal.xyz; int mt = int(aux.y + .5);
#ifdef SWAY
  if (mt == 12) n = normalize(mix(n * sign(dot(n, position - uCan) + 1e-4), normalize(position - uCan + vec3(0., .35, 0.)), .72));
#endif
  vP = p; vN = R * turn(n / b.xyz, a.w); vM = position * abs(b.xyz); vUv = uv; vAo = aux.x / 255.; vI = ivec3(mt, int(c.w + .5), h.x < uT ? 1 : 0); vA = vec4(c.rgb, b.w); vB = vec4(d.rgb, sd); vC = vec4(e.rgb, sign(b.x)); vZ = R * turn(vec3(0., 0., 1.), a.w); place(p, q);
}`;

const clip = /* glsl */`in vec2 vUv; flat in ivec3 vI; uniform sampler2D uLeaf; void main() { if (vI.x == 12 && texture(uLeaf, vUv).a < .45) discard; }`;
const fs = /* glsl */`
in vec3 vP, vN, vM; in vec2 vUv; in float vAo; flat in ivec3 vI; flat in vec4 vA, vB, vC; uniform sampler2D uLeaf, uSigns, uBoards; uniform vec4 uBox;
flat in vec3 vZ; vec3 turnZ(float k) { return vZ * k; }
vec3 prism(vec3 n, vec2 q, float dist) { vec2 e = fract(q * 58.) - .5; vec3 X = normalize(cross(vec3(0., 1., 0.), n) + 1e-4); return normalize(n + (X * e.x + cross(n, X) * e.y) * 1.1 * smoothstep(16., 4., dist)); } // moulded lamp glass
vec3 letter(int k, vec2 u, out float mask) {
  mask = 0.; u.y = 1. - u.y; if (k < 32) return texture(uSigns, vec2(float(k & 1) * .25, float(k >> 1) * .0625) + (u * .97 + .015) * vec2(.25, .0625)).rgb; if (k < 200) return texture(uSigns, vec2(.5, float(k - 100) * 341. / 2048.) + u * vec2(.5, 341. / 2048.)).rgb;
  if (k < 240) { int j = k - 200; if (j < 16) { mask = 1.; u.x = .5 + (u.x - .5) * .52; } return texture(uBoards, vec2(float(j >> 4) * .5, float(j & 15) * .03125) + (u * .98 + .01) * vec2(.5, .03125)).rgb; } int j = k - 240; return texture(uBoards, vec2(float(j & 1) * .5, .5 + float(j >> 1) * .0625) + (u * .985 + .0075) * vec2(.5, .0625)).rgb;
}
void main() {
  int mt = vI.x; vec3 V = normalize(uCam - vP), N = normalize(vN); float dist = length(uCam - vP), sd = vB.w; vec4 lf = vec4(0.); if (mt == 12) { lf = texture(uLeaf, vUv); float w = max(fwidth(lf.a), .02), al = sat((lf.a - .45) / w + .5); if (al < .2 + .6 * ign(gl_FragCoord.xy + 3.7 * mod(uTick, 8.))) discard; } if (dot(N, V) < 0. && mt != 12) N = -N;
  Surf f; f.p = vP; f.v = V; f.n = N; f.ao = vAo; f.metal = 0.; f.f0 = vec3(.04); f.rough = .7; f.alb = vec3(.5); f.open = mix(.6, 1., vAo); float refl = 0., spec = .7; vec3 em = vec3(0.); vec3 an = abs(normalize(cross(dFdx(vM), dFdy(vM)))); vec2 q = an.x > .6 ? vM.zy : an.y > .6 ? vM.xz : vM.xy; float gr = fbm(q * .7 + sd * 40.), stk = smoothstep(.42, .8, vn(vec2(q.x * 3.3 + sd * 31., q.y * .28)) * .7 + gr * .45) * (1. - an.y);
  if (mt == 0) {
    f.alb = vA.rgb;
#if KIND == 1
    float low = smoothstep(.75, .15, vM.y); f.alb = mix(f.alb * (.93 + .14 * gr), vec3(.34, .27, .20), low * .38 + .06 * gr); f.rough = mix(.24 + .08 * gr, .6, low); f.f0 = vec3(.042); spec = mix(.9, .25, low);
#elif KIND == 2
    { vec3 paint = f.alb * (.82 + .36 * vn(vec2(sd * 30., floor(vM.y * 2.)))); if (abs(vM.x) > 1.12 && abs(vM.x) < 1.215) { // lettering follows the ribs
        vec2 u = vec2(.5 + vM.z * sign(-vM.x) / 4.3, (vM.y - .92) / 1.05); if (u.x > 0. && u.x < 1. && u.y > 0. && u.y < 1.) { float mk; vec3 c = letter(vI.y, vec2(.5 + (u.x - .5) * 1.0, u.y), mk); paint = mix(paint, vec3(.74, .72, .66), smoothstep(.35, .65, c.r) * (.35 + .65 * smoothstep(.12, .28, gr))); } }
      vec3 rust = vec3(.17, .066, .028) * (.6 + .9 * gr); f.alb = mix(paint, rust, smoothstep(.62, .86, gr * .72 + (1. - vAo) * .36 + stk * .20)); f.alb = mix(f.alb, f.alb * vec3(.66, .58, .5), stk * .45); f.rough = .6;
  #ifdef LO
      if (abs(vM.x) > 1.12) { float w = cos(vM.z * 20.944); f.n = normalize(N + dFdx(vP) * 0. + turnZ(w * .62) * smoothstep(120., 30., dist)); }
  #endif
    }
#elif KIND == 3
    vec4 A = texture(uA, vec3(q / 4., 1.)), B = texture(uB, vec3(q / 4., 1.)); float band = step(.5, fract((vM.y - 2.6) / 13.9)); f.alb = mix(vA.rgb, vB.rgb, band * step(2.5, vM.y)) * (A.rgb * A.rgb * 1.2) * mix(vec3(1.), vec3(.60, .50, .42), stk * .6); f.rough = .75; f.n = bump(N, vP, q, (B.xy * 2. - 1.) * 2., smoothstep(90., 20., dist));
#elif KIND == 4
  #ifdef BOAT
    float worn = smoothstep(.55, .95, vn(vec2(q.x * 2.2 + sd * 17., q.y * 19.)) * .6 + vn(q * 7.) * .5); f.alb *= .84 + .28 * gr; f.alb = mix(f.alb, vec3(.33, .27, .20), worn * .32) * mix(1., .6, smoothstep(.2, -.2, vM.y)); f.rough = .42; // bleached paint, dark below the water line
  #else // rust starts in the corners and runs down
    float fine = vn(q * 9. + sd * 5.), run = (vn(vec2(q.x * 6. + sd * 31., q.y * .5)) * .6 + vn(vec2(q.x * 1.7 + sd * 7., q.y * .16)) * .4) * (1. - an.y * .6), ru = smoothstep(.60, .88, (1. - vAo) * .60 + run * .55 + (gr - .5) * .5) * (.45 + .55 * fine); f.alb *= .88 + .2 * gr; f.alb = mix(f.alb, mix(vec3(.13, .062, .036), vec3(.23, .125, .070), fine), ru * .8) * (1. - .24 * smoothstep(.5, .85, run)); f.rough = mix(.42, .75, ru);
  #endif
#elif KIND == 5
    vec4 A = texture(uA, vec3(q / 1.6, 7.)); f.alb = A.rgb * A.rgb * 1.1; f.rough = .9;
#else
    f.alb *= .85 + .3 * gr; f.rough = .5;
#endif
  }
  else if (mt == 1) { f.alb = vec3(.70, .67, .60) * mix(vec3(1.), vec3(.66, .54, .42), stk * .5 + .2 * gr); f.rough = .5; spec = .5;
#if KIND == 1
    f.alb = vec3(.74, .73, .70); f.rough = .2; spec = 1.;
#endif
  }
  else if (mt == 2) { f.alb = vec3(.012, .015, .016); f.rough = .04; f.f0 = vec3(.06); refl = .06; spec = 0.; }
  else if (mt == 3) { f.alb = vB.rgb * (.8 + .4 * gr); f.rough = .45; }
  else if (mt == 4) { f.alb = vec3(.030, .029, .028) + vec3(.10, .04, .015) * smoothstep(.6, .85, gr + (1. - vAo) * .2); f.rough = .48; f.f0 = vec3(.06); }
  else if (mt == 5) { float Lc = float(KIND == 5 ? 7 : 3); vec4 A = texture(uA, vec3(q / 3., Lc)), B = texture(uB, vec3(q / 3., Lc)); f.alb = A.rgb * A.rgb * mix(1., .6, stk); f.rough = B.z; f.n = bump(N, vP, q, (B.xy * 2. - 1.) * 2., smoothstep(50., 12., dist)); }
  else if (mt == 6) { f.alb = vC.rgb * (.8 + .4 * gr); f.rough = .7; }
  else if (mt == 7) { float mk; int k = vI.y;
#ifdef GANTRY
    if (vM.x > 0.) k = int(vC.r + .5);
#endif
    vec2 su = vUv;
#ifdef HINGE
    su.x = .5 + vC.w * vUv.x * 1.098; if (abs(su.x - .5) > .5) su = vec2(.004, .5);
#endif
    vec3 c = letter(k, su, mk); if (mk > .5) { f.alb = mix(vA.rgb * (.85 + .3 * gr), vec3(.74, .72, .66), smoothstep(.35, .65, c.r) * smoothstep(.12, .3, gr + .1)); f.rough = .55; } else { f.alb = pow(c, vec3(2.2)) * (.82 + .2 * gr); f.rough = .4; em = f.alb * .22; } }
  else if (mt == 8) { vec4 A = texture(uA, vec3(q.yx / vec2(1.4, 1.1), 9.)), B = texture(uB, vec3(q.yx / vec2(1.4, 1.1), 9.)); f.alb = A.rgb * A.rgb * .85; f.rough = .85; f.n = bump(N, vP, q, (B.yx * 2. - 1.) * 3., smoothstep(40., 10., dist)); }
#if KIND == 1
  else if (mt == 9 || mt == 19) { float on = vA.w < 0. ? step(.5, fract(uT * 1.35 + sd)) : 0.; f.alb = vec3(.52, .17, .012); em = vec3(1., .32, .03) * (.06 + 11. * on); f.rough = .14; spec = 1.; f.n = prism(N, q, dist); } // indicators
  else if (mt == 18) { f.alb = vec3(.30, .010, .008); em = vec3(.9, .030, .014) * (vA.w < 0. ? .9 : .10); f.rough = .12; spec = 1.; f.n = prism(N, q, dist); }
  else if (mt == 17) { // two bright bowls behind fluted glass, or one in a round lamp
    float one = step(1.5, vUv.x); vec2 u = vec2(vUv.x - 2. * one, vUv.y); float k = u.x < .5 ? -.24 : .24; vec2 c = one > .5 ? u * 2. - 1. : vec2((u.x - .5 - k) / .24, u.y * 2. - 1.); float r = length(c), in_ = smoothstep(1.08, .92, r), bulb = smoothstep(.24, .16, r); vec3 X = normalize(cross(vec3(0., 1., 0.), N) + 1e-4), Y = cross(N, X);
    f.n = normalize(N + (X * (c.x * .95 + sin(u.x * 82.) * .16 * smoothstep(26., 6., dist)) + Y * c.y * .95) * in_ * (1. - bulb)); f.alb = mix(vec3(.10), vec3(.72, .72, .68), bulb); f.f0 = mix(vec3(.10), vec3(.74, .75, .76), in_ * (1. - bulb)); f.metal = .8 * in_ * (1. - bulb); f.rough = .13; f.ao *= mix(.5, 1., in_); spec = 1.; }
  else if (mt == 16) { // number plate of a made-up series
    vec2 w = vec2(vUv.x - .04, vUv.y - .14) / vec2(.92, .72), dx = dFdx(vUv) * vec2(.4628, -.0434), dy = dFdy(vUv) * vec2(.4628, -.0434); float x = w.x * 11., ink = 0.; int i = int(floor(x));
    if (x > 0. && x < 11. && w.y > 0. && w.y < 1. && i != 2 && i != 5) { int g = i == 0 ? 23 : i == 1 ? 25 : i == 6 ? 10 + int(h11(sd * 57.) * 21.9) : int(h11(sd * 91. + float(i) * 7.3) * 9.99); ink = smoothstep(.25, .65, textureGrad(uBoards, vec2((float(g & 1) + .5 + (fract(x) - .5) * .72) * .05371, (float(g >> 1) + 1. - w.y) * .03125), dx, dy).r); }
    vec2 rim = min(vUv, 1. - vUv) * vec2(4.5, 1.); ink = max(ink, smoothstep(.030, .018, abs(min(rim.x, rim.y) - .055)));
  #ifdef HIRE
    f.alb = vec3(.70, .43, .025);
  #else
    f.alb = vec3(.72, .72, .69);
  #endif
    f.alb = mix(f.alb * (.8 + .3 * gr), vec3(.02), ink); f.rough = .34; spec = .8; }
  else if (mt == 20) { vec3 c = sd < .36 ? vec3(.06, .13, .20) : sd < .68 ? vec3(.25, .20, .12) : vec3(.06, .14, .085); vec2 a = q * vec2(8., 2.4) + sd * 9., b = q * vec2(2.6, 7.) + sd * 5.; f.n = bump(N, vP, q, vec2(vn(a + vec2(.2, 0.)) - vn(a), vn(b + vec2(0., .2)) - vn(b)) * 3.2, 1.); f.alb = c * (.7 + .6 * gr) * mix(1., .7, stk); f.rough = .72; spec = .5; } // tarpaulin
  else if (mt == 11) { f.alb = vec3(.44, .44, .43) * (.75 + .4 * gr); f.f0 = vec3(.46); f.metal = .75; f.rough = .26 + .2 * gr; spec = 1.; }
  else if (mt == 14) { f.alb = mix(vec3(.021), vec3(.095, .080, .064), smoothstep(.40, .85, gr) * .22); f.rough = .8; }
#endif
  else if (mt == 21) { vec2 g = abs(fract(vec2(q.x + q.y, q.y - q.x) * 17.) - .5); float line = mix(.5, smoothstep(.30, .44, max(g.x, g.y)), smoothstep(18., 5., dist)); f.alb = mix(vec3(.015, .025, .025), sd < .5 ? vec3(.04, .27, .25) : vec3(.40, .19, .05), line) * (.7 + .6 * gr); f.rough = .9; }
  else if (mt == 9) { float on = vA.w < 0. ? step(.5, fract(uT * 1.35 + sd)) : .12; em = mix(vec3(.9, .05, .02), vec3(1., .30, .03), step(vA.w, 0.)) * (.25 + 11. * on); f.alb = vec3(.25, .02, .01); f.rough = .25; }
  else if (mt == 10) { f.alb = vec3(.30, .15, .07) * (.7 + .6 * gr); }
  else if (mt == 11) { f.alb = mix(vec3(.55, .56, .55), vec3(.34, .19, .11), smoothstep(.62, .85, gr + .12 * stk)); f.f0 = vec3(.32); f.rough = .40; f.metal = .4; }
  else if (mt == 12) { f.alb = lf.rgb * lf.rgb * vec3(1.05, 1.1, .8) * (.8 + .5 * sd) * mix(.55, 1.1, vAo); f.rough = .62; f.f0 = vec3(.03); spec = .4; f.ao = mix(.35, 1., vAo); }
  else if (mt == 13) { f.alb = vec3(.012); f.rough = .85; }
  else if (mt == 14) { f.alb = vec3(.022, .021, .021); f.rough = .75; }
  else { em = vec3(1., .74, .42) * 6.; f.alb = vec3(.4); }
#ifdef SALT
  if (mt == 1) { f.alb = vec3(.88, .88, .88) * (.86 + .2 * gr); f.rough = .55 + .2 * vn(q * 30.); em = vec3(3.) * uSunCol * step(.9965, h21(floor(q * 26.))) * step(dist, 60.) * .12; }
#endif
  f.sh = shadowAt(vP, mt == 12 ? uSun : N, gl_FragCoord.xy); if (mt == 12) em += lf.rgb * lf.rgb * vec3(1.1, 1.15, .35) * uSunCol * f.sh * pow(sat(dot(-V, uSun) * .5 + .5), 2.) * .55;
  vec4 c = shade(f, spec); c.rgb += em; emit(c.rgb, c.a * (refl > 0. ? 0. : 1.), f.n, f.rough, refl);
}`;

const tex = (d, w, h) => { const t = new DataTexture(d, w, h, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t; };

export function buildProps(U, pack, tier, plan, signs) {
  let total = 0; for (const L of Object.values(plan.items)) total += L.length; const rows = Math.ceil(total / 256), pin = new Float32Array(1280 * rows * 4), hit = new Float32Array(256 * rows * 4), draws = [], groups = {}; for (let i = 0; i < hit.length; i += 4) hit[i] = NEVER;
  const uni = { uPin: { value: tex(pin, 1280, rows) }, uHit: { value: tex(hit, 256, rows) }, uSigns: signs, uBoards: { value: boardAtlas(tier.tex > 600 && !tier.lean) }, uLeaf: { value: leafAtlas() } }; let base = 0;
  for (const [type, L] of Object.entries(plan.items)) {
    const t = T[type], geo = pack[type]; if (!t || !geo) { console.warn('no prop', type); continue; } const box = t.kind === 2, wide = box ? 24 : 1e9; L.sort((a, b) => a.s - b.s); const R = box ? [...L].sort((a, b) => (Math.abs(a.d) > wide) - (Math.abs(b.d) > wide) || a.s - b.s) : L, bb = geo.boundingBox, reach = Math.hypot(...['x', 'y', 'z'].map((a) => Math.max(Math.abs(bb.min[a]), Math.abs(bb.max[a])))), cutAt = R.findIndex((q) => Math.abs(q.d) > wide); // R: the order they are drawn in, those far from the road last
    R.forEach((q, k) => { const i = q.id = base + k, o = ((i >> 8) * 1280 + (i & 255) * 5) * 4, p = at(q.s, q.d), sea = q.h <= -90, ad = Math.abs(q.d), y = sea ? 0.05 : p.y + (ad < edge(q.s) && ad > island(q.s) ? 0.1 - 0.018 * ad : ad < 60 ? 0.2 : 0.05) + q.h; pin.set([p.x, y, p.z, heading(q.s) + q.yaw, ...q.sc, q.haz ? -q.seed : q.seed, ...q.a, q.sign, ...q.b, q.s, ...q.c, q.stay || (q.s > COAST + 10 && ad > trench(q.s) + 2) ? 999 : q.d], o); q.pos = [p.x, y, p.z]; q.rad = reach * Math.max(...q.sc.map(Math.abs)); });
    const S = Float32Array.from(R, (q) => q.s), defs = { KIND: t.kind || 0 }; if (t.hinge) defs.HINGE = 1; if (t.rotor) defs.ROTOR = 1; if (t.bend) defs.BEND = 1; if (t.sway) defs.SWAY = t.sway.toFixed(2); if (type === 'gantry') defs.GANTRY = 1; if (type === 'mound') defs.SALT = 1; if (type === 'vallam') defs.BOAT = 1; if (t.hire) defs.HIRE = 1; if (t.kind === 1) defs.CUBE = 1;
    const make = (g0, lo) => { const g = new InstancedBufferGeometry(); g.index = g0.index; for (const k of ['position', 'normal', 'uv', 'aux']) g.setAttribute(k, g0.getAttribute(k)); const g2 = g.clone(); g2.index = g0.index; for (const k of ['position', 'normal', 'uv', 'aux']) g2.setAttribute(k, g0.getAttribute(k)); const ub = { value: base }, us = { value: base }, u = { ...uni, uBox: { value: { x: t.w || (bb.max.x - bb.min.x) / 2, y: (bb.max.y - bb.min.y) / 2, z: (bb.max.z - bb.min.z) / 2, w: (bb.max.y + bb.min.y) / 2, isVector4: true, toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; a[o + 3] = this.w; return a; } } }, uCan: { value: t.cn || [0, 0, 0] } }; const m = new Mesh(g, world(U, { vs, fs, uniforms: { ...u, uBase: ub }, defines: lo ? { ...defs, LO: 1 } : defs, side: DoubleSide }).color), s = new Mesh(g2, world(U, { vs, fs, clip: t.sway ? clip : null, uniforms: { ...u, uBase: us }, defines: defs, side: DoubleSide }).depth); for (const x of [m, s]) { x.frustumCulled = false; x.matrixAutoUpdate = false; x.visible = false; } return { m, s, ub, us }; };
    const lite = tier.lod === 'hi' && !t.sway ? make(t.kind === 1 || box ? pack[type + '_l'] : thin(geo, 0.08, true)) : null;
    if (cutAt <= 0) draws.push(groups[type] = { type, t, S, L, base, hi: make(geo), lo: make(pack[type + '_l'], 1), lite });
    else { const hi = make(geo); groups[type] = { type, t, L, base, hi }; draws.push({ type, t, S: S.slice(0, cutAt), L: R.slice(0, cutAt), base, hi, lo: make(pack[type + '_l'], 1), lite }, { type, t, flat: true, S: S.slice(cutAt), L: R.slice(cutAt), base: base + cutAt, hi: make(pack[type + '_l'], 1), lo: make(pack[type + '_l'], 1), lite: make(pack[type + '_l'], 1) }); }
    base += L.length;
  }
  const find = (S, v) => { let a = 0, b = S.length; while (a < b) { const m = (a + b) >> 1; if (S[m] < v) a = m + 1; else b = m; } return a; }, 
    // hit things fly off and falling ground takes others along, so those are always drawn
    inView = (q) => { const h = hit[q.id * 4], p = q.pos; return h < NEVER / 2 || sight.ball(p[0], p[1], p[2], q.rad + (q.s < gone ? 24 : 1.5)); },
    range = (mesh, ub, d, s0, s1, see) => { let a = find(d.S, s0), b = find(d.S, s1); if (see) { while (a < b && !inView(d.L[a])) a++; while (b > a && !inView(d.L[b - 1])) b--; } mesh.visible = b > a; if (b > a) { mesh.geometry.instanceCount = b - a; ub.value = d.base + a; } }, k = tier.lod === 'hi' ? 1 : 0.5; let gone = -1e9;
  /** broken: how far the ground has gone. */
  function view(s, look, broken) { gone = broken + 45; for (const d of draws) { const t = d.t; if (s < (t.from || 0)) { d.hi.m.visible = d.lo.m.visible = false; continue; } const hi = t.hi * k, far = Math.min(t.far, t.far > 900 ? 1e9 : tier.far), back = t.back || 14; if (d.flat) { d.hi.m.visible = false; range(d.lo.m, d.lo.ub, d, look > 0.45 ? s - back : s - (look < -0.45 ? far : 420), look < -0.45 ? s + back : s + (look > 0.45 ? far : 420), true); continue; } if (look > 0.45) { range(d.hi.m, d.hi.ub, d, s - (t.kind === 2 ? 24 : back), s + hi, true); range(d.lo.m, d.lo.ub, d, s + hi, s + far, true); } else if (look < -0.45) { range(d.hi.m, d.hi.ub, d, s - hi, s + back, true); range(d.lo.m, d.lo.ub, d, s - far, s - hi, true); } else { range(d.hi.m, d.hi.ub, d, s - hi - back, s + hi + back, true); range(d.lo.m, d.lo.ub, d, s + hi + back, s + Math.min(far, 420 + (t.back || 0) * 3), true); } } if (uni.uHit.dirty) { uni.uHit.value.needsUpdate = true; uni.uHit.dirty = false; } }
  function cast(i, s) { const r = [24, 90, 300][i]; for (const d of draws) { const h = d.t.far < 200; d.hi.s.visible = d.lo.s.visible = false; if (h && i > 0) continue; if (d.lite) d.lite.s.visible = false; const x = i ? d.lo : d.lite || d.hi; range(x.s, x.us, d, s - r * 0.7 - (d.t.back || 0) * 0.3, s + r * 1.7); } }
  return { draws, groups, view, cast, uni, hit(q, t0, x, y, z) { hit.set([t0, x, y, z], q.id * 4); uni.uHit.dirty = true; }, hitTime: (q) => hit[q.id * 4], clear() { for (let i = 0; i < hit.length; i += 4) hit[i] = NEVER; uni.uHit.dirty = true; } };
}

// ---- wires, and the flags and lamps strung on them
const wvs = /* glsl */`
in vec3 position; in vec4 aW, aV; out vec3 vP, vN; out vec2 vK; flat out float vS; // aW: tangent, half width or flag marker. aV: side / along, s, d, seed
void main() {
  float T0 = breakAt(aV.yz) - .2 + aV.w * .5; vec3 wp[2]; vec3 toC, sd; vK = vec2(0., 1.); vS = aV.w;
  for (int k = 0; k < 2; k++) { float T = k == 0 ? uT : uPT, f = max(T - T0, 0.); vec3 p = position; float sw = sin(T * 1.9 + aV.w * 40.) * .10; p += vec3(sw, 0., sw * .6); 
    if (aW.w > 0.) { toC = uCam - p; sd = normalize(cross(aW.xyz, toC)); float d = length(toC), w = max(aW.w, d * .00052); vK = vec2(0., aW.w / w); p += sd * w * aV.x; }
    else { float a = aV.x; p += aW.xyz * a * .11; if (abs(a) < .5) { float fl = sin(T * 7. + aV.w * 60.) * .13 + sin(T * 4.3 + aV.w * 23.) * .10; p += vec3(aW.z, 0., -aW.x) * fl; p.y -= .30; } vK = vec2(1., 1.); }
    p.y -= .5 * G * f * f * (.8 + .3 * aV.w); wp[k] = p; }
  vP = wp[0]; vN = aW.w > 0. ? normalize(toC) : normalize(vec3(aW.z, .15, -aW.x)); place(wp[0], wp[1]);
}`;
const wfs = /* glsl */`
in vec3 vP, vN; in vec2 vK; flat in float vS; vec3 pal(float s) { return s < .2 ? vec3(.72, .10, .05) : s < .4 ? vec3(.90, .42, .04) : s < .6 ? vec3(.03, .30, .30) : s < .8 ? vec3(.82, .76, .62) : vec3(.62, .05, .20); }
void main() { if (vK.y < .999 && ign(gl_FragCoord.xy + mod(floor(uT * 60.), 8.) * 5.588) > vK.y) discard; Surf f; f.p = vP; f.v = normalize(uCam - vP); f.n = normalize(vN); if (dot(f.n, f.v) < 0.) f.n = -f.n; f.metal = 0.; f.f0 = vec3(.03); f.rough = .8; f.ao = 1.; f.open = 1.; f.alb = vK.x > .5 ? pal(fract(vS * 7.13)) : vec3(.02); f.sh = shadowAt(vP, f.n, gl_FragCoord.xy); vec4 c = shade(f, .3); if (vK.x > .5) c.rgb += f.alb * uSunCol * f.sh * sat(dot(-f.n, uSun)) * .5; emit(c.rgb, c.a, f.n, .8, 0.); }`;
export function buildWires(U, list) {
  const mat = world(U, { vs: wvs, fs: wfs, side: DoubleSide }), out = [], chunks = {}; for (const w of list) (chunks[Math.floor(w.a[0] / 160)] ||= []).push(w);
  for (const [c, L] of Object.entries(chunks)) {
    const P = [], W = [], V = [], I = []; for (const w of L) {
      const a = at(...w.a), b = at(...w.b), n = 14, sd = Math.random(), pt = (t) => { const p = a.clone().lerp(b, t); p.y -= 4 * w.sag * t * (1 - t); return p; }, base = P.length / 3; const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
      for (let i = 0; i <= n; i++) { const t = i / n, p = pt(t), g = pt(Math.min(1, t + 0.02)).sub(pt(Math.max(0, t - 0.02))).normalize(); for (const s of [-1, 1]) { P.push(p.x, p.y, p.z); W.push(g.x, g.y, g.z, w.w); V.push(s, mid[0], mid[1], sd); } if (i) { const q = base + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } }
      if (w.flags) { const k = Math.floor(a.distanceTo(b) / 0.42); for (let i = 1; i < k; i++) { const p = pt(i / k), g = b.clone().sub(a).normalize(), q = P.length / 3; for (const s of [-1, 1, 0]) { P.push(p.x, p.y, p.z); W.push(g.x, g.y, g.z, 0); V.push(s, mid[0], mid[1], (i * 0.6180339) % 1); } I.push(q, q + 1, q + 2); } }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aW', new BufferAttribute(new Float32Array(W), 4)); g.setAttribute('aV', new BufferAttribute(new Float32Array(V), 4)); g.setIndex(P.length / 3 < 65536 ? new BufferAttribute(new Uint16Array(I), 1) : new BufferAttribute(new Uint32Array(I), 1)); g.boundingSphere = new Sphere(at(c * 160 + 80), 120); const m = new Mesh(g, mat.color); m.matrixAutoUpdate = false; out.push({ mesh: m, s0: c * 160 - 20, s1: c * 160 + 190 });
  }
  return out;
}
export { height };
