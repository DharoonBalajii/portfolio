// Owns the renderer and every scene. The game hands it a clock, a camera and a car pose.
import { WebGLRenderer, Scene, Vector2, Vector3, Vector4, Matrix4, PerspectiveCamera } from 'three';
import { Pipeline, tierFor, LEAST } from './gl/pipeline.js';
import { surfaces } from './gl/textures.js';
import { loadPack } from './gl/pack.js';
import { uniforms, loadSky, sunAt, skyDome } from './world/env.js';
import { routeTexture } from './world/route.js';
import { buildRoad } from './world/road.js';
import { buildCar } from './world/car.js';
import { buildCity } from './world/city.js';
import { street } from './world/street.js';
import { buildLand } from './world/land.js';
import { buildGlass } from './world/glass.js';
import { buildPearls, pearlPlan } from './world/pearls.js';
import { buildProps, buildWires } from './world/props.js';
import { Fx, loadBooks } from './fx/fx.js';
import { sight } from './gl/sight.js';
import { at, forward, locate, yaw } from './track.js';

const BASE = __FILES__;

export class Engine {
  constructor(canvas, tier = 'high', phone = false) {
    this.tierName = tier; this.tier = tierFor(tier, phone); this.canvas = canvas;
    const r = this.r = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false });
    if (!r.getContext().getExtension('EXT_color_buffer_float') && !r.getContext().getExtension('EXT_color_buffer_half_float')) throw new Error('This browser cannot draw to high range textures.');
    this.U = uniforms(); this.U.uRoute = { value: routeTexture() }; this.pipe = new Pipeline(r, this.U, this.tier);
    this.scene = new Scene(); this.shadow = new Scene(); this.cube = new Scene(); this.glass = new Scene(); this.parts = new Scene(); for (const s of [this.scene, this.shadow, this.cube, this.glass, this.parts]) s.matrixWorldAutoUpdate = false;
    this.glass.visible = this.parts.visible = false; this.windows = []; this.cam = new PerspectiveCamera(60, 1, 0.1, 6000); this.T = this.PT = 0; this.look = { blur: 0, spin: 1, sharp: -0.15, bloom: 0.055, exposure: 0.92, fx: new Vector4(0, 0.30, 0, 0), fade: new Vector4(0, 0, 0, 0), sunScreen: new Vector4() }; this.s = 0; this.ticks = []; this.broken = -1e9;
  }
  /** Register something that lives between s0 and s1 so it is only drawn when near. */
  window(mesh, sh, s0, s1, o = {}) { if (mesh) (o.scene || this.scene).add(mesh); if (sh) this.shadow.add(sh); this.windows.push({ mesh, sh, s0, s1, far: o.far || 1e9, cast: o.cast ?? 1e9, back: o.back ?? 40 }); }
  async load(progress = () => {}) {
    const t = this.tier, hi = t.lod === 'hi', step = (n, w) => progress(n, w);
    const [car, kit, things, small] = await Promise.all([loadPack(BASE + (hi ? 'car.bin' : 'car-lo.bin')), loadPack(BASE + 'kit.bin'), loadPack(BASE + 'props.bin'), hi ? loadPack(BASE + 'car-lo.bin') : null, loadSky(this.U, BASE + (hi && !t.lean ? 'sky.webp' : 'sky-lo.webp'))]); step(0.3, 'sky');
    surfaces(this.pipe, this.U); await idle(); step(0.45, 'surfaces');
    const road = this.road = buildRoad(this.U); for (const { mesh, sh } of road.list) this.window(mesh, sh, mesh.userData.s0, mesh.userData.s1, { cast: 130 }); await idle(); step(0.6, 'road');
    const city = this.city = buildCity(this.U, kit, t); for (const d of city.draws) for (const x of [d.hi, d.mid, d.lo, d.cast]) if (x) { if (x !== d.cast) this.scene.add(x.mesh); if (x !== d.mid) this.shadow.add(x.sh); } this.scene.add(city.sky.mesh); this.cube.add(city.proxy.mesh, city.proxyFar.mesh); await idle(); step(0.65, 'city');
    const plan = this.plan = street(), props = this.props = buildProps(this.U, things, t, plan, city.uni.uSigns); for (const d of props.draws) for (const x of [d.hi, d.lo, d.lite]) if (x) { if (x !== d.lite) this.scene.add(x.m); this.shadow.add(x.s); } for (const w of buildWires(this.U, plan.wires)) this.window(w.mesh, null, w.s0, w.s1, { far: 260 }); await idle(); step(0.68, 'props');
    const land = this.land = buildLand(this.U); for (const m of land.terrain) this.scene.add(m); this.scene.add(land.sea, land.hills); for (const w of land.strips) this.window(w.mesh, w.sh, w.s0, w.s1, { far: w.far, cast: 90 }); for (const w of land.pits) { this.scene.add(w.mesh); w.mesh.visible = false; } await idle();
    const glass = this.marks = buildGlass(this.U); for (const g of glass.marks) for (const m of g.meshes) this.scene.add(m); const pearls = this.pearls = buildPearls(this.U, pearlPlan()); this.scene.add(pearls.mesh); await idle();
    this.dome = skyDome(this.U); this.scene.add(this.dome); const cd = skyDome(this.U); this.cube.add(cd); this.cube.userData.dome = cd;
    this.U.uPS = { value: new Vector2(1, 1) }; const fx = this.fx = new Fx(this.U, t, await loadBooks(BASE, t.book)); for (const m of fx.meshes) this.scene.add(m); for (const m of fx.over) this.glass.add(m); Object.assign(this.glass.userData, { dep: fx.dep, z: fx.z }); this.glass.visible = true; this.shadow.add(fx.rubbleShadow); this.parts.add(fx.sprites); this.parts.userData.lin = fx.lin; this.parts.userData.kind = fx.kind; this.parts.visible = true; step(0.69, 'fire');
    this.car = buildCar(this.U, car, small); this.pipe.wheels = this.car.spin; this.scene.add(this.car.root); this.shadow.add(this.car.shadow); step(0.7, 'car');
    this.shadow.userData.pre = (i) => { const reach = [22, 95, 420][i]; for (const w of this.windows) if (w.sh) w.sh.visible = w.s1 > this.s - reach && w.s0 < this.s + reach * 1.5 && (i === 2 || w.cast > 0) && (i < 2 || w.cast > 200); this.car.shadow.visible = i === 0; city.cast(i, this.s); props.cast(i, this.s); };
  }
  resize(w, h, dpr = window.devicePixelRatio) { this.css = [w, h, dpr]; this.pipe.resize(w, h, dpr); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  /** The slow scenes at the finish have little to draw, so they get a finer picture. */
  finer(on) { const z = on ? this.tier.show || 1 : 1; if (this.pipe.zoom === z || (on && this.tired)) return; this.pipe.zoom = z; if (this.css) this.resize(...this.css); }
  /** Compile and draw every material once, so nothing stalls in the middle of a run. */
  async warm(progress = () => {}) {
    const size = this.css, scenes = [this.scene, this.shadow, this.cube, this.parts, this.glass]; for (let i = 0; i < scenes.length; i++) { try { await this.r.compileAsync(scenes[i], this.cam); } catch (e) { console.warn(e); } progress((i + 1) * 0.13); await idle(); }
    const p = at(46, -2.6, 1), f = forward(46); this.cam.position.set(p.x - f.x * 7, p.y + 1.5, p.z - f.z * 7); this.cam.lookAt(p.x + f.x * 20, p.y, p.z + f.z * 20); this.s = 46; this.focus = p; const pre = this.shadow.userData.pre; this.resize(384, 216, 1); this.every = true; this.shadow.userData.pre = (i) => { pre(i); this.show(this.shadow); };
    this.frame(0, true, p); progress(0.85); await idle(); this.frame(0.01, false, p); this.every = false; this.shadow.userData.pre = pre; { const L = this.look, b = L.blur; L.blur = 0.3; this.car.detail(false); this.frame(0.02, false, p); L.blur = b; this.car.detail(true); this.frame(0.03, false, p); } /* the blur of the finish and the light car, once each */ this.resize(...size); this.pipe.reset = true; progress(1); await idle();
  }
  /** Times real pictures of a race at full size and at the smallest, while the page still loads: [full, small] in milliseconds. */
  async trial(wheels) {
    const gl = this.pipe.gl, px = new Uint8Array(4), s = 560, p = at(s, -2.6, 0.09), f = forward(s), M = new Matrix4().makeRotationY(yaw(s)).setPosition(p), c = this.cam, keep = [this.pipe.dyn, c.fov]; let T = 0;
    c.position.set(p.x - f.x * 6.3, p.y + 1.8, p.z - f.z * 6.3); c.lookAt(p.x + f.x * 14, p.y + 1.1, p.z + f.z * 14); c.fov = c.aspect < 1 ? 80 : 62; this.s = s; this.focus = p; this.car.detail(false);
    const draw = (n) => { for (let i = 0; i < n; i++) { this.car.update(M, wheels, [0, 0], !T); this.frame((T += 1 / 60), T < 0.02, p); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, out = [];
    for (const k of [1, LEAST]) { this.pipe.dyn = k; this.resize(...this.css); draw(6); await idle(); const a = performance.now(); draw(10); out.push((performance.now() - a) / 10); await idle(); }
    this.pipe.dyn = keep[0]; c.fov = keep[1]; this.car.detail(true); this.resize(...this.css); this.pipe.reset = true; this.r.setRenderTarget(null); return out;
  }
  /** Makes one mesh of every kind visible. */
  show(scene) { const seen = new Set(); scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry, k = o.material.uuid + Object.keys(g.attributes).join(); if (seen.has(k)) return; seen.add(k); o.visible = true; if (g.instanceCount === 0) { g.instanceCount = 1; this.lent ||= []; this.lent.push(g); } }); }
  /** Draw one frame. T is world time and may run backwards. */
  frame(T, cut, reflectAt) {
    const U = this.U, cam = this.cam; this.PT = cut ? T : this.T; this.T = T; U.uT.value = T; U.uPT.value = this.PT; cam.updateMatrixWorld(); cam.updateProjectionMatrix(); const p = cam.position, back = 55, far = this.tier.far, was = this.was ||= p.clone(), dT = T - this.PT; if (cut) U.uCV.value.set(0, 0, 0); else if (Math.abs(dT) > 1e-5) U.uCV.value.subVectors(p, was).divideScalar(dT).clampLength(0, 120); was.copy(p);
    const f = new Vector3(); cam.getWorldDirection(f); U.uEye.value.copy(p).addScaledVector(f, 1.4); U.uAim.value.copy(f).multiplyScalar(1.7); const [s] = locate(p.x, p.z, this.s); this.s = s; sunAt(U, s); const a = forward(s), look = f.x * a.x + f.z * a.z;
    for (const w of this.windows) if (w.mesh) { const ahead = look > -0.2 ? Math.min(far, w.far) : 90, behind = look > 0.45 ? w.back : Math.min(far * 0.6, w.far); w.mesh.visible = w.s1 > s - behind && w.s0 < s + ahead; }
    for (const w of this.land.pits) w.mesh.visible = w.s0 < this.broken + 30 && w.s1 > s - (look > 0.45 ? 60 : far) && w.s0 < s + 260; this.road.view(T); this.marks.update(T, this.PT, s); sight.aim(cam); this.city.view(s, look); this.props.view(s, look, this.broken); this.pearls.view(s, look); for (const k of this.ticks) k(T, s, cam); this.fx.update(T, cam); U.uPS.value.set(this.pipe.part.width, this.pipe.part.height); if (this.every) { this.show(this.scene); this.show(this.parts); this.show(this.glass); }
    this.pipe.begin(cam, cut); this.dome.userData.inv.value.copy(this.pipe.inv);
    if (this.car.root.parent) U.uUnder.value.copy(this.car.pose.M).invert(); else U.uUnder.value.makeTranslation(0, 1e4, 0); const focus = this.focus || p; this.pipe.shadows(this.shadow, U.uSun.value, focus, a, cut, this.close || 12);
    if (!this.noCube) { const d = this.cube.userData.dome, cc = this.pipe.cubeCam; this.cube.onBeforeRender = (_, __, c) => { d.userData.inv.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert(); }; const keep = U.uCam.value.clone(); U.uCam.value.copy(reflectAt || focus); this.pipe.reflections(this.cube, reflectAt || focus, cut); U.uCam.value.copy(keep); }
    const L = this.look, sun = new Vector3(U.uSun.value.x, 0.148, U.uSun.value.z).normalize(), v = sun.clone().multiplyScalar(1000).add(p).project(cam), on = f.dot(sun) > 0.1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; L.sunScreen.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, on ? 0 : 0, cam.aspect);
    L.exposure = 0.92 * U.uSunK.value; this.pipe.render(this.scene, this.glass, this.parts, cam, L); if (this.lent) { for (const g of this.lent) g.instanceCount = 0; this.lent = null; }
  }
}
export const idle = () => new Promise((r) => setTimeout(r));
export { at, Matrix4, Vector3 };
