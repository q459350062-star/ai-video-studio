export const FACE_SPACE = 'dearPonie8/FaceSwapAll';
export const FACE_SPACE_URL = 'https://dearponie8-faceswapall.hf.space';
export const WAN_SPACE = 'alexnasa/Wan2.2-Animate-ZEROGPU';
export const WAN_SPACE_URL = 'https://alexnasa-wan2-2-animate-zerogpu.hf.space';

export function endpointList(api) {
  return [
    ...Object.entries(api?.named_endpoints || {}),
    ...Object.entries(api?.unnamed_endpoints || {})
  ];
}

export function parameterDescription(p) {
  const component = typeof p?.component === 'string' ? p.component : p?.component?.type;
  const type = typeof p?.type === 'string' ? p.type : p?.type?.type;
  return [component, p?.label, type, p?.python_type, p?.name].filter(Boolean).join(' ').toLowerCase();
}

export function findVideoEndpoint(api) {
  return endpointList(api).find(([, spec]) => {
    const params = spec?.parameters || [];
    const returns = spec?.returns || [];
    return params.some(p => /image/.test(parameterDescription(p))) &&
      params.some(p => /video/.test(parameterDescription(p))) &&
      returns.some(p => /video|file/.test(parameterDescription(p)));
  });
}

export function resolveSpaceUrl(value, baseUrl) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const valueTrimmed = value.trim();
  if (/^https?:\/\//i.test(valueTrimmed)) return valueTrimmed;
  if (valueTrimmed.startsWith('//')) return 'https:' + valueTrimmed;
  if (valueTrimmed.startsWith('/')) return baseUrl + valueTrimmed;
  return baseUrl + '/' + valueTrimmed.replace(/^\.\//, '');
}

export function findVideoUrl(value, baseUrl) {
  if (!value) return null;
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value) && /\.(mp4|mov|webm)(\?|$)/i.test(value)) return value;
    if (/^\/(gradio_api\/file=|file=)/i.test(value)) return resolveSpaceUrl(value, baseUrl);
    if (/^\/(tmp|home|app|data)\//i.test(value) && /\.(mp4|mov|webm)$/i.test(value)) {
      return baseUrl + '/gradio_api/file=' + value;
    }
    if (/\.(mp4|mov|webm)(\?|$)/i.test(value)) return resolveSpaceUrl(value, baseUrl);
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findVideoUrl(item, baseUrl);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === 'object') {
    if (typeof value.url === 'string' && value.url) return resolveSpaceUrl(value.url, baseUrl);
    if (typeof value.path === 'string' && value.path) {
      const path = value.path;
      if (/^https?:\/\//i.test(path) || /^\/(gradio_api\/file=|file=)/i.test(path)) return resolveSpaceUrl(path, baseUrl);
      if (/\.(mp4|mov|webm)$/i.test(path)) return baseUrl + '/gradio_api/file=' + path.replace(/^\//, '/');
    }
    for (const child of Object.values(value)) {
      const found = findVideoUrl(child, baseUrl);
      if (found) return found;
    }
  }
  return null;
}

export function buildFaceSwapPayload(spec, { video, photo, targetFace = 1, handleFile }) {
  return (spec?.parameters || []).map(p => {
    const d = parameterDescription(p);
    if (/checkbox/.test(d)) {
      const label = (p?.label || '').toLowerCase();
      if (label.includes('add audio from original video') || label.includes('delete video_frames')) return true;
      return p.parameter_default ?? false;
    }
    if (/video/.test(d)) return handleFile(video.file);
    if (/image/.test(d)) return handleFile(photo.file);
    if (/number|slider|integer/.test(d)) {
      return /destination|target/.test((p?.label || '').toLowerCase()) ? Number(targetFace) || 1 : (p.parameter_default ?? 1);
    }
    if (p?.parameter_default !== undefined) return p.parameter_default;
    throw new Error('引擎接口包含暂不支持的输入项：' + (p?.label || p?.component || '未知参数'));
  });
}

function radioChoices(p) {
  const candidates = [p?.choices, p?.options, p?.type?.enum, p?.type?.choices, p?.component?.choices];
  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.length) return candidate.map(x => typeof x === 'object' ? (x.value ?? x.label ?? String(x)) : x);
  }
  return [];
}

export function buildWanPayload(spec, { video, photo, handleFile }) {
  let radioIndex = 0;
  return (spec?.parameters || []).map(p => {
    const d = parameterDescription(p);
    if (/video/.test(d)) return handleFile(video.file);
    if (/image/.test(d)) return handleFile(photo.file);
    if (/state/.test(d)) {
      return p.parameter_default ?? { selections: {}, active_frame: 0, cur_label_val: 1 };
    }
    if (/slider|number|integer/.test(d)) {
      if (/duration|seconds|length/.test((p?.label || '').toLowerCase())) return 2;
      return p.parameter_default ?? 2;
    }
    if (/radio/.test(d)) {
      const preferred = radioIndex++ === 0 ? 'Character Swap' : 'Low Res';
      const choices = radioChoices(p);
      const selected = choices.find(choice => String(choice).toLowerCase() === preferred.toLowerCase());
      if (selected !== undefined) return selected;
      if (p.parameter_default !== undefined) return p.parameter_default;
      return preferred;
    }
    if (p?.parameter_default !== undefined) return p.parameter_default;
    throw new Error('Wan2.2 接口包含暂不支持的输入项：' + (p?.label || p?.component || '未知参数'));
  });
}
