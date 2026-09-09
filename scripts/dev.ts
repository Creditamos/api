import { watch } from 'node:fs';
import { type Subprocess, type SyncSubprocess, spawnSync, spawn } from 'bun';

const ROOT: string = new URL('..', import.meta.url).pathname;
const SRC: string = new URL('../src', import.meta.url).pathname;

function build(): void {
  console.log('[dev] building...');
  
  const result: SyncSubprocess<"inherit", "inherit"> = spawnSync({
    cmd: ['bunx', 'tsc', '-p', 'tsconfig.json'],
    cwd: ROOT,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });

  if (!result.success) {
    throw new Error(`[dev] tsc exited with code ${result.exitCode}`);
  }

  console.log('[dev] build complete');
}

let server: Subprocess | null = null;

function restart(): void {
  if (server && !server.killed) {
    server.kill();
  }

  const proc: Subprocess<"inherit", "inherit", "inherit"> = spawn({
    cmd: ['bun', 'run', 'dist/main.js'],
    cwd: ROOT,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });

  server = proc;

  void proc.exited.then((code: number) => {
    console.log(`[dev] server exited with code ${code}`);
    if (server === proc) {
      server = null;
    }
  });
}

build();
restart();

let timer: ReturnType<typeof setTimeout> | undefined;

watch(SRC, { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      build();
      restart();
    } catch (error: unknown) {
      if(error instanceof Error) {
        console.error('[dev] build failed:', error.message);
      } else {
        console.error('[dev] build failed:', String(error));
      }
    }
  }, 200);
});

console.log('[dev] watching src/ for changes...');
