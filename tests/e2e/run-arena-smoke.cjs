// Foreground runner: starts a private dev server, runs the arena smoke suite against it, then stops it.
const { spawn, execFileSync } = require('child_process');
const http = require('http');

const PORT = Number(process.env.PORT || 5199);

function waitFor(url, tries = 60) {
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      const req = http.get(url, (res) => { res.resume(); resolve(); });
      req.on('error', () => (n <= 1 ? reject(new Error('server never came up')) : setTimeout(() => attempt(n - 1), 2000)));
      req.setTimeout(2000, () => req.destroy());
    };
    attempt(tries);
  });
}

(async () => {
  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: '/app',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  vite.stdout.on('data', (d) => { log += d; });
  vite.stderr.on('data', (d) => { log += d; });

  try {
    await waitFor('http://127.0.0.1:' + PORT + '/');
    console.log('dev server up on', PORT);
    execFileSync('node', ['tests/e2e/arena-smoke.cjs'], {
      cwd: '/app',
      stdio: 'inherit',
      env: { ...process.env, PORT: String(PORT) }
    });
  } catch (e) {
    console.log('RUNNER ERROR:', String(e.message).slice(0, 300));
    console.log('vite log tail:', log.slice(-600));
  } finally {
    vite.kill('SIGTERM');
    setTimeout(() => process.exit(0), 500);
  }
})();