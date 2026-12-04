export class ProviderError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
  }
}

export function requireHttpsAssetUrl(value, fieldName) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new ProviderError('INVALID_ASSET_URL', fieldName + ' must be a valid HTTPS URL', 400); }
  if (parsed.protocol !== 'https:') throw new ProviderError('INVALID_ASSET_URL', fieldName + ' must use HTTPS', 400);
  if (parsed.username || parsed.password) throw new ProviderError('INVALID_ASSET_URL', fieldName + ' must not contain URL credentials', 400);
  return parsed.toString();
}

export async function requestProviderJson(url, apiKey, options = {}, fetchImpl = fetch) {
  if (!apiKey) throw new ProviderError('PROVIDER_NOT_CONFIGURED', 'Provider API credentials are not configured', 503);
  const response = await fetchImpl(url, {
    ...options,
    signal: options.signal || AbortSignal.timeout(45000),
    headers: {
      authorization: 'Bearer ' + apiKey,
      'content-type': 'application/json',
      ...(options.headers || {})
    }
  });
  let payload;
  try { payload = await response.json(); } catch { throw new ProviderError('PROVIDER_INVALID_RESPONSE', 'Provider returned a non-JSON response'); }
  if (!response.ok) throw new ProviderError('PROVIDER_REQUEST_FAILED', 'Provider request failed with HTTP ' + response.status, 502);
  return payload;
}
