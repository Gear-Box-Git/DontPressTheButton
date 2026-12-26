// Builds dist/DontPressTheButton.zip: the full source with its libraries included,
// so it runs with Node and no npm install. Needs the `zip` command (or use the .exe).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'dptb-zip-'));
const dir = path.join(tmp, 'DontPressTheButton');
await fs.mkdir(dir);
for (const f of ['client', 'server', 'shared', 'scripts', 'test', 'docs', 'package.json', 'package-lock.json', 'README.md', 'Dockerfile', '.dockerignore', '.gitignore', 'render.yaml']) {
  await fs.cp(path.join(root, f), path.join(dir, f), { recursive: true });
}
execFileSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--silent'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
await fs.writeFile(path.join(dir, 'Start on Windows.bat'), ['@echo off', 'cd /d "%~dp0"', 'where node >nul 2>nul || (echo This version needs Node.js. Get it from https://nodejs.org, or use DontPressTheButton.exe instead. & pause & exit /b 1)', 'start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:3000"', 'node server/index.js', 'pause', ''].join('\r\n'));
await fs.writeFile(path.join(dir, 'start.sh'), '#!/bin/sh\ncd "$(dirname "$0")" && exec node server/index.js\n', { mode: 0o755 });
const out = path.join(root, 'dist/DontPressTheButton.zip');
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.rm(out, { force: true });
execFileSync('zip', ['-qr9', out, 'DontPressTheButton'], { cwd: tmp });
await fs.rm(tmp, { recursive: true });
console.log(`dist/DontPressTheButton.zip, ${((await fs.stat(out)).size / 1e6).toFixed(0)} MB`);
