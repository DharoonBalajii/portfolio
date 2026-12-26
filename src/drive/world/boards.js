// Second lettering atlas (container names, boards, road signs) and the leaf atlas.
import { CanvasTexture, DataTexture, RGBAFormat, UnsignedByteType, NoColorSpace, LinearMipmapLinearFilter, LinearFilter, ClampToEdgeWrapping } from 'three';
import { rng } from '../track.js';

export const STACK = ['TypeScript', 'Next.js', 'BullMQ', 'Redis', 'Postgres', 'Prisma', 'Docker', 'Flutter', 'Dart', 'Python', 'ESP32', 'React', 'Supabase', 'Firebase', 'Twilio', 'OpenCV'];
const BOARDS = [['14 Lighthouse', '#0b1a1c', '#ffc860'], ['7 Harbour', '#0b1a1c', '#ffc860'], ['22 Old Town', '#0b1a1c', '#ffc860'], ['Horn OK Please', '#8c2a18', '#ffe3ad'], ['Goods Carrier', '#f2b73c', '#2a1408'], ['Tea and Biscuits', '#12343b', '#f6efe0'], ['Fresh Lime Juice', '#2f5a3c', '#f5efdc'], ['Banana Chips', '#f2b73c', '#5c1420'], ['Yesterday’s News', '#f7f1e4', '#12343b'], ['Puncture Shop', '#1f2f4d', '#f0c766'], ['Pearl City Salt', '#f3ede2', '#12747a'], ['Customs House', '#12343b', '#f6efe0'], ['Cold Storage', '#e9efef', '#1f2f4d'], ['Net Menders', '#0e5a5c', '#ffe3ad'], ['Boat Builders', '#e9a7a4', '#5c1420'], ['Ice Factory', '#d8eef0', '#17464f']];
const ROADS = [['Gitpath', '300 m', 'fork'], ['Raksha Thunai', '300 m', 'up'], ['LearnFlow', '300 m', 'up'], ['MindMate', '300 m', 'up'], ['Safe Step', '300 m', 'up'], ['Socrates Aid', '300 m', 'up'], ['Lighthouse', '4 km', 'up'], ['Lighthouse', '3 km', 'up'], ['Lighthouse', '2.5 km', 'up'], ['Lighthouse', '2 km', 'up'], ['Lighthouse', '1.5 km', 'up'], ['Lighthouse', '900 m', 'up'], ['Bridge out', 'faster', 'warn'], ['Bridge out', 'do not brake', 'warn'], ['Old Town', 'Harbour', 'sky'], ['Hill Road', 'mind the ball', 'sky']];

export function boardAtlas(big) {
  const k = big ? 1 : 0.5, c = document.createElement('canvas'); c.width = 2048 * k; c.height = 4096 * k; const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 4096); g.textBaseline = 'middle'; const D = 'Gloock', B = '"Hanken Grotesk Variable", "Hanken Grotesk"';
  const fit = (t, x, y, w, z, f, wt = 400) => { do { g.font = `${wt} ${z}px ${f}`; z -= 2; } while (g.measureText(t).width > w && z > 12); g.fillText(t, x, y); };
  STACK.forEach((t, i) => { g.fillStyle = '#fff'; g.textAlign = 'center'; fit(t, 512, i * 128 + 68, 500, 112, i % 3 === 1 ? D : B, i % 3 === 1 ? 400 : 800); });
  // characters for number plates, two to a row in the free margin beside the names
  [...'0123456789ABCDEFGHJKLMNPQRSTUVWX'].forEach((t, i) => { g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 118px ${B}`; g.save(); g.translate((i & 1) * 110 + 55, (i >> 1) * 128 + 69); g.scale(Math.min(1, 72 / g.measureText(t).width), 1); g.fillText(t, 0, 0); g.restore(); });
  BOARDS.forEach(([t, bg, fg], i) => { const y = i * 128; g.fillStyle = bg; g.fillRect(1024, y, 1024, 128); g.fillStyle = g.strokeStyle = fg; g.lineWidth = 4; if (i > 2) g.strokeRect(1024 + 12, y + 12, 1000, 104); g.textAlign = 'center'; fit(t, 1536, y + 68, 900, 92, i < 3 || i % 2 ? B : D, i < 3 ? 800 : i % 2 ? 700 : 400); });
  const arrow = (x, y, s, kind) => {
    g.save(); g.translate(x, y); g.lineWidth = s * 0.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
    if (kind === 'fork') { g.moveTo(0, s); g.lineTo(0, s * 0.3); g.quadraticCurveTo(-s * 0.6, 0, -s * 0.6, -s * 0.8); g.moveTo(0, s * 0.3); g.quadraticCurveTo(s * 0.6, 0, s * 0.6, -s * 0.8); for (const q of [-0.6, 0.6]) { g.moveTo((q - 0.32) * s, -s * 0.42); g.lineTo(q * s, -s * 0.84); g.lineTo((q + 0.32) * s, -s * 0.42); } }
    else { g.moveTo(0, s); g.lineTo(0, -s * 0.8); g.moveTo(-s * 0.5, -s * 0.25); g.lineTo(0, -s * 0.85); g.lineTo(s * 0.5, -s * 0.25); } g.stroke(); g.restore();
  };
  ROADS.forEach(([a, b, kind], i) => {
    const x = (i % 2) * 1024, y = 2048 + (i >> 1) * 256, warn = kind === 'warn', sky = kind === 'sky'; g.fillStyle = warn ? '#f0a02c' : sky ? '#f3ede2' : '#0d5c58'; g.fillRect(x, y, 1024, 256); g.strokeStyle = g.fillStyle = warn ? '#20130a' : sky ? '#12343b' : '#f8f4ea'; g.lineWidth = 7; g.beginPath(); g.roundRect(x + 16, y + 16, 992, 224, 22); g.stroke(); g.textAlign = 'left';
    if (sky) { g.textAlign = 'center'; fit(a, x + 512, y + 104, 860, 128, D); fit(b, x + 512, y + 196, 860, 46, B, 600); return; } fit(a, x + 54, y + (warn ? 108 : 134), warn ? 620 : 560, 124, D); if (warn) { fit(b, x + 58, y + 196, 600, 56, B, 700); for (let q = 0; q < 6; q++) { g.beginPath(); g.moveTo(x + 700 + q * 48, y + 200); g.lineTo(x + 740 + q * 48, y + 60); g.lineTo(x + 764 + q * 48, y + 60); g.lineTo(x + 724 + q * 48, y + 200); g.fill(); } return; } fit(b, x + 660, y + 134, 210, 84, B, 600); arrow(x + 936, y + 128, 62, kind);
  });
  const t = new CanvasTexture(c); t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; }; /* the graphics card has it now */ t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; t.flipY = false; return t;
}

/** Four cells: broad leaves, small leaves with blossom, palmyra fan, coconut frond. */
export function leafAtlas() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }), r = rng(5);
  const leaf = (x, y, a, l, w, col, rib = 'rgba(255,255,210,.35)') => { g.save(); g.translate(x, y); g.rotate(a); const q = g.createLinearGradient(0, -w, 0, w); q.addColorStop(0, col[0]); q.addColorStop(0.49, col[1]); q.addColorStop(0.51, col[2]); q.addColorStop(1, col[3]); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, -w * 1.25, l * 0.75, -w, l, 0); g.bezierCurveTo(l * 0.75, w, l * 0.25, w * 1.25, 0, 0); g.fill(); g.strokeStyle = rib; g.lineWidth = Math.max(1, w * 0.09); g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.96, 0); g.stroke(); g.restore(); };
  const green = (k, warm) => { const h = 82 + warm * -26 + r() * 22, s = 38 + r() * 20, L = 12 + k * 26; return [0, 7, 2, -4].map((d) => `hsl(${h},${s}%,${L + d}%)`); };
  const cluster = (ox, oy, n, l, w, warm) => { g.save(); g.beginPath(); g.rect(ox + 3, oy + 3, 506, 506); g.clip(); for (let i = 0; i < n; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 205, k = i / n; leaf(ox + 256 + Math.cos(a) * q, oy + 256 + Math.sin(a) * q, a + (r() - 0.5) * 1.8, l * (0.7 + r() * 0.6), w * (0.8 + r() * 0.5), green(k * (0.55 + 0.45 * r()), r() < warm ? 1 : 0)); } g.restore(); };
  cluster(0, 0, 120, 92, 21, 0.1); cluster(512, 0, 210, 56, 15, 0.2);
  for (let i = 0; i < 40; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 200, x = 768 + Math.cos(a) * q, y = 256 + Math.sin(a) * q; for (let p = 0; p < 3; p++) leaf(x, y, a + p * 2.1, 24, 11, ['hsl(330,70%,44%)', 'hsl(332,74%,56%)', 'hsl(336,70%,50%)', 'hsl(328,66%,40%)'], 'rgba(255,220,240,.4)'); }
  for (let i = 0; i < 34; i++) { const a = (i / 33 - 0.5) * 2.9 + Math.PI / 2, l = 455 * (0.86 + 0.14 * Math.cos((i / 33 - 0.5) * 3)) * (Math.abs(Math.cos(a)) > 0.9 ? 0.55 : 1); leaf(256, 526, a, Math.min(l, 480), 17, green(0.35 + 0.6 * r(), r() < 0.25 ? 1 : 0)); }
  for (let i = 0; i < 46; i++) for (const sd of [-1, 1]) { const t = i / 45, x = 530 + t * 440, l = 232 * Math.sin(Math.min(1, t * 1.6 + 0.25) * 1.57) * (1 - t * 0.45); leaf(x, 768, sd * (1.08 - t * 0.5), Math.min(l / Math.sin(1.08 - t * 0.5) * 0.92, 300), 7.5, green(0.4 + 0.55 * r(), r() < 0.12 ? 1 : 0)); } g.strokeStyle = 'hsl(66,35%,38%)'; g.lineWidth = 9; g.beginPath(); g.moveTo(522, 768); g.lineTo(1000, 768); g.stroke();
  const d = g.getImageData(0, 0, S, S).data, o = new Uint8Array(S * S * 4); for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a < 24) { o[i] = 58; o[i + 1] = 78; o[i + 2] = 30; o[i + 3] = 0; } else { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = a; } }
  const t = new DataTexture(o, S, S, RGBAFormat, UnsignedByteType); t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
