import { test, expect, type Page } from '@playwright/test';
import { openLineup, expectMatchdayShell, returnFromSummary } from './legacyCareer';
import { readFileSync } from 'node:fs';
import { createModernCareer } from '../../src/domain/roundSimulator';
import { validateDataPackage } from '../../src/domain/dataset';
const historicalModernData = validateDataPackage(JSON.parse(readFileSync(new URL('../../public/dados/bra.json', import.meta.url), 'utf8')));

async function download(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function start(page: Page) {
  await page.goto('/');
  await expect(page.locator('input[name=club]')).toHaveCount(20);
  // Preserve the prior multi-club-1 browser contract through an explicit real import.
  const career = createModernCareer(historicalModernData, historicalModernData.clubs[0].id, 12345);
  await page.locator('input[type=file]').setInputFiles({ name: 'multi-club-v3.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(career)) });
  await openLineup(page);
  await expect(page.locator('#training-focus')).toBeVisible();
}

test('arquitetura: nova carreira detalhada, relógio 1x–8x, pausa, finanças e save auditável', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  const initial = await download(page);
  expect(initial.schemaVersion).toBe(3);
  expect(initial.architectureVersion).toBe('multi-club-1');
  expect(initial.simulationModel).toBe('attributes-1');
  expect(initial.competitions).toHaveLength(1);
  expect(initial.humanManagers).toHaveLength(1);
  expect(initial.management.economy.model).toBe('round-ledger-1');
  expect(initial.origin.clubs).toHaveLength(20);
  expect(initial.origin.clubs.every((club: any) => /^bra:[a-z0-9-]+$/.test(club.id))).toBe(true);
  expect(initial.origin.fixtures.every((fixture: any) => fixture.competitionId === initial.competitions[0].id)).toBe(true);
  await expect(page.getByRole('button', { name: 'Ativar motor detalhado', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ativar atributos individuais', exact: true })).toHaveCount(0);
  await page.locator('#training-focus').selectOption('passing');
  await expect(page.locator('#training-focus')).toHaveValue('passing');
  const frozenTime = new Date('2026-12-16T12:00:00Z');
  await page.clock.install({ time: frozenTime });
  await page.clock.pauseAt(new Date(frozenTime.getTime() + 1000));
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await expect(page.locator('.match-scoreboard')).toBeVisible();
  const minute = () => page.locator('.score-timer strong');
  await expect(minute()).toHaveText('00′');
  await page.clock.runFor(999); await expect(minute()).toHaveText('00′');
  await page.clock.runFor(1); await expect(minute()).toHaveText('01′');
  await page.getByLabel('Velocidade da simulação').selectOption('2');
  await page.clock.runFor(499); await expect(minute()).toHaveText('01′');
  await page.clock.runFor(1); await expect(minute()).toHaveText('02′');
  await page.getByLabel('Velocidade da simulação').selectOption('4');
  await page.clock.runFor(249); await expect(minute()).toHaveText('02′');
  await page.clock.runFor(1); await expect(minute()).toHaveText('03′');
  await page.getByLabel('Velocidade da simulação').selectOption('8');
  await page.clock.runFor(124); await expect(minute()).toHaveText('03′');
  await page.clock.runFor(1); await expect(minute()).toHaveText('04′');
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await page.clock.runFor(2000); await expect(minute()).toHaveText('04′');
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCount(0);
  await expectMatchdayShell(page);
  await expect(page.locator('#training-focus')).toHaveCount(0);
  await page.getByRole('button', { name: 'Avançar minuto', exact: true }).click();
  await expect(minute()).toHaveText('05′');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  await returnFromSummary(page);
  await expect(page.locator('.brand')).toContainText('Rodada 2 de 38');
  const completed = await download(page);
  expect(completed.round).toBe(2);
  expect(completed.management.economy.ledger.filter((entry: any) => entry.type === 'ticket')).toHaveLength(10);
  expect(completed.management.economy.ledger.filter((entry: any) => entry.type === 'wages')).toHaveLength(20);
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await expect(page.locator('.finance-ledger')).toBeHidden();
  await page.getByRole('button', { name: 'Finanças', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gestão e extrato financeiro', exact: true })).toBeVisible();
  await expect(page.locator('.finance-ledger')).toContainText('Folha salarial');
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('architecture-finance-mobile.png'), fullPage: true });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({ name: 'modern.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(completed)) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  expect(await download(page)).toEqual(completed);
  expect(errors).toEqual([]);
});

test('pacote externo inválido: erro amigável e recuperação sem crash', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let invalid = true;
  await page.route('**/dados/manifest.json', async route => {
    if (invalid) await route.fulfill({ contentType: 'application/json', body: '{"schemaVersion":999}' });
    else await route.continue();
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('input[name=club]')).toHaveCount(0);
  invalid = false;
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await expect(page.locator('input[name=club]')).toHaveCount(20);
  expect(errors).toEqual([]);
});
