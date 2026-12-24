// The car: baked model, layered paint, and a pose handed in by the game.
import { Mesh, Matrix4, Group, Vector4, Vector3, DoubleSide } from 'three';
import { world } from '../gl/material.js';
import { thin } from '../gl/lod.js';
import { WHEELS, PAINTS } from './spec.js';
import { skin, tyreMark } from './skin.js';

export { WHEELS, PAINTS };
const vs = /* glsl */`
in vec3 position; in vec4 normal, aux; in vec2 uv; uniform mat4 uM, uPM; out vec3 vP, vN, vL, vLN; out vec2 vUv; out float vAo; flat out int vMat; out vec2 vAB;
void main() { vec4 p = uM * vec4(position, 1.), q = uPM * vec4(position, 1.); vP = p.xyz; vN = mat3(uM) * normal.xyz; vL = position; vLN = normal.xyz; vUv = uv; vAo = aux.x / 255.; vMat = int(aux.y + .5); vAB = aux.zw / 255.; place(p.xyz, q.xyz); }`;
const fs = /* glsl */`${skin}
in vec3 vP, vN, vL, vLN; in vec2 vUv; in float vAo; flat in int vMat; in vec2 vAB; uniform vec3 uBase, uTint, uTint2; uniform vec4 uCarFx; uniform float uPaintM, uPart, uFaceX; uniform mat4 uM; // fx: brake, boost, dirt, lamps
void main() {
  vec3 V = normalize(uCam - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; Surf f; f.p = vP; f.v = V; f.n = N; f.ao = vAo; f.metal = 0.; f.f0 = vec3(.04); f.rough = .5; f.alb = vec3(.03); f.sh = shadowAt(vP, N, gl_FragCoord.xy) * smoothstep(.02, .20, dot(N, uSun)); f.open = mix(.35, 1., smoothstep(0., .8, vAo)); vec3 em = vec3(0.); float coat = 0., nv = max(dot(N, V), 0.);
  vec3 up = normalize((uM * vec4(0., 1., 0., 0.)).xyz); float dirt = uCarFx.z * smoothstep(.75, .12, vL.y) * (.5 + .7 * vn(vL.zy * 14.)) * .8;
  if (vMat == 0) { float fr = pow(1. - nv, 1.6); vec3 c = mix(uBase, uTint, fr * .55); c = mix(c, uTint2, pow(1. - nv, 3.5) * .55); vec3 sp = h13(dot(floor(vL * 900.), vec3(1., 57., 113.))) - .5; f.n = normalize(N + sp * .10 * exp(-length(uCam - vP) * .35)); f.alb = c; f.metal = uPaintM; f.f0 = mix(vec3(.05), c * 1.6, uPaintM); f.rough = .36; coat = 1.; }
  else if (vMat == 1) { vec2 q = abs(vLN.y) > .6 ? vL.xz : abs(vLN.x) > .6 ? vL.zy : vL.xy; q *= 170.; float tw = mod(floor(q.x) + floor(q.y), 4.) < 2. ? 1. : 0.; vec2 w = fract(q) - .5; f.alb = vec3(.014 + .012 * tw); f.f0 = vec3(.05); f.rough = mix(.34, .52, tw); f.n = normalize(N + (tw > .5 ? vec3(w.x, 0., 0.) : vec3(0., w.x, 0.)) * .25); coat = .8; }
  else if (vMat == 2) { f.alb = vec3(.012); f.rough = .18; f.f0 = vec3(.045); }
  else if (vMat == 3) { f.alb = vec3(.004, .006, .007); f.rough = .03; f.f0 = vec3(.055); }
  else if (vMat == 4 || vMat == 5 || vMat == 6 || vMat == 11) detail(vMat, vL, vLN, vUv, nv, f.alb, f.f0, f.rough, f.metal, f.ao, em);
  else if (vMat == 7) { f.alb = vec3(.62, .07, .03); f.rough = .3; coat = .7; }
  else if (vMat == 8) { f.alb = vec3(.25, .01, .01); f.rough = .12; em = vec3(1., .045, .022) * (1.5 + 9. * uCarFx.x); }
  else if (vMat == 9) { f.alb = vec3(.5); f.rough = .1; em = vec3(1., .93, .82) * (1.2 + 9. * uCarFx.w); detail(9, vL, vLN, vUv, nv, f.alb, f.f0, f.rough, f.metal, f.ao, em); }
  else if (vMat == 10) { f.alb = vec3(.50, .47, .44); f.f0 = f.alb; f.metal = 1.; f.rough = .22; }
  else if (vMat == 12) { float fr = pow(1. - nv, 2.); f.alb = mix(vec3(.80, .76, .72), vec3(.80, .55, .60), fr); f.rough = .16; em = mix(vec3(1., .55, .45), vec3(.5, .85, .85), fr) * (.35 + 1.4 * uCarFx.y); coat = 1.; }
  else { f.alb = vec3(.010); f.rough = .85; f.ao *= .6; }
  f.alb = mix(f.alb, vec3(.20, .16, .12), dirt * .7); f.rough = mix(f.rough, .8, dirt); coat *= 1. - dirt;
  vec4 c = shade(f, 1.); 
  if (coat > 0.) { Surf k = f; k.n = N; k.alb = vec3(0.); k.metal = 0.; k.f0 = vec3(.06); k.rough = .045; float F = (.06 + .94 * pow(1. - nv, 4.6)) * coat; float so = max(sat(nv + vAo - 1. + vAo), vAo * .35); vec3 r = reflect(-V, N); vec3 e = envAt(r, .03, 1.) * F * so; vec3 d = direct(k, uSun, uSunCol * f.sh) * coat; c.rgb = c.rgb * (1. - F) + e + min(d, vec3(30.)); }
  c.rgb += em; emit(c.rgb, c.a * .6, N, f.rough, 0.);
  oVel.w = uPart < 9.5 ? 9. : uFaceX == 0. ? uPart + 3. : uPart + (vMat == 5 ? 0. : (vMat == 4 && !(abs(vL.x) < abs(uFaceX) - .04 && length(vL.yz) > .19)) || ((vMat == 7 || vMat == 10) && uFaceX != 0.) ? 1. : 2.); // for the blur of turning wheels
}`;

/** lite: the same car with fewer triangles, for the view from behind. */
export function buildCar(U, pack, lite) {
  const root = new Group(), parts = {}, shadow = new Group(), pose = { M: new Matrix4(), P: new Matrix4() };
  const paint = { uBase: { value: new Vector3() }, uTint: { value: new Vector3() }, uTint2: { value: new Vector3() }, uPaintM: { value: 0 }, uCarFx: { value: new Vector4() }, uHeat: { value: 0 }, uMark: { value: tyreMark() } };
  const add = (key, name, part = 9, face = 0) => { const geo = pack[name], small = lite?.[name]; const u = { uM: { value: new Matrix4() }, uPM: { value: new Matrix4() }, uPart: { value: part }, uFaceX: { value: face } }, m = world(U, { vs, fs, side: DoubleSide, defines: { CUBE: 1 }, uniforms: { ...paint, ...u } }), a = new Mesh(geo, m.color), b = new Mesh(geo.index.count > 30000 ? thin(geo, 0.022, true) : geo, m.depth); for (const x of [a, b]) { x.frustumCulled = false; x.matrixAutoUpdate = false; } a.renderOrder = -10; root.add(a); shadow.add(b); parts[key] = { u, a, b, G: [geo, b.geometry], L: small ? [small, small.index.count > 30000 ? thin(small, 0.03, true) : small] : null }; }; let fine = true;
  const hub = (g) => { const p = g.getAttribute('position'), a = g.getAttribute('aux'); let x = 0; for (let i = 0; i < p.count; i++) if (Math.round(a.getY(i) * (a.normalized ? 255 : 1)) === 7 && Math.abs(p.getX(i)) > Math.abs(x)) x = p.getX(i); return x; }; // the nut in the middle shows which side faces out
  const spin = { M: [0, 1, 2, 3].map(() => new Matrix4()), I: [0, 1, 2, 3].map(() => new Matrix4()), turn: [0, 0, 0, 0], was: [0, 0, 0, 0], arc: new Vector4(), face: new Vector4(), rad: new Vector4() }; let n = 0;
  add('body', 'body'); add('wing', 'wing'); for (const [w, c, l, h, x] of WHEELS) for (const sd of [1, -1]) { const nut = hub(pack[w]), face = nut - Math.sign(nut) * 0.045; spin.face.setComponent(n, face); spin.rad.setComponent(n, w === 'wheelF' ? 0.262 : 0.272); add(w + sd, w, 10 + n * 4, face); add(c + sd, c, 10 + n * 4, 0); n++; }
  const setPaint = (id) => { const p = PAINTS[id] || PAINTS.pearl; paint.uBase.value.set(...p.base); paint.uTint.value.set(...p.tint); paint.uTint2.value.set(...p.tint2); paint.uPaintM.value = p.metal; }; setPaint('pearl');
  const T = new Matrix4(), R = new Matrix4(), S = new Matrix4(), W = new Matrix4();
  const put = (key, M) => { const u = parts[key].u; u.uPM.value.copy(u.uM.value); u.uM.value.copy(M); };
  /** pose: body matrix, wheels: [{ y, steer, spin, camber }] in order front right, front left, rear right, rear left, wing: [lift, angle] */
  function update(body, wheels, wing, cut) {
    put('body', body); T.makeTranslation(0, wing[0], 0); R.makeRotationX(wing[1]); S.makeTranslation(0, 0.93, -1.93); W.copy(body).multiply(T).multiply(S).multiply(R).multiply(S.clone().invert()); put('wing', W);
    let i = 0; for (const [w, c, l, h, x] of WHEELS) for (const sd of [1, -1]) {
      const q = wheels[i++]; T.makeTranslation(-x * sd, h + q.y, l); R.makeRotationY(q.steer); W.copy(body).multiply(T).multiply(R); if (sd < 0) W.multiply(S.makeRotationY(Math.PI)); put(c + sd, W); const k = i - 1; spin.M[k].copy(W); let turn = cut ? 0 : q.spin - spin.was[k]; spin.was[k] = q.spin; spin.turn[k] = turn; W.multiply(S.makeRotationX(q.spin * sd)); put(w + sd, W);
      const fast = Math.min(1, Math.max(0, (Math.abs(turn) - 0.05) / 0.10)); if (fast > 0) { const P = parts[w + sd].u.uPM.value; P.copy(parts[c + sd].u.uPM.value).multiply(S.makeRotationX((q.spin - turn * (1 - fast)) * sd)); } // a fast wheel is blurred round its axle, so its past place is not looked up along a straight line
    }
    if (cut) for (const p of Object.values(parts)) p.u.uPM.value.copy(p.u.uM.value); pose.P.copy(pose.M); pose.M.copy(body);
  }
  /** Swaps between the full and the light model. */
  function detail(on) { if (fine === on || !lite) return; fine = on; for (const p of Object.values(parts)) if (p.L) { const g = on ? p.G : p.L; p.a.geometry = g[0]; p.b.geometry = g[1]; } }
  return { root, shadow, parts, paint, setPaint, update, detail, fx: paint.uCarFx.value, heat: paint.uHeat, pose, spin };
}
