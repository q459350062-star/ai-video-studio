import { Client } from '@gradio/client';

const space = 'dearPonie8/FaceSwapAll';
const client = await Client.connect(space, {
  status_callback: (status) => console.log('[Hugging Face Space]', status?.status || '', status?.message || '')
});
const api = await client.view_api();
const endpoints = [
  ...Object.entries(api?.named_endpoints || {}),
  ...Object.entries(api?.unnamed_endpoints || {})
];
const summary = endpoints.map(([name, spec]) => ({
  name,
  inputs: (spec?.parameters || []).map(p => ({
    label: p?.label,
    component: p?.component,
    type: p?.type
  })),
  outputs: (spec?.returns || []).map(p => ({
    label: p?.label,
    component: p?.component,
    type: p?.type
  }))
}));
console.log(JSON.stringify(summary, null, 2));
const hasVideoSwap = summary.some(endpoint =>
  endpoint.inputs.some(p => /image/i.test([p.label,p.component,p.type].filter(Boolean).join(' '))) &&
  endpoint.inputs.some(p => /video/i.test([p.label,p.component,p.type].filter(Boolean).join(' '))) &&
  endpoint.outputs.some(p => /video|file/i.test([p.label,p.component,p.type].filter(Boolean).join(' ')))
);
if (!hasVideoSwap) {
  throw new Error('No public image + video -> video API endpoint was found in the Space.');
}
console.log('PASS: a public video face-swap API endpoint is available.');
