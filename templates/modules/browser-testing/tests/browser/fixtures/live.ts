import { test as base, expect } from '@playwright/test';
import { bootstrapRoleSession } from '../runtime/auth';
import {
  createEvidenceAndDiagnostics,
  defineBrowserCase,
  type DiagnosticsController,
  type EvidenceController,
} from './support';

export interface LiveFixtures {
  role: string;
  evidence: EvidenceController;
  diagnostics: DiagnosticsController;
  _autoForensics: ReturnType<typeof createEvidenceAndDiagnostics>;
}

export const test = base.extend<LiveFixtures>({
  role: async ({}, use) => {
    await use(process.env.BROWSER_ROLE || 'admin');
  },

  page: async ({ context, page, role, baseURL }, use) => {
    const resolvedBase = baseURL || process.env.BROWSER_BASE_URL || 'http://127.0.0.1:5173';
    await bootstrapRoleSession(context, { role, baseURL: resolvedBase });
    await use(page);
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
