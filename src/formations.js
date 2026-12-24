// Where every shard and the pearl sit in each world.
// place(i, q, T, out) writes a local position, orientation and scale; q is progress through the scene, T is time.
import { Matrix4, Quaternion, Vector3, Euler } from 'three';

const { sin, cos, PI, min, max, abs, floor, sqrt, exp } = Math;
const TAU = PI * 2, GOLD = PI * (3 - sqrt(5));
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), M = new Matrix4(), E = new Euler(), QA = new Quaternion();

// Face a shard along `n`, with its local x axis following `t`.
function aim(q, nx, ny, nz, tx, ty, tz) {
  Z.set(nx, ny, nz).normalize();
  Y.crossVectors(Z, X.set(tx, ty, tz)).normalize();
  X.crossVectors(Y, Z);
  q.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
// Turn the whole formation.
function turn(out, rx, ry, rz) {
  QA.setFromEuler(E.set(rx, ry, rz));
  out.p.applyQuaternion(QA);
  if (out.q) out.q.premultiply(QA);
}

export function makeFormations(shards) {
  const n = shards.length;
  const bySize = shards.map((s, i) => i).sort((a, b) => shards[b].size - shards[a].size);
  const rank = []; bySize.forEach((s, r) => { rank[s] = r; });
  const fit = (i, target, even = 0.7) => (target / shards[i].size) * Math.pow(shards[i].size / 0.7, 1 - even);

  /* Gitpath: a commit graph laid as stepping stones, with one branch that merges and one that does not. */
  const road = (u, v) => v.set(-3.5 + 7 * u, (u - 0.5) * 2.4 + sin(u * TAU) * 0.75, (0.5 - u) * 2.6);
  const A = new Vector3(), B = new Vector3();
  const gitpath = {
    place(i, q, T, o) {
      const r = shards[i].r, lane = i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2;
      const u0 = ((i * 0.618034) % 1);
      const u = lane === 0 ? u0 : lane === 1 ? 0.14 + u0 * 0.6 : 0.42 + u0 * 0.6;
      const bend = lane === 1 ? smooth(0.14, 0.32, u) * (1 - smooth(0.58, 0.74, u)) * 1.75 : lane === 2 ? -smooth(0.42, 0.66, u) * 1.7 : 0;
      road(u, A); road(u + 0.01, B); B.sub(A);
      o.p.set(A.x + (r[0] - 0.5) * 0.12, A.y + bend + (r[1] - 0.5) * 0.26, A.z + (r[2] - 0.5) * 0.3);
      aim(o.q, (r[3] - 0.5) * 0.35, 0.62 + (r[4] - 0.5) * 0.2, 0.78, B.x, B.y, B.z);
      o.s = fit(i, 0.42);
      turn(o, 0.1, -0.22 + sin(T * 0.25) * 0.05, 0);
    },
    pearl(q, T, o) { road(0.03 + q * 0.94, o.p); o.p.y += 0.36; o.p.z += 0.35; o.s = 0.3; turn(o, 0.1, -0.22, 0); },
  };

  /* Raksha Thunai: rings of sound spreading from the phone that heard it. */
  const radii = [1.0, 1.75, 2.5, 3.25], total = radii.reduce((a, b) => a + b);
  const ringOf = (i) => { let a = ((i * 0.618034) % 1) * total, k = 0; while (a > radii[k] && k < 3) a -= radii[k++]; return [k, a / radii[k]]; };
  const raksha = {
    place(i, q, T, o) {
      const r = shards[i].r, [k, f] = ringOf(i), a = f * TAU + k * 0.4 + T * 0.03 * (k % 2 ? 1 : -1);
      const wave = sin(radii[k] * 2.1 - T * 2 - q * 7), R = radii[k] * (0.9 + q * 0.16) + wave * 0.09;
      o.p.set(cos(a) * R, sin(a) * R, wave * 0.4);
      aim(o.q, cos(a) * 0.35 * wave + (r[0] - 0.5) * 0.3, sin(a) * 0.35 * wave, 1, -sin(a), cos(a), 0);
      o.s = fit(i, 0.38 + k * 0.03) * (1 + wave * 0.12);
      turn(o, -0.5, 0.42, 0);
    },
    pearl(q, T, o) { o.p.set(0, 0, 0.1); o.s = 0.46 + sin(T * 2 + q * 7) * 0.03; turn(o, -0.5, 0.42, 0); },
  };

  /* LearnFlow: a spiral stair. The pearl takes it one step at a time. */
  const steps = Math.ceil(n / 3), stepA = 0.36;
  const stair = (k) => ({ a: k * stepA - 0.6, y: -3 + (6 * k) / steps });
  const learnflow = {
    place(i, q, T, o) {
      const r = shards[i].r, k = floor(i / 3), { a, y } = stair(k), R = 1.05 + (i % 3) * 0.62;
      o.p.set(cos(a) * R, y + (r[0] - 0.5) * 0.05, sin(a) * R);
      aim(o.q, (r[1] - 0.5) * 0.14, 1, (r[2] - 0.5) * 0.14, cos(a), 0, sin(a));
      o.s = fit(i, 0.52, 0.85);
      turn(o, 0.42, T * 0.05 - q * 2.4, 0.06);
    },
    pearl(q, T, o) {
      const u = (0.05 + q * 0.9) * (steps - 1), k = floor(u), f = u - k, s0 = stair(k), s1 = stair(k + 1);
      const a = s0.a + (s1.a - s0.a) * f;
      o.p.set(cos(a) * 1.7, s0.y + (s1.y - s0.y) * f + 0.36 + sin(f * PI) * 0.34, sin(a) * 1.7);
      o.s = 0.28; turn(o, 0.42, T * 0.05 - q * 2.4, 0.06);
    },
  };

  /* MindMate: a sphere that breathes at resting pace. */
  const mindmate = {
    place(i, q, T, o) {
      const r = shards[i].r, y = 1 - (2 * (i + 0.5)) / n, w = sqrt(1 - y * y), a = i * GOLD;
      const R = 2.05 * (1 + 0.075 * sin(T * 0.8)) + (r[0] - 0.5) * 0.16;
      o.p.set(cos(a) * w * R, y * R, sin(a) * w * R);
      aim(o.q, cos(a) * w + (r[1] - 0.5) * 0.3, y + (r[2] - 0.5) * 0.3, sin(a) * w, -sin(a), 0.01, cos(a));
      o.s = fit(i, 0.5);
      turn(o, 0.2, T * 0.08 + q * 1.4, 0);
    },
    pearl(q, T, o) { o.p.set(0, 0, 0); o.s = 0.72 * (1 + 0.06 * sin(T * 0.8)); },
  };

  /* Safe Step: a wristband, and the fall it notices halfway through the scene. */
  const hit = 0.42;
  const safestep = {
    place(i, q, T, o) {
      const r = shards[i].r, row = i % 3, a = (floor(i / 3) / Math.ceil(n / 3)) * TAU + row * 0.05;
      const after = max(0, q - hit), shock = after > 0 ? exp(-after * 7) * sin(after * 44) * 0.32 : 0;
      const R = 2.25 + shock * cos(a * 2) + (r[0] - 0.5) * 0.08, zz = (row - 1) * 0.56;
      o.p.set(cos(a) * R, sin(a) * R + shock * 0.6, zz);
      aim(o.q, cos(a), sin(a), (row - 1) * 0.28 + (r[1] - 0.5) * 0.14, 0, 0, 1);
      o.s = fit(i, 0.46, 0.85);
      turn(o, 0.95, 0.35 + sin(T * 0.3) * 0.05, 0.25);
    },
    pearl(q, T, o) {
      const f = clamp(q / hit), after = max(0, q - hit);
      const y = q < hit ? 6.2 * (1 - f * f) - 0.3 : abs(sin(after * 15)) * exp(-after * 6.5) * 1.5 - 0.3;
      o.p.set(0, y, 0); o.s = 0.58;
    },
  };

  /* Socrates Aid: a question mark, and the pearl is its point. */
  const hook = (u, v) => {
    if (u < 0.66) { const a = PI * 1.02 - (u / 0.66) * PI * 1.32; return v.set(cos(a) * 1.42, 1.5 + sin(a) * 1.36, 0); }
    const t = (u - 0.66) / 0.34, a0x = 0.835, a0y = 0.4; // where the arc lets go
    const x = (1 - t) * (1 - t) * a0x + 2 * (1 - t) * t * 0.02, y = (1 - t) * (1 - t) * a0y + 2 * (1 - t) * t * -0.12 + t * t * -1.3;
    return v.set(x, y, 0);
  };
  const socrates = {
    place(i, q, T, o) {
      const r = shards[i].r, u = (i + 0.5) / n;
      hook(u, A); hook(min(1, u + 0.01), B); B.sub(A); if (B.lengthSq() < 1e-8) B.set(0, -1, 0); B.normalize();
      const off = ((i % 3) - 1) * 0.3;
      o.p.set(A.x - B.y * off, A.y + B.x * off, (r[0] - 0.5) * 0.7);
      aim(o.q, (r[1] - 0.5) * 0.7, (r[2] - 0.5) * 0.7, 1, B.x, B.y, 0);
      o.s = fit(i, 0.4);
      turn(o, 0, -0.38 + q * 0.6 + sin(T * 0.4) * 0.06, -0.06);
    },
    pearl(q, T, o) { o.p.set(0, -2.25 + abs(sin(T * 1.1)) * 0.12, 0); o.s = 0.42; turn(o, 0, -0.38 + q * 0.6, -0.06); },
  };

  /* Smaller pieces: every shard sorted by size and squared up on the bench. */
  const cols = 9, rows = Math.ceil((n + 1) / cols);
  const cell = (k, v) => v.set((k % cols - (cols - 1) / 2) * 0.72, ((rows - 1) / 2 - floor(k / cols)) * 0.72 * min(1, 9 / rows), 0);
  const slot = floor(rows / 2) * cols + 5;
  const pieces = {
    place(i, q, T, o) {
      const r = shards[i].r, k = rank[i] >= slot ? rank[i] + 1 : rank[i];
      cell(k, o.p); o.p.z = sin(T * 0.7 + k * 0.35) * 0.04;
      QA.setFromAxisAngle(Z.set(0, 0, 1), floor(r[0] * 4) * PI / 2); o.q.copy(QA);
      o.s = fit(i, 0.56 * min(1, 9 / rows), 0.72);
      turn(o, -0.5 + q * 0.2, 0.3, 0.18);
    },
    pearl(q, T, o) { cell(slot, o.p); o.p.z = 0.1; o.s = 0.28; turn(o, -0.5 + q * 0.2, 0.3, 0.18); },
  };

  /* About: an oyster, opening as you read. */
  const half = Math.ceil(n / 2);
  const about = {
    place(i, q, T, o) {
      const r = shards[i].r, up = i % 2 ? 1 : -1, k = floor(i / 2), f = sqrt((k + 0.6) / half);
      const a = (((k * 0.618034) % 1) - 0.5) * 2.5, R = 3.5 * f * (1 - 0.1 * abs(a));
      const x = sin(a) * R, z = cos(a) * R, dome = up * (0.95 * sin(f * PI * 0.92) + 0.08 + cos(a * 9) * 0.07 * f);
      o.p.set(x, dome, z);
      aim(o.q, x * 0.16 + (r[0] - 0.5) * 0.12, up * 1, cos(f * PI) * -0.75, 1, 0, 0);
      o.s = fit(i, 0.56);
      const open = up > 0 ? -(0.12 + smooth(0, 0.8, q) * 0.85 + sin(T * 0.6) * 0.02) : 0.05;
      turn(o, open, 0, 0); o.p.z -= 1.7; turn(o, 0.32, -0.3, 0);
    },
    pearl(q, T, o) { o.p.set(0, -0.28, 0.35); o.s = 0.66; turn(o, 0.32, -0.3, 0); },
  };

  return [null, gitpath, raksha, learnflow, mindmate, safestep, socrates, pieces, about, null];
}

// Half height and half width of each formation, used to fit it between heading and copy on a phone.
export const REACH = [null, [2.3, 3.5], [3.3, 3.5], [3.4, 2.7], [2.35, 2.35], [2.5, 2.8], [3.05, 2.1], [3.3, 3.6], [2.75, 3.7], null];

// Centre of each formation as a share of the view, and its scale: [desktop, phone].
// On a phone the height comes from the measured gap and the scale is an upper limit.
export const ANCHORS = [
  [[0, 0, 1], [0, 0, 1]],
  [[0.17, -0.02, 1.12], [0.02, 0.1, 0.62]],
  [[-0.2, -0.02, 1.02], [0.04, 0.06, 0.44]],
  [[0.285, 0.125, 0.86], [0.1, 0.1, 0.56]],
  [[0.024, 0.055, 0.97], [0, 0.1, 0.62]],
  [[-0.19, -0.04, 1.08], [0.1, 0.06, 0.56]],
  [[0.23, 0.0, 1.06], [0.18, 0.06, 0.6]],
  [[0.265, -0.05, 0.98], [0.02, 0.165, 0.45]],
  [[0.23, -0.04, 1.02], [0.02, 0.13, 0.5]],
  [[0, 0, 1], [0, 0, 1]],
];
