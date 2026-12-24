// node sky.mjs <out.webp> [width]  : opens sky.html in Chrome and saves the result
import { writeFileSync } from 'fs'; import { fileURLToPath } from 'url'; import { dirname, join } from 'path';
const { default: puppeteer } = await import(process.env.PUPPETEER || 'puppeteer-core');
const here = dirname(fileURLToPath(import.meta.url)), [out, w = 4096] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 170000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] });
const p = await b.newPage(); p.on('console', (m) => console.log(m.text())); p.on('pageerror', (e) => console.log('ERR', e.message));
// heading at the finish is 130 degrees to the right of +z, so the sun sits at atan2(-sin 130, cos 130)
await p.goto('file://' + join(here, `sky.html?w=${w}&az=${process.env.AZ || -130}&el=${process.env.EL || 8.5}`)); await p.waitForFunction('window.done', { timeout: 160000 });
const d = await p.evaluate((q) => new Promise((r) => document.querySelector('canvas').toBlob((x) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(x); }, 'image/webp', q)), +(process.env.Q || 0.9));
writeFileSync(out, Buffer.from(d.split(',')[1], 'base64')); await b.close(); console.log('wrote', out);
