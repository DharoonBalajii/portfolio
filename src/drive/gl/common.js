// Shared GLSL. Everything in the world is lit by the same few functions so it sits together.

export const head = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2DShadow; precision highp samplerCube;
#define PI 3.14159265
#define sat(x) clamp(x, 0., 1.)
uniform mat4 uJVP, uVP, uPVP; uniform vec3 uCam, uCV, uEye, uAim; uniform float uT, uPT, uTick; uniform vec2 uRes; // uCV how fast the camera moves, uEye just in front of it, uAim a step on towards the car | world time now and one frame ago, frames drawn
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float ign(vec2 p, float n, float k) { return fract(ign(p) + n * k); } // moves on by a golden share each frame, so the frames that are averaged fill the gaps evenly and leave no pattern
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 h13(float p) { vec3 q = fract(vec3(p) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
uniform sampler2D uNoise; // r: four octaves, g and b: single octaves. It repeats every 32 units
float vn(vec2 p) { return texture(uNoise, p * .03125).g; }
float fbm(vec2 p) { return texture(uNoise, p * .03125).r; }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
`;

/** Vertex helpers: road coordinates to world, rotation, and when each patch of road breaks. */
export const vert = /* glsl */`
uniform sampler2D uBreak, uRoute; uniform float uLen;
const float G = 9.8;
mat3 axisRot(vec3 a, float g) { float c = cos(g), s = sin(g), k = 1. - c; return mat3(c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s, a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k); }
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec4 rt(int i) { i = clamp(i, 0, 4900); return texelFetch(uRoute, ivec2(i & 1023, i >> 10), 0); }
/** World position of (metres along, metres right, metres up); a returns the heading there. */
vec3 road(vec3 p, out float a) { float c = clamp(p.x, 0., 4899.99); int i = int(c); vec4 m = mix(rt(i), rt(i + 1), c - float(i)); a = m.w; float sn = sin(a), cs = cos(a); return vec3(m.x - cs * p.y - sn * (p.x - c), m.y + p.z, m.z - sn * p.y + cs * (p.x - c)); }
vec3 roadUp(float s) { int i = int(clamp(s, 1., 4898.)); vec4 a = rt(i - 1), b = rt(i + 1); return normalize(vec3(sin(a.w) * (b.y - a.y) * .5, 1., -cos(a.w) * (b.y - a.y) * .5)); }
float breakAt(vec2 q) { return texelFetch(uBreak, ivec2(clamp(int(q.x / uLen * 2048.), 0, 2047), clamp(int(q.y / 4. + 8.), 0, 15)), 0).x; }
/** Turns a heading into a rotation of things that face along the road. */
vec3 turn(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.z, v.y, s * v.x + c * v.z); }
`;

export const gout = /* glsl */`
layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oNor; layout(location = 2) out vec4 oVel;
in vec4 vCur, vPrev;
vec2 oct(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); return n.z >= 0. ? n.xy : (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.); }
void emit(vec3 col, float amb, vec3 n, float rough, float refl) {
  oCol = vec4(min(col, vec3(60.)), sat(amb)); oNor = vec4(oct(n), rough, refl);
  oVel = vec4((vCur.xy / vCur.w - vPrev.xy / vPrev.w) * .5, 1. / gl_FragCoord.w, 1.); // motion, and distance from the camera
}
`;

/** How light meets a surface. The car on the portfolio page is lit with these same functions, so that it looks alike on both sides of the glass. */
export const optics = /* glsl */`
uniform vec3 uSun, uSunCol, uSH[9];
vec3 irr(vec3 n) {
  return max(vec3(0.), uSH[0] * .282095 + uSH[1] * .488603 * n.y + uSH[2] * .488603 * n.z + uSH[3] * .488603 * n.x + uSH[4] * 1.092548 * n.x * n.y + uSH[5] * 1.092548 * n.y * n.z
    + uSH[6] * .315392 * (3. * n.z * n.z - 1.) + uSH[7] * 1.092548 * n.x * n.z + uSH[8] * .546274 * (n.x * n.x - n.y * n.y));
}
float ggx(float nh, float a) { float d = nh * nh * (a * a - 1.) + 1.; return a * a / (PI * d * d); }
float vis(float nv, float nl, float a) { float k = a * .5 + .0001; return .25 / ((nv * (1. - k) + k) * (nl * (1. - k) + k)); }
vec2 ab(float r, float nv) { vec4 q = r * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; return vec2(-1.04, 1.04) * a + q.zw; }
struct Surf { vec3 p, n, v, alb, f0; float rough, metal, ao, open, sh; };
vec3 direct(Surf s, vec3 l, vec3 c) {
  float nl = dot(s.n, l); if (nl <= 0.) return vec3(0.); vec3 h = normalize(l + s.v); float nh = sat(dot(s.n, h)), nv = max(abs(dot(s.n, s.v)), .02), vh = sat(dot(s.v, h)), a = max(s.rough * s.rough, .0025);
  vec3 f = s.f0 + (1. - s.f0) * pow(1. - vh, 5.); return (s.alb * (1. - s.metal) * (1. - f) + f * min(ggx(nh, a) * vis(nv, nl, a) * PI, 40.)) * c * nl;
}
`;
/** Needs an envAt(direction, roughness, openness) that says what a surface reflects. */
export const surface = /* glsl */`
/** Lit colour in rgb, share of it that is ambient in a. more: light from further lamps. */
vec4 shade(Surf s, float specEnv, vec3 more) {
  vec3 d = direct(s, uSun, uSunCol * s.sh) + more;
  // light thrown back by sunlit fronts and the ground, strongest on faces turned away from the sun
  vec3 bounce = uSunCol * vec3(1., .84, .66) * (.030 * (1. - s.n.y) + .105 * sat(dot(s.n, normalize(vec3(-uSun.x, -.12, -uSun.z))) * .7 + .3)) * mix(.55, 1., s.open);
  vec3 amb = (irr(s.n) * mix(.42, 1., s.open) + bounce) * s.alb * (1. - s.metal) * s.ao;
  float nv = max(dot(s.n, s.v), .001); vec2 e = ab(s.rough, nv); float so = sat(pow(nv + s.ao, exp2(-16. * s.rough - 1.)) - 1. + s.ao);
  amb += envAt(reflect(-s.v, s.n), s.rough, mix(.45, 1., s.open)) * (s.f0 * e.x + e.y) * so * specEnv;
  vec3 c = d + amb; return vec4(c, lum(amb) / max(lum(c), 1e-4));
}
`;
export const light = /* glsl */`${optics}
uniform vec3 uGround; uniform sampler2D uSky; uniform samplerCube uCube; uniform float uCubeOn;
uniform sampler2DShadow uShadow; uniform mat4 uSM[3]; uniform vec4 uSMs; uniform vec4 uPL[4]; uniform vec3 uPLc[4]; uniform float uSunK;
vec3 sky(vec3 d, float lod) {
  float el = asin(clamp(d.y, -1., 1.)) / (PI * .5); vec2 uv = vec2(atan(d.x, d.z) / (2. * PI) + .5, sqrt(max(el, 0.)));
  vec3 s = textureLod(uSky, vec2(uv.x, clamp(uv.y, .004, .996)), lod).rgb; vec3 c = 6. * pow(s, vec3(2.2));
  return mix(c, uGround, smoothstep(.0, -.10, d.y));
}
const vec2 DISK[7] = vec2[7](vec2(0.26726, 0.00000), vec2(-0.34133, 0.31269), vec2(0.05224, -0.59533), vec2(0.43024, 0.56116), vec2(-0.78953, -0.13965), vec2(0.74790, -0.47577), vec2(-0.25014, 0.93059));
float shadowAt(vec3 p, vec3 n, vec2 fc) {
  for (int i = 0; i < 3; i++) {
    float k = i == 0 ? uSMs.x : i == 1 ? uSMs.y : uSMs.z;
    vec4 q = uSM[i] * vec4(p + n * k * (i == 0 ? 2.2 : 3.4), 1.); vec3 c = q.xyz;
    if (all(greaterThan(c, vec3(.012, .012, 0.))) && all(lessThan(c, vec3(.988, .988, 1.)))) {
      float a = ign(fc, uTick, .618034) * 6.2832, s = 0., r = (i == 0 ? 2.1 : i == 1 ? 1.5 : 1.2) * uSMs.w; mat2 M = mat2(cos(a), sin(a), -sin(a), cos(a)) * r; float z = c.z - .0006 * float(i + 1);
      for (int j = 0; j < 7; j++) { vec2 u = clamp(c.xy + M * DISK[j], .002, .998); s += texture(uShadow, vec3((u.x + float(i)) / 3., u.y, z)); }
      s /= 7.; if (i == 2) s = mix(s, 1., smoothstep(.40, .487, max(abs(c.x - .5), abs(c.y - .5)))); return s;
    }
  }
  return 1.;
}
vec3 points(Surf s) {
  vec3 o = vec3(0.);
  for (int i = 0; i < 4; i++) { if (uPL[i].w <= 0.) continue; vec3 d = uPL[i].xyz - s.p; float r2 = dot(d, d), w = uPL[i].w; float at = sat(1. - r2 / (w * w)); if (at <= 0.) continue; o += direct(s, d / sqrt(r2), uPLc[i] * at * at / (1. + r2 * 12. / (w * w))); }
  return o;
}
vec3 envAt(vec3 r, float rough, float open) {
#ifdef CUBE
  if (uCubeOn > .5) return textureLod(uCube, r, rough * 6.).rgb * open;
#endif
  return sky(normalize(r + vec3(0., .02, 0.)), rough * 7.) * open;
}
${surface}
vec4 shade(Surf s, float specEnv) { return shade(s, specEnv, points(s)); }
`;

/** From light to screen: the film curve and its colours. */
export const tone = /* glsl */`
vec3 agx(vec3 v) {
  v = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * v; v = clamp((log2(max(v, vec3(1e-10))) + 12.47393) / 16.5, 0., 1.);
  vec3 x2 = v * v, x4 = x2 * x2; v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232;
  v = pow(max(v, vec3(0.)), vec3(1.22)); float l = dot(v, vec3(.2126, .7152, .0722)); v = l + (v - l) * 1.34; v *= vec3(1.045, 1.02, .985);
  return clamp(mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * v, 0., 1.);
}
vec3 grade(vec3 col) { col = agx(col); float l = lum(col); col = mix(col, col * vec3(.90, 1.015, 1.06), sat(1. - l * 2.6) * .55); return mix(col, col * vec3(1.035, 1.0, .955), smoothstep(.45, .95, l) * .6); }
`;

/** Textures: two arrays, one lookup. */
export const tex = /* glsl */`
uniform sampler2DArray uA, uB;
vec3 bump(vec3 n, vec3 p, vec2 uv, vec2 t, float k) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 d1 = dFdx(uv), d2 = dFdy(uv); vec3 a = cross(dp2, n), b = cross(n, dp1); vec3 T = a * d1.x + b * d2.x, B = a * d1.y + b * d2.y; float m = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return normalize(n + (T * m * t.x + B * m * t.y) * k);
}
`;

export const fsq = /* glsl */`
precision highp float; in vec3 position; out vec2 uv; void main() { uv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }
`;
