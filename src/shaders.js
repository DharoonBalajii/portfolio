const noise = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*.55 + vnoise(p*2.1+7.)*.3 + vnoise(p*4.3+19.)*.15; }`;

export const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

export const skyFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uTop, uBot, uGlow; uniform vec2 uLight; uniform float uAspect, uT, uFlash;
${noise}
void main(){
  vec2 p = vec2(vUv.x * uAspect, vUv.y), d = p - vec2(uLight.x * uAspect, uLight.y);
  float dist = length(d);
  float cloud = fbm(p * 1.5 + vec2(uT * .012, uT * .008));
  vec3 col = mix(uBot, uTop, smoothstep(-.1, 1.1, vUv.y + (cloud - .5) * .5));
  // light leaves the pearl in shafts
  vec2 ray = d / max(dist, 1e-4); // sampled on a circle, so there is no seam where an angle would wrap
  float shafts = vnoise(ray * 3.2 + 9. + uT * .03) * vnoise(ray * 7.4 + 31. - uT * .02);
  col = mix(col, uGlow, shafts * .3 * exp(-dist * 1.5));
  col = mix(col, uGlow, .3 * exp(-dist * 3.4) + uFlash * .5 * exp(-dist * 1.2));
  col += (hash(gl_FragCoord.xy + fract(uT) * 61.) - .5) * .035;
  gl_FragColor = vec4(col, 1.);
}`;

export const copyFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform sampler2D tMap;
void main(){ gl_FragColor = texture2D(tMap, vUv); }`;

export const titleVert = /* glsl */ `
varying vec2 vUv; uniform vec4 uRect;
void main(){ vUv = uv; gl_Position = vec4(uRect.xy + (position.xy * .5 + .5) * uRect.zw, 0., 1.); }`;

export const titleFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform sampler2D tMap;
void main(){ gl_FragColor = texture2D(tMap, vUv); }`;

export const pearlVert = /* glsl */ `
varying vec3 vN, vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; mat3 m = mat3(modelMatrix); vN = normalize(m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])))); gl_Position = projectionMatrix * viewMatrix * w; }`;

export const pearlFrag = /* glsl */ `
precision highp float;
varying vec3 vN, vW; uniform vec3 uTop, uBot, uGlow, uKey; uniform vec4 uSpin; uniform vec2 uImage; uniform float uSolid;
${noise}
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float f = 1. - max(dot(N, V), 0.), l = max(dot(N, normalize(uKey)), 0.);
  vec3 film = .5 + .5 * cos(6.2831 * (f * 1.15 + N.y * .22 + vec3(.02, .3, .62)));
  vec3 col = mix(vec3(.97, .93, .90), film, .16 + .22 * f);
  // the grain of the nacre belongs to the pearl and turns with it
  vec3 O = N + 2. * cross(-uSpin.xyz, cross(-uSpin.xyz, N) + uSpin.w * N);
  float grain = vnoise(vec2(O.x * 1.9 + O.z * 1.5, O.y * 3. + O.x * 1.7) + 11.) * .65 + vnoise(vec2(O.z * 3.4 - O.x * 1.6, O.y * 5.2 + O.z * 2.6) + 23.) * .35;
  col = mix(col, .5 + .5 * cos(6.2831 * (grain * 1.3 + vec3(.05, .34, .6))), .06) * (.975 + .05 * grain);
  col *= .66 + .42 * l;
  col = mix(col, mix(uBot, uTop, N.y * .5 + .5), .22 * f + .08);
  col += uGlow * (.16 + .5 * pow(f, 3.));
  vec3 R = reflect(-V, N);
  col += pow(max(dot(R, normalize(uKey)), 0.), 70.) * .75 + pow(max(dot(R, normalize(uKey)), 0.), 7.) * .12;
  // far away it takes on the colour of the air
  col = mix(col, mix(uBot, uTop, .55), (1. - exp(min(0., vW.z + 3.) * .05)) * .72);
  float a = uSolid > .5 ? 1. : uImage.y * smoothstep(1.7, 0., uImage.x - vW.y) * step(vW.y, uImage.x);
  gl_FragColor = vec4(col * a, a);
}`;

/* On the ground beside the car it has a shadow. */
export const shadeFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uDark;
void main(){ float r = length(vUv - .5) * 2., a = pow(max(0., 1. - r), 1.7) * uDark; gl_FragColor = vec4(vec3(.03, .10, .12) * a, a); }`;
export const shadeVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`;

export const glassVert = /* glsl */ `
precision highp float;
attribute float aEdge, aRim, aId;
uniform sampler2D tPose; uniform float uSplit, uPass;
varying vec3 vN, vW; varying vec2 vL; varying float vE, vSeed, vC;
vec3 spin(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){
  int i = int(aId + .5);
  vec4 ps = texelFetch(tPose, ivec2(i, 0), 0), q = texelFetch(tPose, ivec2(i, 1), 0), k = texelFetch(tPose, ivec2(i, 2), 0);
  vC = k.x; vSeed = k.y;
  float show = max(k.x, aRim);
  vE = aEdge * show;
  vec3 n = normalize(mix(vec3(0., 0., normal.z < -.01 ? -1. : 1.), normal, show));
  vN = spin(q, n);
  vL = position.xy * ps.w;
  // small pieces grow in outline, never in thickness
  vW = spin(q, position * vec3(ps.ww, min(ps.w, 1.))) + ps.xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
  // far pieces are drawn first, so near pieces can refract them
  bool near = ps.z > uSplit;
  if (near != (uPass > .5)) gl_Position = vec4(2., 2., 2., 1.);
}`;

export const glassFrag = /* glsl */ `
precision highp float;
varying vec3 vN, vW; varying vec2 vL; varying float vE, vSeed, vC;
uniform sampler2D tBack; uniform vec2 uRes; uniform vec3 uTop, uBot, uGlow, uTint, uPearl, uKey; uniform float uDim, uFill, uThere;
${noise}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  if (dot(N, V) < 0.) N = -N;
  vec2 wob = vec2(vnoise(vL * 1.1 + vSeed * 40.), vnoise(vL * 1.1 + vSeed * 40. + 17.)) - .5;
  N = normalize(N + vec3(wob * .1 * vC, 0.) * (1. - vE));
  float f = pow(1. - max(dot(N, V), 0.), 3.);

  // bend what is behind, a little more for blue than for red
  vec2 bend = -N.xy * (.05 + .06 * vE) * smoothstep(.1, .75, vC) * vec2(uRes.y / uRes.x, 1.);
  vec3 back = vec3(texture2D(tBack, uv + bend * .86).r, texture2D(tBack, uv + bend).g, texture2D(tBack, uv + bend * 1.16).b);

  vec3 toP = uPearl - vW; float near = 1. / (1. + dot(toP, toP) * .55);
  float lamb = max(dot(N, normalize(toP)), 0.);
  vec3 col = back * mix(vec3(1.), uTint, .2 + .3 * vE);
  col *= mix(1., .8 + .28 * dot(N, normalize(uKey)), .35 + .65 * vC);

  // a tall softbox, seen as a streak that slides over each piece
  vec3 R = reflect(-V, N);
  vec3 env = mix(uBot, uTop, smoothstep(-.6, .7, R.y));
  float box = smoothstep(.10, .0, abs(R.x * .8 + R.y * .5 - .36)) * smoothstep(-.7, .3, R.y);
  col = mix(col, env, f * .6 + .05);
  col += uGlow * box * (.14 + .22 * vE);
  col += uGlow * near * (.2 + .5 * lamb) * (.45 + .8 * vE) * uDim;
  vec3 film = .5 + .5 * cos(6.2831 * (f * 1.4 + vL.x * .4 + vSeed + vec3(0., .33, .67)));
  col = mix(col, film, vE * .13 + f * .1);
  col += pow(max(dot(R, normalize(uKey)), 0.), 90.) * .9;
  // faces hold a little light of their own, so dark rooms still show glass and not just outlines
  float slide = smoothstep(.35, .95, .5 + .5 * sin(dot(vW.xy, vec2(1.2, .85)) * 1.25 + vSeed * 3. + vL.y * 2.4 + uKey.x * 2.));
  col += (uGlow * slide * 1.9 + film * .3) * uFill * vC * (1. - vE);
  // the cut edge is what makes a pale pane visible at all
  col = mix(col, uGlow, vE * (.26 + uFill * 1.6));
  // unbroken, it only gives itself away by two long reflections
  float d = vW.x + vW.y * .62 + uKey.x * 1.4;
  float sheen = smoothstep(.9, 1., 1. - abs(d - 1.2) * .22) + .7 * smoothstep(.9, 1., 1. - abs(d - 2.35) * .5);
  col += uGlow * sheen * .11 * (1. - vC * .8) * (1. - uFill * 7.);
  gl_FragColor = vec4(uThere < 1. ? mix(texture2D(tBack, uv).rgb, col, uThere) : col, 1.);
}`;

/* Where a piece of the pane has gone, the street behind shows through a hole of exactly that shape. */
export const cellVert = /* glsl */ `
precision highp float;
attribute float aId; uniform sampler2D tPose; uniform float uFit; varying float vO;
void main(){
  vec4 c = texelFetch(tPose, ivec2(int(aId + .5), 3), 0); vO = c.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(c.xy + position.xy * uFit, 0., 1.);
  if (normal.z < .5 || c.z <= 0.) gl_Position = vec4(2., 2., 2., 1.); // one flat layer per piece is enough
}`;

/* The whole opening at once, for the moments when every piece is out: slivers too small to be cut leave no gaps this way. */
export const openingVert = /* glsl */ `
uniform vec2 uHalf; uniform float uFull; varying float vO;
void main(){ vO = uFull; gl_Position = projectionMatrix * viewMatrix * vec4(position.xy * uHalf, 0., 1.); }`;

export const cellFrag = /* glsl */ `
precision highp float;
varying float vO; uniform sampler2D tCity; uniform vec2 uRes, uPic; uniform float uGo;
void main(){
  vec2 uv = (gl_FragCoord.xy / uRes - .5) * uPic * uGo + .5;
  gl_FragColor = vec4(texture2D(tCity, uv).rgb, vO);
}`;

export const splinterVert = /* glsl */ `
attribute vec4 iAt, iLook; varying vec2 vUv; varying vec4 vS;
void main(){ vUv = position.xy; vS = iLook; vec4 p = viewMatrix * vec4(iAt.xyz, 1.); float c = cos(iLook.z), s = sin(iLook.z);
  vec2 q = iLook.w > .5 ? position.xy : position.xy * vec2(.34 + .4 * iLook.y, 1.) * vec2(.25 + .75 * abs(cos(iLook.z * 1.7 + iLook.y * 9.)), 1.); // a sliver, seen now from the side and now from the front
  p.xy += mat2(c, s, -s, c) * q * iAt.w; gl_Position = projectionMatrix * p; }`;

export const splinterFrag = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec4 vS; uniform vec3 uTop, uBot, uGlow;
void main(){
  float life = 1. - vS.x;
  if (vS.w > .5) { float r = length(vUv), a = pow(max(0., 1. - r), 2.6) * life * life; float rays = pow(abs(sin(atan(vUv.y, vUv.x) * 3.5 + vS.y * 9.)), 18.) * pow(max(0., 1. - r), 1.5) * .5 * life; gl_FragColor = vec4(mix(uGlow, vec3(1.), .4) * (a * .6 + rays), (a * .6 + rays) * .7); return; }
  // three-sided, with a bright cut edge
  float d = min(min(vUv.y + 1., (1. - vUv.y) * .46 - vUv.x * .9), (1. - vUv.y) * .46 + vUv.x * .9); if (d < 0.) discard;
  float glint = pow(abs(sin(vS.z * 1.3 + vS.y * 20.)), 8.), edge = 1. - smoothstep(0., .34, d), a = (.26 + .5 * edge + .7 * glint) * smoothstep(0., .3, life);
  gl_FragColor = vec4(mix(mix(uTop, uGlow, .55 + .4 * vS.y), vec3(1.), glint) * a, min(1., a));
}`;

export const smokeVert = /* glsl */ `
attribute vec4 iAt, iLook; varying vec2 vUv; varying vec2 vS;
void main(){ vUv = position.xy; vS = iLook.xy; vec4 p = vec4(iAt.xyz, 1.); float c = cos(iLook.z), s = sin(iLook.z); p.xy += mat2(c, s, -s, c) * position.xy * iAt.w; gl_Position = projectionMatrix * p; }`;

export const smokeFrag = /* glsl */ `
precision highp float;
varying vec2 vUv, vS; uniform vec3 uTop, uBot, uGlow; uniform float uCity;
${noise}
void main(){
  float r = length(vUv), n = fbm(vUv * 1.9 + vS.y * 37.), d = smoothstep(1., .15, r + (n - .5) * 1.1) * vS.x; if (d < .004) discard;
  vec3 c = mix(mix(uBot, vec3(1.), .45), uGlow, .35 + .5 * smoothstep(-.6, .8, vUv.y + (n - .5))); c = mix(c, vec3(.78, .66, .55) * (.55 + .5 * n + .25 * vUv.y), uCity);
  gl_FragColor = vec4(c * d, d);
}`;
