import { S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { Upload } from '@aws-sdk/lib-storage';

let client;
function config() {
  const required = ['S3_ENDPOINT','S3_BUCKET','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY'];
  const missing = required.filter(key => !process.env[key]);
  if (missing.length) throw new Error('Object storage is not configured: ' + missing.join(', '));
  return { bucket: process.env.S3_BUCKET, region: process.env.S3_REGION || 'auto' };
}
export function getS3() {
  const cfg = config();
  if (!client) client = new S3Client({
    region: cfg.region,
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
  });
  return client;
}
export function createAssetKey(kind, extension) {
  return 'studio/' + kind + '/' + randomUUID() + '.' + extension;
}
export async function createUploadUrl(key, contentType) {
  const { bucket } = config();
  return getSignedUrl(getS3(), new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), { expiresIn: 600 });
}
export async function createDownloadUrl(key) {
  const { bucket } = config();
  return getSignedUrl(getS3(), new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 900 });
}
export async function saveRemoteResult(url, key) {
  const { bucket } = config();
  const resultUrl = new URL(url);
  const host = resultUrl.hostname.toLowerCase();
  const allowed = ['.klingai.com','.kechuangai.com','.inkwai.com','.bytepluses.com','.volces.com','.volcengine.com'];
  if (resultUrl.protocol !== 'https:' || !allowed.some(suffix => host.endsWith(suffix))) throw new Error('Provider result URL host is not on the approved HTTPS allowlist');
  const response = await fetch(resultUrl, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error('Provider result download failed with HTTP ' + response.status);
  if (!response.body) throw new Error('Provider result response has no body');
  const declaredSize = Number(response.headers.get('content-length') || 0);
  const limit = 300 * 1024 * 1024;
  if (declaredSize > limit) throw new Error('Provider result exceeds the 300 MB storage safety limit');
  let total = 0;
  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      total += chunk.length;
      if (total > limit) callback(new Error('Provider result exceeds the 300 MB storage safety limit'));
      else callback(null, chunk);
    }
  });
  const contentType = response.headers.get('content-type') || 'video/mp4';
  const body = Readable.fromWeb(response.body).pipe(limiter);
  await new Upload({
    client:getS3(),
    params:{ Bucket:bucket, Key:key, Body:body, ContentType:contentType },
    queueSize:2,
    partSize:8*1024*1024,
    leavePartsOnError:false
  }).done();
  if (!total) throw new Error('Provider returned an empty video file');
  return { bytes:total, contentType };
}
export async function checkStorage() {
  const { bucket } = config();
  await getS3().send(new HeadBucketCommand({ Bucket: bucket }));
  return true;
}

export async function verifyUploadedAsset(key, expectedType, maxBytes) {
  const { bucket } = config();
  const head = await getS3().send(new HeadObjectCommand({ Bucket:bucket, Key:key }));
  if (!head.ContentLength || head.ContentLength < 1 || head.ContentLength > maxBytes) {
    const error = new Error('Uploaded asset size does not match the allowed range'); error.status=400; error.code='INVALID_UPLOADED_ASSET'; throw error;
  }
  if (head.ContentType && head.ContentType !== expectedType) {
    const error = new Error('Uploaded asset content type does not match its declaration'); error.status=400; error.code='INVALID_UPLOADED_ASSET'; throw error;
  }
  const sample = await getS3().send(new GetObjectCommand({ Bucket:bucket, Key:key, Range:'bytes=0-15' }));
  const bytes = Buffer.from(await sample.Body.transformToByteArray());
  const valid = expectedType === 'image/jpeg' ? bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff
    : expectedType === 'image/png' ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : expectedType === 'image/webp' ? bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP'
    : (expectedType === 'video/mp4' || expectedType === 'video/quicktime') ? bytes.toString('ascii',4,8)==='ftyp' : false;
  if (!valid) { const error = new Error('Uploaded file content does not match its media type'); error.status=400; error.code='INVALID_UPLOADED_ASSET'; throw error; }
  return { size:head.ContentLength, contentType:head.ContentType || expectedType };
}
