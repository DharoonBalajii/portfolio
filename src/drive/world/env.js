// Sun, sky and the ambient light measured from the sky itself.
import { TextureLoader, Texture, RepeatWrapping, ClampToEdgeWrapping, LinearMipmapLinearFilter, NoColorSpace, Vector3, Vector4, Matrix4, Vector2, Mesh, BufferGeometry, BufferAttribute, LessEqualDepth, DataTexture, RGFormat, FloatType, NearestFilter } from 'three';
import { LEN, lerp, smooth } from '../track.js';
import { world } from '../gl/material.js';
import { noise } from '../gl/textures.js';

export const SUN_AZ = (-130 * Math.PI) / 180;
export const NEVER = 1e9;

export function uniforms() {
  const brk = new Float32Array(2048 * 16 * 2); for (let i = 0; i < brk.length; i += 2) brk[i] = NEVER;
  const t = new DataTexture(brk, 2048, 16, RGFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true;
  return {
    uJVP: { value: new Matrix4() }, uVP: { value: new Matrix4() }, uPVP: { value: new Matrix4() }, uCam: { value: new Vector3() }, uCV: { value: new Vector3() }, uPlop: { value: Array.from({ length: 6 }, () => new Vector4(0, 0, 1e9, 1)) }, uEye: { value: new Vector3() }, uAim: { value: new Vector3() }, uTick: { value: 0 }, uT: { value: 0 }, uPT: { value: 0 }, uRes: { value: new Vector2() },
    uBreak: { value: t }, uLen: { value: LEN }, uSun: { value: new Vector3() }, uSunCol: { value: new Vector3() }, uSunK: { value: 1 }, uSH: { value: Array.from({ length: 9 }, () => new Vector3()) }, uGround: { value: new Vector3() }, uSky: { value: null },
    uPL: { value: Array.from({ length: 4 }, () => new Vector4()) }, uPLc: { value: Array.from({ length: 4 }, () => new Vector3()) }, uFog: { value: new Vector4(0.0011, 0.022, 7, 0) }, uBank: { value: new Vector4(0, 0, 0, 0) }, uReal: { value: 0 }, uUnder: { value: new Matrix4() }, uNoise: { value: noise() },
  };
}

export async function loadSky(U, url) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(url)); i.src = url; });
  const t = new Texture(img); t.colorSpace = NoColorSpace; t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; U.uSky.value = t;
  // project the picture onto spherical harmonics
  const W = 128, H = 32, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data;
  const sh = U.uSH.value; sh.forEach((v) => v.set(0, 0, 0)); const add = (d, r, gg, b, w) => {
    const Y = [0.282095, 0.488603 * d[1], 0.488603 * d[2], 0.488603 * d[0], 1.092548 * d[0] * d[1], 1.092548 * d[1] * d[2], 0.315392 * (3 * d[2] * d[2] - 1), 1.092548 * d[0] * d[2], 0.546274 * (d[0] * d[0] - d[1] * d[1])], A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25];
    for (let k = 0; k < 9; k++) { sh[k].x += r * w * Y[k] * A[k]; sh[k].y += gg * w * Y[k] * A[k]; sh[k].z += b * w * Y[k] * A[k]; }
  };
  const avg = [0, 0, 0]; let aw = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 1 - (y + 0.5) / H, el = v * v * Math.PI / 2, az = ((x + 0.5) / W - 0.5) * Math.PI * 2, dEl = (v * Math.PI) / H, w = Math.cos(el) * dEl * ((Math.PI * 2) / W), i = (y * W + x) * 4, L = [0, 1, 2].map((k) => Math.min(6 * (px[i + k] / 255) ** 2.2, 2.4));
    add([Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], ...L, w); const cw = w * Math.sin(el); aw += cw; for (let k = 0; k < 3; k++) avg[k] += L[k] * cw;
  }
  const G = U.uGround.value.set(avg[0] / aw, avg[1] / aw, avg[2] / aw).multiply(new Vector3(0.34, 0.29, 0.25)); G.add(new Vector3(0.30, 0.18, 0.10));
  for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) { const el = -((y + 0.5) / 8) * Math.PI / 2, az = (x / 16) * Math.PI * 2; add([Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], G.x, G.y, G.z, Math.cos(el) * (Math.PI / 16) * (Math.PI / 8)); }
}

/** The light drops from late afternoon to sunset along the route. */
export function sunAt(U, s) {
  const k = smooth(200, 3900, s), el = (lerp(27, 10.5, k) * Math.PI) / 180;
  U.uSun.value.set(Math.sin(SUN_AZ) * Math.cos(el), Math.sin(el), Math.cos(SUN_AZ) * Math.cos(el));
  const late = smooth(2300, 3300, s); U.uFog.value.set(lerp(0.0011, 0.00062, late), 0.022, lerp(7, 2.1, late), 0); U.uSunK.value = lerp(1, 0.8, late);
  U.uSunCol.value.set(lerp(5.6, 6.4, k), lerp(3.75, 3.35, k), lerp(2.15, 1.35, k));
}

export function skyDome(U) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
  const m = world(U, {
    uniforms: { uInvVP: { value: new Matrix4() } }, depthFunc: LessEqualDepth, depthWrite: false,
    vs: 'in vec3 position; uniform mat4 uInvVP; out vec3 vD; void main() { vec4 p = uInvVP * vec4(position.xy, 1., 1.); vD = p.xyz / p.w - uCam; vec3 w = uCam + normalize(vD) * 5000.; vCur = uVP * vec4(w, 1.); vPrev = uPVP * vec4(w, 1.); gl_Position = vec4(position.xy, 1., 1.); }',
    fs: 'in vec3 vD; void main() { vec3 d = normalize(vD); vec3 c = sky(d, 0.); vec3 s = normalize(vec3(uSun.x, .148, uSun.z)); float m = dot(d, s); c += vec3(1., .72, .42) * 26. * smoothstep(.99992, .99997, m); emit(c, 0., vec3(0., 1., 0.), 1., 0.); oVel.z = 5000.; }',
  });
  const mesh = new Mesh(g, m.color); mesh.frustumCulled = false; mesh.renderOrder = 100; mesh.userData.inv = m.uniforms.uInvVP; return mesh;
}
