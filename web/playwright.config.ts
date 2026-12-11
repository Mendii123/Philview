import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE_URL = 'http://localhost:3000';

// Every spec starts with the cookie choice already made, so the consent banner can never sit on
// top of a button a spec clicks. It is "rejected" on purpose: CI runs against production Firebase
// and must never start Google Analytics there. legal-pages.spec.ts opts out to test the banner.
// The version is read from the policy itself, so bumping the Cookie Policy cannot silently bring
// the banner back into every spec.
const legal = JSON.parse(readFileSync(join(process.cwd(), 'src/lib/legal/legalDocuments.json'), 'utf8')) as {
  documents: Array<{ id: string; version: string }>;
};
const COOKIE_POLICY_VERSION = legal.documents.find((doc) => doc.id === 'cookies')?.version ?? '';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    storageState: {
      cookies: [],
      origins: [
        {
          origin: BASE_URL,
          localStorage: [
            {
              name: 'philview-cookie-consent',
              value: JSON.stringify({
                choice: 'rejected',
                policyVersion: COOKIE_POLICY_VERSION,
                decidedAt: '2026-09-11T00:00:00.000Z',
              }),
            },
          ],
        },
      ],
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
