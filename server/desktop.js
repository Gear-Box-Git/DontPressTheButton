// The double-click version: the same server, with every file packed inside the
// program. Built by scripts/build-exe.js. Closing its window stops the game.
import sea from 'node:sea';
import { spawn } from 'node:child_process';
import { createServer } from './index.js';

const readFile = async (rel) => Buffer.from(sea.getRawAsset(rel)); // throws for anything not packed
const first = +(process.env.PORT || 3000);

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {}).unref();
}

async function start() {
  for (let port = first; port < first + 20; port++) {
    try { return await createServer({ port, readFile }); } catch (e) { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; }
  }
  throw new Error('Ports 3000 to 3019 are all busy.');
}

process.title = "Don't Press the Button";
start().then(({ port }) => {
  console.log('  Keep this window open while you play. Close it to stop the game.\n');
  if (!process.env.NO_BROWSER) openBrowser(`http://localhost:${port}`);
}, (e) => {
  console.error('\n  The game could not start:', e.message, '\n  This window closes in 30 seconds.');
  setTimeout(() => process.exit(1), 30000);
});
