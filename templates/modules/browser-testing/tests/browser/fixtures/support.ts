import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext, Page, TestInfo } from '@playwright/test';

export interface BrowserCaseMeta {
  id: string;
  page: string;
  feature?: string;
  suite: 'live' | 'mocked';
  write?: boolean;
  roles?: string[];
  devices?: Array<'desktop' | 'mobile'>;
  description?: string;
}

export function defineBrowserCase(meta: BrowserCaseMeta): BrowserCaseMeta {
  return {
    feature: 'default',
    write: false,
    roles: ['any'],
    devices: ['desktop', 'mobile'],
    ...meta,
  };
}

export interface ScreenshotCheckpointOptions {
  fullPage?: boolean;
}

export interface EvidenceController {
  screenshot: (checkpointName: string, options?: ScreenshotCheckpointOptions) => Promise<string | null>;
}

export interface DiagnosticsController {
  allowConsoleError: (pattern: RegExp | string) => void;
  expectHttp: (status: number, urlIncludes?: string) => void;
  assertClean: () => void;
}

function sanitizeFileSegment(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'checkpoint';
}

export function createEvidenceAndDiagnostics(
  context: BrowserContext,
  page: Page,
  testInfo: TestInfo,
): {
  evidence: EvidenceController;
  diagnostics: DiagnosticsController;
  finalizeForensics: () => Promise<void>;
} {
  const runDir = process.env.BROWSER_RUN_DIR || path.resolve(process.cwd(), '.tmp', 'browser', 'adhoc');
  const evidenceDir = path.join(runDir, 'evidence');
  fs.mkdirSync(evidenceDir, { recursive: true });

  const screenshotMode = process.env.BROWSER_SCREENSHOTS || 'off';
  const selectedCheckpoints = new Set(
    (process.env.BROWSER_CHECKPOINTS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  let seq = 0;
  const recordedScreenshots: Array<{ checkpoint: string; file: string; timestamp: string }> = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const unexpectedHttp5xx: Array<{ status: number; url: string }> = [];
  const allowedConsolePatterns: Array<RegExp | string> = [];
  const expectedHttpRules: Array<{ status: number; urlIncludes?: string }> = [];

  const attachPageListeners = (targetPage: Page) => {
    targetPage.on('pageerror', (err) => {
      pageErrors.push(err?.stack || err?.message || String(err));
    });
    targetPage.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      const allowed = allowedConsolePatterns.some((p) =>
        typeof p === 'string' ? text.includes(p) : p.test(text),
      );
      if (!allowed) consoleErrors.push(text);
    });
    targetPage.on('response', (res) => {
      const status = res.status();
      if (status < 500) return;
      const url = res.url();
      const expected = expectedHttpRules.some(
        (r) => r.status === status && (!r.urlIncludes || url.includes(r.urlIncludes)),
      );
      if (!expected) unexpectedHttp5xx.push({ status, url });
    });
  };

  attachPageListeners(page);
  context.on('page', attachPageListeners);

  const basePrefix = `${sanitizeFileSegment(testInfo.title)}-${sanitizeFileSegment(testInfo.project.name)}`;

  const evidence: EvidenceController = {
    async screenshot(checkpointName: string, options: ScreenshotCheckpointOptions = {}) {
      if (screenshotMode === 'off') return null;
      if (selectedCheckpoints.size > 0 && !selectedCheckpoints.has(checkpointName)) return null;

      seq += 1;
      const seqLabel = String(seq).padStart(2, '0');
      const fileName = `${basePrefix}-${seqLabel}-${sanitizeFileSegment(checkpointName)}.png`;
      const absFile = path.join(evidenceDir, fileName);

      await page.screenshot({
        path: absFile,
        fullPage: options.fullPage ?? false,
      });

      recordedScreenshots.push({
        checkpoint: checkpointName,
        file: fileName,
        timestamp: new Date().toISOString(),
      });

      await testInfo.attach(`checkpoint:${checkpointName}`, {
        path: absFile,
        contentType: 'image/png',
      });

      return absFile;
    },
  };

  const diagnostics: DiagnosticsController = {
    allowConsoleError(pattern: RegExp | string) {
      allowedConsolePatterns.push(pattern);
    },
    expectHttp(status: number, urlIncludes?: string) {
      expectedHttpRules.push({ status, urlIncludes });
    },
    assertClean() {
      const problems: string[] = [];
      if (pageErrors.length > 0) {
        problems.push(`未捕获页面异常 (pageerror): ${pageErrors.join(' | ')}`);
      }
      if (consoleErrors.length > 0) {
        problems.push(`未预期控制台错误 (console.error): ${consoleErrors.join(' | ')}`);
      }
      if (unexpectedHttp5xx.length > 0) {
        problems.push(
          `未预期服务端 5xx 响应: ${unexpectedHttp5xx.map((x) => `${x.status} ${x.url}`).join(', ')}`,
        );
      }
      if (problems.length > 0) {
        throw new Error(`[BROWSER_DIAGNOSTICS_FAILED]\n- ${problems.join('\n- ')}`);
      }
    },
  };

  async function finalizeForensics(): Promise<void> {
    // 追加写入本次运行的 evidence-summary.json
    const summaryPath = path.join(evidenceDir, 'evidence-summary.json');
    let existing: unknown[] = [];
    if (fs.existsSync(summaryPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
      } catch {
        existing = [];
      }
    }
    existing.push({
      title: testInfo.title,
      project: testInfo.project.name,
      status: testInfo.status,
      screenshots: recordedScreenshots,
    });
    fs.writeFileSync(summaryPath, JSON.stringify(existing, null, 2), 'utf8');

    const hasDiagnosticFailure =
      pageErrors.length > 0 || consoleErrors.length > 0 || unexpectedHttp5xx.length > 0;
    const testFailed = testInfo.status !== testInfo.expectedStatus || hasDiagnosticFailure;

    if (testFailed) {
      const openPages = context.pages().filter((p) => !p.isClosed());
      for (let idx = 0; idx < openPages.length; idx += 1) {
        const failPng = path.join(evidenceDir, `${basePrefix}-FAILURE-p${idx + 1}.png`);
        try {
          await openPages[idx].screenshot({ path: failPng, fullPage: true, timeout: 5000 });
          await testInfo.attach(`failure-screenshot-p${idx + 1}`, {
            path: failPng,
            contentType: 'image/png',
          });
        } catch {
          // 页面已崩溃、超时或关闭时仅保留 JSON 诊断，不覆盖主错误
        }
      }

      const diagFile = path.join(evidenceDir, `${basePrefix}-diagnostics.json`);
      fs.writeFileSync(
        diagFile,
        JSON.stringify(
          {
            title: testInfo.title,
            project: testInfo.project.name,
            status: testInfo.status,
            pageErrors,
            consoleErrors,
            unexpectedHttp5xx,
          },
          null,
          2,
        ),
        'utf8',
      );
    }
  }

  return { evidence, diagnostics, finalizeForensics };
}
