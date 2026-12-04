import { S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';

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
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error('Provider result download failed with HTTP ' + response.status);
  const resultUrl = new URL(url);
  if (resultUrl.protocol !== 'https:') throw new Error('Provider result URL must use HTTPS');
  const declaredSize = Number(response.headers.get('content-length') || 0);
  if (declaredSize > 300 * 1024 * 1024) throw new Error('Provider result exceeds the 300 MB storage safety limit');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 300 * 1024 * 1024) throw new Error('Provider result file size is invalid');
  const contentType = response.headers.get('content-type') || 'video/mp4';
  await getS3().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }));
  return { bytes: bytes.length, contentType };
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
  return { size:head.ContentLength, contentType:head.ContentType || expectedType };
}
