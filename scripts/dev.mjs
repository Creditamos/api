import { spawn, execSync } from 'node:child_process';
import { watch } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = new URL('../src', import.meta.url).pathname;

function build() {
  console.log('[dev] building...');
  execSync('bunx tsc -p tsconfig.json', {
    cwd: ROOT,
    stdio: 'inherit',
  });
  console.log('[dev] build complete');
}

let server = null;

function restart() {
  if (server && !server.killed) {
    server.kill('SIGTERM');
  }

  server = spawn('bun', ['run', 'dist/main.js'], {
    cwd: ROOT,
    stdio: 'inherit',
  });

  server.on('exit', (code) => {
    console.log(`[dev] server exited with code ${code}`);
    server = null;
  });
}

build();
restart();

let timer = null;

watch(SRC, { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      build();
      restart();
    } catch (error) {
      console.error('[dev] build failed:', error);
    }
  }, 200);
});

console.log('[dev] watching src/ for changes...');
