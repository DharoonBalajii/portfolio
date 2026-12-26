// Surface textures, drawn on the graphics card while the game loads. Nothing to download or license.
import { DataTexture, WebGLArrayRenderTarget, RGBAFormat, UnsignedByteType, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, CanvasTexture, SRGBColorSpace, NoColorSpace, ClampToEdgeWrapping } from 'three';

/** Layer order, and how many metres one tile covers. */
export const LAYERS = ['stone', 'stucco', 'brick', 'concrete', 'asphalt', 'paving', 'metal', 'rock', 'gravel', 'wood'];
export const TILE = [3.2, 4, 1.6, 4, 2.4, 2.4, 3, 3, 3, 2.4];

const surf = /* glsl */`
uniform float uL; uniform float uWhich; uniform float uSize; out vec4 o;
float P(vec2 i, float n) { return h21(mod(i, n) + uL * 17.3); }
float pv(vec2 p, float n) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(P(i, n), P(i + vec2(1, 0), n), f.x), mix(P(i + vec2(0, 1), n), P(i + 1., n), f.x), f.y); }
float pf(vec2 u, float n, int k) { float a = .5, s = 0., w = 0.; for (int i = 0; i < k; i++) { s += a * pv(u * n + float(i) * 3., n); w += a; n *= 2.; a *= .52; } return s / w; }
vec3 pw(vec2 u, float n) { vec2 p = u * n, i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, n); vec2 r = g + h22(c + uL * 7.1) - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = h21(c + 3.7); } else b = min(b, d); } return vec3(sqrt(a), sqrt(b) - sqrt(a), id); }
float line(float x, float w) { return smoothstep(w, w * .35, abs(x)); }
float cracks(vec2 u, float n, float w) { vec2 q = u + (vec2(pf(u, n * 2., 3), pf(u.yx, n * 2., 3)) - .5) * .5 / n; float d = pw(q, n).y; return smoothstep(w, 0., d) * smoothstep(.45, .62, pf(u + .3, n, 2)); }
// height in rgb-less a; roughness returned through r
vec4 S(vec2 u, out float r) {
  int L = int(uL + .5); vec3 c = vec3(.8); float h = .5; r = .8;
  if (L == 0) { vec2 p = u * vec2(4., 8.); float row = floor(p.y); p.x += mod(row, 2.) * .5 + .12 * (h11(row + 2.) - .5) * 0.; vec2 i = floor(p), f = fract(p); float id = P(i, 8.), j = min(min(f.x, 1. - f.x) * .8, min(f.y, 1. - f.y) * .4); float jt = smoothstep(.004, .016, j); float n = pf(u, 12., 5), g = pf(u + .5, 90., 3), pit = smoothstep(.62, .8, pf(u + .2, 48., 3)); h = jt * (.72 + .10 * id) + n * .12 + g * .05 - pit * .12; c = mix(vec3(.74, .70, .63), vec3(.93, .89, .82), n * .7 + id * .3) * (.90 + .16 * id); c *= mix(.52, 1., jt) * (1. - pit * .25); c = mix(c, c * vec3(.80, .77, .72), smoothstep(.5, .8, pf(u + .7, 3., 4)) * .5); r = .82 - n * .12; }
  else if (L == 1) { float n = pf(u, 6., 6), g = pf(u, 120., 3), k = cracks(u, 5., .035), st = smoothstep(.48, .75, pf(u * vec2(1., 1.) + .4, 4., 5)), pl = smoothstep(.70, .73, pf(u + .13, 5., 5)); h = .55 + n * .18 + g * .10 - k * .35 - pl * .20; c = mix(vec3(.86, .85, .83), vec3(.98, .97, .95), n) * (1. - k * .45) * (1. - st * .16); c = mix(c, vec3(.62, .56, .49) * (.8 + .3 * g), pl); r = .86 - st * .10; }
  else if (L == 2) { vec2 p = u * vec2(8., 24.); float row = floor(p.y); p.x += mod(row, 2.) * .5; vec2 i = floor(p), f = fract(p); float id = P(i, 24.), id2 = P(i + 40., 24.), j = min(min(f.x, 1. - f.x) * .2, min(f.y, 1. - f.y) * .0667); float jt = smoothstep(.0028, .0062, j + (pf(u, 60., 2) - .5) * .003), n = pf(u, 40., 4); h = jt * (.62 + .22 * id2) + n * .18; vec3 b = mix(vec3(.50, .20, .13), vec3(.70, .34, .22), id); b = mix(b, vec3(.30, .13, .11), smoothstep(.82, .95, id2)); b *= .78 + .42 * n; c = mix(vec3(.60, .56, .50) * (.75 + .4 * n), b, jt); c = mix(c, vec3(.80, .78, .74), smoothstep(.60, .85, pf(u + .3, 5., 5)) * .20); r = mix(.92, .74, jt); }
  else if (L == 3) { float n = pf(u, 5., 6), g = pf(u, 100., 3), b = pw(u, 46.).x, pit = smoothstep(.12, .05, b) * step(.78, pw(u, 46.).z), f = line(fract(u.y * 4.) - .5, .012) * .35, st = pf(u * vec2(1., 1.) + .6, 7., 4); h = .6 + n * .12 + g * .08 - pit * .4 - f * .25; c = mix(vec3(.60, .59, .57), vec3(.80, .79, .76), n * .6 + g * .3) * (1. - pit * .45) * (1. - f * .2); c *= .88 + .2 * st; r = .80 - st * .08; }
  else if (L == 4) { vec3 a = pw(u, 150.), b = pw(u + .37, 74.), d = pw(u + .71, 250.); float n = pf(u, 8., 5), big = step(.62, b.z), s = max(smoothstep(.55, .18, a.x) * (.45 + .55 * a.z), smoothstep(.42, .14, b.x) * big); float k = cracks(u, 3., .018); h = .25 + s * .55 + smoothstep(.5, .1, d.x) * .15 - k * .4; c = mix(vec3(.052, .053, .056), mix(vec3(.17, .165, .16), vec3(.33, .32, .30), a.z * a.z), s * (.35 + .35 * n)); c *= .75 + .55 * n; c *= 1. - k * .6; r = .88 - s * .18; }
  else if (L == 5) { vec2 p = u * 4., i = floor(p), f = fract(p); float id = P(i, 4.), id2 = P(i + 9., 4.), j = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * .6, jt = smoothstep(.004, .013, j), n = pf(u, 10., 5), sp = pw(u, 170.).z; h = jt * (.7 + .16 * id2) + n * .10; c = mix(vec3(.40, .385, .36), vec3(.62, .60, .56), id * .6 + n * .4) * (.86 + .24 * sp); c *= mix(.42, 1., jt); c = mix(c, c * .62, smoothstep(.62, .75, pf(u + .4, 7., 4)) * .5); r = .72 - n * .1; }
  else if (L == 6) { float w = sin(u.x * 6.28318 * 20.), n = pf(u, 8., 5), run = pf(vec2(u.x, u.y * .12 + .3), 40., 4), ru = smoothstep(.56, .72, run * .6 + n * .5 + (1. - fract(u.y)) * .06), sc = line(fract(u.y * 2.) - .5, .012); h = .5 + w * .42 - ru * .05 - sc * .1; c = mix(vec3(.88), vec3(.98), n); c = mix(c, mix(vec3(.30, .13, .06), vec3(.50, .25, .11), pf(u, 40., 3)), ru); r = mix(.42, .88, ru); }
  else if (L == 7) { float n = pf(u, 4., 7), k = 1. - abs(pf(u + .3, 6., 5) * 2. - 1.), w = pw(u, 14.).y; h = n * .55 + k * .25 + smoothstep(0., .3, w) * .25; c = mix(vec3(.24, .19, .14), vec3(.50, .42, .33), n) * (.55 + .6 * smoothstep(0., .22, w)); r = .93; }
  else if (L == 8) { vec3 a = pw(u, 70.); float n = pf(u, 6., 4); h = smoothstep(.6, .05, a.x) * (.4 + .6 * a.z); c = mix(vec3(.16, .155, .15), vec3(.42, .40, .37), a.z) * (.55 + .5 * h) * (.8 + .4 * n); r = .92; }
  else { float x = u.x * 12., id = P(vec2(floor(x), 3.), 12.), f = fract(x), jt = smoothstep(.02, .06, min(f, 1. - f)); float g = pf(vec2(u.x * 1., u.y * .08 + id), 90., 4), n = pf(u, 8., 4); h = jt * (.7 + .1 * id) + g * .15; c = mix(vec3(.30, .23, .17), vec3(.52, .43, .33), g * .7 + id * .3) * mix(.35, 1., jt) * (.8 + .35 * n); r = .78; }
  return vec4(c, h);
}
void main() {
  int L = int(uL + .5); float r, q; vec4 s = S(uv, r); if (uWhich < .5) { o = vec4(sqrt(s.rgb), sat(s.a)); return; }
  float e = 1. / uSize, amp = L == 0 ? .020 : L == 1 ? .010 : L == 2 ? .012 : L == 3 ? .008 : L == 4 ? .0075 : L == 5 ? .010 : L == 6 ? .050 : L == 7 ? .11 : L == 8 ? .022 : .010, ts = L == 0 ? 3.2 : L == 1 || L == 3 ? 4. : L == 2 ? 1.6 : L == 4 || L == 5 || L == 9 ? 2.4 : 3.;
  float hx = S(uv + vec2(e, 0.), q).a - S(uv - vec2(e, 0.), q).a, hy = S(uv + vec2(0., e), q).a - S(uv - vec2(0., e), q).a; vec2 n = -vec2(hx, hy) * amp / (2. * e * ts); n = clamp(n, -1.5, 1.5) / 3. + .5; o = vec4(n, r, sat(.35 + s.a * .8));
}`;

export function surfaces(pipe, U) {
  const n = pipe.tier.tex, mk = () => { const t = new WebGLArrayRenderTarget(n, n, LAYERS.length, { format: RGBAFormat, type: UnsignedByteType, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, generateMipmaps: false }); t.texture.anisotropy = Math.min(8, pipe.r.capabilities.getMaxAnisotropy()); return t; };
  const m = pipe.pass('surf', surf, { uL: { value: 0 }, uWhich: { value: 0 }, uSize: { value: n } }), A = mk(), B = mk();
  for (const [w, t] of [[0, A], [1, B]]) for (let i = 0; i < LAYERS.length; i++) {
    t.texture.generateMipmaps = i === LAYERS.length - 1; m.uniforms.uL.value = i; m.uniforms.uWhich.value = w; pipe.tri.material = m; pipe.r.setRenderTarget(t, i); pipe.r.render(pipe.fsScene, pipe.fsCam);
  }
  U.uA = { value: A.texture }; U.uB = { value: B.texture };
}

/** Draws lettering into an atlas of equal rows. */
export function letters(rows, w, h, draw, mip = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h * rows.length; const g = c.getContext('2d'); g.textBaseline = 'middle';
  rows.forEach((r, i) => { g.save(); g.translate(0, i * h); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, r, w, h, i); g.restore(); });
  const t = new CanvasTexture(c); t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; }; /* the graphics card has it now */ t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = mip; t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter; t.anisotropy = 8; t.flipY = false; return t;
}
export { SRGBColorSpace };

/** Tiling value noise, so shaders can look it up instead of computing it. */
export function noise() {
  const N = 256, o = new Uint8Array(N * N * 4), grid = (n, seed) => { const g = new Float32Array(n * n); let x = seed; for (let i = 0; i < g.length; i++) { x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; g[i] = ((x ^ (x >>> 13)) >>> 0) / 4294967296; } return g; };
  const layer = (n, seed) => { const g = grid(n, seed), out = new Float32Array(N * N), k = n / N; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + 0.5) * k, v = (y + 0.5) * k, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h), q = (X, Y) => g[(Y % n) * n + (X % n)]; out[y * N + x] = (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; } return out; };
  const L = [layer(32, 11), layer(64, 23), layer(128, 37), layer(256, 53)], G = layer(32, 71), B = layer(32, 97); for (let i = 0; i < N * N; i++) { o[i * 4] = 255 * (L[0][i] * 0.5 + L[1][i] * 0.25 + L[2][i] * 0.125 + L[3][i] * 0.0625); o[i * 4 + 1] = 255 * G[i]; o[i * 4 + 2] = 255 * B[i]; o[i * 4 + 3] = 255; }
  const t = new DataTexture(o, N, N, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
