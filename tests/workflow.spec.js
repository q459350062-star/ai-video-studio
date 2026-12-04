import { test, expect } from '@playwright/test';

test('mobile free local workflow does not request paid API credentials', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /从原视频到人物替换/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /点击上传视频/ })).toBeVisible();
  await expect(page.getByText('识别人脸并选择')).toBeVisible();
  await expect(page.getByText(/免费本地模式/)).toBeVisible();
  await expect(page.getByText('添加替换人物照片')).toBeVisible();
  await expect(page.locator('.stephead').filter({hasText:'导出免费制作素材'})).toBeVisible();
  await expect(page.getByRole('button', { name: /导出免费制作素材包/ })).toBeDisabled();
  await expect(page.locator('#replacement-photo-input')).toHaveAttribute('accept', /image/);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Kling Motion Control/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Seedance/ })).toHaveCount(0);
  const dimensions = await page.evaluate(() => ({viewport:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test('four-step workflow clearly distinguishes preparation package from generated video', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.stephead').filter({hasText:'上传原视频'})).toBeVisible();
  await expect(page.getByText('识别人脸并选择')).toBeVisible();
  await expect(page.getByText('添加替换人物照片')).toBeVisible();
  await expect(page.locator('.stephead').filter({hasText:'导出免费制作素材'})).toBeVisible();
  await expect(page.locator('.stephead').filter({hasText:'在线 AI 人物替换'})).toBeVisible();
  await expect(page.getByRole('link', { name: /Wan2.2 Animate 主试用入口/ })).toHaveAttribute('href', /alexnasa/);
  await expect(page.getByRole('link', { name: /备用入口：IA7Cast/ })).toHaveAttribute('href', /IA7Cast/);
  await expect(page.getByRole('link', { name: /官方 ModelScope 演示入口/ })).toHaveAttribute('href', /modelscope.cn/);
  await expect(page.locator('iframe[title="Wan2.2 Animate Character Swap"]')).toHaveAttribute('src', /alexnasa-wan2-2-animate-zerogpu/);
  await expect(page.getByText(/素材会发送给 Hugging Face Space/)).toBeVisible();
  await expect(page.getByText(/不能在本网站内完成 AI 换脸视频生成/)).toBeVisible();
  await expect(page.getByText(/素材包不是成片/)).toBeVisible();
  const dimensions = await page.evaluate(() => ({viewport:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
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
