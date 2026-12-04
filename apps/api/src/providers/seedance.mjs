import { ProviderError, requestProviderJson, requireHttpsAssetUrl } from './http.mjs';

const DEFAULT_BASE_URL = 'https://ark.ap-southeast.bytepluses.com/api/v3';

function configBaseUrl(value) {
  const url = new URL(value || DEFAULT_BASE_URL);
  if (url.protocol !== 'https:') throw new ProviderError('INVALID_PROVIDER_URL', 'Seedance API base URL must use HTTPS', 500);
  return url.toString().replace(/\/$/, '');
}

export async function createSeedanceReferenceTask({
  apiKey = process.env.SEEDANCE_API_KEY,
  model = process.env.SEEDANCE_MODEL,
  apiBaseUrl = process.env.SEEDANCE_API_BASE_URL,
  videoUrl,
  imageUrl,
  prompt = 'Create a video using the supplied reference video for motion and the supplied reference image for appearance. Preserve the reference motion as closely as supported by the selected model.',
  fetchImpl = fetch
}) {
  if (!apiKey) throw new ProviderError('PROVIDER_NOT_CONFIGURED', 'Seedance API key is not configured', 503);
  if (!model || typeof model !== 'string') throw new ProviderError('MODEL_NOT_CONFIGURED', 'Set SEEDANCE_MODEL to an enabled model ID or endpoint ID', 503);
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 12000) throw new ProviderError('INVALID_PROMPT', 'Prompt must contain 1–12000 characters', 400);

  const body = {
    model,
    content: [
      { type: 'text', text: prompt.trim() },
      { type: 'image_url', image_url: { url: requireHttpsAssetUrl(imageUrl, 'imageUrl') }, role: 'reference_image' },
      { type: 'video_url', video_url: { url: requireHttpsAssetUrl(videoUrl, 'videoUrl') }, role: 'reference_video' }
    ],
    omni_reference_task_type: 'reference'
  };
  const payload = await requestProviderJson(configBaseUrl(apiBaseUrl) + '/contents/generations/tasks', apiKey, {
    method: 'POST',
    body: JSON.stringify(body)
  }, fetchImpl);
  if (!payload?.id) throw new ProviderError('PROVIDER_REJECTED_TASK', 'Seedance did not return a generation task ID');
  return { provider: 'seedance', providerTaskId: String(payload.id), status: payload.status || 'queued' };
}

export async function getSeedanceTask({
  apiKey = process.env.SEEDANCE_API_KEY,
  apiBaseUrl = process.env.SEEDANCE_API_BASE_URL,
  taskId,
  fetchImpl = fetch
}) {
  if (!apiKey) throw new ProviderError('PROVIDER_NOT_CONFIGURED', 'Seedance API key is not configured', 503);
  if (typeof taskId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(taskId)) throw new ProviderError('INVALID_TASK_ID', 'Invalid Seedance task ID', 400);
  const payload = await requestProviderJson(configBaseUrl(apiBaseUrl) + '/contents/generations/tasks/' + encodeURIComponent(taskId), apiKey, { method: 'GET' }, fetchImpl);
  const status = payload?.status;
  if (!status) throw new ProviderError('PROVIDER_INVALID_RESPONSE', 'Seedance task query returned an unexpected response');
  return {
    provider: 'seedance',
    providerTaskId: taskId,
    status,
    message: payload.error?.message || null,
    videoUrl: payload.content?.video_url || null,
    duration: payload.content?.duration || null
  };
}
