// Reads the models baked by tools/bake/pack.py.
import { BufferGeometry, BufferAttribute, Box3, Vector3, Sphere } from 'three';

const half = (h) => { const e = (h >> 10) & 31, m = h & 1023, v = e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024); return h & 32768 ? -v : v; };

export async function loadPack(url, onBytes) {
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = +res.headers.get('content-length') || 0; let got = 0;
  const counted = res.body.pipeThrough(new TransformStream({ transform(c, k) { got += c.byteLength; onBytes?.(got, total); k.enqueue(c); } }));
  let buf = await new Response(counted).arrayBuffer();
  // some hosts already unpack .gz bodies; the magic number tells which one arrived
  if (new Uint8Array(buf, 0, 2)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [magic, jl, NV, NI] = new Uint32Array(buf, 0, 4); if (magic !== 0x314b4150) throw new Error(`${url}: not a pack`);
  const man = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 16, jl))), base = 16 + Math.ceil(jl / 4) * 4, src = new Uint8Array(buf, base);
  const rows = new Uint8Array(NV * 24); for (let k = 0; k < 24; k++) { let a = 0; for (let i = 0, p = k * NV, q = k; i < NV; i++, p++, q += 24) { a = (a + src[p]) & 255; rows[q] = a; } }
  const ix = new Uint32Array(NI), o = NV * 24; let last = 0;
  for (let i = 0; i < NI; i++) { const z = (src[o + i] | (src[o + NI + i] << 8) | (src[o + NI * 2 + i] << 16) | (src[o + NI * 3 + i] << 24)) >>> 0; last += (z >>> 1) ^ -(z & 1); ix[i] = last; }
  const u16 = new Uint16Array(rows.buffer), i16 = new Int16Array(rows.buffer), out = {};
  for (const [name, m] of Object.entries(man)) {
    const n = m.nv, P = new Float32Array(n * 3), N = new Int16Array(n * 4), T = new Float32Array(n * 2), D = new Uint8Array(n * 4);
    for (let i = 0, r = m.v * 12; i < n; i++, r += 12) {
      for (let a = 0; a < 3; a++) { P[i * 3 + a] = m.lo[a] + (u16[r + a] / 65535) * m.ex[a]; N[i * 4 + a] = i16[r + 4 + a]; }
      T[i * 2] = half(u16[r + 8]); T[i * 2 + 1] = half(u16[r + 9]); D.set(rows.subarray(r * 2 + 20, r * 2 + 24), i * 4);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 4, true)); g.setAttribute('uv', new BufferAttribute(T, 2)); g.setAttribute('aux', new BufferAttribute(D, 4));
    const I = ix.subarray(m.i, m.i + m.ni); g.setIndex(new BufferAttribute(n < 65536 ? Uint16Array.from(I) : I.slice(), 1));
    const lo = new Vector3(...m.lo), hi = lo.clone().add(new Vector3(...m.ex)); g.boundingBox = new Box3(lo, hi); g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere()); g.name = name; out[name] = g;
  }
  return out;
}
