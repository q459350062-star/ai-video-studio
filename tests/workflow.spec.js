import { test, expect } from '@playwright/test';

test('mobile face scanner only shows video upload and face selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /识别视频中的所有人脸/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /点击上传视频/ })).toBeVisible();
  await expect(page.getByText('识别人脸并选择')).toBeVisible();
  await expect(page.getByText(/不上传云端/)).toBeVisible();
  await expect(page.getByText(/开始生成视频|Wan2.2|FaceSwapAll|上传替换照片/)).toHaveCount(0);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test('local MediaPipe WASM and model assets are served and valid in WebKit', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const basePath = location.pathname.startsWith('/ai-video-studio/') ? '/ai-video-studio/' : '/';
    const base = new URL(basePath, location.origin);
    const names = [
      'mediapipe/wasm/vision_wasm_internal.js',
      'mediapipe/wasm/vision_wasm_internal.wasm',
      'mediapipe/wasm/vision_wasm_nosimd_internal.js',
      'mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
      'models/blaze_face_short_range.tflite'
    ];
    const rows = [];
    for (const name of names) {
      const response = await fetch(new URL(name, base));
      if (!response.ok) throw new Error(name + ' HTTP ' + response.status);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 100000) throw new Error(name + ' is unexpectedly small');
      if (name.endsWith('.wasm')) await WebAssembly.compile(bytes);
      rows.push({ name, bytes: bytes.byteLength, contentType: response.headers.get('content-type') });
    }
    return rows;
  });
  expect(result).toHaveLength(5);
  expect(result.filter(x => x.name.endsWith('.wasm'))).toHaveLength(2);
  const detections = await page.evaluate(() => window.__faceDetectorSelfTest());
  expect(detections).toBe(0);
});
