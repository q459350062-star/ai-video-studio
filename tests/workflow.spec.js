import { test, expect } from '@playwright/test';

test('mobile workflow renders and generation stays disabled until required inputs exist', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /换一个主角/ })).toBeVisible();
  await expect(page.locator('.stephead b').nth(0)).toContainText('上传原视频');
  await expect(page.locator('.stephead b').nth(1)).toContainText('自动识别人脸并选择目标');
  await expect(page.locator('.stephead b').nth(2)).toContainText('上传替换照片');
  await expect(page.getByRole('button', { name: /Wan2.2 全身人物替换/ })).toHaveClass(/active/);
  await expect(page.getByRole('button', { name: /开始生成视频/ })).toBeDisabled();
  await page.getByRole('button', { name: /FaceSwapAll 人脸替换/ }).click();
  await expect(page.locator('.engine-picker-note')).toContainText('需要先完成人脸识别');
  await page.getByRole('button', { name: /Wan2.2 全身人物替换/ }).click();
  await expect(page.getByRole('heading', { name: '免费 AI 引擎中心' })).toBeVisible();
  await expect(page.getByText('Wan2.2 Animate', { exact: true })).toBeVisible();
  await expect(page.getByText('待接入验证', { exact: true })).toBeVisible();
  await expect(page.getByText('FaceSwapAll', { exact: true })).toBeVisible();
  await expect(page.locator('.engine-card a')).toHaveCount(5);
  await expect(page.locator('.engine-library')).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});
