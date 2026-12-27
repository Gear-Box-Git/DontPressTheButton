// Builds dist/DontPressTheButton.zip: the Windows program at the top, ready to double-click,
// and the full source with its libraries in a folder beside it. Run build:exe first.
// Needs the `zip` command.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dptb-zip-'));
const exe = path.join(root, 'dist/DontPressTheButton.exe');
await fs.access(exe).catch(() => { throw new Error('No dist/DontPressTheButton.exe yet. Run: npm run build:exe'); });
await fs.copyFile(exe, path.join(tmp, 'DontPressTheButton.exe'));
await fs.writeFile(path.join(tmp, 'READ ME FIRST.txt'), [
  "Don't Press the Button", '',
  'To play: extract this zip, then double-click DontPressTheButton.exe.',
  'Your browser opens by itself. If it does not, go to the address shown in the black window.',
  'Keep the black window open while you play.', '',
  'Windows may warn you because the program is not signed: choose More info, then Run anyway.',
  'If the firewall asks, allow private networks so phones can join Sofa mode.', '',
  'The "Source code" folder is for changing the game. You do not need it to play.', '',
].join('\r\n'));
const dir = path.join(tmp, 'Source code');
await fs.mkdir(dir);
for (const f of ['client', 'server', 'shared', 'scripts', 'test', 'docs', 'package.json', 'package-lock.json', 'README.md', 'Dockerfile', '.dockerignore', '.gitignore', 'render.yaml']) {
  await fs.cp(path.join(root, f), path.join(dir, f), { recursive: true });
}
execFileSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--silent'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
await fs.writeFile(path.join(dir, 'Start on Windows.bat'), ['@echo off', 'cd /d "%~dp0"', 'where node >nul 2>nul || (echo This version needs Node.js. Get it from https://nodejs.org, or use DontPressTheButton.exe in the folder above. & pause & exit /b 1)', 'start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:3000"', 'node server/index.js', 'pause', ''].join('\r\n'));
await fs.writeFile(path.join(dir, 'start.sh'), '#!/bin/sh\ncd "$(dirname "$0")" && exec node server/index.js\n', { mode: 0o755 });
const out = path.join(root, 'dist/DontPressTheButton.zip');
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.rm(out, { force: true });
execFileSync('zip', ['-qr9', out, 'DontPressTheButton.exe', 'READ ME FIRST.txt', 'Source code'], { cwd: tmp });
await fs.rm(tmp, { recursive: true });
console.log(`dist/DontPressTheButton.zip, ${((await fs.stat(out)).size / 1e6).toFixed(0)} MB`);
