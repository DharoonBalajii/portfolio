// Fire, dust, rubble, sparks and marks on the road. Every one is an event with a start time,
// so the whole lot plays backwards when the clock does.
import { DataArrayTexture, RGBAFormat, UnsignedByteType, LinearMipmapLinearFilter, LinearFilter, InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, IcosahedronGeometry, Mesh, RawShaderMaterial, GLSL3, DynamicDrawUsage, DoubleSide, Vector2, Vector3, CustomBlending, OneFactor, ZeroFactor, OneMinusSrcAlphaFactor, AddEquation } from 'three';
import { head, vert, light } from '../gl/common.js';
import { fogFn } from '../gl/post.js';
import { world } from '../gl/material.js';
import { rng } from '../track.js';

const picture = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(url)); i.src = url; });
const rest = () => new Promise((r) => setTimeout(r));
/** Nine pictures become two arrays: light from right, top, back + density, and from left, bottom, front + heat. */
export async function loadBooks(base, N) {
  const A = new Uint8Array(N * N * 12), B = new Uint8Array(N * N * 12), c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); const pics = await Promise.all(['boom', 'dust', 'puff'].flatMap((n) => [0, 1, 2].map((i) => picture(`${base}${n}-${i}.webp`))));
  for (let k = 0; k < 9; k++) { g.drawImage(pics[k], 0, 0, N, N); const p = g.getImageData(0, 0, N, N).data, o = Math.floor(k / 3) * N * N * 4, w = k % 3; if (w < 2) { const d = w ? B : A; for (let i = 0; i < N * N * 4; i += 4) { d[o + i] = p[i]; d[o + i + 1] = p[i + 1]; d[o + i + 2] = p[i + 2]; } } else for (let i = 0; i < N * N * 4; i += 4) { A[o + i + 3] = p[i]; B[o + i + 3] = p[i + 1]; } await rest(); }
  return [A, B].map((d) => { const t = new DataArrayTexture(d, N, N, 3); t.format = RGBAFormat; t.type = UnsignedByteType; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 1; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; t.needsUpdate = true; return t; });
}

const pvs = /* glsl */`${head}${vert}${light}${fogFn}
in vec3 position; in vec4 i0, i1, i2; uniform vec3 uFwd; out vec2 vU; out float vZ; flat out vec4 vK, vFog; flat out vec3 lR, lL, lT, lB, lK, lF; flat out float vHeat, vSize;
float open1(vec3 p) { for (int i = 1; i < 3; i++) { vec3 c = (uSM[i] * vec4(p, 1.)).xyz; if (all(greaterThan(c, vec3(.01, .01, 0.))) && all(lessThan(c, vec3(.99, .99, 1.)))) return textureLod(uShadow, vec3((c.x + float(i)) / 3., c.y, c.z - .001), 0.); } return 1.; }
void main() {
  vec3 C = i0.xyz, F = normalize(uCam - C), R = normalize(cross(vec3(0., 1., 0.), F)), U = cross(F, R); float sz = i0.w, a = i1.z, c = cos(a), s = sin(a); if (int(i1.y + .5) % 2 == 1) { U = normalize(mix(U, vec3(0., 1., 0.), .85)); }
  vec3 r2 = R * c + U * s, u2 = U * c - R * s; R = r2; U = u2; vec2 q = position.xy; vec3 P = C + (R * q.x + U * q.y) * sz; vU = q * .5 + .5; vZ = dot(P - uCam, uFwd); vK = i1; vHeat = i2.w; vSize = sz; gl_Position = uJVP * vec4(P, 1.);
  float v = (open1(C + vec3(0., sz * .25, 0.)) + open1(C + vec3(0., sz * .6, 0.)) + open1(C + R * sz * .4 + U * sz * .3) + open1(C - R * sz * .4 + U * sz * .3)) * .25; vec3 sc = uSunCol * v * 1.25, l = vec3(dot(uSun, R), dot(uSun, U), dot(uSun, F)), p = max(l, 0.), m = max(-l, 0.); p *= p; m *= m;
  vec3 g = vec3(0.); for (int i = 0; i < 4; i++) { if (uPL[i].w <= 0.) continue; vec3 d = uPL[i].xyz - C; float w = uPL[i].w, r = dot(d, d); g += uPLc[i] * pow(sat(1. - r / (w * w)), 2.) / (1. + r * 12. / (w * w)); } g *= .30;
  vec3 up = irr(vec3(0., 1., 0.)), sd = irr(R), se = irr(-R); lR = (sd * .8 + sc * p.x + g) * i2.rgb; lL = (se * .8 + sc * m.x + g) * i2.rgb; lT = (up * .9 + sc * p.y + g) * i2.rgb; lB = (irr(vec3(0., -1., 0.)) * .55 + sc * m.y + g) * i2.rgb; lF = (irr(F) * .45 + sc * p.z + g) * i2.rgb; lK = (irr(-F) * .45 + sc * m.z * 1.5 + g) * i2.rgb; vFog = fogAt(C, 1.);
}`;
const pfs = /* glsl */`${head}precision highp sampler2DArray;
in vec2 vU; in float vZ; flat in vec4 vK, vFog; flat in vec3 lR, lL, lT, lB, lK, lF; flat in float vHeat, vSize; uniform sampler2DArray uBA, uBB; uniform sampler2D uLin, uKind; uniform vec2 uPS; layout(location = 0) out vec4 o;
vec3 at(float f) { float x = mod(f, 8.), y = floor(f / 8.); return vec3((x + vU.x) / 8., (y + 1. - vU.y) / 8., floor(vK.y + .5)); }
// Water thrown up. Each point is traced back to the speed a drop must have left with to be there now, so the sheet climbs, tears and falls as water does.
// Round drops, one to a cell. The cells spread with the water while each drop keeps its real size.
float drops(vec2 v, float n, float rad, float on, float sd) { vec2 g = mat2(cos(sd), sin(sd), -sin(sd), cos(sd)) * v * n + sd, r = h22(floor(g) + floor(sd)), f = fract(g) - .22 - r * .56; float R = min(rad * n * (.35 + 1.3 * r.y * r.y), .21); return smoothstep(R, R * .35, length(f)) * step(fract(r.x * 7.3 + r.y * 3.1), on); }
float wide(float x) { return sat((x - .47) * 2.3 + .5); }
vec4 water() {
  float t = max(vK.x, .02), sd = fract(vHeat) * 57., jet = step(1., vHeat); vec2 q = vec2(vU.x * 2. - 1., vU.y * 2.) * vSize; float fast = 4.6 * sqrt(vSize), reach = fast * t, age = sat(t / (.94 * sqrt(vSize))); vec2 v = vec2(q.x / (vSize * mix(.80, .22, jet) + reach), (q.y / t + 4.9 * t) / fast);
  float ax = abs(v.x), fan = v.x / (.35 + v.y), rs = length(v * vec2(.8, 1.)); // streaks run out from the base, fingers break off along the top
  float finger = (wide(fbm(vec2(fan * mix(11., 7., jet), sd))) - .5) * .46 + (wide(fbm(vec2(fan * 38., sd + 9.))) - .5) * .30, top = mix(.56, .74, jet) + finger; float e = (1. - smoothstep(top * .45, top, rs)) * smoothstep(-.02, .06, v.y) * (1. - smoothstep(mix(.34, .10, jet), mix(.56, .24, jet), ax + finger * .3));
  float n = wide(fbm(vec2(fan * 15., rs * 3.4 - sd))) * .40 + wide(fbm(vec2(fan * 52., rs * 8.) + sd)) * .38 + wide(vn(vec2(fan * 170., rs * 30.) + sd)) * .22, a = e * mix(1.5, .42, pow(age, 1.25));
  float body = smoothstep(1. - a, 1.32 - a, n), halo = (1. - smoothstep(top * .6, top + .24, rs)) * smoothstep(.02, .3, v.y) * (1. - smoothstep(mix(.4, .18, jet), mix(.62, .32, jet), ax)) * smoothstep(.04, .22, age); vec2 w = v + (vec2(vn(v * 21. + sd), vn(v * 21. - sd)) - .5) * .05 + vec2(0., (wide(fbm(vec2(fan * 38., sd + 9.))) - .5) * .12); float bits = max(max(drops(w, 27., .050 / reach, .7, sd), drops(w, 49., .032 / reach, .8, sd + 5.)), max(drops(w, 83., .022 / reach, .85, sd + 11.), drops(w, 140., .015 / reach, .9, sd + 17.) * .8)) * halo;
  float relief = wide(fbm(vec2(fan * 52. + .9, rs * 8. - .5) + sd)), al = max(max(body * (.42 + .5 * n), bits * .9), (e * .16 + halo * wide(fbm(v * 7. + sd)) * .15) * (1. - age)) * smoothstep(0., .05, vU.y) * smoothstep(1., .82, abs(vU.x * 2. - 1.)) * (1. - smoothstep(.86, 1., age)); vec3 c = (lT * .44 + lF * .28 + lK * .50 + (lR + lL) * .22) * (.46 + .75 * n + .55 * (n - relief)); return vec4(max(c, vec3(0.)), al);
}
void main() {
  if (vK.y > 2.5) { vec4 w = water(); float zw = texture(uLin, gl_FragCoord.xy / uPS).r, a = w.a * vK.w * sat((zw - vZ + .5) / .8) * smoothstep(.4, 1.6, vZ); if (a < .004) discard; w.rgb = w.rgb * vFog.a + vFog.rgb; o = vec4(min(w.rgb, vec3(40.)) * a, a); return; }
  float f = clamp(vK.x, 0., 62.99), i = floor(f), k = f - i; vec3 a = at(i), b = at(i + 1.); vec2 e = vec2(.004, .121); vec4 A = mix(texture(uBA, a), texture(uBA, b), k), B = mix(texture(uBB, a), texture(uBB, b), k); A.rgb *= A.rgb; B.rgb *= B.rgb;
  vec2 nu = vU * (vK.y < .5 ? 5. : 4.) + vK.z * 9. + floor(vK.y) * 3.; float n1 = fbm(nu + vec2(0., -f * .035)), n2 = fbm(nu * 2.7 + vec2(f * .03, 4.)), nz = n1 * .62 + n2 * .38; float dens = sat((A.a - (1. - A.a) * (nz - .30) * 2.6 - .02) * 1.08); float shd = .52 + .96 * smoothstep(.28, .68, nz); A.rgb *= shd; B.rgb *= mix(1., shd, .7);
  float own = step(8.5, texture(uKind, gl_FragCoord.xy / uPS).w); // the car: only smoke well in front of it covers it, or a puff inside the body would fill its vents and arches
  float zs = texture(uLin, gl_FragCoord.xy / uPS).r, al = dens * vK.w * sat((zs - vZ + vSize * .10 - own * (.9 + vSize * .10)) / (vSize * .32 + .1)) * smoothstep(.5, 3.5 + vSize * .25, vZ); if (vK.y > .5) al *= smoothstep(1.6, 8. + vSize * .5, vZ) * mix(1., smoothstep(1., .42, length(vU * 2. - 1.)), .8); if (al < .003) discard; // dust is soft at the rim and thin right in front of the lens
  vec3 c = (A.r * lR + B.r * lL + A.g * lT + B.g * lB + A.b * lK + B.b * lF) * 1.25; float h = B.a * B.a * vHeat; if (h > 0.) { float dt = dot(A.rgb + B.rgb, vec3(1.)), v = .5 + .5 * sin(dt * 9. + vU.y * 5.), x = h * (.16 + 1.2 * pow(sat(1.14 - dt * .8), 1.4)) * (.55 + .95 * smoothstep(.62, .34, nz)); c *= 1. - .8 * sat(h * 1.4); c += vec3(1., .17, .018) * x * 7.5 + vec3(1., .42, .07) * x * x * 9. + vec3(1., .72, .34) * x * x * x * x * 9.; }
  c = c * vFog.a + vFog.rgb; o = vec4(min(c, vec3(40.)) * al, al);
}`;

const dvs = /* glsl */`
in vec3 position; in vec4 i0, i1, i2; out vec3 vP, vL; flat out vec4 vS; flat out mat3 vR; // i0 start, time | i1 speed, size | i2 seed, floor, kind, life
vec3 pose(float T, out mat3 R) {
  float t = max(T - i0.w, 0.), sd = i2.x, yg = i2.y + i1.w * .25, k = i2.z; vec3 v = i1.xyz, r = vec3(h11(sd * 61.), h11(sd * 37.), h11(sd * 89.)), ax = normalize(r - .5 + 1e-3), s = k < .5 ? vec3(1., .75, .9) : k < 1.5 ? vec3(1.15, .20, .85) : k < 2.5 ? vec3(1., .42, .48) : k < 3.5 ? vec3(.9, .035, .7) : vec3(1., .012, 1.4), q; float w = 2. + 11. * r.x, ang; s *= i1.w * (1. - smoothstep(i2.w - .35, i2.w, t)) * step(.001, T - i0.w);
  if (k > 3.5) { float d = (1. - exp(-1.3 * t)) / 1.3; q = i0.xyz + v * d + vec3(sin(t * 2.3 + r.x * 6.) * 1.1, -max(t - .5, 0.) * (.7 + .9 * r.y), cos(t * 1.9 + r.y * 6.) * 1.1) * min(t, 1.); q.y = max(q.y, yg); ang = q.y > yg ? t * (2. + 4. * r.z) : 0.; }
  else { float th = (v.y + sqrt(max(v.y * v.y + 2. * G * (i0.y - yg), 0.))) / G; if (t < th) { q = i0.xyz + v * t; q.y -= .5 * G * t * t; ang = w * t; } else { float vb = min(abs(v.y - G * th) * .34, 5.5), tb = 2. * vb / G, u = min(t - th, tb), e = clamp((t - th - tb) / .5, 0., 1.); q = i0.xyz + v * th; q.y = yg + vb * u - .5 * G * u * u; q.xz += v.xz * (.5 * u + .16 * e * (2. - e)); ang = w * (th + u + .2 * e); } }
  R = axisRot(ax, ang + sd * 6.); return q + R * (position * s);
}
void main() { mat3 R, Q; vec3 p = pose(uT, R), q = pose(uPT, Q); vP = p; vL = position; vS = i2; vR = R; place(p, q); }`;
const dfs = /* glsl */`
in vec3 vP, vL; flat in vec4 vS; flat in mat3 vR;
void main() {
  vec3 V = normalize(uCam - vP), N = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(N, V) < 0.) N = -N; float k = vS.z, sd = vS.x; Surf f; f.p = vP; f.v = V; f.metal = 0.; f.f0 = vec3(.035); f.ao = 1.; f.open = .85; f.rough = .9; vec3 an = abs(vL); vec2 q = (an.x > an.y ? vL.yz : vL.xz) * 1.3 + sd * 7.; float refl = 0.;
  if (k < 2.5) { float L = k < .5 ? 7. : k < 1.5 ? 3. : 2.; vec4 A = texture(uA, vec3(q * .5, L)); f.alb = A.rgb * A.rgb * (k > 1.5 ? vec3(1.05, .95, .9) : mix(vec3(1.15, 1.02, .88), vec3(.75, .74, .72), step(.6, sd))); } else if (k < 3.5) { f.alb = vec3(.02, .05, .05); f.rough = .06; f.f0 = vec3(.08); } else { f.alb = vec3(.78, .75, .68); f.rough = .8; }
  f.n = N; f.sh = shadowAt(vP, N, gl_FragCoord.xy); vec4 c = shade(f, .6); if (k > 3.5) c.rgb += uSunCol * f.sh * f.alb * .22 * sat(-dot(N, uSun)); emit(c.rgb, c.a, N, f.rough, refl);
}`;

const svs = /* glsl */`
in vec3 position; in vec4 i0, i1, i2, i3; flat out vec3 vC; out vec2 vU; // i1 speed, width | i2 seed, floor, gravity, life | i3 colour, streak
vec3 fly(float t) { float g = i2.z, k = .9 + 1.6 * (1. - g); vec3 p = i0.xyz + i1.xyz * (1. - exp(-k * t)) / k; p.y -= .5 * G * g * t * t * .8; if (g < .3) p += vec3(sin(t * 3.1 + i2.x * 40.), sin(t * 2.3 + i2.x * 70.) * .6 + t * .8, cos(t * 2.7 + i2.x * 55.)) * min(t, 1.4) * .7; if (p.y < i2.y) p.y = i2.y + (i2.y - p.y) * .35; return p; }
vec3 pose(float T, out float f) { float t = T - i0.w; f = t <= 0. || t > i2.w ? 0. : 1. - t / i2.w; t = max(t, 0.); vec3 a = fly(t); float tau = min(i3.w * (.5 + .5 * i2.x), t); vec3 b = fly(t - tau), d = a - b - uCV * tau; float L = length(d); vec3 V = normalize(uCam - a), dir = L > .002 ? d / L : normalize(cross(V, vec3(0., 1., 0.))), sd = normalize(cross(dir, V) + 1e-5); float D = length(uCam - a), w = clamp(i1.w, D * .0011, D * .0034) * 1.9 * smoothstep(0., .35, f); L = clamp(L, w * 1.6, D * .28); return a - dir * L * position.x + sd * w * position.y; }
void main() { float f; vec3 p = pose(uT, f); vU = position.xy; vC = i3.rgb * (.25 + f * f) * (.75 + .25 * sin(uT * 60. + i2.x * 90.)); if (f <= 0.) { gl_Position = vec4(0., 0., -9., 1.); vCur = vPrev = vec4(0., 0., 0., 1.); return; } place(p, p); }`;
// A glowing thread: the streak the camera would see, hot at the head, soft at the sides and gone at the tail. Alpha tells the averaging over time to trust this frame.
const sfs = /* glsl */`
flat in vec3 vC; in vec2 vU; uniform sampler2D uDep; uniform vec2 uZ; out vec4 o;
void main() { float z = 1. / gl_FragCoord.w, far = uZ.y / (texelFetch(uDep, ivec2(gl_FragCoord.xy), 0).r * 2. - 1. + uZ.x), e = 1. - vU.y * vU.y, a = e * e * pow(1. - vU.x, .8) * smoothstep(0., .04, vU.x) * smoothstep(-.02, .10, far - z); o = vec4(vC * a, min(a * 1.6, 1.)); }`;

const rvs = /* glsl */`
in vec3 position; in vec4 i0, i1, i2; out vec3 vP; out vec2 vU; flat out vec4 vK; // two ends with their times | strength, break s, break d, half width
void main() { vec3 d = i1.xyz - i0.xyz, a = mix(i0.xyz, i1.xyz, position.x); float tm = mix(i0.w, i1.w, position.x), age = uT - tm;
#ifdef TRAIL
  vec3 s = normalize(cross(d + 1e-5, uCam - a)) * i2.w * (.45 + .55 * sat(1. - age / i2.y)); float live = step(0., uT - i1.w) * step(age, i2.y);
#else
  vec3 s = normalize(vec3(-d.z, 0., d.x) + 1e-5) * i2.w; float live = step(0., uT - i1.w) * step(uT, breakAt(i2.yz) - 1.25);
#endif
  vec3 p = a + s * position.y; vP = p; vU = vec2(tm, position.y); vK = vec4(i2.x, age, max(i2.y, .01), 0.); if (live < .5) { gl_Position = vec4(0., 0., -9., 1.); vCur = vPrev = vec4(0., 0., 0., 1.); return; } place(p, p); }`;
// Tyre marks darken what is there, light trails add to it. Drawn over the finished picture, checked against its depth.
const rfs = /* glsl */`
in vec3 vP; in vec2 vU; flat in vec4 vK; uniform vec3 uTrail; uniform sampler2D uDep; uniform vec2 uZ; out vec4 o;
void main() {
  float z = 1. / gl_FragCoord.w, far = uZ.y / (texelFetch(uDep, ivec2(gl_FragCoord.xy), 0).r * 2. - 1. + uZ.x), see = smoothstep(-.03 - z * .006, .0, far - z);
#ifdef TRAIL
  float k = sat(1. - (uT - vU.x) / vK.z), e = 1. - vU.y * vU.y, a = k * k * e * e * vK.x * see; o = vec4(uTrail * (.35 + .65 * k) * a, 0.);
#else
  o = vec4(0., 0., 0., vK.x * (1. - pow(abs(vU.y), 6.)) * (.65 + .35 * vn(vP.xz * 9.)) * see * .78);
#endif
}`;

/** A list of events of n numbers each. Attributes hold only the ones alive now. */
class Events {
  constructor(n, cap, live, life) { this.n = n; this.cap = cap; this.data = new Float32Array(n * cap); this.count = 0; this.head = 0; this.live = live; this.life = life; this.out = new Float32Array(n * live); }
  push(v) { this.data.set(v, this.head * this.n); this.head = (this.head + 1) % this.cap; this.count = Math.min(this.cap, this.count + 1); }
  trim(T, at) { const d = this.data, n = this.n; for (let i = 0; i < this.count; i++) if (d[i * n + at] > T) d[i * n + at] = 1e9; }
  clear() { this.count = this.head = 0; }
}
const attr = (g, name, arr, size, stride) => { const a = new InstancedBufferAttribute(arr, size); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
const quad = new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), strip = new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, -1, 0, 1, 1, 0, 0, 1, 0]), 3);

/** One instanced mesh fed from an event list whose rows are vec4s; life(row) says how long an event lasts. */
class Swarm {
  constructor(position, rows, cap, live, mat, t0, life) { this.ev = new Events(rows * 4, cap, live); this.rows = rows; this.t0 = t0; this.life = life; const g = this.g = new InstancedBufferGeometry(); g.setAttribute('position', position); this.at = Array.from({ length: rows }, (_, i) => attr(g, 'i' + i, new Float32Array(live * 4), 4)); g.instanceCount = 0; const m = this.mesh = new Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; }
  update(T) {
    const e = this.ev, d = e.data, n = e.n; let m = 0; for (let i = 0; i < e.count && m < e.live; i++) { const o = i * n, t = T - d[o + this.t0]; if (t < 0 || t > this.life(d, o)) continue; for (let r = 0; r < this.rows; r++) for (let k = 0; k < 4; k++) this.at[r].array[m * 4 + k] = d[o + r * 4 + k]; m++; }
    this.g.instanceCount = m; this.mesh.visible = m > 0; if (m) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, m * 4); a.needsUpdate = true; }
  }
}

export class Fx {
  constructor(U, tier, books) {
    this.U = U; const K = tier.parts, r = this.r = rng(99); this.k = K; this.MAX = Math.round(460 * K) + 60; this.PN = 20; this.ev = new Events(this.PN, 14000, 0); this.flashes = []; this.plops = [];
    const g = new InstancedBufferGeometry(); g.setAttribute('position', quad); this.pa = [0, 1, 2].map((i) => attr(g, 'i' + i, new Float32Array(this.MAX * 4), 4)); g.instanceCount = 0; this.lin = { value: null }; this.kind = { value: null }; this.fwd = { value: new Vector3() }; this.ps = U.uPS || { value: null };
    const m = new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: pvs, fragmentShader: pfs, uniforms: { ...U, uBA: { value: books[0] }, uBB: { value: books[1] }, uLin: this.lin, uKind: this.kind, uFwd: this.fwd, uPS: this.ps }, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor });
    this.sprites = new Mesh(g, m); this.sprites.frustumCulled = false; this.sprites.matrixAutoUpdate = false; this.sg = g; this.tmp = new Float32Array(3000 * 12); this.key = new Float32Array(3000); this.ord = [];
    const ico = new IcosahedronGeometry(1, 0), p = ico.getAttribute('position'), q = rng(5), seen = {}; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(), s = (seen[k] ||= 0.55 + q() * 0.75); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); }
    const wd = world(U, { vs: dvs, fs: dfs, side: DoubleSide }), z = this.z = { value: new Vector2() }, dep = this.dep = { value: null }, flat = (defines) => new RawShaderMaterial({ glslVersion: GLSL3, side: DoubleSide, defines, uniforms: { ...U, uDep: dep, uZ: z, uTrail: this.trailCol ||= { value: new Vector3(5.2, 0.40, 0.17) } }, vertexShader: world(U, { vs: rvs, fs: 'void main() {}' }).color.vertexShader, fragmentShader: head + rfs, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }),
      ws = new RawShaderMaterial({ glslVersion: GLSL3, side: DoubleSide, uniforms: { ...U, uDep: dep, uZ: z }, vertexShader: world(U, { vs: svs, fs: 'void main() {}' }).color.vertexShader, fragmentShader: head + sfs, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor });
    this.rubble = new Swarm(p, 3, 9000, Math.round(1100 * K), wd.color, 3, (d, o) => d[o + 11]); this.rubbleShadow = new Mesh(this.rubble.g, wd.depth); this.rubbleShadow.frustumCulled = false; this.rubbleShadow.matrixAutoUpdate = false; this.spark = new Swarm(strip, 4, 12000, Math.round(1500 * K), ws, 3, (d, o) => d[o + 11]); this.skid = new Swarm(strip, 3, 9000, 2400, flat({}), 7, () => 26); this.trail = new Swarm(strip, 3, 9000, 700, flat({ TRAIL: 1 }), 7, (d, o) => d[o + 9]);
    this.meshes = [this.rubble.mesh]; this.over = [this.skid.mesh, this.trail.mesh, this.spark.mesh];
  }
  rnd(a = 1) { return (this.r() - 0.5) * 2 * a; }
  /** kind: 0 fire, 1 ground dust, 2 smoke */
  puff(kind, t0, p, v, o) { this.ev.push([t0, o.life, p.x, p.y, p.z, v[0], v[1], v[2], o.drag ?? 1.2, o.rise ?? 0, o.s0, o.s1, kind, kind === 1 ? this.rnd(0.12) : kind === 0 ? this.rnd(0.5) : this.r() * 6.28, kind === 1 ? 0 : this.rnd(0.22), ...(o.tint || [0.62, 0.50, 0.38]), o.alpha ?? 0.9, o.heat ?? 0]); }
  flash(t0, p, reach, col, dur) { this.flashes.push({ t0, p: p.clone(), reach, col, dur }); if (this.flashes.length > 400) this.flashes.shift(); }
  chunks(t0, p, n, speed, size, floor, o = {}) { n = Math.round(n * this.k); for (let i = 0; i < n; i++) { const a = this.r() * 6.28, e = this.r(), v = speed * (0.3 + this.r()), k = o.kind ?? [0, 0, 1, 1, 2, 3][Math.floor(this.r() * 6)]; this.rubble.ev.push([p.x + this.rnd(o.spread ?? 0.6), p.y + this.rnd((o.spread ?? 0.6) * 0.5), p.z + this.rnd(o.spread ?? 0.6), t0 + this.r() * (o.over ?? 0.08), Math.cos(a) * v * (1 - e * 0.4) + (o.v?.[0] || 0), v * (0.15 + e * 0.75) * (o.up ?? 1) + (o.v?.[1] || 0), Math.sin(a) * v * (1 - e * 0.5) + (o.v?.[2] || 0), size * (0.25 + this.r() ** 3 * 1.5), this.r(), floor, k, 2.6 + this.r() * 2]); } }
  paper(t0, p, n, floor, v = [0, 3, 0]) { n = Math.round(n * this.k); for (let i = 0; i < n; i++) this.rubble.ev.push([p.x + this.rnd(2.5), p.y + this.rnd(2), p.z + this.rnd(2.5), t0 + this.r() * 0.6, v[0] + this.rnd(6), v[1] + this.r() * 5, v[2] + this.rnd(6), 0.14, this.r(), floor, 4, 4 + this.r() * 3]); }
  sparks(t0, p, n, dir, speed, floor, o = {}) { n = Math.round(n * this.k); const c = o.col || [22, 9.5, 2.6]; for (let i = 0; i < n; i++) { const v = speed * (0.25 + this.r()), s = o.cone ?? 0.8; this.spark.ev.push([p.x + this.rnd(o.spread ?? 0.1), p.y + this.rnd(o.spread ?? 0.05), p.z + this.rnd(o.spread ?? 0.1), t0 + this.r() * (o.over ?? 0.03), (dir[0] + this.rnd(s)) * v, (dir[1] + this.rnd(s)) * v, (dir[2] + this.rnd(s)) * v, o.w ?? 0.012, this.r(), floor, o.g ?? 1, (o.life ?? 0.7) * (0.4 + this.r() * 0.8), ...c, o.streak ?? 0.035]); } }
  embers(t0, p, n, size, floor) { this.sparks(t0, p, n, [0, 0.8, 0], size * 1.4, floor, { cone: 1, g: 0.05, life: 3.4, w: 0.022, streak: 0.012, spread: size * 0.5, over: 0.5, col: [16, 5.2, 1.1] }); }
  fireball(t0, p, size, floor, o = {}) {
    const q = p.clone(), up = (h) => { q.copy(p); q.x += this.rnd(size * 0.35); q.z += this.rnd(size * 0.35); q.y += h; return q; }; this.flash(t0, p.clone().setY(p.y + size * 0.4), size * 6.5, [74, 27, 6.5], 0.8);
    this.puff(0, t0, up(size * 0.45), [this.rnd(1), 2.5, this.rnd(1)], { life: 2.7, s0: size * 1.0, s1: size * 2.1, rise: 1.4, tint: [0.20, 0.17, 0.15], heat: 1, alpha: 1 }); for (let i = 0; i < 3; i++) this.puff(0, t0 + 0.05 + i * 0.09, up(size * (0.2 + this.r() * 0.7)), [this.rnd(size * 0.6), 3 + this.r() * 3, this.rnd(size * 0.6)], { life: 1.9 + this.r(), s0: size * 0.55, s1: size * (1.0 + this.r() * 0.5), rise: 1.6, tint: [0.22, 0.18, 0.15], heat: 0.95, alpha: 0.95 });
    for (let i = 0; i < 4; i++) this.puff(2, t0 + 0.35 + i * 0.22, up(size * (0.7 + i * 0.2)), [this.rnd(1.5), 3.2, this.rnd(1.5)], { life: 4.6 + this.r() * 2, s0: size * 0.5, s1: size * 1.7, rise: 1.9, tint: [0.05, 0.046, 0.043], alpha: 0.86 });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + this.r(); q.copy(p).setY(floor); this.puff(1, t0 + 0.06, q, [Math.cos(a) * size * 1.5, 0, Math.sin(a) * size * 1.5], { life: 3 + this.r(), s0: size * 0.32, s1: size * 0.95, drag: 1.8, alpha: 0.7 }); }
    this.chunks(t0, p, 26 + size * 2, 9 + size * 1.1, 0.10 + size * 0.022, floor); this.sparks(t0, p, 46, [0, 0.55, 0], 12 + size * 1.6, floor, { cone: 1, life: 1.5, w: 0.02, spread: size * 0.2 }); this.embers(t0 + 0.1, p, 34, size, floor); if (o.paper) this.paper(t0 + 0.1, p, o.paper, floor, [0, 7, 0]); this.on?.('boom', t0, p, size);
  }
  /** A bank of dust thrown up from the ground */
  dust(t0, p, size, n, o = {}) { const q = new Vector3(); for (let i = 0; i < n; i++) { q.copy(p); q.x += this.rnd(o.spread ?? size * 0.4); q.z += this.rnd(o.spread ?? size * 0.4); const k = this.r() < 0.62 ? 1 : 2, s = size * (0.7 + this.r() * 0.6); q.y = p.y + (k === 1 ? 0 : s * 0.5); this.puff(k, t0 + this.r() * (o.over ?? 0.5), q, [(o.v?.[0] || 0) + this.rnd(size * 0.25), (o.v?.[1] ?? 0.6) + this.r(), (o.v?.[2] || 0) + this.rnd(size * 0.25)], { life: (o.life ?? 3.6) * (0.8 + this.r() * 0.5), s0: s * 0.42, s1: s * (k === 1 ? 1.15 : 1.35), drag: 1.1, rise: k === 2 ? 0.7 : 0.1, tint: o.tint, alpha: o.alpha ?? 0.8 }); } }
  /** Water thrown up by something heavy: sheets of it, then drops, then foam left on the sea. */
  splash(t0, p, size, n = 2) {
    const W = [1.25, 1.32, 1.34], q = new Vector3(), s = size * 0.52, up = (kind, sz, dt, off, ax = 0, az = 0) => { q.copy(p); q.x += ax; q.z += az; q.x += this.rnd(off); q.z += this.rnd(off); this.ev.push([t0 + dt, 0.94 * Math.sqrt(sz), q.x, Math.max(0, p.y - 0.3), q.z, 0, 0, 0, 1, 0, sz * 2, sz * 2, 3, 0, 0, ...W, 0.95, kind + this.r() * 0.98]); };
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + 0.6, r = n > 3 ? size * 0.22 : s * 0.12; up(0, s * (n > 3 ? 0.98 : 0.9) * (0.8 + this.r() * 0.4), this.r() * 0.05, 0.2, Math.cos(a) * r, Math.sin(a) * r); } up(1, s * (1.3 + this.r() * 0.4), 0.14, 0.2); this.puff(2, t0 + 0.2, q.copy(p).setY(p.y + s * 0.4), [this.rnd(1), 1.5, this.rnd(1)], { life: 2.2, s0: s * 0.7, s1: s * 2.2, drag: 1, rise: -0.4, tint: W, alpha: 0.10 });
    this.sparks(t0 + 0.02, p, 60 + n * 40, [0, 1.1, 0], size * 1.15, -0.2, { cone: 0.6, life: 1.7, w: 0.026, streak: 0.010, col: [3.2, 3.4, 3.5], spread: size * 0.2, over: 0.18 }); this.plops.push([p.x, p.z, t0, size]); if (this.plops.length > 300) this.plops.shift();
  }
  trim(T) { this.ev.trim(T, 0); for (const s of [this.rubble, this.spark]) s.ev.trim(T, 3); for (const s of [this.skid, this.trail]) s.ev.trim(T, 7); this.flashes = this.flashes.filter((f) => f.t0 <= T); this.plops = this.plops.filter((f) => f[2] <= T); }
  clear() { for (const e of [this.ev, this.rubble.ev, this.spark.ev, this.skid.ev, this.trail.ev]) e.clear(); this.flashes.length = this.plops.length = 0; }
  update(T, cam) {
    const n = this.PN, d = this.ev.data, X = this.tmp, key = this.key, ord = this.ord, f = cam.getWorldDirection(this.fwd.value), c = cam.position; let m = 0; ord.length = 0;
    for (let i = 0; i < this.ev.count && m < 3000; i++) {
      const o = i * n, t = T - d[o]; if (t < 0 || t >= d[o + 1]) continue; const L = d[o + 1], k = d[o + 8], u = t / L, g = (1 - Math.exp(-k * t)) / k, w = Math.min(t, 3), x = d[o + 2] + d[o + 5] * g + t * 0.35, y = d[o + 3] + d[o + 6] * g + d[o + 9] * w * (d[o + 9] < 0 ? w * 0.5 : 1), z = d[o + 4] + d[o + 7] * g, s = (d[o + 10] + (d[o + 11] - d[o + 10]) * (1 - Math.exp(-3.4 * u)) * 1.034) * 0.5, dep = (x - c.x) * f.x + (y - c.y) * f.y + (z - c.z) * f.z; if (dep < -s * 0.2 || dep > 760) continue;
      const q = m * 12, kind = d[o + 12]; X[q] = x; X[q + 1] = y + (kind === 1 ? s * 0.36 : kind === 3 ? s * 0.97 : 0); X[q + 2] = z; X[q + 3] = s; X[q + 4] = kind === 3 ? t : kind === 0 ? u ** 0.72 * 60 : 3 + u ** 0.9 * 40; X[q + 5] = kind; X[q + 6] = d[o + 13] + d[o + 14] * t; X[q + 7] = (this.thin ? Math.min(1, Math.max(0, (dep - 3) / (9 + s * 1.6))) : 1) * d[o + 18] * Math.min(1, t / 0.07) * (1 - Math.max(0, (u - 0.45) / 0.55) ** 1.4); X[q + 8] = d[o + 15]; X[q + 9] = d[o + 16]; X[q + 10] = d[o + 17]; X[q + 11] = kind === 3 ? d[o + 19] : d[o + 19] * Math.max(0, 1 - u * 1.35) ** 1.2; key[m] = dep; ord.push(m++);
    }
    ord.sort((a, b) => key[b] - key[a]); const from = Math.max(0, ord.length - this.MAX), cnt = ord.length - from; for (let i = 0; i < cnt; i++) { const q = ord[from + i] * 12; for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) this.pa[r].array[i * 4 + k] = X[q + r * 4 + k]; } this.sg.instanceCount = cnt; this.sprites.visible = cnt > 0; if (cnt) for (const a of this.pa) { a.clearUpdateRanges(); a.addUpdateRange(0, cnt * 4); a.needsUpdate = true; } this.drawn = cnt;
    for (const s of [this.rubble, this.spark, this.skid, this.trail]) s.update(T); this.rubbleShadow.visible = this.rubble.mesh.visible;
    const near = []; for (const q of this.plops) { const t = T - q[2]; if (t > 0 && t < 6) near.push([(q[0] - c.x) ** 2 + (q[1] - c.z) ** 2 + t * 200, q]); } near.sort((a, b) => a[0] - b[0]); this.U.uPlop.value.forEach((v, i) => { const q = near[i]?.[1]; if (q) v.set(...q); else v.set(0, 0, 1e9, 1); });
    const L = []; for (const q of this.flashes) { const t = T - q.t0; if (t < 0 || t > q.dur) continue; const e = Math.min(1, t / 0.03) * (1 - t / q.dur) ** 1.7 * (0.85 + 0.15 * Math.sin(t * 47)), b = (q.reach * q.reach) / (400 + q.p.distanceToSquared(c)); L.push([b * e, q, e]); } L.sort((a, b) => b[0] - a[0]); for (let i = 0; i < 4; i++) { const v = this.U.uPL.value[i], x = L[i]; if (x) { v.set(x[1].p.x, x[1].p.y, x[1].p.z, x[1].reach); this.U.uPLc.value[i].set(...x[1].col).multiplyScalar(x[2]); } else v.w = 0; }
  }
}
