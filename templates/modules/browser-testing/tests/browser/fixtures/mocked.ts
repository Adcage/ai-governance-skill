import { test as base, expect, type Route } from '@playwright/test';
import {
  createEvidenceAndDiagnostics,
  defineBrowserCase,
  type DiagnosticsController,
  type EvidenceController,
} from './support';

export interface MockApiController {
  json: (method: string, pathSuffix: string, body: unknown, status?: number) => Promise<void>;
  htmlPage: (pathSuffix: string, html: string, status?: number) => Promise<void>;
  handler: (
    method: string,
    pathSuffix: string,
    fn: (ctx: { url: URL; postDataJSON: () => unknown }) => { status?: number; body: unknown; contentType?: string },
  ) => Promise<void>;
}

export interface MockedFixtures {
  mockApi: MockApiController;
  evidence: EvidenceController;
  diagnostics: DiagnosticsController;
  _autoForensics: ReturnType<typeof createEvidenceAndDiagnostics>;
}

function matchesPath(requestUrl: string, pathSuffix: string): boolean {
  const parsed = new URL(requestUrl);
  return parsed.pathname === pathSuffix;
}

export const test = base.extend<MockedFixtures>({
  mockApi: async ({ context }, use) => {
    const controller: MockApiController = {
      async json(method, pathSuffix, body, status = 200) {
        await context.route(
          (url) => url.pathname === pathSuffix,
          async (route: Route) => {
            if (route.request().method().toUpperCase() !== method.toUpperCase()) {
              await route.fallback();
              return;
            }
            await route.fulfill({
              status,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify(body),
            });
          },
        );
      },

      async htmlPage(pathSuffix, html, status = 200) {
        await context.route(
          (url) => matchesPath(url.toString(), pathSuffix),
          async (route: Route) => {
            await route.fulfill({
              status,
              contentType: 'text/html; charset=utf-8',
              body: html,
            });
          },
        );
      },

      async handler(method, pathSuffix, fn) {
        await context.route(
          (url) => url.pathname === pathSuffix,
          async (route: Route) => {
            const req = route.request();
            if (req.method().toUpperCase() !== method.toUpperCase()) {
              await route.fallback();
              return;
            }
            const result = fn({
              url: new URL(req.url()),
              postDataJSON: () => req.postDataJSON(),
            });
            await route.fulfill({
              status: result.status ?? 200,
              contentType: result.contentType ?? 'application/json; charset=utf-8',
              body: typeof result.body === 'string' ? result.body : JSON.stringify(result.body),
            });
          },
        );
      },
    };

    await use(controller);
  },

  _autoForensics: [
    async ({ context, page }, use, testInfo) => {
      const bundle = createEvidenceAndDiagnostics(context, page, testInfo);
      await use(bundle);
      await bundle.finalizeForensics();
      bundle.diagnostics.assertClean();
    },
    { auto: true },
  ],

  evidence: async ({ _autoForensics }, use) => {
    await use(_autoForensics.evidence);
  },

  diagnostics: async ({ _autoForensics }, use) => {
    await use(_autoForensics.diagnostics);
  },
});

export { expect, defineBrowserCase };
