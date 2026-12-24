import { defineConfig } from 'vite';
import { resolve, join } from 'path';
import { createHash } from 'crypto';
import { readdirSync, readFileSync, mkdirSync, renameSync } from 'fs';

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

export default defineConfig(({ command }) => ({
  define: { __FILES__: JSON.stringify(command === 'build' ? DIR : '/drive/') },
  plugins: [files],
  build: { rollupOptions: { input: { main: resolve(here, 'index.html'), drive: resolve(here, 'drive/index.html') } } },
}));
