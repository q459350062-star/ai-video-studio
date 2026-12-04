import { test, expect } from '@playwright/test';

test('mobile workflow renders and generation stays disabled until required inputs exist', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /换一个主角/ })).toBeVisible();
  await expect(page.getByText('上传原视频')).toBeVisible();
  await expect(page.getByText('自动识别人脸')).toBeVisible();
  await expect(page.getByText('上传替换照片')).toBeVisible();
  await expect(page.getByRole('button', { name: /开始生成视频/ })).toBeDisabled();
});
