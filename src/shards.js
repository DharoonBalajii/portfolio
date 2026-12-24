// Breaks one rectangle of glass into convex shards and packs them into a single geometry.
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { Delaunay } from 'd3-delaunay';

export function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const THICK = 0.075;

/** @returns {{geometry: BufferGeometry, shards: {x,y,size,dist,r:number[]}[]}} */
export function fracture(W, H, impact, count, seed = 7) {
  const rnd = mulberry(seed);
  const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x - W / 2 - impact.x, y - H / 2 - impact.y)));
  const pts = [];
  // Real impacts leave small pieces at the centre and long ones at the rim.
  while (pts.length < count) {
    const a = rnd() * Math.PI * 2, r = far * Math.pow(rnd(), 1.25);
    const x = W / 2 + impact.x + Math.cos(a) * r, y = H / 2 + impact.y + Math.sin(a) * r;
    if (x > 0 && x < W && y > 0 && y < H) pts.push([x, y]);
  }
  const vor = Delaunay.from(pts).voronoi([0, 0, W, H]);

  const pos = [], nor = [], edge = [], rim = [], id = [], shards = [];
  const tri = (a, b, c, n, e, m, i) => {
    for (const v of [a, b, c]) { pos.push(...v); nor.push(...n); edge.push(e); rim.push(m); id.push(i); }
  };

  for (let k = 0; k < pts.length; k++) {
    let poly = vor.cellPolygon(k);
    if (!poly) continue;
    poly = poly.slice(0, -1);
    let area = 0, cx = 0, cy = 0;
    poly.forEach(([x0, y0], j) => {
      const [x1, y1] = poly[(j + 1) % poly.length], c = x0 * y1 - x1 * y0;
      area += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
    });
    area /= 2; cx /= 6 * area; cy /= 6 * area;
    if (Math.abs(area) < 0.004) continue;
    if (area < 0) poly.reverse();
    const i = shards.length, size = Math.sqrt(Math.abs(area));
    const onRim = ([x, y]) => [x < 1e-6, x > W - 1e-6, y < 1e-6, y > H - 1e-6];
    const outer = poly.map(([x, y]) => [x - cx, y - cy]);
    const inset = outer.map(([x, y]) => {
      const d = Math.hypot(x, y), b = Math.min(0.06, d * 0.22);
      return [x * (1 - b / d), y * (1 - b / d)];
    });
    const n = outer.length, h = THICK, g = THICK * 0.35;
    for (let j = 0; j < n; j++) {
      const l = (j + 1) % n, [ax, ay] = outer[j], [bx, by] = outer[l], [ix, iy] = inset[j], [jx, jy] = inset[l];
      const len = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / len, ny = -(bx - ax) / len;
      const ra = onRim(poly[j]), rb = onRim(poly[l]), m = ra.some((v, q) => v && rb[q]) ? 1 : 0;
      if (j > 0 && j < n - 1) {
        tri([inset[0][0], inset[0][1], h], [ix, iy, h], [jx, jy, h], [0, 0, 1], 0, 0, i);
        tri([inset[0][0], inset[0][1], -h], [jx, jy, -h], [ix, iy, -h], [0, 0, -1], 0, 0, i);
      }
      const s = 0.74, z = 0.67;
      tri([ix, iy, h], [ax, ay, g], [bx, by, g], [nx * s, ny * s, z], 1, m, i);
      tri([ix, iy, h], [bx, by, g], [jx, jy, h], [nx * s, ny * s, z], 1, m, i);
      tri([ax, ay, g], [ax, ay, -g], [bx, by, -g], [nx, ny, 0], 1, m, i);
      tri([ax, ay, g], [bx, by, -g], [bx, by, g], [nx, ny, 0], 1, m, i);
      tri([ix, iy, -h], [bx, by, -g], [ax, ay, -g], [nx * s, ny * s, -z], 1, m, i);
      tri([ix, iy, -h], [jx, jy, -h], [bx, by, -g], [nx * s, ny * s, -z], 1, m, i);
    }
    const x = cx - W / 2, y = cy - H / 2;
    shards.push({ x, y, size, dist: Math.hypot(x - impact.x, y - impact.y) / far, r: [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()] });
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geometry.setAttribute('aEdge', new Float32BufferAttribute(edge, 1));
  geometry.setAttribute('aRim', new Float32BufferAttribute(rim, 1));
  geometry.setAttribute('aId', new Float32BufferAttribute(id, 1));
  return { geometry, shards };
}
