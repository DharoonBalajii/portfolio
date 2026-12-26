// The renderer: one geometry pass into three targets, then light that needs the whole screen.
import {
  WebGLRenderTarget, DepthTexture, RawShaderMaterial, GLSL3, Mesh, BufferGeometry, BufferAttribute, Scene, Camera, OrthographicCamera, Matrix4, Vector2, Vector3, Vector4,
  HalfFloatType, UnsignedIntType, UnsignedShortType, UnsignedByteType, UnsignedInt101111Type, RGBAFormat, RGFormat, RGBFormat, RedFormat, NearestFilter, LinearFilter, LessCompare, NoBlending, WebGLCubeRenderTarget, CubeCamera, LinearMipmapLinearFilter,
} from 'three';
import { fsq, head } from './common.js';
import * as F from './post.js';

const rt = (w, h, o = {}) => new WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, type: HalfFloatType, format: RGBAFormat, ...o });
const small = { type: UnsignedInt101111Type, format: RGBFormat };
const HALTON = Array.from({ length: 16 }, (_, i) => { const h = (n, b) => { let f = 1, r = 0; while (n) { f /= b; r += f * (n % b); n = Math.floor(n / b); } return r; }; return [h(i + 1, 2) - 0.5, h(i + 1, 3) - 0.5]; });

// scale: size of the drawn picture next to the finished one. out: finished pixels for each CSS pixel, never more than the display has. most: millions of finished and of drawn pixels, so that a huge monitor costs no more than a laptop. fine: drawn pixels for each CSS pixel on a display without spare ones.
export const TIERS = {
  low: { fine: 0.8, book: 768, scale: 0.7, out: 1.25, most: [1.9, 0.75], shadow: 1024, cascades: 2, ao: false, ssr: 0, shafts: 0, blur: 6, bloom: 5, parts: 0.5, half: 4, cube: 64, tex: 512, lod: 'lo', far: 420 },
  medium: { fine: 0.95, book: 1024, scale: 0.62, out: 2, most: [3.4, 1.15], shadow: 1536, cascades: 3, ao: true, ssr: 20, shafts: 8, blur: 8, bloom: 5, parts: 0.8, half: 2, cube: 96, tex: 1024, lod: 'hi', far: 640 },
  high: { fine: 1.24, show: 1.4, book: 1536, scale: 0.56, out: 3, most: [5.6, 1.9], shadow: 2048, cascades: 3, ao: true, ssr: 32, shafts: 12, blur: 16, bloom: 6, parts: 1, half: 2, cube: 192, tex: 1024, lod: 'hi', far: 820 },
  ultra: { fine: 1.5, show: 1.2, book: 1536, scale: 0.85, out: 3, most: [9, 4.2], shadow: 3072, cascades: 3, ao: true, ssr: 56, shafts: 20, blur: 20, bloom: 6, parts: 1, half: 2, cube: 256, tex: 2048, lod: 'hi', far: 950 },
};
/** On a phone the page is closed by the system when it takes too much memory. What costs the most there and shows the least on a small screen is smaller: the fire, the shadow map, the surfaces, the sky and the lettering. */
const PHONE = { low: { book: 512 }, medium: { book: 512, shadow: 1024, tex: 512 }, high: { book: 768, shadow: 1536, tex: 768 }, ultra: { book: 768, shadow: 1536, tex: 768, cube: 192, scale: 0.7, most: [5.6, 2.6], ssr: 40, shafts: 16 } };
export const tierFor = (name, phone) => (phone ? { ...TIERS[name], ...PHONE[name], lean: true } : TIERS[name]);
/** The least a tier shrinks to. Below this the picture would look soft, so a machine that still can't keep up draws fewer pictures instead: an even 30 a second. */
export const LEAST = 0.6;

export class Pipeline {
  constructor(renderer, U, tier) {
    this.r = renderer; this.U = U; this.tier = tier; this.lean = 0; this.frame = 0; this.dyn = 1; this.zoom = 1; this.reset = true;
    const gl = this.gl = renderer.getContext(); this.att = [gl.COLOR_ATTACHMENT0]; this.def = [gl.COLOR]; renderer.autoClear = false; renderer.info.autoReset = false; renderer.sortObjects = true;
    this.fsScene = new Scene(); this.fsCam = new Camera(); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.tri = new Mesh(g); this.tri.frustumCulled = false; this.fsScene.add(this.tri); this.fsScene.matrixWorldAutoUpdate = false;
    this.clear = new Vector4(); this.jit = new Vector2();
    const S = tier.shadow; this.shadow = new WebGLRenderTarget(S * 3, S, { depthBuffer: true, type: UnsignedByteType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    const d = this.shadow.depthTexture = new DepthTexture(S * 3, S, UnsignedIntType); d.compareFunction = LessCompare; d.minFilter = d.magFilter = LinearFilter;
    this.lightCams = [0, 1, 2].map(() => { const c = new OrthographicCamera(-1, 1, 1, -1, 0, 1); c.matrixAutoUpdate = false; return c; }); this.radii = [15, 58, 235];
    U.uShadow = { value: d }; U.uSM = { value: [new Matrix4(), new Matrix4(), new Matrix4()] }; U.uSMs = { value: new Vector4() };
    this.cube = new WebGLCubeRenderTarget(tier.cube, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }); this.cubeCam = new CubeCamera(0.5, 1200, this.cube); this.face = 0;
    U.uPrev = { value: null }; U.uCube = { value: this.cube.texture }; U.uCubeOn = { value: 0 };
    this.m = {}; this.prevVP = new Matrix4(); this.vp = new Matrix4(); this.jvp = new Matrix4(); this.inv = new Matrix4(); this.invP = new Matrix4();
  }
  pass(name, frag, uniforms = {}, defines = {}) {
    return this.m[name] ||= new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: fsq, fragmentShader: `${head}\nin vec2 uv;\n${frag}`, uniforms: { ...this.U, ...uniforms }, defines, depthTest: false, depthWrite: false, blending: NoBlending });
  }
  draw(mat, target, set) {
    if (set) for (const k in set) mat.uniforms[k].value = set[k];
    this.tri.material = mat; this.r.setRenderTarget(target); if (mat.blending === NoBlending) this.gl.invalidateFramebuffer(this.gl.FRAMEBUFFER, target ? this.att : this.def); this.r.render(this.fsScene, this.fsCam);
  }
  resize(cssW, cssH, dpr) {
    // dyn below 1 takes from the effects first (a step softer in a reflection is hard to see), then a little from the drawn picture and only at the end from the finished one
    const t = this.tier, k = this.dyn, cut = Math.min(1, Math.max(0, (1 - k) / (1 - LEAST))), lean = Math.min(1, cut * 1.6), area = (cssW * cssH) / 1e6, base = Math.min(dpr, t.out, Math.sqrt(t.most[0] / area)), scale = Math.min(Math.max(t.scale, Math.min(1, t.fine / base)), Math.sqrt(t.most[1] / area) / base), o = k > 1 ? Math.min(dpr, base * k) : base * (cut > 0.7 ? 0.86 : 1), W = Math.round(cssW * o), H = Math.round(cssH * o);
    const f = k > 1 ? Math.min(1, (scale * k * base) / o) : scale * (1 - 0.24 * Math.max(0, cut - 0.25) / 0.75) * (cut > 0.7 ? 1.08 : 1), g = Math.min(1, f * this.zoom), w = Math.round((W * g) / 2) * 2, h = Math.round((H * g) / 2) * 2; // zoom: more of the picture's own pixels while a scene is easy to draw
    this.lean = lean; this.ssrN = Math.round(t.ssr * (1 - 0.5 * lean)); this.fogN = Math.round(t.shafts * (1 - 0.45 * lean)); if (this.W === W && this.H === H && this.w === w && this.h === h) return;
    const outChanged = this.W !== W || this.H !== H, was = this.hist && this.hist[this.frame & 1]; Object.assign(this, { W, H, w, h });
    for (const x of this.list || []) x.dispose();
    this.r.setPixelRatio(1); if (outChanged) this.r.setSize(W, H, false);
    const near = { minFilter: NearestFilter, magFilter: NearestFilter };
    this.g = rt(w, h, { count: 3, depthBuffer: true, ...near }); this.g.textures[0].minFilter = this.g.textures[0].magFilter = LinearFilter;
    this.g.depthTexture = new DepthTexture(w, h, UnsignedIntType);
    this.lit = rt(w, h); this.spun = rt(w, h, near);
    const h2 = [w / 2, h / 2]; this.ao = [rt(...h2, { type: UnsignedByteType, format: RedFormat }), rt(...h2, { type: UnsignedByteType, format: RedFormat })];
    this.lin = rt(...h2, { format: RedFormat, ...near }); this.ssr = rt(w / 2, h); this.fog = rt(w / 3, h / 3); this.part = rt(w / t.half, h / t.half);
    if (!outChanged) { this.list = [this.g, this.lit, this.spun, ...this.ao, this.lin, this.ssr, this.fog, this.part]; return; } // the finished picture keeps its size, so everything built up in it stays
    const old = this.wide || []; this.hist = [rt(W, H), rt(W, H)]; this.tileA = rt(Math.ceil(W / 24), Math.ceil(H / 24), { format: RGFormat, ...near }); this.tileB = rt(Math.ceil(W / 24), Math.ceil(H / 24), { format: RGFormat, ...near });
    this.mb = rt(W, H, small); this.down = []; this.up = [];
    for (let i = 1; i <= t.bloom; i++) { this.down.push(rt(W >> i, H >> i, small)); this.up.push(rt(W >> i, H >> i, small)); }
    this.list = [this.g, this.lit, this.spun, ...this.ao, this.lin, this.ssr, this.fog, this.part]; this.wide = [...this.hist, this.tileA, this.tileB, this.mb, ...this.down, ...this.up];
    if (was) { const now = this.hist[this.frame & 1]; this.draw(this.pass('copy', F.copy, { uSrc: { value: null } }), now, { uSrc: was.texture }); this.halve(now.texture); } else this.reset = true; // the last picture moves over, so a change of size is not seen
    for (const x of old) x.dispose();
  }

  /** Three cascades in one atlas. The near one follows the car, the far one refreshes less often. */
  shadows(scene, sun, focus, fwd, force, near = 15) {
    this.radii[0] += (near - this.radii[0]) * (force ? 1 : 0.12); const S = this.tier.shadow, r = this.r, U = this.U, t = new Vector3(), x = new Vector3(), y = new Vector3(), z = sun.clone(); x.set(0, 1, 0).cross(z).normalize(); y.crossVectors(z, x);
    r.setRenderTarget(this.shadow); if (force) { r.setScissorTest(false); r.clearDepth(); }
    for (let i = 0; i < 3; i++) {
      if (!force && ((i === 2 && this.frame % 4 !== 1) || (i === 1 && this.frame % 2 !== 0))) continue;
      const R = this.radii[i], c = this.lightCams[i], tx = (R * 2) / S; t.copy(focus).addScaledVector(fwd, R * (i ? 0.72 : 0.25));
      const px = Math.round(t.dot(x) / tx) * tx, py = Math.round(t.dot(y) / tx) * tx, pz = t.dot(z), back = 260;
      c.left = c.bottom = -R; c.right = c.top = R; c.near = 0; c.far = back + R + 120; c.updateProjectionMatrix();
      c.matrixWorld.makeBasis(x, y, z).setPosition(x.x * px + y.x * py + z.x * (pz + back), x.y * px + y.y * py + z.y * (pz + back), x.z * px + y.z * py + z.z * (pz + back)); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      U.uSM.value[i].makeTranslation(0.5, 0.5, 0.5).scale(new Vector3(0.5, 0.5, 0.5)).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uSMs.value.setComponent(i, tx * (i ? 1 : 1.3));
      this.shadow.viewport.set(S * i, 0, S, S); this.shadow.scissor.set(S * i, 0, S, S); this.shadow.scissorTest = true; r.setRenderTarget(this.shadow); r.clearDepth(); U.uJVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); scene.userData.cascade = i; scene.userData.pre?.(i); r.render(scene, c);
    }
    U.uSMs.value.w = 1 / S;
  }
  /** One face of the local reflection map at a time. */
  reflections(scene, pos, all) {
    if (!all && this.frame & 1) return; // a face every other picture: the whole surroundings five times a second
    const c = this.cubeCam, U = this.U; c.position.copy(pos); c.updateMatrixWorld();
    if (c.coordinateSystem !== this.r.coordinateSystem) { c.coordinateSystem = this.r.coordinateSystem; c.updateCoordinateSystem(); }
    U.uCubeOn.value = 0; for (let k = 0; k < (all ? 6 : 1); k++) { const i = this.face = (this.face + 1) % 6, cam = c.children[i]; cam.updateMatrixWorld(); U.uJVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.cube.texture.generateMipmaps = all ? k === 5 : i === 5; this.r.setRenderTarget(this.cube, i); this.r.clear(); this.r.render(scene, cam); } U.uCubeOn.value = 1;
  }
  begin(camera, cut) {
    const U = this.U; camera.updateMatrixWorld(); if (cut) this.reset = true; U.uTick.value = this.frame % 64;
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (this.reset) this.prevVP.copy(this.vp);
    const j = HALTON[this.frame % 16]; this.jit.set(j[0], j[1]); const J = new Matrix4().makeTranslation((2 * j[0]) / this.w, (2 * j[1]) / this.h, 0); this.jvp.multiplyMatrices(J, this.vp);
    U.uVP.value.copy(this.vp); U.uPVP.value.copy(this.prevVP); U.uJVP.value.copy(this.jvp); U.uCam.value.setFromMatrixPosition(camera.matrixWorld); U.uRes.value.set(this.w, this.h);
    this.inv.copy(this.vp).invert(); this.camera = camera;
  }
  /** Smaller and smaller copies of a picture, for glow and blurred reflections. */
  halve(src) {
    const dn = this.pass('down', F.down, { uSrc: { value: null }, uPx: { value: new Vector2() }, uFirst: { value: 0 } }); let s = src, sw = this.W, sh = this.H;
    this.down.forEach((d, i) => { this.draw(dn, d, { uSrc: s, uPx: new Vector2(1 / sw, 1 / sh), uFirst: i ? 0 : 1 }); s = d.texture; sw = d.width; sh = d.height; });
  }
  /** Blurs each turning wheel round its axle, only where the wheels are on screen. */
  wheelspin(com, C, blur, taps) {
    const W = this.wheels; if (!W || blur < 0.01) return; const v = this.v3 ||= new Vector3(), w = this.w, h = this.h; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, any = false;
    for (let i = 0; i < 4; i++) { const a = Math.min(0.32, Math.abs(W.turn[i]) * Math.max(blur, 0.3)); W.arc.setComponent(i, a); if (a < 0.012) continue; v.setFromMatrixPosition(W.M[i]).applyMatrix4(this.camera.matrixWorldInverse); if (v.z > -0.5) continue; const P = this.camera.projectionMatrix.elements, r = 0.46, z = -v.z - 0.3, cx = (v.x * P[0] / -v.z * 0.5 + 0.5) * w, cy = (v.y * P[5] / -v.z * 0.5 + 0.5) * h, rx = r * P[0] / z * 0.5 * w, ry = r * P[5] / z * 0.5 * h; x0 = Math.min(x0, cx - rx); x1 = Math.max(x1, cx + rx); y0 = Math.min(y0, cy - ry); y1 = Math.max(y1, cy + ry); any = true; W.I[i].copy(W.M[i]).invert(); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1)); if (!any || x1 <= x0 || y1 <= y0) return;
    for (const t of [this.spun, this.lit]) { t.scissor.set(x0, y0, x1 - x0, y1 - y0); t.scissorTest = true; }
    this.draw(this.pass('spin', F.spin, { ...com, uWM: { value: W.M }, uWI: { value: W.I }, uArc: { value: W.arc }, uFace: { value: W.face }, uRad: { value: W.rad } }, { TAPS: taps }), this.spun, { ...C, uCol: this.lit.texture });
    const m = this.pass('lay', F.lay, { uSrc: { value: null } }); m.blending = 5; m.blendSrc = 201; m.blendDst = 200; m.blendSrcAlpha = 200; m.blendDstAlpha = 201; m.transparent = true; this.draw(m, this.lit, { uSrc: this.spun.texture }); for (const t of [this.spun, this.lit]) t.scissorTest = false;
  }
  render(scene, glass, parts, camera, o) {
    const r = this.r, t = this.tier, U = this.U, g = this.g, [col, nor, vel] = g.textures, dep = g.depthTexture; this.U.uJVP.value.copy(this.jvp);
    U.uPrev.value = this.hist[this.frame & 1].texture; r.setRenderTarget(g); r.clear(true, true, false); r.render(scene, camera); U.uPrev.value = null;
    const P = camera.projectionMatrix.elements, view = camera.matrixWorldInverse, com = { uCol: { value: null }, uNor: { value: null }, uVel: { value: null }, uDep: { value: null }, uProj: { value: new Vector4() }, uView: { value: new Matrix4() }, uInv: { value: new Matrix4() }, uFrame: { value: 0 }, uJit: { value: new Vector2() } };
    const C = { uCol: col, uNor: nor, uVel: vel, uDep: dep, uProj: new Vector4(P[0], P[5], P[10], P[14]), uView: view, uInv: this.inv, uFrame: this.frame % 64, uJit: this.jit }, prev = this.hist[this.frame & 1], cur = this.hist[(this.frame + 1) & 1];
    this.draw(this.pass('lin', F.linear, com), this.lin, C);
    if (t.ao) { this.draw(this.pass('ao', F.gtao, { ...com, uLin: { value: null } }), this.ao[0], { ...C, uLin: this.lin.texture }); const b = this.pass('aoB', F.aoBlur, { ...com, uLin: { value: null }, uAO: { value: null }, uDir: { value: new Vector2() } }); this.draw(b, this.ao[1], { ...C, uLin: this.lin.texture, uAO: this.ao[0].texture, uDir: new Vector2(1, 0) }); this.draw(b, this.ao[0], { ...C, uAO: this.ao[1].texture, uDir: new Vector2(0, 1) }); }
    const D = this.down.map((x) => x.texture); this.draw(this.pass('ssr', F.ssr, { ...com, uLin: { value: null }, uHist: { value: null }, uM1: { value: null }, uM2: { value: null }, uM3: { value: null }, uM4: { value: null }, uFresh: { value: 0 }, uN: { value: 1 } }, { STEPS: t.ssr * 2 }), this.ssr, { ...C, uN: this.ssrN, uLin: this.lin.texture, uHist: prev.texture, uM1: D[0], uM2: D[1], uM3: D[2], uM4: D[3], uFresh: this.reset ? 1 : 0 });
    this.draw(this.pass('fog', F.shafts, { ...com, uLin: { value: null }, uN: { value: 1 } }, { STEPS: t.shafts }), this.fog, { ...C, uN: this.fogN, uLin: this.lin.texture });
    this.draw(this.pass('mix', F.compose, { ...com, uAO: { value: null }, uSSR: { value: null }, uFogT: { value: null }, uAOn: { value: t.ao ? 1 : 0 } }), this.lit, { ...C, uAO: this.ao[0].texture, uSSR: this.ssr.texture, uFogT: this.fog.texture });
    this.wheelspin(com, C, o.spin, t.spin || 14);
    if (glass?.visible) { U.uJVP.value.copy(this.jvp); glass.userData.dep.value = dep; glass.userData.z.value.set(P[10], P[14]); r.setRenderTarget(this.lit); r.render(glass, camera); }
    if (parts?.visible) {
      U.uJVP.value.copy(this.jvp); parts.userData.lin.value = this.lin.texture; if (parts.userData.kind) parts.userData.kind.value = vel; r.setRenderTarget(this.part); r.setClearColor(0, 0); r.clear(true, false, false); r.render(parts, camera);
      const m = this.pass('part', F.over, { ...com, uP: { value: null }, uLin: { value: null }, uPR: { value: new Vector2() } }); if (m.blending === NoBlending) { m.blending = 5; m.blendSrc = 201; m.blendDst = 205; m.blendSrcAlpha = 200; m.blendDstAlpha = 201; m.transparent = true; m.needsUpdate = true; }
      this.draw(m, this.lit, { ...C, uP: this.part.texture, uLin: this.lin.texture, uPR: new Vector2(this.part.width, this.part.height) });
    }
    this.draw(this.pass('taa', F.taa, { ...com, uHist: { value: null }, uReset: { value: 0 }, uStill: { value: 0 }, uOut: { value: new Vector2() } }), cur, { ...C, uCol: this.lit.texture, uHist: prev.texture, uReset: this.reset ? 1 : 0, uStill: o.blur > 0.01 ? 0 : 1, uOut: new Vector2(this.W, this.H) });
    let src = cur.texture;
    if (o.blur > 0.01) {
      const out = new Vector2(this.W, this.H); this.draw(this.pass('tileA', F.tileMax, { ...com, uAmt: { value: 1 }, uCarK: { value: 1 }, uOut: { value: null } }), this.tileA, { ...C, uAmt: o.blur, uCarK: o.carBlur ?? 0.35, uOut: out }); this.draw(this.pass('tileB', F.tileSpread, { uV: { value: null } }), this.tileB, { uV: this.tileA.texture });
      this.draw(this.pass('mb', F.motion, { ...com, uSrc: { value: null }, uV: { value: null }, uAmt: { value: 1 }, uCarK: { value: 1 }, uOut: { value: null } }, { TAPS: t.blur }), this.mb, { ...C, uSrc: src, uV: this.tileB.texture, uAmt: o.blur, uCarK: o.carBlur ?? 0.35, uOut: out }); src = this.mb.texture;
    }
    this.halve(src); const up = this.pass('up', F.up, { uSrc: { value: null }, uAdd: { value: null }, uPx: { value: new Vector2() }, uK: { value: 0.6 } }); let u = this.down[this.down.length - 1].texture;
    for (let i = this.down.length - 2; i >= 0; i--) { const big = this.down[i]; this.draw(up, this.up[i], { uSrc: u, uAdd: big.texture, uPx: new Vector2(1 / this.down[i + 1].width, 1 / this.down[i + 1].height), uK: 0.62 }); u = this.up[i].texture; }
    this.draw(this.pass('final', F.final, { uSrc: { value: null }, uBloom: { value: null }, uVel: { value: null }, uShift: { value: new Vector2() }, uAmt: { value: new Vector2() }, uOut: { value: new Vector2() }, uBloomK: { value: 0 }, uExp: { value: 1 }, uFx: { value: new Vector4() }, uSunS: { value: new Vector4() }, uFade: { value: new Vector4() }, uTime: { value: 0 }, uSharp: { value: 0 } }), null, { uSrc: src, uBloom: u, uVel: vel, uShift: new Vector2(this.jit.x / this.w, this.jit.y / this.h), uAmt: new Vector2(o.blur > 0.01 ? o.blur : 0, o.blur * (o.carBlur ?? 0.35)), uOut: new Vector2(this.W, this.H), uBloomK: o.bloom, uExp: o.exposure, uFx: o.fx, uSunS: o.sunScreen, uFade: o.fade, uTime: this.frame, uSharp: o.sharp });
    this.prevVP.copy(this.vp); this.frame++; this.reset = false; this.calls = r.info.render.calls; this.tris = r.info.render.triangles; r.info.reset();
  }
}
