import { Client } from '@gradio/client';
import { findVideoEndpoint, parameterDescription, buildFaceSwapPayload, buildWanPayload } from '../src/gradio-adapter.js';

async function inspectSpace(space, label, required, builder) {
  try {
    const client = await Client.connect(space, {
      status_callback: status => console.log('[' + label + ']', status?.status || '', status?.message || '')
    });
    const api = await client.view_api();
    const entry = findVideoEndpoint(api);
    if (!entry) throw new Error('No public image + video -> video endpoint found.');
    const [name, spec] = entry;
    console.log('PASS: ' + label + ' video endpoint ' + name);
    console.log('Inputs: ' + (spec.parameters || []).map(parameterDescription).join(' | '));
    console.log('Outputs: ' + (spec.returns || []).map(parameterDescription).join(' | '));
    const samplePayload = builder(spec, {
      video: { file: { name: 'ci-sample.mp4' } },
      photo: { file: { name: 'ci-sample.png' } },
      targetFace: 1,
      handleFile: file => ({ ci_file: file.name })
    });
    if (samplePayload.length !== (spec.parameters || []).length) {
      throw new Error('Adapter payload length does not match the live endpoint schema.');
    }
    console.log('PASS: ' + label + ' adapter maps all ' + samplePayload.length + ' live inputs.');
    return true;
  } catch (error) {
    if (required) throw error;
    console.warn('WARN: ' + label + ' API schema could not be confirmed during this run: ' + (error?.message || error));
    return false;
  }
}

await inspectSpace('dearPonie8/FaceSwapAll', 'FaceSwapAll', true, buildFaceSwapPayload);
await inspectSpace('alexnasa/Wan2.2-Animate-ZEROGPU', 'Wan2.2 Animate', false, buildWanPayload);
