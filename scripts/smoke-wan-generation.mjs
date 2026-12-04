// One-time public-sample live generation smoke test; gated by [wan-live-smoke]. Re-run after harness fix.
import { Client, handle_file } from '@gradio/client';
import {
  WAN_SPACE, WAN_SPACE_URL, findVideoEndpoint, findVideoUrl, buildWanPayload
} from '../src/gradio-adapter.js';

const sampleVideo = 'https://huggingface.co/spaces/alexnasa/Wan2.2-Animate-ZEROGPU/resolve/main/examples/martialart.mp4';
const sampleImage = 'https://huggingface.co/spaces/alexnasa/Wan2.2-Animate-ZEROGPU/resolve/main/examples/amber.png';

console.log('Connecting to Wan2.2 Animate for one public sample generation…');
const client = await Client.connect(WAN_SPACE, { events: ['status', 'data'] });
const api = await client.view_api();
const entry = findVideoEndpoint(api);
if (!entry) throw new Error('Wan2.2 video generation endpoint is not available.');
const [endpoint, spec] = entry;
const payload = buildWanPayload(spec, {
  video: { file: sampleVideo },
  photo: { file: sampleImage },
  handleFile: handle_file
});
console.log('Submitting ' + endpoint + ' with the official sample video and reference image.');
const job = client.submit(endpoint, payload);
let outputData = null;
let sawStatus = false;
const timeout = setTimeout(() => {
  if (!outputData) {
    console.error('Wan2.2 smoke test timed out after 8 minutes; cancelling queued request.');
    job.cancel();
  }
}, 8 * 60 * 1000);

try {
  for await (const message of job) {
    if (message.type === 'status') {
      sawStatus = true;
      const position = message.position ?? message.rank;
      console.log('[Wan2.2]', message.stage || message.status || '', message.message || '', position !== undefined ? 'position=' + position : '');
      if (message.success === false || message.stage === 'error' || message.status === 'error') {
        throw new Error(message.message || 'Wan2.2 returned an error status.');
      }
    }
    if (message.type === 'data') outputData = message.data;
  }
} finally {
  clearTimeout(timeout);
}
if (!sawStatus) console.warn('WARN: no status events were emitted; checking returned data anyway.');
const outputUrl = findVideoUrl(outputData, WAN_SPACE_URL);
if (!outputUrl) throw new Error('Wan2.2 did not return a playable video file.');
const response = await fetch(outputUrl, { redirect: 'follow' });
if (!response.ok) throw new Error('Generated video URL returned HTTP ' + response.status);
const contentType = response.headers.get('content-type') || '';
const bytes = new Uint8Array(await response.arrayBuffer());
if (bytes.byteLength < 50000) throw new Error('Generated video is unexpectedly small: ' + bytes.byteLength + ' bytes.');
const signature = String.fromCharCode(...bytes.slice(4, 8));
if (signature !== 'ftyp') throw new Error('Generated output is not a valid MP4 container (missing ftyp signature).');
if (contentType && !/video|octet-stream/i.test(contentType)) {
  throw new Error('Generated file has an unexpected content type: ' + contentType);
}
console.log('PASS: Wan2.2 generated and returned a valid MP4. bytes=' + bytes.byteLength + ', content-type=' + contentType);
