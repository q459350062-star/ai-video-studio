import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = 19000 + Math.floor(Math.random() * 1000);
let child;
const base = `http://127.0.0.1:${port}`;

async function startApi(port, extraEnv = {}) {
  const processHandle = spawn(process.execPath, ['src/server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ...extraEnv },
    stdio: 'ignore'
  });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health/live`)).ok) return processHandle;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  processHandle.kill('SIGTERM');
  throw new Error('API did not start in time');
}

before(async () => {
  child = await startApi(port);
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
  assert.deepEqual(body.configuredButUnverified, []);
});

test('readiness never claims success from environment variables alone', async () => {
  const configuredPort = port + 1001;
  const configuredChild = await startApi(configuredPort, {
    DATABASE_URL: 'postgres://placeholder.invalid/test',
    REDIS_URL: 'redis://placeholder.invalid:6379'
  });
  try {
    const response = await fetch(`http://127.0.0.1:${configuredPort}/health/ready`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.status, 'not_ready');
    assert.deepEqual(body.missingDependencies, []);
    assert.deepEqual(body.configuredButUnverified, ['DATABASE_URL', 'REDIS_URL']);
  } finally {
    configuredChild.kill('SIGTERM');
  }
});

test('provider registry marks unconfigured generation engines honestly', async () => {
  const response = await fetch(base + '/v1/providers');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.providers.find(x => x.id === 'kling-motion').status, 'not_configured');
  assert.equal(body.providers.find(x => x.id === 'seedance').status, 'not_configured');
});

test('provider registry never treats a partial Seedance setup as configured', async () => {
  const configuredPort = port + 1002;
  const configuredChild = await startApi(configuredPort, {
    KLING_API_KEY: 'placeholder-kling-key',
    SEEDANCE_API_KEY: 'placeholder-seedance-key'
  });
  try {
    const response = await fetch(`http://127.0.0.1:${configuredPort}/v1/providers`);
    const body = await response.json();
    assert.equal(body.providers.find(x => x.id === 'kling-motion').status, 'configured_pending_validation');
    assert.equal(body.providers.find(x => x.id === 'seedance').status, 'not_configured');
  } finally {
    configuredChild.kill('SIGTERM');
  }
});
