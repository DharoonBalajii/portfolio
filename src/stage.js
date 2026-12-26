// The canvas: sky, lettering and pearl first, then far glass, then near glass bending all of it.
import {
  WebGLRenderer, WebGLRenderTarget, Scene, OrthographicCamera, PerspectiveCamera, Mesh, PlaneGeometry, SphereGeometry,
  ShaderMaterial, DataTexture, RGBAFormat, FloatType, HalfFloatType, CanvasTexture, LinearFilter, Vector2, Vector3, Vector4,
  Quaternion, Color, LinearSRGBColorSpace, NoColorSpace, DoubleSide, CustomBlending, OneFactor, OneMinusSrcAlphaFactor,
  InstancedBufferGeometry, InstancedBufferAttribute, LinearMipmapLinearFilter, MirroredRepeatWrapping, Texture,
} from 'three';
import { fracture } from './shards.js';
import { makeFormations, ANCHORS, REACH } from './formations.js';
import { createSplinters } from './splinters.js';
import { mark } from './strike.js';
import * as S from './shaders.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const FOV = 30, DIST = 16, VIEW_H = 2 * DIST * Math.tan((FOV / 2) * Math.PI / 180);

export function createStage(canvas, scenes) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = LinearSRGBColorSpace; // the shaders already work in display values
  renderer.autoClear = false;
  const gl = renderer.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float targets');

  /* colours come from the stylesheet, so there is one palette */
  const css = getComputedStyle(document.documentElement);
  const dab = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const read = (name) => {
    dab.clearRect(0, 0, 1, 1); dab.fillStyle = css.getPropertyValue(name).trim(); dab.fillRect(0, 0, 1, 1);
    const [r, g, b] = dab.getImageData(0, 0, 1, 1).data; return new Color().setRGB(r / 255, g / 255, b / 255, LinearSRGBColorSpace);
  };
  const worlds = scenes.map((_, i) => ({ top: read(`--w${i}-top`), bot: read(`--w${i}-bot`), glow: read(`--w${i}-glow`), tint: read(`--w${i}-tint`) }));

  const shared = {
    uTop: { value: new Color() }, uBot: { value: new Color() }, uGlow: { value: new Color() }, uTint: { value: new Color() },
    uKey: { value: new Vector3(-0.5, 0.9, 1) }, uPearl: { value: new Vector3() }, uRes: { value: new Vector2() }, uSpin: { value: new Vector4(0, 0, 0, 1) },
  };
  const camera = new PerspectiveCamera(FOV, 1, 1, 60); camera.position.z = DIST;
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new PlaneGeometry(2, 2);
  const layer = (fragmentShader, uniforms) => {
    const s = new Scene(), m = new Mesh(quad, new ShaderMaterial({ vertexShader: S.quadVert, fragmentShader, uniforms, depthTest: false, depthWrite: false }));
    m.frustumCulled = false; s.add(m); return { s, u: uniforms };
  };
  const sky = layer(S.skyFrag, { uTop: shared.uTop, uBot: shared.uBot, uGlow: shared.uGlow, uLight: { value: new Vector2() }, uAspect: { value: 1 }, uT: { value: 0 }, uFlash: { value: 0 } });
  const copy = layer(S.copyFrag, { tMap: { value: null } });

  /* pearl */
  const pearlScene = new Scene();
  const pearlMat = new ShaderMaterial({ vertexShader: S.pearlVert, fragmentShader: S.pearlFrag, uniforms: { ...shared, uSolid: { value: 1 }, uImage: { value: new Vector2() } } });
  const pearl = new Mesh(new SphereGeometry(1, 64, 48), pearlMat); pearl.frustumCulled = false; pearlScene.add(pearl);
  /* where it lands on the ground it has a shadow and, like the car, an image in the floor */
  const over = { transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }, ground = new Scene();
  const imageMat = new ShaderMaterial({ vertexShader: S.pearlVert, fragmentShader: S.pearlFrag, uniforms: { ...shared, uSolid: { value: 0 }, uImage: { value: new Vector2() } }, ...over }), image = new Mesh(pearl.geometry, imageMat);
  const shade = new Mesh(quad, new ShaderMaterial({ vertexShader: S.shadeVert, fragmentShader: S.shadeFrag, uniforms: { uDark: { value: 0 } }, ...over }));
  image.frustumCulled = shade.frustumCulled = false; shade.renderOrder = 1; ground.add(image, shade);
  const splinters = createSplinters(quad, shared), POLE = new Vector3(0, 1, 0);

  /* lettering: each heading is drawn once and then follows its box in the page */
  const letters = new Scene();
  const titles = scenes.map((el) => {
    const head = el.querySelector('.lockup');
    const mat = new ShaderMaterial({ vertexShader: S.titleVert, fragmentShader: S.titleFrag, uniforms: { tMap: { value: null }, uRect: { value: new Vector4() } }, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    const mesh = new Mesh(quad, mat); mesh.frustumCulled = false; mesh.visible = false; letters.add(mesh);
    return { el, head, mesh, u: mat.uniforms, pad: 0 };
  });
  function ink(t) {
    const box = t.head.getBoundingClientRect(), size = parseFloat(getComputedStyle(t.head).fontSize);
    if (!box.width) return;
    t.pad = size * 0.7;
    const k = Math.min(devicePixelRatio || 1, 2), c = document.createElement('canvas');
    c.width = Math.ceil((box.width + t.pad * 2) * k); c.height = Math.ceil((box.height + t.pad * 2) * k);
    const g = c.getContext('2d'); g.scale(k, k); g.textBaseline = 'alphabetic';
    g.fillStyle = getComputedStyle(t.el).color;
    const walk = document.createTreeWalker(t.head, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n; (n = walk.nextNode());) {
      const cs = getComputedStyle(n.parentElement);
      g.font = `400 ${cs.fontSize} ${cs.fontFamily}`;
      if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      // word by word, so a heading may wrap on a phone
      for (const word of n.textContent.matchAll(/\S+/g)) {
        r.setStart(n, word.index); r.setEnd(n, word.index + word[0].length);
        const b = r.getClientRects()[0], m = g.measureText(word[0]); if (!b) continue;
        const slack = (b.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2;
        g.fillText(word[0], b.left - box.left + t.pad, b.top - box.top + t.pad + slack + m.fontBoundingBoxAscent);
      }
    }
    t.u.tMap.value?.dispose();
    const tex = new CanvasTexture(c); tex.colorSpace = NoColorSpace; tex.premultiplyAlpha = true; tex.generateMipmaps = false; tex.minFilter = LinearFilter;
    t.u.tMap.value = tex;
  }

  /* glass */
  const glassScene = new Scene();
  const glassMat = new ShaderMaterial({
    vertexShader: S.glassVert, fragmentShader: S.glassFrag, side: DoubleSide,
    uniforms: { ...shared, tPose: { value: null }, tBack: { value: null }, uSplit: { value: 0 }, uPass: { value: 0 }, uDim: { value: 1 }, uFill: { value: 0 }, uThere: { value: 1 } },
  });
  const cells = new Scene(), cellMat = new ShaderMaterial({
    vertexShader: S.cellVert, fragmentShader: S.cellFrag, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
    uniforms: { tPose: glassMat.uniforms.tPose, tCity: { value: null }, uRes: shared.uRes, uPic: { value: new Vector2(1, 1) }, uGo: { value: 1 }, uFit: { value: 1 } },
  });
  const opening = new Mesh(quad, new ShaderMaterial({
    vertexShader: S.openingVert, fragmentShader: S.cellFrag, transparent: true, depthTest: false, depthWrite: false,
    uniforms: { ...cellMat.uniforms, uHalf: { value: new Vector2(1, 1) }, uFull: { value: 0 } },
  }));
  opening.frustumCulled = false; opening.renderOrder = -1; cells.add(opening);
  let glass, holes, shards, forms, pose, poseTex, viewW, portrait, paneFit, struck = '', centre = { x: 0, y: 0 };

  const size = () => [viewW * (portrait ? 0.95 : 0.955), VIEW_H * (portrait ? 0.72 : 0.74)];
  const toWorld = (x, y) => ({ x: (x / innerWidth - 0.5) * viewW, y: (0.5 - y / innerHeight) * VIEW_H });
  /** Cuts the pane around the point where it will be hit: in front of the pearl, or wherever the car goes through. An intact pane shows no seams, so nobody sees it change. */
  function cut(by) {
    const [W, H] = size(), at = by ? { x: by.x, y: by.y } : mark(spot(), DIST); struck = by ? 'car' : 'pearl';
    at.x = clamp(at.x, -W * 0.45, W * 0.45); at.y = clamp(at.y, -H * 0.42, H * 0.42); centre = at;
    const made = fracture(W, H, at, portrait ? 88 : 132);
    if (glass) { glassScene.remove(glass); cells.remove(holes); glass.geometry.dispose(); poseTex.dispose(); }
    shards = made.shards; forms = makeFormations(shards);
    glass = new Mesh(made.geometry, glassMat); glass.frustumCulled = false; glassScene.add(glass);
    holes = new Mesh(made.geometry, cellMat); holes.frustumCulled = false; cells.add(holes);
    pose = new Float32Array(shards.length * 4 * 4); // place and size, turn, crack and seed, place at rest and how far this piece's hole has opened
    poseTex = new DataTexture(pose, shards.length, 4, RGBAFormat, FloatType);
    glassMat.uniforms.tPose.value = poseTex;
    paneFit = viewW;
  }

  /* sizes */
  const sharp = Math.min(devicePixelRatio || 1, 2), MEMO = 'glass-sharpness';
  let rt0, rt1, dpr = sharp, smoothing = 4, first = 12, gaps = [], before = 0, was = 0, settled = false;
  try { const k = +sessionStorage.getItem(MEMO); if (k >= 0.8 && k < sharp) { dpr = k; smoothing = 2; } } catch { /* private window */ }
  function targets() {
    renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
    const v = renderer.getDrawingBufferSize(shared.uRes.value);
    for (const t of [rt0, rt1]) t?.dispose();
    const opt = { type: HalfFloatType, samples: smoothing, colorSpace: NoColorSpace, resolveDepthBuffer: false };
    rt0 = new WebGLRenderTarget(v.x, v.y, opt); rt1 = new WebGLRenderTarget(v.x, v.y, opt);
  }
  // three smooths the edges of the whole picture again after every render call, up to ten times a frame here. Once, when a picture is finished, is enough.
  const nothing = new Scene(), begin = (t) => { renderer.setRenderTarget(t); renderer.clear(); if (t) t.samples = 0; }, finish = (t) => { t.samples = smoothing; renderer.render(nothing, flat); };
  /** Another page takes over: give the memory back, and take it again on the way back. */
  const rest = () => { for (const t of [rt0, rt1]) t?.dispose(); rt0 = rt1 = null; renderer.setSize(1, 1, false); renderer.getContext().flush(); }, wakeUp = () => { if (!rt0) targets(); };
  /** Looks at the last pictures and goes straight to a sharpness this machine can draw. If that did not help, something else sets the pace (a phone saving power draws 30 a second), and the sharp picture comes back. */
  function adapt() {
    const gap = gaps.sort((a, b) => a - b)[gaps.length >> 1]; gaps = [];
    if (before && gap > before * 0.88 && before < 0.04) { dpr = was; smoothing = 4; settled = true; }
    else if (gap > 0.022 && dpr > 0.8) { before = gap; was = dpr; dpr = Math.max(0.8, dpr * Math.max(0.55, Math.min(0.85, Math.sqrt(0.016 / gap)))); smoothing = 2; }
    else { before = 0; return; }
    targets(); try { sessionStorage.setItem(MEMO, dpr); } catch { /* private window */ }
  }
  let sizeKey = '';
  function resize() {
    const key = `${innerWidth}x${innerHeight}`, widthChanged = !sizeKey.startsWith(`${innerWidth}x`);
    if (key === sizeKey) return;
    sizeKey = key;
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    viewW = VIEW_H * camera.aspect;
    portrait = innerWidth <= 832;
    targets();
    if (widthChanged || !glass) { cut(); titles.forEach(ink); }
    fitRooms();
  }

  /* one shard's place in world w */
  const spare = () => ({ p: new Vector3(), q: new Quaternion(), s: 1 });
  const a = spare(), b = spare(), c = spare(), pa = spare(), pb = spare(), qr = new Quaternion(), axis = new Vector3();
  let room = [];
  // Phones stack heading, glass and copy, so the glass takes exactly the gap the text leaves.
  function fitRooms() {
    room = scenes.map((el, w) => {
      if (!REACH[w]) return null;
      if (!portrait) return ANCHORS[w][0];
      const top = el.querySelector('.stage').getBoundingClientRect().top, vh = innerHeight;
      const from = el.querySelector('.lockup').getBoundingClientRect().bottom - top + 14, to = el.querySelector('.copy, .pieces').getBoundingClientRect().top - top - 14;
      const [x, , cap] = ANCHORS[w][1], [hh, hw] = REACH[w];
      const k = Math.min(cap * 1.35, (((to - from) / vh) * VIEW_H) / 2 / hh, (viewW * 0.5) / hw);
      return [x * 0.6, 0.5 - (from + to) / 2 / vh, Math.max(k, 0.12)];
    });
  }
  const anchor = (w) => room[w];
  const breadth = () => (portrait ? 1 : clamp(viewW / 14, 0.62, 1.12));

  function pane(i, o, held, mended, T) {
    const s = shards[i], k = viewW / paneFit, seam = lerp(0.85, 0.16, smooth(clamp((s.y * k) / VIEW_H * 5 + 0.75))), gap = mended ? 1.008 : 1;
    const cracked = mended ? 1 : clamp((held * 1.3 - s.dist) / 0.16);
    const push = cracked * held * (mended ? 0 : 1);
    o.p.set(s.x * k * gap, s.y * k * gap, (s.r[0] - 0.3) * 0.5 * push);
    qr.setFromAxisAngle(axis.set(s.r[1] - 0.5, s.r[2] - 0.5, 0).normalize(), (mended ? 0.05 * seam * seam : 0.2 * push) * (s.r[3] - 0.5) * 2);
    o.q.copy(qr); o.s = k * (mended ? 0.995 : 1);
    // the seams have healed most where the heading is read through them
    o.c = mended ? seam : cracked;
    if (mended) o.p.z += Math.sin(T * 0.5 + s.dist * 5) * 0.05 * seam;
    else if (blow.since < 1.2) { // the pane gives where it is struck, and the blow runs outwards through it
      const dx = o.p.x - centre.x, dy = o.p.y - centre.y, d = Math.hypot(dx, dy) || 1, t = blow.since - d * 0.022;
      if (t > 0) { const w = blow.force * Math.exp(-t * 5.5 - d * 0.42); o.p.z += w * 0.62 * Math.cos(t * 27); qr.setFromAxisAngle(axis.set(-dy / d, dx / d, 0), w * 0.17 * Math.sin(t * 27 + 0.5) * (0.4 + 0.6 * cracked)); o.q.premultiply(qr); }
    }
  }
  function drift(i, o, T) {
    const s = shards[i], r = s.r, spread = portrait ? 1.35 : 1.3;
    const ang = Math.atan2(s.y, s.x * 0.6) + (r[0] - 0.5) * 0.5, R = 0.62 + r[1] * 0.55;
    o.p.set(Math.cos(ang) * viewW * 0.5 * R * spread, Math.sin(ang) * VIEW_H * 0.5 * R * spread + Math.sin(T * 0.4 + r[2] * 9) * 0.12, -4 + r[2] * 8.5);
    qr.setFromAxisAngle(axis.set(r[3] - 0.5, r[4] - 0.5, r[5] - 0.5).normalize(), r[0] * 6 + T * (0.12 + r[1] * 0.2));
    o.q.copy(qr); o.s = 0.85; o.c = 1;
  }
  function world(w, i, o, q, st) {
    if (w === 0) {
      pane(i, o, st.held, false, st.T);
      if (st.open > 0.0005) {
        // the pieces next to the hole go first and fastest, the rim follows. All of it hangs on tau alone, so the way back is the same way
        const s = shards[i], r = s.r, tau = Math.max(0, st.tau - s.dist * 0.2 - r[1] * 0.03), open = 1 - Math.exp(-2.6 * tau) * (1 - st.scrolled);
        const dx = o.p.x - centre.x, dy = o.p.y - centre.y, d = Math.hypot(dx, dy) || 1, near = Math.exp(-d * d * 0.09), kick = tau * Math.exp(-tau * 2.7);
        drift(i, c, st.T);
        o.p.lerp(c.p, open); o.q.slerp(c.q, open); o.s = lerp(o.s, c.s, open); o.c = Math.max(o.c, clamp(open * 12));
        o.p.x += (dx / d) * kick * (2 + 9 * near * (0.3 + r[0])); o.p.y += (dy / d) * kick * (2 + 9 * near * (0.3 + r[4])) - kick * 1.4; o.p.z += kick * (1.5 + 17 * near * r[3]);
        qr.setFromAxisAngle(axis.set(r[3] - 0.5, r[4] - 0.5, (r[0] - 0.5) * 0.4).normalize(), kick * (3 + 16 * near)); o.q.premultiply(qr);
      }
      return;
    }
    if (w === 9) return pane(i, o, 0, true, st.T);
    forms[w].place(i, q, st.T, o);
    const [ax, ay, k] = anchor(w), g = k * breadth();
    o.p.multiplyScalar(g); o.p.x += ax * viewW; o.p.y += ay * VIEW_H; o.s *= g; o.c = 1;
  }
  /* A car goes through. Every piece flies on its own arc; the arc only depends on tau, so running tau backwards puts the pane together again. */
  function fling(i, o, w, hit) {
    const s = shards[i], r = s.r, dx = o.p.x - hit.x, dy = o.p.y - hit.y, far = Math.hypot(dx, dy) || 1, t = hit.tau - far * 0.034 - r[1] * 0.02;
    if (t <= 0) return 0;
    const near = Math.exp(-far * far * 0.11), slow = (1 - Math.exp(-1.5 * t)) / 1.5, out = 1.6 + 4.2 * near * (0.4 + r[0]);
    const off = hit.dir < 0 ? 15 * Math.max(0, t - 0.42) ** 2 : 0; // on the way in the view has to be clear by the end
    o.p.x += (dx / far) * (out * slow + off) + (r[2] - 0.5) * 3 * slow; o.p.y += (dy / far) * (out * slow + off) + (r[4] - 0.35) * 3.4 * slow - 2.6 * t * t - off * 0.35;
    o.p.z += (hit.dir * (1.2 + 15 * near * (0.35 + r[3])) + (r[5] - 0.42) * 5) * slow;
    qr.setFromAxisAngle(axis.set(r[3] - 0.5, r[4] - 0.5, (r[0] - 0.5) * 0.5).normalize(), t * (2.5 + r[1] * 7)); o.q.premultiply(qr); o.c = Math.max(o.c, clamp(t * 14));
    return t;
  }
  /* on some small screens the car parks where the pearl floats: it moves over for as long as the car is there */
  let nook = null, aside = 0; const DEEP = (DIST + 1.4) / DIST;
  const float = () => { const up = portrait && camera.aspect < 1.25; return { x: viewW * (up ? -0.24 : 0.355), y: VIEW_H * (up ? -0.13 : 0.16), s: up ? 0.62 : 1.05 }; };
  const spot = () => { const a = float(), b = nook || a, k = smooth(aside); return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: -1.4, s: lerp(a.s, b.s, k) }; };
  let blow = { force: 0, since: 9 };
  function pearlAt(w, o, q, st) {
    if (w === 0) return st.strike.pose(o, spot());
    if (w === 9) { o.p.set(viewW * (portrait ? 0.2 : 0.31), VIEW_H * (portrait ? -0.02 : -0.14), -1.6); o.s = portrait ? 0.8 : 1.35; return; }
    forms[w].pearl(q, st.T, o);
    const [ax, ay, k] = anchor(w), g = k * breadth();
    o.p.multiplyScalar(g); o.p.x += ax * viewW; o.p.y += ay * VIEW_H; o.s *= g;
  }

  const proj = new Vector3();
  function draw(v) {
    if (!rt0) return; // away, see rest()
    const { i: w, q, dt, ride, strike } = v, hit = ride?.hit, f = v.calm ? (v.f > 0.5 ? 1 : 0) : v.f, next = Math.min(w + 1, scenes.length - 1);
    // scrolling breaks the glass too, for anyone who does not hold
    const scrolled = w === 0 ? smooth(clamp((q - 0.15) / 0.75)) : 1; blow = strike.blow;
    const st = { T: v.T, strike, scrolled, held: Math.max(v.held, w === 0 ? clamp(q * 5) : 1), open: 1 - (1 - v.broken) * (1 - scrolled), tau: -Math.log(1 - Math.min(0.99999, v.broken)) / 2.6 };

    const A = worlds[w], B = worlds[next], tone = smooth(f);
    shared.uTop.value.lerpColors(A.top, B.top, tone); shared.uBot.value.lerpColors(A.bot, B.bot, tone);
    shared.uGlow.value.lerpColors(A.glow, B.glow, tone); shared.uTint.value.lerpColors(A.tint, B.tint, tone);

    const lum = (c) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    glassMat.uniforms.uFill.value = 0.13 * clamp(1.25 - lum(shared.uBot.value) * 1.7);

    if (v.car === 2 || (v.calm && v.car >= 0)) aside = v.car ? 1 : 0; else if (v.car >= 0) aside = clamp(aside + (v.car ? 1 : -1) * dt * 1.3);
    pearlAt(w, pa, q, st);
    if (f > 0) { pearlAt(next, pb, 0, st); const e = smooth(f); pa.p.lerp(pb.p, e); pa.p.y += Math.sin(e * Math.PI) * 0.5; pa.s = lerp(pa.s, pb.s, e); }
    pearl.position.copy(pa.p); shared.uPearl.value.copy(pa.p); shared.uSpin.value.copy(strike.spin);
    const shape = w === 0 ? 1 + (strike.k - 1) * clamp(1 - f * 4) : 1, slim = 1 / Math.sqrt(shape); pearl.scale.set(slim, shape, slim).multiplyScalar(pa.s); if (shape !== 1) pearl.quaternion.setFromUnitVectors(POLE, strike.dir); else pearl.quaternion.identity();
    const floor = w === 0 && f === 0 ? strike.floor : null;
    if (floor) {
      image.position.set(pa.p.x, 2 * floor.y - pa.p.y, pa.p.z); image.scale.copy(pearl.scale); image.quaternion.set(-pearl.quaternion.x, pearl.quaternion.y, -pearl.quaternion.z, pearl.quaternion.w); imageMat.uniforms.uImage.value.set(floor.y, 0.34 * floor.near);
      shade.position.set(pa.p.x, floor.y + 0.02, pa.p.z); shade.scale.set(pa.s * (1.9 - 0.7 * floor.near), pa.s * 0.3, 1); shade.material.uniforms.uDark.value = 0.62 * floor.near ** 2;
    }

    for (let i = 0; i < shards.length; i++) {
      const r = shards[i].r;
      world(w, i, a, q, st);
      if (f > 0) {
        // pieces leave one after another and take the long way round
        const t = smooth(clamp(f * 1.55 - r[5] * 0.55)), arc = Math.sin(t * Math.PI);
        world(next, i, b, 0, st);
        a.p.lerp(b.p, t);
        a.p.x += (r[0] - 0.5) * 3.4 * arc; a.p.y += (r[1] - 0.5) * 3.4 * arc; a.p.z += (r[2] - 0.35) * 5 * arc;
        a.q.slerp(b.q, t); qr.setFromAxisAngle(axis.set(r[3] - 0.5, r[4] - 0.5, r[0] - 0.5).normalize(), arc * 2.4); a.q.multiply(qr);
        a.s = lerp(a.s, b.s, t); a.c = lerp(a.c, b.c, t);
      }
      const o = i * 4, n = shards.length * 4, s = shards[i], k = viewW / paneFit;
      const gone = hit ? fling(i, a, w, hit) : 0;
      pose[3 * n + o] = s.x * k; pose[3 * n + o + 1] = s.y * k; pose[3 * n + o + 2] = ride ? ride.open(gone, s) : 0;
      pose[o] = a.p.x; pose[o + 1] = a.p.y; pose[o + 2] = a.p.z; pose[o + 3] = a.s;
      pose[n + o] = a.q.x; pose[n + o + 1] = a.q.y; pose[n + o + 2] = a.q.z; pose[n + o + 3] = a.q.w;
      pose[2 * n + o] = a.c; pose[2 * n + o + 1] = r[2];
    }
    poseTex.needsUpdate = true;

    /* headings follow the page */
    for (const t of titles) {
      const box = t.head.getBoundingClientRect();
      t.mesh.visible = !!t.u.tMap.value && box.bottom + t.pad > 0 && box.top - t.pad < innerHeight;
      if (!t.mesh.visible) continue;
      const x = box.left - t.pad, yb = box.bottom + t.pad;
      t.u.uRect.value.set((x / innerWidth) * 2 - 1, 1 - (yb / innerHeight) * 2, ((box.width + t.pad * 2) / innerWidth) * 2, ((box.height + t.pad * 2) / innerHeight) * 2);
    }

    /* light */
    shared.uKey.value.x += ((v.pointer[0] - 0.5) * 2.2 - shared.uKey.value.x) * 0.06;
    shared.uKey.value.y += (0.35 + v.pointer[1] * 0.9 - shared.uKey.value.y) * 0.06;
    camera.position.x = Math.sin(v.now * 0.09) * 0.12 * v.shake; camera.position.y = Math.cos(v.now * 0.075) * 0.12 * v.shake; camera.position.z = ride?.z ?? DIST - 0.3 * v.shake * v.shake;
    camera.updateMatrixWorld();
    proj.copy(pa.p).project(camera);
    sky.u.uLight.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5); sky.u.uAspect.value = camera.aspect; sky.u.uT.value = v.T; sky.u.uFlash.value = 0.7 * v.shake * v.shake;
    glassMat.uniforms.uSplit.value = pa.p.z; glassMat.uniforms.uThere.value = ride?.glass ?? 1;

    /* passes */
    const car = ride?.car, window_ = ride?.window > 0; if (ride) ride.place(camera);
    pearlMat.colorWrite = true;
    begin(rt0); renderer.render(sky.s, flat); renderer.render(letters, flat); if (floor) renderer.render(ground, camera); renderer.render(pearlScene, camera);
    if (window_) {
      const u = opening.material.uniforms, [W, H] = size(); u.uHalf.value.set(W / 2, H / 2); u.uFull.value = ride.full; opening.visible = ride.full > 0;
      cellMat.uniforms.uGo.value = ride.go; cellMat.uniforms.uFit.value = viewW / paneFit; renderer.render(cells, camera);
    }
    if (car && ride.layer > 0) car.draw(renderer, ride.layer === 1 ? { side: -1, shadow: ride.shade } : { shadow: ride.shade });
    finish(rt0); pearlMat.colorWrite = false; // from here the pearl only hides what is behind it
    for (const [target, back, pass] of [[rt1, rt0, 0], [null, rt1, 1]]) {
      begin(target);
      copy.u.tMap.value = back.texture; renderer.render(copy.s, flat);
      if (!window_) renderer.render(pearlScene, camera);
      if (car && ride.layer < 2 && pass) car.draw(renderer, ride.layer === 1 ? { side: 1, shadow: ride.shade } : {});
      glassMat.uniforms.uPass.value = pass; glassMat.uniforms.tBack.value = back.texture;
      renderer.render(glassScene, camera); if (target) finish(target);
    }
    if (car && ride.layer === 0) car.draw(renderer, { solid: false, shadow: ride.shade, mirror: ride.mirror }); // over the glass: a faint image must not cut a hole into it
    if (ride?.smoke.length) puffs(ride);
    while (strike.bursts.length) splinters.burst(strike.bursts.shift());
    splinters.draw(renderer, camera, dt * strike.rate, dt);

    /* step the resolution down on machines that cannot keep up */
    if (first > 0) first--; else if (!settled && v.gone < 0.5 && gaps.push(v.gone) >= 24) adapt();
  }

  /* tyre smoke, drawn over everything */
  const MOST = 64, fogGeo = new InstancedBufferGeometry(), fog = new Scene(), at4 = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4), look4 = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  fogGeo.setAttribute('position', quad.getAttribute('position')); fogGeo.setIndex(quad.getIndex()); fogGeo.setAttribute('iAt', at4); fogGeo.setAttribute('iLook', look4);
  const fogMat = new ShaderMaterial({ vertexShader: S.smokeVert, fragmentShader: S.smokeFrag, uniforms: { ...shared, uCity: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  const fogMesh = new Mesh(fogGeo, fogMat); fogMesh.frustumCulled = false; fogMesh.matrixAutoUpdate = false; fog.add(fogMesh);
  function puffs(ride) {
    const n = Math.min(MOST, ride.smoke.length); for (let i = 0; i < n; i++) { const p = ride.smoke[i]; at4.setXYZW(i, p.x, p.y, p.z, p.size); look4.setXYZW(i, p.alpha, p.seed, p.turn, 0); }
    at4.needsUpdate = look4.needsUpdate = true; fogGeo.instanceCount = n; fogMat.uniforms.uCity.value = ride.city; renderer.render(fog, ride.car.cam);
  }

  /* what the car needs to know about the page */
  const place = {
    get width() { return viewW; }, get tall() { return portrait; }, height: VIEW_H, dist: DIST, shared, renderer, camera, canvas,
    /** The first screen's pearl in pixels: x, y, radius. */
    pearl() { const a = float(), u = innerHeight / VIEW_H / DEEP; return [innerWidth / 2 + a.x * u, innerHeight / 2 - a.y * u, a.s * u]; },
    /** Where it goes while the car stands in its place: the same three numbers, or null if it can stay. */
    nook(c) { const u = innerHeight / VIEW_H / DEEP; nook = c && { x: (c[0] - innerWidth / 2) / u, y: (innerHeight / 2 - c[1]) / u, s: c[2] / u }; },
    toWorld, size, cut,
    /** Makes sure the pane is cut where the pearl will hit it. */
    aim() { const p = mark(spot(), DIST); if (struck !== 'pearl' || Math.hypot(p.x - centre.x, p.y - centre.y) > 0.3) cut(); },
    aspect: () => innerWidth / innerHeight,
    /** The picture of the street. fit: how much of it one screen shows, across and up. */
    street(image, fit) {
      const t = image instanceof Texture ? image : new Texture(image); t.colorSpace = NoColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.wrapS = t.wrapT = MirroredRepeatWrapping; t.needsUpdate = true; // a little beyond the edge there is more asphalt and more sky
      cellMat.uniforms.tCity.value?.dispose(); cellMat.uniforms.tCity.value = t; cellMat.uniforms.uPic.value.set(...fit); return t;
    },
    warm: () => renderer.compileAsync(cells, camera).then(() => renderer.compileAsync(fog, camera)),
  };

  resize(); splinters.compile(renderer, camera); renderer.compile(ground, camera);
  if (import.meta.env.DEV) window.__stage = { shards: () => shards.length, dpr: () => dpr, pearl: () => pearl.scale.x };
  return { draw, resize, place, rest, wakeUp };
}
