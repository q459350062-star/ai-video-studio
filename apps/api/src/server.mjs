import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { issueSession, verifySession } from './auth.mjs';
import { getPool, ensureSchema } from './db.mjs';
import { checkStorage } from './storage.mjs';
import { beginUpload, createJob, getJob } from './jobs.mjs';
import { startWorker } from './worker.mjs';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';
const MAX_BODY = 32 * 1024;
const loginAttempts = new Map();

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body)
  });
  res.end(body);
}

function providerStatus(...envNames) {
  return envNames.every(name => Boolean(process.env[name])) ? 'configured_pending_validation' : 'not_configured';
}

const providers = [
  { id:'kling-motion', label:'Kling Motion Control 3.0', tasks:['motion-control','video-generation'], env:['KLING_API_KEY'] },
  { id:'seedance', label:'Seedance (BytePlus ModelArk)', tasks:['reference-to-video','image-to-video','text-to-video'], env:['SEEDANCE_API_KEY','SEEDANCE_MODEL'] }
];

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (Buffer.byteLength(data) > MAX_BODY) {
        reject(Object.assign(new Error('Request body is too large'), { status:413, code:'BODY_TOO_LARGE' }));
        req.destroy();
      }
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch { reject(Object.assign(new Error('Invalid JSON body'), { status:400, code:'INVALID_JSON' })); }
    });
    req.on('error', reject);
  });
}

function sessionToken(req) {
  const value = req.headers.authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7) : '';
}

function requireSession(req, res) {
  if (!verifySession(sessionToken(req), process.env.SESSION_SECRET)) {
    send(res, 401, { error:{ code:'AUTH_REQUIRED', message:'Please sign in to use the studio API' } });
    return false;
  }
  return true;
}

async function route(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/health/live') {
    return send(res, 200, { status:'alive', service:'ai-video-studio-api' });
  }

  if (req.method === 'GET' && url.pathname === '/health/ready') {
    const checks = { database:false, objectStorage:false, sessionAuth:false };
    const errors = [];
    try { await getPool().query('SELECT 1'); checks.database=true; } catch (e) { errors.push('database: ' + e.message); }
    try { await checkStorage(); checks.objectStorage=true; } catch (e) { errors.push('object storage: ' + e.message); }
    checks.sessionAuth = Boolean(process.env.STUDIO_ACCESS_PASSWORD && process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32);
    if (!checks.sessionAuth) errors.push('session auth secrets are not configured');
    const ready = Object.values(checks).every(Boolean);
    return send(res, ready ? 200 : 503, { status:ready?'ready':'not_ready', checks, errors });
  }

  if (req.method === 'POST' && url.pathname === '/v1/auth/login') {
    const address = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const attempts = loginAttempts.get(address) || [];
    const recent = attempts.filter(t => now - t < 10 * 60 * 1000);
    if (recent.length >= 10) return send(res, 429, { error:{code:'LOGIN_RATE_LIMIT',message:'Too many login attempts; try again later'} });
    const body = await readJson(req);
    const token = issueSession(body.password, process.env.SESSION_SECRET);
    if (!token) {
      recent.push(now); loginAttempts.set(address,recent);
      return send(res, 401, { error:{code:'INVALID_CREDENTIALS',message:'Incorrect studio access password'} });
    }
    loginAttempts.delete(address);
    return send(res, 200, { token, expiresIn:28800 });
  }

  if (req.method === 'GET' && url.pathname === '/v1/providers') {
    return send(res, 200, {
      providers:providers.map(p=>({id:p.id,label:p.label,tasks:p.tasks,status:providerStatus(...p.env)})),
      note:'configured_pending_validation is not proof of provider account access; submit a real task only after account and billing validation.'
    });
  }

  if (!requireSession(req,res)) return;

  if (req.method === 'POST' && url.pathname === '/v1/uploads') {
    const body = await readJson(req);
    const result = await beginUpload(body);
    return send(res, 200, result);
  }

  if (req.method === 'POST' && url.pathname === '/v1/jobs') {
    const body = await readJson(req);
    if (body.authorizedUse !== true) return send(res, 400, { error:{code:'CONSENT_REQUIRED',message:'Confirm that you have permission to use the likeness and media'} });
    const result = await createJob(body);
    return send(res, 202, { job:result });
  }

  const jobMatch = url.pathname.match(/^\/v1\/jobs\/([0-9a-f-]{36})$/i);
  if (req.method === 'GET' && jobMatch) {
    const job = await getJob(jobMatch[1]);
    return job ? send(res,200,{job}) : send(res,404,{error:{code:'JOB_NOT_FOUND',message:'Job not found'}});
  }

  return send(res, 404, { error:{code:'NOT_FOUND',message:'Route not found'} });
}

const server = http.createServer(async (req,res) => {
  const allowed = (process.env.WEB_ORIGINS || 'https://q459350062-star.github.io,https://ai-video-studio-1k4j.onrender.com').split(',').map(x=>x.trim()).filter(Boolean);
  const origin = req.headers.origin;
  if (origin && allowed.includes(origin)) {
    res.setHeader('access-control-allow-origin',origin);
    res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');
    res.setHeader('access-control-allow-headers','content-type,authorization');
    res.setHeader('vary','Origin');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try { await route(req,res); }
  catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) process.stderr.write(String(error.stack || error) + '\n');
    if (!res.headersSent) send(res,status,{error:{code:error.code || 'INTERNAL_ERROR',message:status >= 500 ? 'The request could not be completed' : error.message}});
    else res.destroy();
  }
});

server.listen(port,host,async()=>{
  process.stdout.write(`AI Video Studio API listening on ${host}:${port}\n`);
  if (process.env.DATABASE_URL) {
    try { await ensureSchema(); process.stdout.write('Database schema ready\n'); }
    catch (error) { process.stderr.write('Database schema initialization deferred: ' + error.message + '\n'); }
  }
});

process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
