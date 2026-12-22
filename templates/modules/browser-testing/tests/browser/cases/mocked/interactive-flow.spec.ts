import { defineBrowserCase, expect, test } from '../../fixtures/mocked';

export const caseMeta = defineBrowserCase({
  id: 'interactive-flow-mocked',
  page: 'workbench',
  feature: 'quick-submit',
  suite: 'mocked',
  write: false,
  devices: ['desktop', 'mobile'],
  description: '验证真实浏览器表单填写、连点提交、Mock 接口回包与检查点截图闭环',
});

test('interactive-flow-mocked', async ({ page, mockApi, evidence, diagnostics: _diagnostics }) => {
  await mockApi.htmlPage(
    '/',
    `<!doctype html>
    <html lang="zh-CN">
      <head><meta charset="utf-8" /><title>Workbench Mocked Flow</title></head>
      <body>
        <h1>工作台快速登记</h1>
        <label for="item-input">条目名称</label>
        <input id="item-input" placeholder="输入条目" />
        <button id="submit-btn" type="button">提交保存</button>
        <p id="result-banner" role="status">等待提交</p>
        <script>
          document.getElementById('submit-btn').addEventListener('click', async () => {
            const name = document.getElementById('item-input').value.trim();
            const res = await fetch('/api/items', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ name }),
            });
            const data = await res.json();
            document.getElementById('result-banner').textContent = '已创建：' + data.id + ' (' + data.name + ')';
          });
        </script>
      </body>
    </html>`,
  );

  await mockApi.handler('POST', '/api/items', ({ postDataJSON }) => {
    const payload = postDataJSON() as { name?: string };
    return {
      status: 201,
      body: { id: 'ITEM-001', name: payload?.name || 'unnamed' },
    };
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台快速登记' })).toBeVisible();

  await page.getByLabel('条目名称').fill('首批验收样本');
  await evidence.screenshot('before-submit');

  await page.getByRole('button', { name: '提交保存' }).click();
  await expect(page.getByRole('status')).toHaveText('已创建：ITEM-001 (首批验收样本)');
  await evidence.screenshot('after-submit');
});
