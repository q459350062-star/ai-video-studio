import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = 19000 + Math.floor(Math.random() * 1000);
let child;
const base = `http://127.0.0.1:${port}`;
const sessionSecret = 'test-session-secret-that-is-at-least-32-characters-long';

async function startApi(port, extraEnv = {}) {
  const processHandle = spawn(process.execPath, ['src/server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PORT:String(port), HOST:'127.0.0.1', STUDIO_ACCESS_PASSWORD:'test-password', SESSION_SECRET:sessionSecret, ...extraEnv },
    stdio:'ignore'
  });
  for (let i=0;i<60;i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/health/live`)).ok) return processHandle; } catch {}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  processHandle.kill('SIGTERM');
  throw new Error('API did not start in time');
}

before(async()=>{ child=await startApi(port); });
after(()=>child?.kill('SIGTERM'));

async function login(baseUrl=base) {
  const response=await fetch(baseUrl+'/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'test-password'})});
  assert.equal(response.status,200);
  return (await response.json()).token;
}

test('live health endpoint responds without exposing secrets',async()=>{
  const response=await fetch(base+'/health/live');
  assert.equal(response.status,200);
  assert.equal((await response.json()).status,'alive');
});

test('readiness performs real dependency checks and does not report missing infrastructure as ready',async()=>{
  const response=await fetch(base+'/health/ready');
  assert.equal(response.status,503);
  const body=await response.json();
  assert.equal(body.status,'not_ready');
  assert.equal(body.checks.database,false);
  assert.equal(body.checks.objectStorage,false);
  assert.equal(body.checks.sessionAuth,true);
});

test('login rejects an incorrect password and issues a signed session for a valid one',async()=>{
  const wrong=await fetch(base+'/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'wrong'})});
  assert.equal(wrong.status,401);
  const token=await login();
  assert.equal(typeof token,'string');
  assert.ok(token.includes('.'));
});

test('upload and job endpoints require authentication',async()=>{
  const upload=await fetch(base+'/v1/uploads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'video',contentType:'video/mp4',size:100})});
  assert.equal(upload.status,401);
  const job=await fetch(base+'/v1/jobs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({})});
  assert.equal(job.status,401);
});

test('authenticated upload validation rejects unsupported and oversized media before storage access',async()=>{
  const token=await login();
  const badType=await fetch(base+'/v1/uploads',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({kind:'video',contentType:'video/x-msvideo',size:100})});
  assert.equal(badType.status,400);
  assert.equal((await badType.json()).error.code,'UNSUPPORTED_MEDIA_TYPE');
  const tooLarge=await fetch(base+'/v1/uploads',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({kind:'video',contentType:'video/mp4',size:101*1024*1024})});
  assert.equal(tooLarge.status,400);
  assert.equal((await tooLarge.json()).error.code,'INVALID_FILE_SIZE');
});

test('provider registry marks engines unavailable until credentials are configured',async()=>{
  const response=await fetch(base+'/v1/providers');
  const body=await response.json();
  assert.equal(body.providers.find(x=>x.id==='kling-motion').status,'not_configured');
  assert.equal(body.providers.find(x=>x.id==='seedance').status,'not_configured');
});

test('provider registry does not treat partial Seedance credentials as ready',async()=>{
  const configuredPort=port+1001;
  const configuredChild=await startApi(configuredPort,{KLING_API_KEY:'placeholder',SEEDANCE_API_KEY:'placeholder'});
  try {
    const body=await (await fetch(`http://127.0.0.1:${configuredPort}/v1/providers`)).json();
    assert.equal(body.providers.find(x=>x.id==='kling-motion').status,'configured_pending_validation');
    assert.equal(body.providers.find(x=>x.id==='seedance').status,'not_configured');
  } finally { configuredChild.kill('SIGTERM'); }
});

test('Seedance real-person replacement jobs are blocked until authorized portrait assets are supported',async()=>{
  const token=await login();
  const response=await fetch(base+'/v1/jobs',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({
    provider:'seedance',sourceKey:'studio/video/123e4567-e89b-12d3-a456-426614174000.mp4',
    imageKey:'studio/image/123e4567-e89b-12d3-a456-426614174000.jpg',prompt:'replace person',duration:5,targetFace:{time:5,x:0.5,y:0.5},authorizedUse:true
  })});
  assert.equal(response.status,422);
  assert.equal((await response.json()).error.code,'UNSUPPORTED_REAL_FACE_WORKFLOW');
});
