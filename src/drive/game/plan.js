// Where the road gives way ahead of you, and which side stays whole.
export const HOLES = [
  [306, 20, 1], [930, 22, -1], [1068, 18, 1], [1418, 24, 1], [1556, 22, -1], [1690, 24, 1], [1858, 22, -1], [2552, 24, 1], [2716, 22, -1],
  [3158, 24, 1], [3282, 24, -1], [3402, 24, 1], [3512, 20, -1], [3652, 26, 1], [3872, 26, -1], [4006, 28, 1], [4140, 28, -1],
].map(([s, len, side]) => ({ s, len, side }));
/** Which side is safe at s: -1 left, 1 right, 0 both. */
export const safeSide = (s, before = 12, after = 8) => { const h = HOLES.find((q) => s > q.s - before && s < q.s + q.len + after); return h ? -h.side : 0; };
export const RINGS = Array.from({ length: 7 }, (_, i) => 1160 + i * 34);
