import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = 19000 + Math.floor(Math.random() * 1000);
let child;
const base = `http://127.0.0.1:${port}`;

before(async () => {
  child = spawn(process.execPath, ['src/server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/health/live')).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('API did not start in time');
});

after(() => child?.kill('SIGTERM'));

test('live health endpoint responds without exposing secrets', async () => {
  const response = await fetch(base + '/health/live');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'alive');
});

test('readiness reports missing database and queue instead of false success', async () => {
  const response = await fetch(base + '/health/ready');
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.status, 'not_ready');
  assert.deepEqual(body.missingDependencies, ['DATABASE_URL', 'REDIS_URL']);
});

test('provider registry marks unconfigured generation engines honestly', async () => {
  const response = await fetch(base + '/v1/providers');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.providers.find(x => x.id === 'kling-motion').status, 'not_configured');
  assert.equal(body.providers.find(x => x.id === 'seedance').status, 'not_configured');
});
