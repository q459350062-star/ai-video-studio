import { Client } from '@gradio/client';
import { findVideoEndpoint, parameterDescription } from '../src/gradio-adapter.js';

async function inspectSpace(space, label, required) {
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
    return true;
  } catch (error) {
    if (required) throw error;
    console.warn('WARN: ' + label + ' API schema could not be confirmed during this run: ' + (error?.message || error));
    return false;
  }
}

await inspectSpace('dearPonie8/FaceSwapAll', 'FaceSwapAll', true);
await inspectSpace('alexnasa/Wan2.2-Animate-ZEROGPU', 'Wan2.2 Animate', false);
