import { test, expect } from '@playwright/test';

test('mobile face scanner only shows video upload and face selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /从原视频到人物替换/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /点击上传视频/ })).toBeVisible();
  await expect(page.getByText('识别人脸并选择')).toBeVisible();
  await expect(page.getByText(/当前素材仅在本机预览/)).toBeVisible();
  await expect(page.getByText('添加替换人物照片')).toBeVisible();
  await expect(page.getByText('生成替换视频')).toBeVisible();
  await expect(page.getByRole('button', { name: /提交真实生成任务/ })).toBeDisabled();
  await expect(page.locator('#replacement-photo-input')).toHaveAttribute('accept', /image/);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test('four-step workflow shows replacement photo and generation gates', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.stephead').filter({hasText:'上传原视频'})).toBeVisible();
  await expect(page.getByText('识别人脸并选择')).toBeVisible();
  await expect(page.getByText('添加替换人物照片')).toBeVisible();
  await expect(page.getByText('生成替换视频')).toBeVisible();
  await expect(page.getByText(/生成需要已部署的 API/)).toBeVisible();
  const kling = page.getByRole('button', { name: /Kling Motion Control/ });
  const seedance = page.getByRole('button', { name: /Seedance/ });
  await expect(kling).toHaveAttribute('aria-pressed', 'true');
  await seedance.click();
  await expect(seedance).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Seedance 2.0\\/2.5 不支持直接输入/)).toBeVisible();
  await kling.click();
  await expect(kling).toHaveAttribute('aria-pressed', 'true');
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
