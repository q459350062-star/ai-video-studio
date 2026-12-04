import http from 'node:http';

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';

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
  { id: 'ffmpeg', label: 'FFmpeg media pipeline', tasks: ['probe', 'transcode', 'extract-frames', 'export'], credentialEnv: null, status: 'not_configured' },
  { id: 'mediapipe', label: 'MediaPipe vision', tasks: ['face-detection'], credentialEnv: null, status: 'not_configured' },
  { id: 'whisper', label: 'Whisper-compatible speech recognition', tasks: ['transcription'], credentialEnv: 'WHISPER_API_URL', status: null },
  { id: 'kling-motion', label: 'Kling Motion Control', tasks: ['motion-control', 'video-generation'], credentialEnv: 'KLING_API_KEY', status: null },
  { id: 'seedance', label: 'Seedance (BytePlus ModelArk)', tasks: ['reference-to-video', 'image-to-video', 'text-to-video'], credentialEnv: ['SEEDANCE_API_KEY', 'SEEDANCE_MODEL'], status: null },
  { id: 'voice-synthesis', label: 'Authorized voice synthesis', tasks: ['text-to-speech'], credentialEnv: 'VOICE_PROVIDER_API_KEY', status: null }
].map(item => ({
  id: item.id,
  label: item.label,
  tasks: item.tasks,
  status: item.credentialEnv ? providerStatus(...(Array.isArray(item.credentialEnv) ? item.credentialEnv : [item.credentialEnv])) : item.status
}));

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/health/live') {
    return send(res, 200, { status: 'alive', service: 'ai-video-studio-api' });
  }

  if (req.method === 'GET' && url.pathname === '/health/ready') {
    const dependencies = ['DATABASE_URL', 'REDIS_URL'];
    const missing = dependencies.filter(key => !process.env[key]);
    const configuredButUnverified = dependencies.filter(key => process.env[key]);
    // Until real DB/Redis connection probes exist, never report readiness
    // merely because environment variables are present.
    return send(res, 503, {
      status: 'not_ready',
      missingDependencies: missing,
      configuredButUnverified
    });
  }

  if (req.method === 'GET' && url.pathname === '/v1/providers') {
    return send(res, 200, {
      providers: providers.map(({ id, label, tasks, status }) => ({ id, label, tasks, status })),
      note: 'Configured credentials are not proof of provider access; run provider-specific validation before enabling jobs.'
    });
  }

  return send(res, 404, { error: { code: 'NOT_FOUND', message: 'Route not found' } });
});

server.listen(port, host, () => {
  process.stdout.write(`AI Video Studio API listening on ${host}:${port}\n`);
});
