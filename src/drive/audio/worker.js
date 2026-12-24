import { LIST, HALF, FULL, half } from './bake.js';
onmessage = ({ data: lite }) => { for (const [name, make] of LIST) { let c = make(), k = 1; if (HALF.has(name) || (lite && !FULL.has(name))) { c = half(c); k = 2; } postMessage([name, c, k], c.map((x) => x.buffer)); } postMessage(null); close(); };
