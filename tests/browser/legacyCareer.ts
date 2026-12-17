import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createCareer } from '../../src/domain/game';
import type { Career, Dataset } from '../../src/domain/types';

// Keep compatibility fixtures on the historical local dataset, independently of
// the modern dataset/default used by the production club picker.
const historicalData: Dataset = JSON.parse(readFileSync(new URL('../../src/data/brazil-mvp.json', import.meta.url), 'utf8'));

export function createLegacyCareer(clubName?: string): Career {
  const club = clubName ? historicalData.clubs.find(candidate => candidate.name === clubName) : historicalData.clubs[0];
  if (!club) throw new Error(`Clube histórico não encontrado: ${clubName}`);
  return createCareer(historicalData, club.id, 12345);
}

export async function loadLegacyCareer(page: Page, options: { clubName?: string; replaceCurrent?: boolean } = {}): Promise<Career> {
  const career = createLegacyCareer(options.clubName);
  // Only install this handler when a career already exists, so it cannot accept
  // a later migration/activation dialog accidentally.
  if (options.replaceCurrent) page.once('dialog', async dialog => {
    expect(dialog.type()).toBe('confirm');
    expect(dialog.message()).toContain('Substituir a carreira');
    await dialog.accept();
  });
  await page.locator('input[type=file]').setInputFiles({
    name: 'carreira-classica-sintetica.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(career)),
  });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  await expect(page.getByRole('button', { name: 'Ativar motor detalhado', exact: true })).toBeVisible();
  return career;
}

// Lineup and training controls deliberately live in a collapsed disclosure.
export async function openLineup(page: Page): Promise<void> {
  const controls = page.locator('details.squad-lineup-controls');
  if (await controls.getAttribute('open') === null) await controls.locator('summary').click();
  await expect(controls).toHaveAttribute('open', '');
}

export async function expectMatchdayShell(page: Page): Promise<void> {
  await expect(page.locator('.matchday-shell')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Telas da carreira' })).toHaveCount(0);
  await expect(page.locator('.topbar')).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  for (const name of ['Salvar', 'Carregar', 'Nova carreira']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
}

export async function returnFromSummary(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Resumo Final da Rodada', exact: true })).toBeVisible();
  await expectMatchdayShell(page);
  await expect(page.getByRole('button', { name: 'Ver Classificação', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar ao Menu Principal', exact: true }).click();
  await expect(page.locator('.matchday-shell')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeEnabled();
}
