// What the camera can see. Whole rows of houses stand beside and behind it, above all on a phone held upright, and nothing of them needs drawing.
import { Matrix4, Frustum } from 'three';

const M = new Matrix4(), F = new Frustum();
export const sight = {
  /** Take the camera's view for this frame. */
  aim(cam) { M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); F.setFromProjectionMatrix(M); },
  /** Is any of a ball at x, y, z with radius r in the picture? The far side does not count: distance is for the levels of detail. */
  ball(x, y, z, r) {const P = F.planes; for (let i = 0; i < 6; i++) { if (i === 4) continue; const p = P[i]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false; } return true; },
};
