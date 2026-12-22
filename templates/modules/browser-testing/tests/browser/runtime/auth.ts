import fs from 'node:fs';
import type { BrowserContext } from '@playwright/test';

export interface AuthBootstrapOptions {
  role: string;
  baseURL: string;
}

/**
 * 统一测试身份与会话注入边界（用例严禁各自手写登录表单连点或硬编码 Token）。
 *
 * 支持三种开箱即用的接入方式（按项目实际鉴权机制在根 .env 配置或在此扩展）：
 * 1. role === 'anonymous'：保持纯净未登录态，用于测试登录拦截守卫；
 * 2. BROWSER_AUTH_STORAGE_STATE=<json路径>：直接灌入预保存的 Cookie / LocalStorage；
 * 3. BROWSER_TEST_LOGIN_PATH=/api/auth/test-login：自动在测试开始前请求服务端测试登录端点换取会话 Cookie。
 */
export async function bootstrapRoleSession(
  context: BrowserContext,
  { role, baseURL }: AuthBootstrapOptions,
): Promise<void> {
  if (!role || role === 'anonymous') {
    return;
  }

  await context.setExtraHTTPHeaders({
    'x-browser-test-role': role,
  });

  const storageFile = process.env.BROWSER_AUTH_STORAGE_STATE;
  if (storageFile && fs.existsSync(storageFile)) {
    const state = JSON.parse(fs.readFileSync(storageFile, 'utf8'));
    if (Array.isArray(state.cookies) && state.cookies.length > 0) {
      await context.addCookies(state.cookies);
    }
    return;
  }

  const loginPath = process.env.BROWSER_TEST_LOGIN_PATH;
  if (loginPath) {
    const loginUrl = new URL(loginPath, baseURL).toString();
    const response = await context.request.post(loginUrl, {
      data: { role, user: role },
    });
    if (!response.ok()) {
      throw new Error(
        `[AUTH_BOOTSTRAP_FAILED] 角色 "${role}" 测试登录失败 (${response.status()} ${loginUrl})；请确认服务端已开启测试登录模式。`,
      );
    }
  }
}
