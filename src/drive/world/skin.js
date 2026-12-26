// Close-up detail of the car's parts. The game and the portfolio page both use it, so the car looks the same on either side of the glass.
import { CanvasTexture, NoColorSpace, LinearMipmapLinearFilter, RepeatWrapping, ClampToEdgeWrapping } from 'three';

/** m: material. l, ln: place and normal in the part's own metres; a wheel's outer side looks along minus x. uv: on a tyre how far out from the rim (0 to 1, below 0 on the inner side), on a brake disc its radius. */
export const skin = /* glsl */`
uniform sampler2D uMark; uniform float uHeat;
float line(float x, float w, float e) { return smoothstep(w + e, w - e, abs(x)); }
float hex(vec2 q, float w) { vec2 r = vec2(1., 1.7320508), a = mod(q, r) - r * .5, b = mod(q - r * .5, r) - r * .5, g = dot(a, a) < dot(b, b) ? a : b; g = abs(g); return smoothstep(.40 - w, .40 + w, max(g.x, dot(g, vec2(.5, .8660254)))); }
void detail(int m, vec3 l, vec3 ln, vec2 uv, float nv, inout vec3 alb, inout vec3 f0, inout float rough, inout float metal, inout float ao, inout vec3 em) {
  float r = length(l.yz);
  if (m == 4) { // two tones: faces turned bright on a lathe, everything else dark
    float face = smoothstep(.86, .95, -ln.x), px = fwidth(r), cut = sin(r * 2400.) * smoothstep(.0022, .0006, px); alb = mix(vec3(.085, .083, .082), vec3(.60, .575, .54), face); f0 = alb; metal = 1.; rough = mix(.36, .24 + .05 * cut, face);
  } else if (m == 5) {
    float t = uv.x, a = atan(l.z, l.y), b = atan(-l.z, -l.y) + 3.1415927, e = fwidth(t) * .7 + .002, side = step(0., t) * smoothstep(.45, .75, abs(ln.x)), wide = smoothstep(.965, .985, abs(t));
    float ribs = line(abs(t) - .07, .012, e) + line(abs(t) - .13, .008, e) + line(abs(t) - .86, .012, e) + line(abs(t) - .91, .008, e);
    alb = vec3(.017) * (1. + 1.1 * min(ribs, 1.)); rough = mix(.56, .72, min(ribs, 1.)); f0 = vec3(.04);
    a /= 3.1415927; b /= 3.1415927; vec2 da = vec2(dFdx(a), dFdy(a)), db = vec2(dFdx(b), dFdy(b)); if (dot(db, db) < dot(da, da)) { a = b; da = db; } // the half of the turn without a seam
    float v = (.80 - t) / .60, ink = side * step(0., v) * step(v, 1.) * textureGrad(uMark, vec2(a, v), vec2(da.x, -dFdx(t) / .60), vec2(da.y, -dFdy(t) / .60)).r; alb = mix(alb, vec3(.50, .47, .42), ink * .92); rough = mix(rough, .66, ink);
    float c = a * 40. + abs(l.x) * 26., k = fwidth(c); float sipe = line(fract(c) - .5, .035, k * .5 + .01) * smoothstep(.9, .3, k); alb = mix(alb, vec3(.030, .028, .026) * (1. - .8 * sipe), wide); rough = mix(rough, .80, wide); // the tread: scrubbed grey, with fine cuts
  } else if (m == 6) {
    float a = atan(l.z, l.y) * 3.8197186, w = smoothstep(.108, .112, r), hole = 0., e = fwidth(r) + .0004; // 24 holes to a row
    for (int i = 0; i < 3; i++) { float q = .124 + .0215 * float(i); vec2 p = vec2(r - q, (fract(a + .33 * float(i)) - .5) * .2618 * q); hole = max(hole, smoothstep(.0044 + e, .0044 - e, length(p))); }
    float band = exp(-pow((r - .150) / .030, 2.)), rub = .5 + .5 * sin(r * 1900.) * smoothstep(.002, .0006, fwidth(r)); vec3 steel = vec3(.33, .32, .31); f0 = mix(vec3(.045, .044, .043), steel * mix(vec3(1.), vec3(.80, .66, .56), uHeat * band), w) * (1. - .92 * hole); alb = f0; metal = 1.; rough = mix(.5, .26 + .10 * rub, w); ao *= 1. - .8 * hole;
    float k = uHeat * band * w; em = mix(vec3(.75, .035, .004), vec3(1., .30, .045), k) * k * k * 2.6 * (1. - .75 * hole);
  } else if (m == 9) { em *= mix(.28, 1.35, nv * nv); } // a lens: bright where it looks at you
  else if (m == 11) { vec2 q = (abs(ln.x) > .6 ? l.zy : l.xy) / .013; float w = fwidth(q.x) + fwidth(q.y), wire = mix(hex(q, clamp(w * .5, .02, .4)), .36, smoothstep(.7, 1.5, w)); alb = vec3(.012); f0 = vec3(.20, .195, .185) * wire; metal = wire * .9; rough = .42; ao *= mix(.12, 1., wire); }
}
`;

/** The lettering on the tyres: half a turn of sidewall. */
export function tyreMark() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const g = c.getContext('2d'), F = '"Hanken Grotesk", "Hanken Grotesk Variable", sans-serif'; g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 128); g.fillStyle = '#fff'; g.textBaseline = 'middle';
  const put = (t, x, size, weight, gap, dim = 1) => { g.font = `${weight} ${size}px ${F}`; g.globalAlpha = dim; const w = [...t].reduce((s, k) => s + g.measureText(k).width + gap, -gap); let at = x - w / 2; g.textAlign = 'left'; for (const k of t) { g.fillText(k, at, 68); at += g.measureText(k).width + gap; } g.globalAlpha = 1; };
  put('PEARL RUN', 1024, 118, 800, 14); put('275/35 R20', 330, 44, 600, 4, 0.55); put('GRAND TOURING', 1760, 40, 600, 5, 0.55);
  const t = new CanvasTexture(c); t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; }; /* the graphics card has it now */ t.colorSpace = NoColorSpace; t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; t.flipY = false; return t;
}
