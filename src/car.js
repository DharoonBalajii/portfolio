// The car from Pearl Run, lit for the portfolio: either a studio in the page's own colours, or the street it comes from.
// Everything is placed in view space, so the car can move from this page's camera to the game's without a seam.
import { Scene, Mesh, PerspectiveCamera, ShaderMaterial, PlaneGeometry, CubeTexture, LinearMipmapLinearFilter, Matrix3, Matrix4, Vector2, Vector3, Vector4, DoubleSide, CustomBlending, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { loadPack } from './drive/gl/pack.js';
import { optics, surface, tone } from './drive/gl/common.js';
import { WHEELS, PAINTS } from './drive/world/spec.js';
import { skin, tyreMark } from './drive/world/skin.js';

const vert = /* glsl */ `
precision highp float;
attribute vec4 aux;
varying vec3 vP, vN, vL, vLN; varying vec2 vUv; varying float vAo; flat varying int vMat;
void main(){
  vec4 p = modelViewMatrix * vec4(position, 1.);
  vP = p.xyz; vN = normalMatrix * normal; vL = position; vLN = normal; vUv = uv; vAo = aux.x / 255.; vMat = int(aux.y + .5);
  gl_Position = projectionMatrix * p;
}`;

const frag = /* glsl */ `
precision highp float;
varying vec3 vP, vN, vL, vLN; varying vec2 vUv; varying float vAo; flat varying int vMat;
uniform vec3 uTop, uBot, uGlow, uBase, uTint1, uTint2; uniform float uMetal, uCity, uMirror, uSide, uPane, uSeen; uniform vec4 uFloor; uniform vec4 uFx; // brake, lamps, reverse, glow
uniform samplerCube tSides; uniform float uBlur, uExp; uniform mat3 uWorld; uniform mat4 uBack; uniform vec3 uRay; uniform vec2 uRes; // the street's light, and how this view is turned in it
#define PI 3.14159265
#define sat(x) clamp(x, 0., 1.)
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
${optics}
vec3 envAt(vec3 r, float rough, float open){ vec3 c = textureLod(tSides, r, max(0., rough * 6. + uBlur)).rgb; return c * c * 12. * open; }
${surface}
${tone}
${skin}
vec3 lin(vec3 c){ return c * c * (c * .3 + .7); }
float hash(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float band(float x, float a, float b, float s){ return smoothstep(a - s, a + s, x) - smoothstep(b - s, b + s, x); }

// a photo studio in the page's colours: a long soft ceiling light, a tall strip at each side, a dark horizon that draws the shape
vec3 studio(vec3 r, float k){
  float s = mix(.03, .7, k); vec3 top = lin(uTop), bot = lin(uBot), glow = lin(uGlow);
  vec3 c = mix(bot * .55, top * 1.05, smoothstep(-.35 - s, .75 + s, r.y));
  c *= 1. - .72 * (1. - k * .7) * exp(-pow((r.y - .05) / (.13 + s * .6), 2.));
  vec2 q = r.xz / max(r.y, .05);
  c += glow * band(q.x, -.95, .75, s) * band(q.y, -3.2, 1.6, s) * smoothstep(.04, .30, r.y) * mix(3.4, 1.3, k);
  float az = atan(r.x, -r.z);
  c += glow * band(az, -2.05, -1.35, s * .6) * band(r.y, .02, .82, s * .5) * mix(1.9, .7, k);
  c += mix(glow, top, .5) * band(az, .95, 1.75, s * .6) * band(r.y, .06, .62, s * .5) * mix(1.3, .5, k);
  c *= mix(1., .42, smoothstep(.0, -.55, r.y));
  return c;
}
float lobe(vec3 N, vec3 V, vec3 L, float a){ vec3 H = normalize(V + L); float nh = max(dot(N, H), 0.), a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.1416 * d * d) * max(dot(N, L), 0.) * .25; }

// the portfolio: a photo studio
vec3 onPage(vec3 n, vec3 N, vec3 V, vec3 alb, vec3 f0, float rough, float metal, float coat, float ao, float wob){
  float nv = max(dot(N, V), 0.), a = rough * rough, so = sat(pow(nv + ao, 1. + a * 8.) - 1. + ao); vec3 F = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
  vec3 c = alb * (1. - metal) * studio(n, 1.) * ao * 1.05 + studio(reflect(-V, n), rough) * F * so * mix(1., .55, a);
  vec3 L = vec3(-.345, .788, .542), Lc = lin(uGlow) * 1.5; float nl = max(dot(n, L), 0.) * smoothstep(.15, .75, ao);
  c += Lc * (alb * (1. - metal) * nl * .32 + F * lobe(n, V, L, max(a, .03)) * smoothstep(.2, .7, ao));
  if (coat > 0.) { float Fc = (.045 + .955 * pow(1. - nv, 5.)) * coat, k = max(.0025, wob); c = c * (1. - Fc) + studio(reflect(-V, N), sqrt(k)) * Fc * sat(nv + ao * 1.4 - .4) + Lc * min(lobe(N, V, L, max(k, .012)), 6.) * .045 * coat * smoothstep(.2, .7, ao); }
  return c;
}
// how far a ray of sunlight runs through a box
float through(vec3 p, vec3 lo, vec3 hi){ vec3 a = (lo - p) / uRay, b = (hi - p) / uRay, n = min(a, b), f = max(a, b); return max(0., min(min(f.x, f.y), f.z) - max(max(max(n.x, n.y), n.z), 0.)); }
// the street: the same sums as in the game, fed with the light measured there
vec3 onStreet(vec3 n, vec3 N, vec3 V, vec3 alb, vec3 f0, float rough, float metal, float coat, float ao, float wob){
  n = uWorld * n; N = uWorld * N; V = uWorld * V; float nv = max(dot(N, V), 0.), sh = smoothstep(.02, .20, dot(N, uSun)); vec3 p = (uBack * vec4(vP, 1.)).xyz;
  sh *= 1. - smoothstep(.10, .38, through(p, vec3(-.88, .16, -1.95), vec3(.88, .70, 2.05)) + through(p, vec3(-.52, .70, -.70), vec3(.52, 1.04, .75))); // its own body stands in the way: the hull, the cabin on top, the lip under the tail
  sh *= 1. - smoothstep(.02, .08, through(p, vec3(-.80, .16, -2.30), vec3(.80, .405, -1.97)));
 
  Surf s = Surf(vec3(0.), n, V, alb, f0, rough, metal, ao, mix(.35, 1., smoothstep(0., .8, ao)), sh); vec3 c = shade(s, 1., vec3(0.)).rgb;
  if (coat > 0.) { float F = (.06 + .94 * pow(1. - nv, 4.6)) * coat, k = sqrt(max(.002, wob)); Surf t = Surf(s.p, N, V, vec3(0.), vec3(.06), k, 0., ao, 1., sh); c = c * (1. - F) + envAt(reflect(-V, N), k * .7, 1.) * F * max(sat(nv + ao - 1. + ao), ao * .35) + min(direct(t, uSun, uSunCol * sh) * coat, vec3(30.)); }
  return c;
}

void main(){
  if (uSeen < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > uSeen) discard;
  if (uSide * (vP.z - uPane) < 0.) discard; // while it crosses the glass, each half is drawn in its own layer
  vec3 V = normalize(-vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  vec3 dx = dFdx(N), dy = dFdy(N); float wob = min(.35, (dot(dx, dx) + dot(dy, dy)) * .5); // fine shapes far away: spread the highlight instead of sparkling
  float nv = max(dot(N, V), 0.), ao = vAo, rough = .5, metal = 0., coat = 0.; vec3 alb = vec3(.03), f0 = vec3(.04), em = vec3(0.), n = N;
  if (vMat == 0) {
    float fr = pow(1. - nv, 1.6); alb = mix(uBase, uTint1, fr * .55); alb = mix(alb, uTint2, pow(1. - nv, 3.5) * .55);
    vec3 sp = vec3(hash(floor(vL * 900.)), hash(floor(vL * 900.) + 7.), hash(floor(vL * 900.) + 19.)) - .5; n = normalize(N + sp * mix(.06, .01, uCity)); metal = uMetal; f0 = mix(vec3(.05), alb * 1.6, uMetal); rough = .36; coat = 1.;
  } else if (vMat == 1) {
    vec2 q = (abs(vLN.y) > .6 ? vL.xz : abs(vLN.x) > .6 ? vL.zy : vL.xy) * 170.; float px = sat(1.4 - length(fwidth(q)) * .9), tw = mix(.5, mod(floor(q.x) + floor(q.y), 4.) < 2. ? 1. : 0., px);
    alb = vec3(.014 + .012 * tw); f0 = vec3(.05); rough = mix(.34, .52, tw); coat = .8;
  } else if (vMat == 2) { alb = vec3(.012); rough = .18; f0 = vec3(.045); }
  else if (vMat == 3) { alb = vec3(.004, .006, .007); rough = .03; f0 = vec3(.055); }
  else if (vMat == 4 || vMat == 5 || vMat == 6 || vMat == 11) detail(vMat, vL, vLN, vUv, nv, alb, f0, rough, metal, ao, em);
  else if (vMat == 7) { alb = vec3(.62, .07, .03); rough = .3; coat = .7; }
  else if (vMat == 8) { alb = vec3(.25, .01, .01); rough = .12; em = mix(vec3(1., .045, .022) * mix(.9 + 5. * uFx.x, 1.5 + 9. * uFx.x, uCity), vec3(1.6, 1.5, 1.35), uFx.z * step(abs(vL.x), .34)); }
  else if (vMat == 9) { alb = vec3(.5); rough = .1; em = vec3(1., .93, .82) * mix(.8 + 6. * uFx.y, 1.2 + 9. * uFx.y, uCity); detail(9, vL, vLN, vUv, nv, alb, f0, rough, metal, ao, em); }
  else if (vMat == 10) { alb = vec3(.50, .47, .44); f0 = alb; metal = 1.; rough = .22; }
  else if (vMat == 12) { float fr = pow(1. - nv, 2.); alb = mix(vec3(.80, .76, .72), vec3(.80, .55, .60), fr); rough = .16; em = mix(vec3(1., .55, .45), vec3(.5, .85, .85), fr) * mix(.22, .35, uCity); coat = 1.; }
  else { float foot = length(fwidth(vL)); alb = mix(vec3(.010), uBase * .5, smoothstep(.003, .012, foot) * .75); rough = .85; ao *= .6; } // gaps between panels: softer once they are thinner than a pixel
  rough = sqrt(sat(rough * rough + wob));
  vec3 c = vec3(0.); if (uCity < 1.) c = onPage(n, N, V, alb, f0, rough, metal, coat, ao, wob) + em;
  c = 1. - exp(-c * 1.28); c = pow(c, vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), .28);
  if (uCity > 0.) { vec2 q = gl_FragCoord.xy / uRes - .5; vec3 d = onStreet(n, N, V, alb, f0, rough, metal, coat, ao, wob) + em; c = mix(c, grade(d * uExp * mix(1., smoothstep(.95, .12, dot(q, q) * 1.35), .34)), uCity); }
  float o = 1.; if (uMirror > 0.) { float h = sat(1. + (dot(vP, uFloor.xyz) - uFloor.w) / .82); o = uMirror * h * h; }
  gl_FragColor = vec4(c * o, o);
}`;

/* what the car leaves on the floor: dark where the tyres stand, soft everywhere below it, and in the street the long shadow of the low sun */
const shadeVert = /* glsl */ `varying vec2 vQ; uniform vec2 uCast; void main(){ vQ = position.xy * (vec2(4.6, 8.4) + abs(uCast) * 1.3) + uCast * .55; gl_Position = projectionMatrix * modelViewMatrix * vec4(vQ.x, .004, vQ.y, 1.); }`;
const shadeFrag = /* glsl */ `
precision highp float; varying vec2 vQ; uniform float uDark, uCity, uShine; uniform vec2 uCast;
float box(vec2 p, vec2 h, float b){ vec2 q = smoothstep(-b, b, h - abs(p)); return q.x * q.y; }
void main(){
  float s = box(vQ, vec2(.84, 2.1), .30) * .74 + box(vQ, vec2(1.02, 2.3), 1.1) * .30, l = 0.;
  for (int i = 0; i < 4; i++) { vec2 w = vec2(i < 2 ? -.83 : .83, (i == 0 || i == 2) ? 1.38 : -1.32); s = max(s, box(vQ - w, vec2(.15, .13), .16) * .95); }
  if (uCity > 0.) {
    for (int i = 0; i < 8; i++) { float h = .10 + float(i) * .135, k = clamp((h - .6) / .5, 0., 1.); l = max(l, box(vQ - uCast * h + vec2(0., .2 * k), mix(vec2(.96, 2.28), vec2(.45, .75), k), .05 + h * .09)); } // the body, slice by slice, and the cabin on top
    l = max(l, box(vQ - uCast * 1.02 + vec2(0., 2.05), vec2(.92, .17), .13)); // the wing
  }
  float a = clamp(s, 0., 1.) * uDark, b = l * .42 * uCity * uShine * min(1., uDark * 1.4), o = 1. - (1. - a) * (1. - b); vec3 c = mix(vec3(.05, .12, .14), vec3(.045, .06, .06), uCity);
  gl_FragColor = vec4(c * o, o);
}`;

export async function loadCar(url, page, onBytes) {
  const pack = await loadPack(url, onBytes), scene = new Scene(), ghost = new Scene(), under = new Scene(), cam = new PerspectiveCamera(30, 1, 1, 60);
  const uni = {
    uTop: page.uTop, uBot: page.uBot, uGlow: page.uGlow, uBase: { value: new Vector3() }, uTint1: { value: new Vector3() }, uTint2: { value: new Vector3() }, uMetal: { value: 0 }, uFx: { value: new Vector4() }, uHeat: { value: 0 }, uMark: { value: tyreMark() },
    uSun: { value: new Vector3(0, 1, 0) }, uSunCol: { value: new Vector3(1, 1, 1) }, uSH: { value: Array.from({ length: 9 }, () => new Vector3()) }, tSides: { value: null }, uBlur: { value: 0 }, uExp: { value: 1 }, uWorld: { value: new Matrix3() }, uBack: { value: new Matrix4() }, uRay: { value: new Vector3(0, 1, 0) }, uRes: page.uRes, uCity: { value: 0 }, uFloor: { value: new Vector4(0, 1, 0, 0) }, uMirror: { value: 0 }, uSide: { value: 0 }, uPane: { value: 0 }, uSeen: { value: 1 },
  };
  const blend = { transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
  const mat = new ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: uni, side: DoubleSide });
  const wet = new ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...uni, uMirror: { value: 0.3 } }, side: DoubleSide, ...blend });
  const parts = [], add = (key) => { const at = new Matrix4(), one = [mat, wet].map((m, i) => { const x = new Mesh(pack[key], m); x.frustumCulled = false; x.matrixAutoUpdate = x.matrixWorldAutoUpdate = false; (i ? ghost : scene).add(x); return x; }); parts.push({ at, solid: one[0], ghost: one[1] }); return at; };
  const body = add('body'), wing = add('wing'), wheels = WHEELS.flatMap(([w, c, l, h, x]) => [1, -1].map((sd) => ({ sd, l, h, x, tyre: add(w), cal: add(c) })));
  const dark = new ShaderMaterial({ vertexShader: shadeVert, fragmentShader: shadeFrag, uniforms: { uDark: { value: 0.5 }, uCity: uni.uCity, uCast: { value: new Vector2() }, uShine: { value: 1 } }, depthWrite: false, side: DoubleSide, ...blend });
  const mat2 = new Mesh(new PlaneGeometry(1, 1), dark); mat2.frustumCulled = false; mat2.matrixAutoUpdate = mat2.matrixWorldAutoUpdate = false; under.add(mat2);

  const T = new Matrix4(), S = new Matrix4(), FLIP = new Matrix4().makeRotationY(Math.PI), B = new Matrix4(), HINGE = new Matrix4().makeTranslation(0, 0.93, -1.93), BACK = HINGE.clone().invert(), TURN = new Matrix3(), R = new Matrix3(), D = new Vector3();
  const car = {
    uni, cam, dark, setPaint(id) { const p = PAINTS[id] || PAINTS.pearl; uni.uBase.value.set(...p.base); uni.uTint1.value.set(...p.tint); uni.uTint2.value.set(...p.tint2); uni.uMetal.value = p.metal; },
    /** The light of a street, as src/drive/home.js measures it. */
    async light(o) {
      const im = new Image(); im.src = o.sides; await im.decode(); const n = im.naturalHeight;
      const t = new CubeTexture([0, 1, 2, 3, 4, 5].map((i) => { const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').drawImage(im, -i * n, 0); return c; })); t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.needsUpdate = true;
      uni.tSides.value?.dispose(); uni.tSides.value = t; uni.uBlur.value = o.blur; uni.uExp.value = o.exposure; const shine = o.shine ?? 1; dark.uniforms.uShine.value = shine; uni.uSun.value.set(...o.sun); uni.uSunCol.value.set(...o.sunlight).multiplyScalar(shine); // less of it in the shade of a house
      uni.uSH.value.forEach((v, i) => v.fromArray(o.sky, i * 3)); TURN.fromArray(o.turn);
    },
    /**
     * stand: where the wheels stand, car to view. o: heave, pitch, roll of the body on its springs, spin and steer of the wheels, wing [lift, angle], way: how far it is turned away from the direction it has in the street.
     */
    pose(stand, o) {
      R.setFromMatrix4(S.makeRotationY(o.way || 0)).premultiply(TURN); D.copy(uni.uSun.value).applyMatrix3(R.transpose()); dark.uniforms.uCast.value.set(-D.x / D.y, -D.z / D.y); R.transpose(); // the sun as the car sees it
      const e = stand.elements, k = 1 / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]); uni.uWorld.value.setFromMatrix4(stand).transpose().multiplyScalar(Math.sqrt(k)).premultiply(R);
      T.makeTranslation(0, o.heave, 0).multiply(S.makeRotationX(-o.pitch)).multiply(B.makeRotationZ(o.roll)); body.copy(stand).multiply(T);
      wing.copy(body).multiply(T.makeTranslation(0, o.wing[0], 0)).multiply(HINGE).multiply(S.makeRotationX(o.wing[1])).multiply(BACK);
      wheels.forEach((w, i) => { T.makeTranslation(-w.x * w.sd, w.h, w.l).multiply(S.makeRotationY(i < 2 ? o.steer : 0)); w.cal.copy(stand).multiply(T); if (w.sd < 0) w.cal.multiply(FLIP); w.tyre.copy(w.cal).multiply(S.makeRotationX((i < 2 ? o.spinF : o.spin) * w.sd)); });
      // the reflection: everything once more, mirrored in the ground under the wheels
      T.copy(stand).invert(); uni.uBack.value.copy(T); uni.uRay.value.copy(D); B.copy(stand).multiply(S.makeScale(1, -1, 1)).multiply(T); for (const p of parts) { p.solid.matrixWorld.copy(p.at); p.ghost.matrixWorld.multiplyMatrices(B, p.at); }
      mat2.matrixWorld.copy(stand); const m = stand.elements, l = m[4] * m[4] + m[5] * m[5] + m[6] * m[6]; uni.uFloor.value.set(m[4] / l, m[5] / l, m[6] / l, (m[4] * m[12] + m[5] * m[13] + m[6] * m[14]) / l); // height above the ground in the car's own metres
    },
    /** side: 0 the whole car, 1 only what is before the glass, -1 only what is behind it. solid: false for only what it leaves on the ground. */
    draw(renderer, { side = 0, solid = true, shadow = 0, mirror = 0 } = {}) {
      uni.uSide.value = side; if (solid) renderer.render(scene, cam);
      if (mirror > 0.004) { wet.uniforms.uMirror.value = mirror; for (const on of [false, true]) { wet.colorWrite = on; renderer.render(ghost, cam); } } // depth first, so only the nearest layer shows
      if (shadow > 0.004) { dark.uniforms.uDark.value = shadow; renderer.render(under, cam); }
    },
    compile: (renderer) => Promise.all([scene, ghost, under].map((s) => renderer.compileAsync(s, cam))),
  };
  car.setPaint('pearl'); return car;
}
