// Builds dist/DontPressTheButton.exe: Node, the server and every game file in one
// program. Runs on any system. Usage: npm run build:exe [-- linux] (linux is for testing)
import { build } from 'esbuild';
import { inject } from 'postject';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const linux = process.argv[2] === 'linux';
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dptb-'));
const at = (...p) => path.join(tmp, ...p);

// 1. The server as one script.
await build({
  entryPoints: [path.join(root, 'server/desktop.js')], outfile: at('main.cjs'), bundle: true, platform: 'node', format: 'cjs', target: 'node22',
  define: { 'import.meta.url': '"file:///C:/game/server/index.js"' }, external: ['bufferutil', 'utf-8-validate'],
});

// 2. Everything the browser asks for.
const files = [
  'node_modules/three/build/three.module.js', 'node_modules/three/build/three.core.js',
  'node_modules/three/examples/jsm/utils/BufferGeometryUtils.js', 'node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js',
  'node_modules/qrcode-generator/dist/qrcode.js',
  'node_modules/@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2',
  ...[400, 600, 800].map((w) => `node_modules/@fontsource/figtree/files/figtree-latin-${w}-normal.woff2`),
];
for (const dir of ['client', 'shared']) {
  for (const f of await fs.readdir(path.join(root, dir), { recursive: true, withFileTypes: true })) {
    if (f.isFile() && !f.name.includes('preview')) files.push(path.relative(root, path.join(f.parentPath, f.name)).replaceAll('\\', '/'));
  }
}
await fs.writeFile(at('sea.json'), JSON.stringify({
  main: at('main.cjs'), output: at('game.blob'), disableExperimentalSEAWarning: true,
  assets: Object.fromEntries(files.map((f) => [f, path.join(root, f)])),
}));
execFileSync(process.execPath, ['--experimental-sea-config', at('sea.json')], { stdio: 'inherit' });

// 3. A copy of Node of the same version, checked against its published checksum.
let node;
if (linux) node = await fs.readFile(process.execPath);
else {
  const base = `https://nodejs.org/dist/${process.version}`;
  const get = (u) => execFileSync('curl', ['-sSfL', u], { maxBuffer: 2 ** 28 });
  node = get(`${base}/win-x64/node.exe`);
  const want = get(`${base}/SHASUMS256.txt`).toString().split('\n').find((l) => l.endsWith(' win-x64/node.exe'))?.split(' ')[0];
  if (crypto.createHash('sha256').update(node).digest('hex') !== want) throw new Error('The Node download does not match its checksum.');
  node = stripSignature(node);
}

/** Our file goes inside, so Node's own signature would no longer be valid. Drop it. */
function stripSignature(b) {
  const pe = b.readUInt32LE(0x3c), opt = pe + 24, dir = opt + 112 + 4 * 8; // PE32+ security directory
  if (b.readUInt16LE(opt) !== 0x20b) throw new Error('Not a 64-bit Windows program.');
  const start = b.readUInt32LE(dir), size = b.readUInt32LE(dir + 4);
  b.writeUInt32LE(0, dir); b.writeUInt32LE(0, dir + 4); b.writeUInt32LE(0, opt + 64);
  return start && start + size === b.length ? b.subarray(0, start) : b;
}

const out = path.join(root, 'dist', linux ? 'dont-press-the-button-linux' : 'DontPressTheButton.exe');
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, node, { mode: 0o755 });
await inject(out, 'NODE_SEA_BLOB', await fs.readFile(at('game.blob')), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });
await fs.rm(tmp, { recursive: true });
console.log(`${path.relative(root, out)}, ${((await fs.stat(out)).size / 1e6).toFixed(0)} MB, ${files.length} files inside`);
