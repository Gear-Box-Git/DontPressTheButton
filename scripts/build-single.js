// Packs solo play, the tutorial and Night Shift into one HTML file that needs no
// server: dist/dont-press-the-button.html. Online, Sofa and Audience need the server.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => fs.readFile(path.join(root, p), 'utf8');
const out = await build({
  entryPoints: [path.join(root, 'client/main.js')], bundle: true, minify: true, format: 'esm', write: false, target: 'es2022', charset: 'utf8',
  plugins: [{ name: 'site-paths', setup(b) { b.onResolve({ filter: /^\/shared\// }, (a) => ({ path: path.join(root, a.path) })); } }],
});
const FONTS = { '/fonts/dela/': 'node_modules/@fontsource/dela-gothic-one/files/', '/fonts/figtree/': 'node_modules/@fontsource/figtree/files/' };
let css = (await read('client/style.css')) + (await read('client/night/night.css'));
for (const url of new Set([...css.matchAll(/url\((\/fonts\/[^)]+)\)/g)].map((m) => m[1]))) {
  const pre = Object.keys(FONTS).find((k) => url.startsWith(k));
  const data = await fs.readFile(path.join(root, FONTS[pre], url.slice(pre.length)));
  css = css.replaceAll(`url(${url})`, `url(data:font/woff2;base64,${data.toString('base64')})`);
}
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
let html = await read('client/index.html');
// Function replacements, so a $ in the code is not mistaken for a pattern.
html = html.replace(',viewport-fit=cover', '')
  .replace('</title>', () => `</title>\n<meta name="claude:search" content="Don't Press the Button, a playable 3D party game against the computer. Felt puppets sit around a diner table with one red button and take turns pressing or passing while random events go off. Also has a tutorial and Night Shift, a solo mode. Yellow tiles, googly eyes, a browser video game.">`)
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style><link data-night>`)
  .replace(/<script type="importmap">.*?<\/script>\n?/s, '')
  .replace(/<script type="module" src="\/main.js"><\/script>/, () => `<script>globalThis.DPTB_SINGLE=true</script>\n<script type="module">${js}</script>`);
await fs.mkdir(path.join(root, 'dist'), { recursive: true });
await fs.writeFile(path.join(root, 'dist/dont-press-the-button.html'), html);
console.log(`dist/dont-press-the-button.html, ${(html.length / 1e6).toFixed(1)} MB`);
