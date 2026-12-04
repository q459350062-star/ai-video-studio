import { randomUUID } from 'node:crypto';
import { getPool } from './db.mjs';
import { createAssetKey, createUploadUrl, createDownloadUrl, verifyUploadedAsset } from './storage.mjs';

const MIME = {
  video: new Set(['video/mp4','video/quicktime']),
  image: new Set(['image/jpeg','image/png','image/webp'])
};
const EXT = { 'video/mp4':'mp4','video/quicktime':'mov','image/jpeg':'jpg','image/png':'png','image/webp':'webp' };
const MAX = { video: 100 * 1024 * 1024, image: 10 * 1024 * 1024 };

export async function beginUpload({ kind, contentType, size }) {
  if (!['video','image'].includes(kind) || !MIME[kind].has(contentType)) {
    const error = new Error('Unsupported media type'); error.status = 400; error.code = 'UNSUPPORTED_MEDIA_TYPE'; throw error;
  }
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX[kind]) {
    const error = new Error(kind === 'video' ? 'Video must be between 1 byte and 100 MB' : 'Image must be between 1 byte and 10 MB');
    error.status = 400; error.code = 'INVALID_FILE_SIZE'; throw error;
  }
  const key = createAssetKey(kind, EXT[contentType]);
  return { key, uploadUrl: await createUploadUrl(key, contentType), expiresIn: 600, contentType, maxBytes: MAX[kind] };
}

export async function createJob(input) {
  const { provider, sourceKey, imageKey, prompt, duration, targetFace, resolution = '1080p', characterOrientation = 'video', audio = 'original' } = input || {};
  if (!['kling-motion','seedance'].includes(provider)) throw Object.assign(new Error('Unsupported provider'), { status:400, code:'INVALID_PROVIDER' });
  for (const [key, kind] of [['sourceKey','video'],['imageKey','image']]) {
    const value = input?.[key];
    if (typeof value !== 'string' || !new RegExp(kind === 'video' ? '^studio/video/[a-f0-9-]+\\.(mp4|mov)$' : '^studio/image/[a-f0-9-]+\\.(jpg|png|webp)$').test(value)) {
      throw Object.assign(new Error('Invalid ' + key), { status:400, code:'INVALID_ASSET_KEY' });
    }
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2500) throw Object.assign(new Error('Prompt must contain 1–2500 characters'), { status:400, code:'INVALID_PROMPT' });
  if (!targetFace || !Number.isFinite(targetFace.time) || targetFace.time < 5 || !Number.isFinite(targetFace.x) || targetFace.x < 0 || targetFace.x > 1 || !Number.isFinite(targetFace.y) || targetFace.y < 0 || targetFace.y > 1) throw Object.assign(new Error('A valid selected face position is required'), { status:400, code:'INVALID_TARGET_FACE' });
  if (provider === 'seedance') throw Object.assign(new Error('Seedance 2.0/2.5 does not directly accept real-person face reference assets. Authorized portrait-asset workflow is not implemented in this studio yet.'), { status:422, code:'UNSUPPORTED_REAL_FACE_WORKFLOW' });
  if (!Number.isFinite(duration) || duration < 3 || duration > 30) throw Object.assign(new Error('Kling Motion Control reference video must be 3–30 seconds'), { status:400, code:'INVALID_VIDEO_DURATION' });
  if (provider === 'kling-motion' && /\\.webp$/i.test(imageKey)) throw Object.assign(new Error('Kling Motion Control accepts JPG or PNG reference images, not WebP'), { status:400, code:'UNSUPPORTED_IMAGE_FORMAT' });
  if (provider === 'kling-motion' && (!['720p','1080p'].includes(resolution) || !['video','image'].includes(characterOrientation) || !['original','off'].includes(audio))) {
    throw Object.assign(new Error('Invalid Kling generation settings'), { status:400, code:'INVALID_OPTIONS' });
  }
  if (provider === 'kling-motion' && !process.env.KLING_API_KEY) throw Object.assign(new Error('Kling API is not configured'), { status:503, code:'PROVIDER_NOT_CONFIGURED' });
  if (provider === 'seedance' && (!process.env.SEEDANCE_API_KEY || !process.env.SEEDANCE_MODEL)) throw Object.assign(new Error('Seedance API key/model is not configured'), { status:503, code:'PROVIDER_NOT_CONFIGURED' });
  await verifyUploadedAsset(sourceKey,'video/mp4',100*1024*1024).catch(async error => {
    if (sourceKey.endsWith('.mov')) return verifyUploadedAsset(sourceKey,'video/quicktime',100*1024*1024);
    throw error;
  });
  const imageType = imageKey.endsWith('.png') ? 'image/png' : imageKey.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  await verifyUploadedAsset(imageKey,imageType,10*1024*1024);
  const id = randomUUID();
  const options = { duration, resolution, characterOrientation, audio, targetFace:{time:targetFace.time,x:targetFace.x,y:targetFace.y}, model: provider === 'seedance' ? process.env.SEEDANCE_MODEL : undefined };
  await getPool().query(
    'INSERT INTO studio_jobs (id, provider, status, source_key, image_key, prompt, options) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, provider, 'queued', sourceKey, imageKey, prompt.trim(), JSON.stringify(options)]
  );
  return { id, provider, status:'queued', createdAt:new Date().toISOString() };
}

export async function getJob(id) {
  const result = await getPool().query('SELECT id, provider, status, error_code, error_message, created_at, updated_at, output_key FROM studio_jobs WHERE id=$1', [id]);
  if (!result.rowCount) return null;
  const row = result.rows[0];
  return {
    id: row.id, provider: row.provider, status: row.status,
    error: row.error_code ? { code:row.error_code, message:row.error_message } : null,
    createdAt: row.created_at, updatedAt: row.updated_at,
    resultUrl: row.output_key ? await createDownloadUrl(row.output_key) : null
  };
}
