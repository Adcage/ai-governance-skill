import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const runDir = process.env.BROWSER_RUN_DIR;
if (!runDir) {
  throw new Error(
    '[BROWSER_GUARD] 禁止直接调用裸 playwright 命令；请统一使用 "node tests/browser/cli.mjs ..."（或 npm run test:browser）执行。',
  );
}

const baseURL = process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173';
const headless = process.env.BROWSER_HEADLESS === '1';
const mode = process.env.BROWSER_MODE || 'attach';
const rawChannel = process.env.BROWSER_CHANNEL;
const videoPolicy = process.env.BROWSER_VIDEO || 'off';

/**
 * 本地优先复用系统已安装的 Edge / Chrome，免去首次下载数百 MB Chromium 二进制；
 * CI 环境或显式传入 --channel chromium 时使用 Playwright 标准浏览器。
 */
function resolveBrowserChannel(): string | undefined {
  if (rawChannel === 'chromium' || rawChannel === 'bundled') return undefined;
  if (rawChannel) return rawChannel;
  if (process.env.CI) return undefined;
  if (process.platform === 'win32') return 'msedge';
  return undefined;
}

const channel = resolveBrowserChannel();
const isolatedCmd = process.env.BROWSER_ISOLATED_CMD;

export default defineConfig({
  testDir: './cases',
  outputDir: path.join(runDir, 'artifacts'),
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [
    ['list'],
    ['json', { outputFile: path.join(runDir, 'report.json') }],
    ['html', { outputFolder: path.join(runDir, 'report'), open: 'never' }],
  ],
  use: {
    baseURL,
    headless,
    trace: 'retain-on-failure',
    screenshot: 'off', // 统一由 fixtures/support.ts 管理检查点与失败全页取证
    video:
      videoPolicy === 'all'
        ? 'on'
        : videoPolicy === 'failures'
          ? 'retain-on-failure'
          : 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...(channel ? { channel } : {}),
      },
    },
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        ...(channel ? { channel } : {}),
      },
    },
  ],
  ...(mode === 'isolated' && isolatedCmd
    ? {
        webServer: {
          command: isolatedCmd,
          url: baseURL,
          reuseExistingServer: false,
          timeout: 60_000,
        },
      }
    : {}),
});
