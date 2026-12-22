import { defineBrowserCase, expect, test } from '../../fixtures/live';

export const caseMeta = defineBrowserCase({
  id: 'app-shell-smoke',
  page: 'app',
  feature: 'page-shell',
  suite: 'live',
  write: false,
  devices: ['desktop', 'mobile'],
  description: '验证目标前端服务首页可正常加载渲染且无控制台报错与 5xx 异常',
});

test('app-shell-smoke', async ({ page, evidence, diagnostics: _diagnostics }) => {
  const response = await page.goto('/');
  expect(response).not.toBeNull();
  expect(response!.status()).toBeLessThan(400);

  await expect(page.locator('body')).toBeVisible();
  await evidence.screenshot('app-shell-loaded');
});
