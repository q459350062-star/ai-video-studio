import { ProviderError, requestProviderJson, requireHttpsAssetUrl } from './http.mjs';

const DEFAULT_BASE_URL = 'https://api-singapore.klingai.com';

function baseUrl(value) {
  const url = new URL(value || DEFAULT_BASE_URL);
  if (url.protocol !== 'https:') throw new ProviderError('INVALID_PROVIDER_URL', 'Kling API base URL must use HTTPS', 500);
  return url.toString().replace(/\/$/, '');
}

export async function createKlingMotionControlTask({
  apiKey = process.env.KLING_API_KEY,
  apiBaseUrl = process.env.KLING_API_BASE_URL,
  videoUrl,
  imageUrl,
  prompt = 'Replace the person in the motion video with the person shown in the reference image. Preserve the original motion and timing.',
  resolution = '1080p',
  characterOrientation = 'video',
  audio = 'original',
  externalTaskId,
  fetchImpl = fetch
}) {
  if (!apiKey) throw new ProviderError('PROVIDER_NOT_CONFIGURED', 'Kling API key is not configured', 503);
  if (!['720p', '1080p'].includes(resolution)) throw new ProviderError('INVALID_RESOLUTION', 'Kling Motion Control supports 720p or 1080p', 400);
  if (!['video', 'image'].includes(characterOrientation)) throw new ProviderError('INVALID_ORIENTATION', 'characterOrientation must be video or image', 400);
  if (!['original', 'off'].includes(audio)) throw new ProviderError('INVALID_AUDIO_MODE', 'audio must be original or off', 400);
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2500) throw new ProviderError('INVALID_PROMPT', 'Prompt must contain 1–2500 characters', 400);

  const body = {
    contents: [
      { type: 'prompt', text: prompt.trim() },
      { type: 'image', url: requireHttpsAssetUrl(imageUrl, 'imageUrl') },
      { type: 'video', url: requireHttpsAssetUrl(videoUrl, 'videoUrl') }
    ],
    settings: { character_orientation: characterOrientation, resolution, audio },
    ...(externalTaskId ? { options:{ external_task_id:String(externalTaskId) } } : {})
  };
  const payload = await requestProviderJson(baseUrl(apiBaseUrl) + '/motion-control/kling-3.0', apiKey, {
    method: 'POST',
    body: JSON.stringify(body)
  }, fetchImpl);
  if (payload?.code !== 0 || !payload?.data?.id) throw new ProviderError('PROVIDER_REJECTED_TASK', 'Kling did not accept the generation task');
  return { provider: 'kling-motion', providerTaskId: String(payload.data.id), status: payload.data.status || 'submitted' };
}

export async function getKlingMotionControlTask({
  apiKey = process.env.KLING_API_KEY,
  apiBaseUrl = process.env.KLING_API_BASE_URL,
  taskId,
  fetchImpl = fetch
}) {
  if (!apiKey) throw new ProviderError('PROVIDER_NOT_CONFIGURED', 'Kling API key is not configured', 503);
  if (typeof taskId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(taskId)) throw new ProviderError('INVALID_TASK_ID', 'Invalid Kling task ID', 400);
  const payload = await requestProviderJson(baseUrl(apiBaseUrl) + '/tasks?task_ids=' + encodeURIComponent(taskId), apiKey, { method: 'GET' }, fetchImpl);
  if (payload?.code !== 0 || !Array.isArray(payload?.data)) throw new ProviderError('PROVIDER_INVALID_RESPONSE', 'Kling task query returned an unexpected response');
  const task = payload.data.find(item => String(item.id) === taskId);
  if (!task) throw new ProviderError('TASK_NOT_FOUND', 'Kling task was not found', 404);
  const output = Array.isArray(task.outputs) ? task.outputs.find(item => item.type === 'video') : null;
  return {
    provider: 'kling-motion',
    providerTaskId: taskId,
    status: task.status,
    message: task.message || null,
    videoUrl: output?.url || null,
    duration: output?.duration || null
  };
}
