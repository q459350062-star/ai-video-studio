import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginUpload, createJob } from '../src/jobs.mjs';

test('upload validation rejects unsupported MIME types and oversized assets before storage access', async () => {
  await assert.rejects(beginUpload({kind:'video',contentType:'video/x-msvideo',size:100}), error => error.code === 'UNSUPPORTED_MEDIA_TYPE');
  await assert.rejects(beginUpload({kind:'video',contentType:'video/mp4',size:101*1024*1024}), error => error.code === 'INVALID_FILE_SIZE');
  await assert.rejects(beginUpload({kind:'image',contentType:'image/png',size:21*1024*1024}), error => error.code === 'INVALID_FILE_SIZE');
});

test('job validation rejects arbitrary object keys and missing provider credentials', async () => {
  await assert.rejects(createJob({provider:'kling-motion',sourceKey:'https://evil.test/file.mp4',imageKey:'studio/image/abc.jpg',prompt:'replace',duration:5}), error => error.code === 'INVALID_ASSET_KEY');
  await assert.rejects(createJob({provider:'kling-motion',sourceKey:'studio/video/123.mp4',imageKey:'studio/image/123.jpg',prompt:'replace',duration:5,targetFace:{time:5,x:0.5,y:0.5}}), error => error.code === 'PROVIDER_NOT_CONFIGURED');
});
