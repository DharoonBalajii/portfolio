// node gate.mjs <out folder>  : the street behind the portfolio's pane, as the game's start screen shows it but without the car, and the light the car stands in there.
// Needs the dev server (npm run dev). Run it again when the start line, the sun or the start camera changes, or the picture jumps when the car drives through the glass.
import { writeFileSync } from 'fs'; import { join } from 'path';
const { default: puppeteer } = await import(process.env.PUPPETEER || 'puppeteer-core');
const [out] = process.argv.slice(2), base = process.env.BASE || 'http://localhost:5199', write = (name, d) => { writeFileSync(join(out, name), d); console.log('wrote', join(out, name)); };
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 90000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
const open = async (w, h) => { await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); await p.goto(`${base}/drive/?dev&tier=ultra&dpr=1`); await p.waitForFunction('window.ready', { timeout: 60000 }); };
// the sizes and the opening of the tall one are the ones gate() in src/ride.js expects
for (const [name, w, h, half] of [['gate-wide.webp', 2200, 1000, 0], ['gate-tall.webp', 1010, 1500, 0.76]]) {
  await open(w, h);
  const url = await p.evaluate(async (half) => {
    const e = __e, g = __g, r = g.rig; e.scene.remove(e.car.root); e.shadow.remove(e.car.shadow); e.car.shadow = {}; g.title(true); g.T = 4; r.calm = true;
    for (let i = 0; i < 160; i++) { r.shot = i ? 'still' : ''; r.a0 = 0; g.car.row(g.row, 0); r.still(0, g.row); r.cut = i === 0; if (half) e.cam.fov = (2 * Math.atan(half) * 180) / Math.PI; e.look.blur = 0; g.draw(); if (i === 159) return e.canvas.toDataURL('image/webp', 0.76); if (i % 8 === 7) await new Promise((q) => setTimeout(q)); }
  }, half);
  write(name, Buffer.from(url.split(',')[1], 'base64'));
}
await open(1280, 800);
write('gate-light.bin', JSON.stringify(await p.evaluate(async () => {
  const g = __g, e = __e, r = g.rig; g.title(true); for (let i = 0; i < 40; i++) { r.shot = i ? 'still' : ''; r.a0 = 0; g.car.row(g.row, 0); r.still(0, g.row); r.cut = i === 0; g.draw(); if (i % 8 === 7) await new Promise((q) => setTimeout(q)); }
  const { light } = await import('/src/drive/home.js'); return light(e);
})));
await Promise.race([b.close(), new Promise((q) => setTimeout(q, 3000))]); b.process()?.kill('SIGKILL'); process.exit(0);
