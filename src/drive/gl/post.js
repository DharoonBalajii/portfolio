// Screen passes, in the order the pipeline runs them.
import { light, tone } from './common.js';

const base = /* glsl */`
uniform sampler2D uCol, uNor, uVel, uDep; uniform vec4 uProj; uniform mat4 uView, uInv; uniform float uFrame; uniform vec2 uJit;
float lin(float d) { return uProj.w / (d * 2. - 1. + uProj.z); }
vec3 vp(vec2 u, float z) { return vec3((u * 2. - 1.) * z / uProj.xy, -z); }
vec3 dec(vec2 e) { vec3 n = vec3(e, 1. - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.); n.xy += vec2(n.x >= 0. ? -t : t, n.y >= 0. ? -t : t); return normalize(n); }
vec3 wdir(vec2 u) { vec4 p = uInv * vec4(u * 2. - 1., 1., 1.); return normalize(p.xyz / p.w - uCam); }
`;

// Turning wheels. A blur along straight lines tears spokes into teeth, so here every point is carried round its own axle and the picture is read along that arc.
// uVel.w says what a point is: 1 the world, 9 the car, 10 and up a wheel (four numbers each: tyre, spoke, the disc and barrel behind the spokes, the caliper, which stands still).
export const spin = base + /* glsl */`
uniform mat4 uWM[4], uWI[4]; uniform vec4 uArc, uFace, uRad; out vec4 o;
vec2 turnTo(int k, vec3 l, float a) { float c = cos(a), s = sin(a); vec4 q = uVP * (uWM[k] * vec4(l.x, c * l.y - s * l.z, s * l.y + c * l.z, 1.)); return (q.xy / q.w * .5 + .5) * uRes + uJit; }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), mx = ivec2(uRes) - 1; float id = texelFetch(uVel, px, 0).w, d = texelFetch(uDep, px, 0).r; vec2 u = (gl_FragCoord.xy - uJit) / uRes; vec4 h = uInv * vec4(u * 2. - 1., d * 2. - 1., 1.); vec3 P = h.xyz / h.w, dir = normalize(P - uCam); float dist = length(P - uCam);
  int k = -1; vec3 L, D; bool tyre = false; float near = 1e9;
  if (id > 9.5) { int n = int(id - 9.5), c = n & 3; if (c == 0) { k = n >> 2; tyre = true; L = (uWI[k] * vec4(P, 1.)).xyz; } }
  if (k < 0) for (int i = 0; i < 4; i++) { // where the line of sight goes through the spokes
    vec3 a = (uWI[i] * vec4(uCam, 1.)).xyz, b = mat3(uWI[i]) * dir; float t = (uFace[i] - a.x) / b.x; if (t < 0. || t > near || t > dist + .10 || b.x * uFace[i] > 0.) continue; vec3 q = a + b * t; if (length(q.yz) > uRad[i]) continue; near = t; L = q; k = i; D = a + b * ((sign(uFace[i]) * (abs(uFace[i]) + .017) * .25 - a.x) / b.x); }
  o = vec4(0.); if (k < 0 || uArc[k] < .012) return;
  float arc = uArc[k], j = ign(gl_FragCoord.xy, uFrame, .618034), own = 10. + float(k * 4); vec3 me = texelFetch(uCol, px, 0).rgb, sp = vec3(0.), gp = vec3(0.); float ns = 0., ng = 0., gw = 0.; bool spoke = abs(id - own - 1.) < .5, disc = abs(id - own - 2.) < .5;
  for (int i = 0; i < TAPS; i++) {
    float a = ((float(i) + j) / float(TAPS) * 2. - 1.) * arc; ivec2 t = ivec2(turnTo(k, L, a)); if (any(lessThan(t, ivec2(0))) || any(greaterThan(t, mx))) continue; float w = texelFetch(uVel, t, 0).w; vec3 c = min(texelFetch(uCol, t, 0).rgb, vec3(12.));
    if (tyre) { if (abs(w - own) < .5) { sp += c; ns++; } }
    else { if (abs(w - own - 1.) < .5) { sp += c; ns++; } else if (abs(w - own) > .5) ng++;
      if (spoke || disc) { t = ivec2(turnTo(k, D, a)); if (any(lessThan(t, ivec2(0))) || any(greaterThan(t, mx))) continue; w = texelFetch(uVel, t, 0).w; float g = abs(w - own - 2.) < .5 ? exp(-a * a * 6.) : abs(w - own - 3.) < .5 && spoke ? exp(-a * a * 90.) : 0.; gp += min(texelFetch(uCol, t, 0).rgb, vec3(12.)) * g; gw += g; } } // what is behind turns in a plane of its own, further in
  }
  if (tyre) { o = vec4(ns > 0. ? sp / ns : me, 1.); return; }
  vec3 bg = gw > 1e-3 ? gp / gw : spoke ? me * .5 : me; o = vec4(ns + ng > 0. ? (sp + bg * ng) / (ns + ng) : me, 1.);
}`;
export const lay = /* glsl */`
uniform sampler2D uSrc; out vec4 o; void main() { o = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); if (o.a < .5) discard; }`;

export const linear = base + /* glsl */`
out float o; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2; o = lin(min(min(texelFetch(uDep, p, 0).r, texelFetch(uDep, p + ivec2(1, 0), 0).r), min(texelFetch(uDep, p + ivec2(0, 1), 0).r, texelFetch(uDep, p + 1, 0).r))); }`;

export const gtao = base + /* glsl */`
uniform sampler2D uLin; out float o;
void main() {
  float z = texture(uLin, uv).r; o = 1.; if (z > 260.) return;
  vec3 P = vp(uv, z), N = normalize(mat3(uView) * dec(texture(uNor, uv).xy)), V = normalize(-P); vec2 res = uRes * .5; const float R = 1.7; float px = min(R * uProj.y * .5 / z * res.y, 72.); if (px < 1.2) return;
  float n1 = ign(gl_FragCoord.xy, uFrame, .754878), n2 = ign(gl_FragCoord.yx, uFrame, .569840), a = 0.;
  for (int s = 0; s < 2; s++) {
    float f = (float(s) + n1) * PI / 2.; vec2 om = vec2(cos(f), sin(f)); vec3 dir = vec3(om, 0.), ax = normalize(cross(dir, V)), pn = N - ax * dot(N, ax); float pl = max(length(pn), 1e-4); vec3 ort = dir - dot(dir, V) * V;
    float cn = sat(dot(pn, V) / pl), n = sign(dot(ort, pn)) * acos(cn), h0 = -1., h1 = -1.;
    for (int j = 0; j < 4; j++) {
      float t = (float(j) + n2) / 4.; t = t * t + .02; vec2 of = om * t * px / res;
      vec2 ua = uv + of, ub = uv - of; vec3 da = vp(ua, texture(uLin, ua).r) - P, db = vp(ub, texture(uLin, ub).r) - P; float la = length(da), lb = length(db);
      h1 = max(h1, mix(dot(da / la, V), -1., sat((la - R * .35) / (R * .65)))); h0 = max(h0, mix(dot(db / lb, V), -1., sat((lb - R * .35) / (R * .65))));
    }
    float a0 = n + clamp(-acos(h0) - n, -PI * .5, PI * .5), a1 = n + clamp(acos(h1) - n, -PI * .5, PI * .5);
    a += pl * .25 * ((-cos(2. * a0 - n) + cn + 2. * a0 * sin(n)) + (-cos(2. * a1 - n) + cn + 2. * a1 * sin(n)));
  }
  o = mix(pow(sat(a * .5), 1.35), 1., smoothstep(160., 260., z));
}`;

export const aoBlur = base + /* glsl */`
uniform sampler2D uLin, uAO; uniform vec2 uDir; out float o;
void main() { float z = texture(uLin, uv).r, s = 0., w = 0.; vec2 px = uDir * 2. / uRes; for (int i = -2; i <= 2; i++) { vec2 u = uv + px * float(i); float k = exp(-abs(texture(uLin, u).r - z) * 6. / max(z * .06, .3)) * (3. - abs(float(i))); s += texture(uAO, u).r * k; w += k; } o = s / w; }`;

export const ssr = base + light + /* glsl */`
uniform sampler2D uLin, uHist, uM1, uM2, uM3, uM4; uniform float uFresh; uniform int uN; out vec4 o; // uN: steps on damp ground; a puddle takes twice as many, STEPS, or the tops of far things fall between two of them
vec3 blurred(vec2 u, float l) { vec3 a, b; if (l < 1.) { a = texture(uHist, u).rgb; b = texture(uM1, u).rgb; } else if (l < 2.) { a = texture(uM1, u).rgb; b = texture(uM2, u).rgb; } else if (l < 3.) { a = texture(uM2, u).rgb; b = texture(uM3, u).rgb; } else { a = texture(uM3, u).rgb; b = texture(uM4, u).rgb; } return mix(a, b, min(l - min(floor(l), 3.), 1.)); }
// Every other pixel, like the squares of a chessboard, and the other half on the next frame.
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); vec2 fc = vec2(float(px.x * 2 + ((px.y + int(uFrame)) & 1)) + .5, gl_FragCoord.y), st0 = fc / uRes;
  vec4 q = texture(uNor, st0); o = vec4(0.); if (q.a < .004) return;
  float z = lin(texture(uDep, st0).r); vec3 P = vp(st0, z), Nw = dec(q.xy), N = normalize(mat3(uView) * Nw), V = normalize(P); float rough = q.z, nr = float((px.x & 1) + (px.y & 3) * 2) + 8. * floor(uFrame * .5), nz = fract(nr * .754878 + ign(fc) * .05), n2 = fract(nr * .569840 + ign(fc.yx) * .05); // eight directions laid out in blocks of 2 by 4, others on the next turn. On rough ground the mean of such a block is taken
  // a little spread along the surface keeps damp tarmac streaky instead of blurry
  float a = rough * rough; float ph = 6.2832 * n2, ct = sqrt((1. - nz) / (1. + (a * a - 1.) * nz)), st = sqrt(1. - ct * ct); vec3 T = normalize(cross(abs(N.x) < .9 ? vec3(1, 0, 0) : vec3(0, 1, 0), N)), B = cross(N, T);
  vec3 H = normalize(mix(N, T * st * cos(ph) + B * st * sin(ph) + N * ct, .75)), R = reflect(V, H); if (dot(R, N) < .01) R = reflect(V, N);
  vec3 Rw = transpose(mat3(uView)) * R; vec3 env = envAt(vec3(Rw.x, max(Rw.y, .005), Rw.z), rough, 1.);
  float hit = 0., t = 0., dist = 0., js = mix(.5, nz, smoothstep(.03, .10, rough)); vec2 hu = st0; // in a puddle neighbours look at the same distances, or a grid shows
  #if STEPS > 0
  vec3 S = P + N * (.012 + z * .0012); float mx = 170.; if (S.z + R.z * mx > -.2) mx = (-.2 - S.z) / R.z;
  vec3 E = S + R * mx; vec2 s0 = (S.xy * uProj.xy / -S.z) * .5 + .5, s1 = (E.xy * uProj.xy / -E.z) * .5 + .5, ds = s1 - s0; float k0 = 1. / -S.z, k1 = 1. / -E.z, tm = 1.;
  if (abs(ds.x) > 1e-5) tm = min(tm, ((ds.x > 0. ? 1. : 0.) - s0.x) / ds.x); if (abs(ds.y) > 1e-5) tm = min(tm, ((ds.y > 0. ? 1. : 0.) - s0.y) / ds.y);
  float pt = 0., pz = -S.z;
  int NS = int(float(uN) * (rough < .12 ? mix(2., 1., smoothstep(.05, .12, rough)) : mix(1., .45, smoothstep(.12, .32, rough)))); for (int i = 0; i < STEPS; i++) { if (i >= NS) break;
    t = tm * pow((float(i) + .35 + js * .65) / float(NS), 1.7); vec2 u = s0 + ds * t; float rz = 1. / mix(k0, k1, t), dz = rz - texture(uLin, u).r;
    if (dz > 0. && dz < max(.35 + rz * .012, abs(rz - pz) * 1.6)) {
      float lo = pt, hi = t; for (int k = 0; k < 5; k++) { float m = (lo + hi) * .5; vec2 v = s0 + ds * m; if (1. / mix(k0, k1, m) > texture(uLin, v).r) hi = m; else lo = m; }
      hu = s0 + ds * hi; dist = length(vp(hu, 1. / mix(k0, k1, hi)) - P); hit = 1.; break;
    }
    pt = t; pz = rz;
  }
  if (hit > 0.) { vec2 e = smoothstep(vec2(0.), vec2(.05, .03), hu) * smoothstep(vec2(0.), vec2(.05, .10), 1. - hu); hit = e.x * e.y * smoothstep(170., 110., dist) * (1. - uFresh); }
  #endif
  vec3 c = env;
  if (hit > 0.) { vec2 pu = hu - texture(uVel, hu).xy; float hz = max(texture(uLin, hu).r, 1.), r = a * 1.1 * dist * uProj.y * .5 * uRes.y / hz; c = mix(env, min(blurred(pu, clamp(log2(max(r, 1.)), 0., 4.)), vec3(14.)), hit); }
  o = vec4(c, 1.);
}`;

export const shafts = base + light + /* glsl */`
uniform sampler2D uLin; uniform int uN; out vec4 o;
float one(vec3 p) { for (int i = 1; i < 3; i++) { vec3 c = (uSM[i] * vec4(p, 1.)).xyz; if (all(greaterThan(c, vec3(.01, .01, 0.))) && all(lessThan(c, vec3(.99, .99, 1.)))) return texture(uShadow, vec3((c.x + float(i)) / 3., c.y, c.z - .001)); } return 1.; }
void main() {
  o = vec4(1.);
  #if STEPS > 0
  float z = min(texture(uLin, uv).r, 210.); vec3 d = wdir(uv); float L = z / max(dot(d, -vec3(uView[0].z, uView[1].z, uView[2].z)), .2), s = 0., w = 0., j = ign(gl_FragCoord.xy, uFrame, .618034);
  for (int i = 0; i < STEPS; i++) { if (i >= uN) break; float t = (float(i) + j) / float(uN); t = t * mix(t, 1., .35) * L; float k = exp(-t * .009) * (.35 + t * .012); s += one(uCam + d * t) * k; w += k; }
  o = vec4(s / w);
  #endif
}`;

export const fogFn = /* glsl */`
uniform vec4 uFog; uniform vec4 uBank; // density, height falloff, sun gain, base height | dust bank: xyz centre, w strength
vec4 fogAt(vec3 p, float vis) {
  vec3 v = p - uCam; float L = length(v); vec3 d = v / max(L, 1e-3); float y0 = uCam.y - uFog.w, k = uFog.y, dy = d.y * L; float od = uFog.x * exp(-max(y0, 0.) * k) * (abs(dy * k) > 1e-3 ? (1. - exp(-dy * k)) / (dy * k) : 1.) * L;
  vec3 oc = uCam - uBank.xyz; float b = dot(oc, d), R = 60., c = dot(oc, oc) - R * R, h = b * b - c; if (h > 0. && uBank.w > 0.) { h = sqrt(h); float n = max(-b - h, 0.), f = min(-b + h, L); if (f > n) { float x = f - n; od += uBank.w * x * x * (3. * R - x) / (4. * R * R * R) * 2.; } }
  float T = exp(-max(od, 0.)), mu = dot(d, uSun), g = .74; float hg = (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5) * .08; vec3 amb = mix(sky(normalize(vec3(d.x, .035, d.z)), 5.), sky(vec3(0., 1., 0.), 6.), .22) * .92;
  vec3 col = amb * mix(.62, 1., vis) + uSunCol * (hg * uFog.z + .035) * vis; return vec4(col * (1. - T), T);
}
`;

export const compose = base + light + fogFn + /* glsl */`
uniform sampler2D uAO, uSSR, uFogT; uniform float uAOn; uniform mat4 uUnder; out vec4 o;
float soft(vec2 p, vec2 h, float b) { vec2 q = smoothstep(-b, b, h - abs(p)); return q.x * q.y; }
float through(vec3 k, vec3 r) { vec3 a = (vec3(-1., .05, -2.35) - k) / r, b = (vec3(1., .86, 2.35) - k) / r, n = min(a, b), f = max(a, b); return max(0., min(min(f.x, f.y), f.z) - max(max(max(n.x, n.y), n.z), 0.)); } // how much of the car lies in this direction
vec3 mirror(float rough) {
  ivec2 p = ivec2(gl_FragCoord.xy), mx = textureSize(uSSR, 0) - 1; float k = smoothstep(.02, .05, rough); vec3 c = vec3(0.);
  if (k < 1.) { // smooth: this frame's own rays, and between them the mean of the four around
    bool own = (p.x & 1) == ((p.y + int(uFrame)) & 1); int h = p.x >> 1; { vec4 s = own ? texelFetch(uSSR, ivec2(h, p.y), 0) * 4. + texelFetch(uSSR, ivec2(max(h - 1, 0), p.y), 0) + texelFetch(uSSR, ivec2(min(h + 1, mx.x), p.y), 0) + texelFetch(uSSR, ivec2(h, max(p.y - 2, 0)), 0) + texelFetch(uSSR, ivec2(h, min(p.y + 2, mx.y)), 0) : texelFetch(uSSR, ivec2(max(p.x - 1, 0) >> 1, p.y), 0) + texelFetch(uSSR, ivec2(min((p.x + 1) >> 1, mx.x), p.y), 0) + texelFetch(uSSR, ivec2(p.x >> 1, min(p.y + 1, mx.y)), 0) + texelFetch(uSSR, ivec2(p.x >> 1, max(p.y - 1, 0)), 0); c = s.rgb / max(s.a, 1.); } }
  if (k > 0.) { // rough: two readings on the seams between texels give the mean of a whole block of eight
    vec2 px = 1. / vec2(mx + 1); float x = float((p.x + 1) >> 1); vec4 s = texture(uSSR, vec2(x, float(p.y)) * px) + texture(uSSR, vec2(x, float(p.y) + 2.) * px); if (rough > .2) s += texture(uSSR, vec2(x - 2., float(p.y)) * px) + texture(uSSR, vec2(x - 2., float(p.y) + 2.) * px) + texture(uSSR, vec2(x + 2., float(p.y)) * px) + texture(uSSR, vec2(x + 2., float(p.y) + 2.) * px); /* whole blocks again: half a block would show as lines */ if (s.a > .01) c = mix(c, s.rgb / s.a, k); }
  return c;
}
void main() {
  vec4 c = texture(uCol, uv), q = texture(uNor, uv); float d = texture(uDep, uv).r, z = lin(d); vec3 col = c.rgb, dir = wdir(uv);
  if (uAOn > .5 && d < 1.) { float a = texture(uAO, uv).r; vec3 m = max(vec3(a), a * a * .3 + a * .7 + (1. - a) * vec3(.10, .075, .06)); col *= mix(vec3(1.), m, clamp(c.a * 1.15 + .12, 0., 1.)); }
  vec4 wp = uInv * vec4(uv * 2. - 1., d * 2. - 1., 1.); vec3 p = wp.xyz / wp.w; float free = 1.;
  if (uAOn < .5 && d < 1.) { // without the finer passes the car would seem to float, so its box shades the road below it and stands in the reflections
    vec3 k = (uUnder * vec4(p, 1.)).xyz; if (abs(k.x) < 4.5 && abs(k.z) < 7. && k.y < .13 && k.y > -3.) {
      float s = max(soft(k.xz, vec2(.88, 2.15), .26) * .85, soft(k.xz, vec2(1.02, 2.3), 1.) * .4) * smoothstep(-1.4, .02, k.y); col *= 1. - s * mix(.4, .95, c.a);
      mat3 m = mat3(uUnder); free = (1. - .92 * smoothstep(0., 1.3, through(k, m * reflect(dir, dec(q.xy))))) * (1. - .62 * smoothstep(0., .9, through(k, m * uSun))) * (1. - s); } }
  if (q.a > .004) { vec3 n = dec(q.xy); float F0 = q.a >= 1. ? q.a - 1. : q.a; vec2 e = ab(q.z, sat(dot(n, -dir))); float occ = uAOn > .5 ? mix(1., texture(uAO, uv).r, .55) : 1.; col += mirror(q.z) * (F0 * e.x + e.y) * (q.a >= 1. ? 1. : occ) * free; }
  float v = texture(uFogT, uv).r; if (d >= 1.) { p = uCam + dir * 1400.; vec4 f = fogAt(p, v); float k = smoothstep(.32, -.02, dir.y) * .55; col = mix(col, col * f.a + f.rgb, k); } else { vec4 f = fogAt(p, v); col = col * f.a + f.rgb; }
  o = vec4(col, 0.); // alpha: how much of a pixel only this frame knows about, set by the sparks
}`;

export const over = base + /* glsl */`
uniform sampler2D uP, uLin; uniform vec2 uPR; out vec4 o;
// The smoke is drawn small. Along an outline only the small texels at this pixel's own distance count, or a pale rim would run round every tree.
void main() {
  vec2 px = .5 / uPR; vec4 a = texture(uP, uv - px), b4 = texture(uP, uv + px), c = texture(uP, uv + vec2(px.x, -px.y)), d = texture(uP, uv + vec2(-px.x, px.y)); o = (a + b4 + c + d) * .25; if (o.a < .002 && o.r + o.g < .002) { o = vec4(0.); return; }
  float z = lin(texture(uDep, uv).r), near = min(texture(uLin, uv - px * 2.).r, texture(uLin, uv + px * 2.).r), far = max(texture(uLin, uv + vec2(2., -2.) * px).r, texture(uLin, uv + vec2(-2., 2.) * px).r); if (abs(near / z - 1.) + abs(far / z - 1.) < .12) return; // no outline here
  vec2 q = uv * uPR - .5, f = fract(q); ivec2 b = ivec2(floor(q)), mx = ivec2(uPR) - 1, ml = textureSize(uLin, 0) - 1; vec4 s = vec4(0.); float w = 0.;
  for (int i = 0; i < 9; i++) { ivec2 e = ivec2(i % 3 - (f.x < .5 ? 1 : 0), i / 3 - (f.y < .5 ? 1 : 0)), t = clamp(b + e, ivec2(0), mx); vec2 r = (vec2(e) - f) / 1.5; float zs = texelFetch(uLin, min(ivec2((vec2(t) + .5) / uPR * vec2(ml + 1)), ml), 0).r, k = max(1. - dot(r, r), .02) / (.03 + abs(1. / zs - 1. / z) * z); s += texelFetch(uP, t, 0) * k; w += k; }
  o = s / w; }`;

export const taa = base + /* glsl */`
uniform sampler2D uHist; uniform float uReset, uStill; uniform vec2 uOut; out vec4 o; // still: no motion blur follows, so more frames are averaged
vec3 yc(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); } vec3 rg(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
vec3 tm(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b))); } vec3 itm(vec3 c) { return c / max(1. - max(c.r, max(c.g, c.b)), .004); }
vec3 cubic(vec2 u) {
  vec2 p = u * uOut, c = floor(p - .5) + .5, f = p - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, t0 = (c - 1.) / uOut, t3 = (c + 2.) / uOut, t12 = (c + w2 / w12) / uOut;
  vec4 s = vec4(texture(uHist, vec2(t12.x, t0.y)).rgb, 1.) * w12.x * w0.y + vec4(texture(uHist, vec2(t0.x, t12.y)).rgb, 1.) * w0.x * w12.y + vec4(texture(uHist, t12).rgb, 1.) * w12.x * w12.y + vec4(texture(uHist, vec2(t3.x, t12.y)).rgb, 1.) * w3.x * w12.y + vec4(texture(uHist, vec2(t12.x, t3.y)).rgb, 1.) * w12.x * w3.y; return max(s.rgb / s.a, vec3(0.));
}
void main() {
  vec2 q = uv * uRes + uJit; ivec2 c0 = ivec2(floor(q)), mx = ivec2(uRes) - 1; vec3 s = vec3(0.), m1 = vec3(0.), m2 = vec3(0.); float w = 0., gw = 0., nd = 2., best = 0., now = 0.; ivec2 np = c0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 t = clamp(c0 + ivec2(x, y), ivec2(0), mx); vec4 c4 = texelFetch(uCol, t, 0); vec3 c = yc(tm(c4.rgb)); vec2 e = vec2(c0 + ivec2(x, y)) + .5 - q; float k = exp(-2.6 * dot(e, e)); s += c * k; w += k; now += c4.a * k; best = max(best, k); float g = exp(-1.1 * dot(e, e)); gw += g; m1 += c * g; m2 += c * c * g; // weighted by distance: an equal share for all nine would change in steps and show as blocks
     if (((x + y) & 1) == 0) { float d = texelFetch(uDep, t, 0).r; if (d < nd) { nd = d; np = t; } } }
  float keep = texelFetch(uNor, np, 0).a >= 1. ? 0. : 1.; s /= w; m1 /= gw; vec3 sd = sqrt(max(m2 / gw - m1 * m1, vec3(0.))); vec2 v = texelFetch(uVel, np, 0).xy; float sp = length(v * uOut);
  // on a continuous surface the speed is read between the texels: one value per texel would look the past up in steps and weave a pattern into the road
  vec2 b = q - .5, bf = fract(b); ivec2 b0 = ivec2(floor(b)); vec2 vb = mix(mix(texelFetch(uVel, clamp(b0, ivec2(0), mx), 0).xy, texelFetch(uVel, clamp(b0 + ivec2(1, 0), ivec2(0), mx), 0).xy, bf.x), mix(texelFetch(uVel, clamp(b0 + ivec2(0, 1), ivec2(0), mx), 0).xy, texelFetch(uVel, clamp(b0 + 1, ivec2(0), mx), 0).xy, bf.x), bf.y), df = (vb - v) * uOut; float lim = .12 * sp + .4; if (dot(df, df) < lim * lim) v = vb;
  vec2 h = uv - v;
  if (uReset > .5 || any(lessThan(h, vec2(0.))) || any(greaterThan(h, vec2(1.)))) { o = vec4(itm(max(rg(s), vec3(0.))), keep); return; }
  vec3 p = yc(tm(cubic(h))), e = sd * mix(1.35, 1., sat(sp / 30.)) + .002, dv = p - m1, u = abs(dv / e); float k = max(u.x, max(u.y, u.z)); if (k > 1.) p = m1 + dv / k;
  float al = mix(.07, mix(.15, .10, uStill), sat(sp / 40.)) * mix(.55, 1.15, best); al = mix(al, .7, sat(now / w)); o = vec4(itm(max(rg(mix(p, s, al)), vec3(0.))), keep);
}`;

export const tileMax = base + /* glsl */`
uniform float uAmt, uCarK; uniform vec2 uOut; out vec4 o; // the car keeps only part of its own blur: whoever films it pans along with it
void main() { vec2 b = 0. * uv, px = 24. / uOut; float m = 0.; for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) { vec4 q = texture(uVel, uv + (vec2(x, y) / 5. - .4) * px); vec2 v = q.xy * uOut * uAmt * (q.w > 8.5 ? uCarK : 1.); float l = dot(v, v); if (l > m) { m = l; b = v; } } float l = sqrt(m), mx = uOut.y * .042; o = vec4(l > mx ? b * mx / l : b, 0., 1.); }`;

export const tileSpread = /* glsl */`
uniform sampler2D uV; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uV, 0) - 1; vec2 b = vec2(0.); float m = -1.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 v = texelFetch(uV, clamp(p + ivec2(x, y), ivec2(0), s), 0).xy; float l = dot(v, v); if (l > m) { m = l; b = v; } } o = vec4(b, 0., 1.); }`;

export const motion = base + /* glsl */`
uniform sampler2D uSrc, uV; uniform vec2 uOut; uniform float uAmt, uCarK; out vec3 o;
float soft(float a, float b) { return sat(1. - (a - b) / (.02 * min(a, b) + .05)); } // 1 where a is no further away than b
vec2 sz(vec4 t) { return vec2(max(min(length(t.xy * uOut) * uAmt * (t.w > 8.5 ? uCarK : 1.), uOut.y * .042), .5), t.z); } // speed on screen, distance
const float SQ[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
void main() { // the samples are shifted in squares of 4 by 4 pixels, and the last pass takes the mean of such a square: no grain is left
  ivec2 g4 = ivec2(gl_FragCoord.xy) & 3; float j = (SQ[g4.y * 4 + g4.x] + .5) / 16.; vec2 vm = texture(uV, uv + (vec2(j, (SQ[g4.x * 4 + 3 - g4.y] + .5) / 16.) - .5) * 14. / uOut).xy; vec3 c = texture(uSrc, uv).rgb; float lm = length(vm); if (lm < .75) { o = c; return; }
  // The speeds are stored in the smaller picture and shifted by its jitter. Nine of them tell whether an outline runs through this pixel, and how much of it the nearer thing covers.
  vec2 q = uv * uRes + uJit; ivec2 b = ivec2(floor(q)), mx = ivec2(uRes) - 1; vec2 a[9], c0 = vec2(0.); float k[9], kw = 0., zn = 1e9, zf = 0., keep = 0.;
  for (int i = 0; i < 9; i++) { ivec2 t = b + ivec2(i % 3 - 1, i / 3 - 1); vec2 e = vec2(t) + .5 - q; a[i] = sz(texelFetch(uVel, clamp(t, ivec2(0), mx), 0)); k[i] = exp(-1.5 * dot(e, e)); kw += k[i]; c0 += a[i] * k[i]; zn = min(zn, a[i].y); zf = max(zf, a[i].y); } c0 /= kw;
  if (zf > zn * 1.05 + .06) { float cn = 0., sn = 0., sf = 0., lim = mix(zn, zf, .35); for (int i = 0; i < 9; i++) if (a[i].y <= lim) { cn += k[i]; sn += a[i].x * k[i]; } else sf += a[i].x * k[i]; sn /= max(cn, 1e-4); sf /= max(kw - cn, 1e-4); cn /= kw; if (cn > .985) c0 = vec2(sn, zn); else { c0 = vec2(sf, zf); keep = smoothstep(.06, .94, cn) * (1. - smoothstep(.15, .6, sn / max(sf, 1.))); } }
  float z = c0.y, lc = c0.x, w = max(1. / lc, .02); vec3 s = c * w; vec2 off = uJit / uRes; float gap = 2. * lm / float(TAPS), open = smoothstep(gap, gap * 2., lc); // something slow in front of something fast keeps a clean edge: the samples lie too far apart to soften it evenly
  for (int i = 0; i < TAPS; i++) { float t = mix(-1., 1., (float(i) + j) / float(TAPS)); vec2 of = vm * t; vec2 u = uv + of / uOut; vec2 cs = sz(texture(uVel, u + off)); float T = length(of), zs = cs.y, ls = cs.x; // a nearer thing spreads as far as it moves itself; what lies behind shows as far as this pixel moves
    float a = soft(zs, z) * sat(1. - T / ls) + soft(z, zs) * sat(1. - T / lc) + (1. - smoothstep(.95 * ls, 1.05 * ls, T)) * (1. - smoothstep(.95 * lc, 1.05 * lc, T)) * 2.; a *= mix(open, 1., soft(zs, z)); s += min(texture(uSrc, u).rgb, vec3(24.)) * a; w += a; }
  o = mix(s / w, c, keep);
}`;

export const copy = /* glsl */`
uniform sampler2D uSrc; out vec4 o; void main() { o = texture(uSrc, uv); }`;

export const down = /* glsl */`
uniform sampler2D uSrc; uniform vec2 uPx; uniform float uFirst; out vec3 o; vec3 t(float x, float y) { return min(texture(uSrc, uv + vec2(x, y) * uPx).rgb, vec3(50.)); } float k(vec3 c) { return 1. / (1. + max(c.r, max(c.g, c.b))); }
void main() {
  vec3 a = t(-2., 2.), b = t(0., 2.), c = t(2., 2.), d = t(-2., 0.), e = t(0., 0.), f = t(2., 0.), g = t(-2., -2.), h = t(0., -2.), i = t(2., -2.), j = t(-1., 1.), l = t(1., 1.), m = t(-1., -1.), n = t(1., -1.);
  if (uFirst > .5) { vec3 g0 = (a + b + d + e) * .25, g1 = (b + c + e + f) * .25, g2 = (d + e + g + h) * .25, g3 = (e + f + h + i) * .25, g4 = (j + l + m + n) * .25; float w0 = k(g0) * .125, w1 = k(g1) * .125, w2 = k(g2) * .125, w3 = k(g3) * .125, w4 = k(g4) * .5; o = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4); }
  else o = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + l + m + n) * .125;
}`;
export const up = /* glsl */`
uniform sampler2D uSrc, uAdd; uniform vec2 uPx; uniform float uK; out vec3 o; vec3 t(float x, float y) { return texture(uSrc, uv + vec2(x, y) * uPx).rgb; }
void main() { vec3 s = (t(-1., 1.) + t(1., 1.) + t(-1., -1.) + t(1., -1.) + 2. * (t(0., 1.) + t(-1., 0.) + t(1., 0.) + t(0., -1.)) + 4. * t(0., 0.)) / 16.; o = mix(texture(uAdd, uv).rgb, s, uK); }`;

export const final = /* glsl */`${tone}
uniform sampler2D uSrc, uBloom, uVel; uniform vec2 uOut, uShift; uniform vec2 uAmt; // how much of the motion was blurred: the world's, the car's
uniform float uBloomK, uExp, uTime, uSharp; uniform vec4 uFx, uSunS, uFade; out vec4 o; // fx: aberration, vignette, bars, shock | sun: uv, visible, aspect
vec3 S(vec2 u) { return texture(uSrc, u).rgb; }
float run(vec2 u) { vec4 q = texture(uVel, u + uShift); return smoothstep(1., 4.5, length(q.xy * uOut) * (q.w > 8.5 ? uAmt.y : uAmt.x)); }
void main() {
  vec2 c = uv - .5; float r2 = dot(c, c); vec2 u = uv; if (uFx.w > 0.) u += c * uFx.w * .03 * sin(length(c) * 30. - uTime * .6); vec2 a = c * r2 * uFx.x, px = 1. / uOut; vec3 col = S(u); if (uFx.x > 0.) { col.r = S(u + a).r; col.b = S(u - a).b; }
  vec3 n = S(u + vec2(0., px.y)), s = S(u - vec2(0., px.y)), e = S(u + vec2(px.x, 0.)), w = S(u - vec2(px.x, 0.)), mn = min(min(n, s), min(e, w)), mxx = max(max(n, s), max(e, w)); vec3 am = sqrt(sat(min(mn, 2. - min(mxx, vec3(2.))) / max(mxx, vec3(1e-3)))) * uSharp; vec2 bx[4] = vec2[4](u - .5 * px, u + vec2(1.5, -.5) * px, u + vec2(-.5, 1.5) * px, u + 1.5 * px); float fast = 0.; if (uAmt.x > 0.) { fast = run(u); for (int i = 0; i < 4; i++) fast = max(fast, run(bx[i])); } am *= 1. - fast; col = max((col + (n + s + e + w) * am) / (1. + 4. * am), vec3(0.));
  if (fast > 0.) col = mix(col, (S(bx[0]) + S(bx[1]) + S(bx[2]) + S(bx[3])) * .25, fast);
  vec3 b = texture(uBloom, u).rgb; col = mix(col, b, uBloomK);
  if (uSunS.z > 0.) { vec2 d = (uv - uSunS.xy) * vec2(uSunS.w, 1.); float l = length(d); col += vec3(1., .72, .45) * uSunS.z * (.10 * exp(-l * 3.2) + .05 * smoothstep(.012, .0, abs(l - .34)) * exp(-abs(d.y) * 2.)); vec2 g = -(uSunS.xy - .5) * .6 + .5; col += vec3(.35, .55, .5) * uSunS.z * .035 * smoothstep(.10, .06, length((uv - g) * vec2(uSunS.w, 1.))); }
  col *= uExp * mix(1., smoothstep(.95, .12, r2 * 1.35), uFx.y); col = grade(col); float l = lum(col);
  float gr = h21(gl_FragCoord.xy + fract(uTime * .618) * 911.) - .5; col += gr * .012 * (1. - l * .6);
  col = mix(col, uFade.rgb, uFade.a); if (uFx.z > 0.) col *= step(uFx.z, uv.y) * step(uFx.z, 1. - uv.y); o = vec4(col, 1.);
}`;
