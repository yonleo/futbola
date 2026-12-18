import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { validateDataPackage } from '../../src/domain/dataset';
import type { Dataset, ModernDataset } from '../../src/domain/types';

// Compatibility scenarios intentionally retain the public historical 20-club
// dataset, regardless of which global catalog is installed in public/dados.
// This only adapts in memory: it never writes or replaces production packages.
const require = createRequire(import.meta.url);
const { toDataPackage } = require('../../scripts/import-data.cjs') as {
  toDataPackage(data: Dataset, options: { namespace: string; importedAt: string }): ModernDataset;
};
const historicalData: Dataset = JSON.parse(readFileSync(new URL('../../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
export const historicalModernData = validateDataPackage(toDataPackage(historicalData, {
  namespace: 'bra', importedAt: '2026-12-16T00:00:00.000Z',
}));

// Register before case-specific routes: Playwright gives later routes priority,
// and those routes can fallback() to this historical manifest for recovery.
export async function routeHistoricalPackages(page: Page): Promise<void> {
  await page.route('**/dados/manifest.json', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ version: 1, packages: [{
      id: 'bra', namespace: 'bra', path: 'test-historical-bra.json', name: 'Brasil histórico de teste',
    }] }),
  }));
  await page.route('**/dados/test-historical-bra.json', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify(historicalModernData),
  }));
}
