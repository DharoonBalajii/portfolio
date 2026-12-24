// Builds the colour and depth-only versions of a world material from one vertex program.
import { RawShaderMaterial, GLSL3, FrontSide } from 'three';
import { head, vert, gout, light, tex } from './common.js';

export function world(U, { vs, fs, clip, uniforms = {}, defines = {}, side = FrontSide, ...rest }) {
  const u = { ...U, ...uniforms }, vertexShader = `${head}${vert}
out vec4 vCur, vPrev;
#ifdef DEPTH
#define uPT uT
void place(vec3 p, vec3 q) { gl_Position = uJVP * vec4(p, 1.); } // shadows need no motion, so nothing is worked out for the frame before
#else
void place(vec3 p, vec3 q) { vCur = uVP * vec4(p, 1.); vPrev = uPVP * vec4(q, 1.); gl_Position = uJVP * vec4(p, 1.); }
#endif
${vs}`;
  const color = new RawShaderMaterial({ glslVersion: GLSL3, uniforms: u, defines, side, vertexShader, fragmentShader: `${head}${gout}${light}${tex}${fs}`, ...rest });
  const depth = new RawShaderMaterial({ glslVersion: GLSL3, uniforms: u, defines: { ...defines, DEPTH: 1 }, side, vertexShader, fragmentShader: clip ? `${head}${clip}` : 'precision highp float; void main() {}', colorWrite: false });
  return { color, depth, uniforms: u };
}
