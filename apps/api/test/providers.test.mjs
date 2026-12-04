import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKlingMotionControlTask, getKlingMotionControlTask } from '../src/providers/kling.mjs';
import { createSeedanceReferenceTask, getSeedanceTask } from '../src/providers/seedance.mjs';
import { ProviderError } from '../src/providers/http.mjs';

const imageUrl = 'https://assets.example.test/replacement.jpg';
const videoUrl = 'https://assets.example.test/source.mp4';

test('Kling Motion Control builds documented motion-control request and queries async task', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ code: 0, data: { id: 'kling-123', status: 'submitted' } }), { status: 200 });
  };
  const created = await createKlingMotionControlTask({ apiKey: 'test-secret', imageUrl, videoUrl, externalTaskId:'studio-job-001', fetchImpl });
  assert.equal(created.providerTaskId, 'kling-123');
  assert.equal(request.url, 'https://api-singapore.klingai.com/motion-control/kling-3.0');
  assert.equal(request.options.headers.authorization, 'Bearer test-secret');
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.contents.map(item => item.type), ['prompt', 'image', 'video']);
  assert.equal(body.settings.character_orientation, 'video');
  assert.equal(body.options.external_task_id, 'studio-job-001');

  const queried = await getKlingMotionControlTask({
    apiKey: 'test-secret',
    taskId: 'kling-123',
    fetchImpl: async url => {
      assert.equal(url, 'https://api-singapore.klingai.com/tasks?task_ids=kling-123');
      return new Response(JSON.stringify({ code: 0, data: [{ id: 'kling-123', status: 'succeeded', outputs: [{ type: 'video', url: 'https://cdn.example.test/out.mp4' }] }] }), { status: 200 });
    }
  });
  assert.equal(queried.status, 'succeeded');
  assert.equal(queried.videoUrl, 'https://cdn.example.test/out.mp4');
});

test('Seedance builds reference-to-video request and queries task', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ id: 'seedance-456', status: 'queued' }), { status: 200 });
  };
  const created = await createSeedanceReferenceTask({
    apiKey: 'test-secret', model: 'enabled-model-id', imageUrl, videoUrl, fetchImpl
  });
  assert.equal(created.providerTaskId, 'seedance-456');
  assert.equal(request.url, 'https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks');
  const body = JSON.parse(request.options.body);
  assert.equal(body.model, 'enabled-model-id');
  assert.deepEqual(body.content.map(item => item.type), ['text', 'image_url', 'video_url']);

  const queried = await getSeedanceTask({
    apiKey: 'test-secret',
    taskId: 'seedance-456',
    fetchImpl: async url => {
      assert.equal(url, 'https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks/seedance-456');
      return new Response(JSON.stringify({ id: 'seedance-456', status: 'succeeded', content: { video_url: 'https://cdn.example.test/seedance.mp4' } }), { status: 200 });
    }
  });
  assert.equal(queried.videoUrl, 'https://cdn.example.test/seedance.mp4');
});

test('provider adapters reject missing credentials and non-HTTPS media URLs', async () => {
  await assert.rejects(
    createKlingMotionControlTask({ apiKey: '', imageUrl, videoUrl }),
    error => error instanceof ProviderError && error.code === 'PROVIDER_NOT_CONFIGURED'
  );
  await assert.rejects(
    createSeedanceReferenceTask({ apiKey: 'test-secret', model: 'model', imageUrl, videoUrl: 'http://insecure.example.test/a.mp4' }),
    error => error instanceof ProviderError && error.code === 'INVALID_ASSET_URL'
  );
});

test('provider adapters never send malformed task identifiers', async () => {
  await assert.rejects(
    getKlingMotionControlTask({ apiKey: 'test-secret', taskId: 'bad/id' }),
    error => error instanceof ProviderError && error.code === 'INVALID_TASK_ID'
  );
  await assert.rejects(
    getSeedanceTask({ apiKey: 'test-secret', taskId: 'bad/id' }),
    error => error instanceof ProviderError && error.code === 'INVALID_TASK_ID'
  );
});
