import { defineConfig } from 'vite';
import { resolve, join } from 'path';
import { createHash } from 'crypto';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'fs';

// The game's models and pictures get a folder named after their contents, so browsers and Cloudflare may keep them for a year.
// They end in .bin and .webp because Cloudflare only caches endings it knows.
const here = import.meta.dirname, src = join(here, 'public/drive'), sum = createHash('sha256');
for (const f of readdirSync(src).sort()) if (!f.startsWith('.')) sum.update(f).update(readFileSync(join(src, f)));
const DIR = `/assets/drive-${sum.digest('hex').slice(0, 10)}/`;

const files = { name: 'game-files', apply: 'build', enforce: 'post',
  transformIndexHtml: { order: 'post', handler(html, { path, bundle }) {
    // the canvas cannot draw the lettering before it has these, so they start with the page
    const fonts = Object.keys(bundle).filter((f) => f.endsWith('.woff2') && (!path.startsWith('/drive') || /hanken/.test(f)));
    // email_off: Cloudflare would otherwise scramble the mail links and add a script that puts them back
    return { html: html.replaceAll("'/drive/gate-", `'${DIR}gate-`).replace(/<body[^>]*>/, '$&<!--email_off-->').replace('</body>', '<!--/email_off--></body>'), tags: fonts.map((f) => ({ tag: 'link', injectTo: 'head', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `/${f}` } })) };
  } },
  closeBundle() {
    const from = join(here, 'dist/drive'), to = join(here, 'dist', DIR); mkdirSync(to, { recursive: true });
    for (const f of readdirSync(from)) if (f !== 'index.html') renameSync(join(from, f), join(to, f));
  } };

// While developing, the appointment service runs inside this server. Its emails are not sent but written to .appointments/ to look at.
const book = { name: 'appointments', apply: 'serve', async configureServer(server) {
  const { appointments } = await import('./server/appointments.mjs'), box = join(here, '.appointments'); mkdirSync(box, { recursive: true });
  const app = appointments({ file: join(box, 'dev.db'), dev: true, site: 'http://localhost:5199', owner: 'hello@dharoonbalajii.space', from: 'appointments@dharoonbalajii.space', send: async (m, id) => { writeFileSync(join(box, `${id}.html`), m.html); writeFileSync(join(box, `${id}.txt`), `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n`); } });
  const timer = setInterval(app.tick, 20_000); server.httpServer?.once('close', () => { clearInterval(timer); app.close(); });
  server.middlewares.use((req, res, next) => (req.url.startsWith('/api/appointments') ? app.handle(req, res) : next()));
} };

export default defineConfig(({ command }) => ({
  define: { __FILES__: JSON.stringify(command === 'build' ? DIR : '/drive/') },
  plugins: [files, book],
  build: { rollupOptions: { input: { main: resolve(here, 'index.html'), drive: resolve(here, 'drive/index.html') } } },
}));
