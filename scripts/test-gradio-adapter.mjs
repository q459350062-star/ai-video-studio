import assert from 'node:assert/strict';
import {
  findVideoEndpoint, findVideoUrl, buildFaceSwapPayload, buildWanPayload,
  FACE_SPACE_URL, WAN_SPACE_URL
} from '../src/gradio-adapter.js';

const endpoint = { parameters: [{ component: 'Video' }, { component: 'Image' }], returns: [{ component: 'Video' }] };
assert.ok(findVideoEndpoint({ named_endpoints: { '/run': endpoint } }));

assert.equal(
  findVideoUrl('/gradio_api/file=/tmp/gradio/result.mp4', FACE_SPACE_URL),
  FACE_SPACE_URL + '/gradio_api/file=/tmp/gradio/result.mp4'
);
assert.equal(
  findVideoUrl({ path: '/tmp/gradio/result.mp4' }, WAN_SPACE_URL),
  WAN_SPACE_URL + '/gradio_api/file=/tmp/gradio/result.mp4'
);
assert.equal(
  findVideoUrl({ video: { url: '/gradio_api/file=/tmp/gradio/out.mp4' } }, WAN_SPACE_URL),
  WAN_SPACE_URL + '/gradio_api/file=/tmp/gradio/out.mp4'
);

const video = { file: { name: 'input.mp4' } };
const photo = { file: { name: 'person.jpg' } };
const handleFile = file => ({ uploaded: file.name });
const faceArgs = buildFaceSwapPayload({
  parameters: [
    { component: 'Image', label: 'Source Image' },
    { component: 'Number', label: 'Source Face Index', parameter_default: 1 },
    { component: 'Video', label: 'Target Video' },
    { component: 'Number', label: 'Destination Face Index' },
    { component: 'Checkbox', label: 'Delete video_frames directory after processing' },
    { component: 'Checkbox', label: 'Add audio from original video' }
  ]
}, { video, photo, targetFace: 2, handleFile });
assert.deepEqual(faceArgs, [
  { uploaded: 'person.jpg' }, 1, { uploaded: 'input.mp4' }, 2, true, true
]);

const wanArgs = buildWanPayload({
  parameters: [
    { component: 'Video', label: 'Input Video' },
    { component: 'Slider', label: 'Max Duration', parameter_default: 2 },
    { component: 'Image', label: 'Ref Image' },
    { component: 'Radio', label: 'Character mode', choices: ['Character Swap', 'Pose Retarget'], parameter_default: 'Character Swap' },
    { component: 'Radio', label: 'Resolution', choices: ['Low Res', 'Medium Res'], parameter_default: 'Low Res' },
    { component: 'State', label: 'prompt_state' }
  ]
}, { video, photo, handleFile });
assert.deepEqual(wanArgs.slice(0, 5), [
  { uploaded: 'input.mp4' }, 2, { uploaded: 'person.jpg' }, 'Character Swap', 'Low Res'
]);
assert.deepEqual(wanArgs[5], { selections: {}, active_frame: 0, cur_label_val: 1 });

const liveWanArgs = buildWanPayload({
  parameters: [
    { component: 'video', label: 'Input Video' },
    { component: 'slider', label: 'Max Duration', type: 'number' },
    { component: 'image', label: 'Ref Image' },
    { component: 'radioanimated', label: 'parameter_18', type: 'string' },
    { component: 'radioanimated', label: 'parameter_7', type: 'string' },
    { component: 'state' }
  ]
}, { video, photo, handleFile });
assert.deepEqual(liveWanArgs.slice(0, 5), [
  { uploaded: 'input.mp4' }, 2, { uploaded: 'person.jpg' }, 'Character Swap', 'Low Res'
]);
assert.deepEqual(liveWanArgs[5], { selections: {}, active_frame: 0, cur_label_val: 1 });
console.log('PASS: Gradio adapter endpoint, payload and video URL tests.');
