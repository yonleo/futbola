import { test, expect, type Page } from '@playwright/test';
import { loadLegacyCareer, expectMatchdayShell, returnFromSummary } from './legacyCareer';
import fs from 'node:fs';
import { createCareer } from '../../src/domain/game';
import { migrateCareer } from '../../src/domain/roundSimulator';
import { marketPlayers, transferPreview, upgradeManagement } from '../../src/domain/management';
import type { Dataset } from '../../src/domain/types';
const data: Dataset = JSON.parse(fs.readFileSync(new URL('../../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
async function save(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString());
}
async function load(page: Page, career: object) {
  await page.locator('input[type=file]').setInputFiles({ name: 'gestao.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(career)) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
}
test('gestão: observação pré-jogo e gestão inacessível na pausa, contratação após apito e save v3 com histórico', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const original = upgradeManagement(migrateCareer(createCareer(data, data.clubs[0].id, 12345)));
  const target = marketPlayers(original).find(row => transferPreview(original, row.player.id).reason === null)!;
  await page.goto('/'); await load(page, original);
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.getByLabel('Pesquisar jogador', { exact: true }).fill(target.player.name);
  await page.locator('.market-player-name').filter({ hasText: target.player.name }).first().click();
  await page.locator('.market-sheet-watch').click();
  await expect(page.locator('.market-sheet-watch')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Finalizar contratação' })).toBeEnabled();
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expectMatchdayShell(page);
  await expect(page.getByRole('button', { name: 'Finalizar contratação' })).toHaveCount(0);
  const clock = await page.locator('.score-timer strong').innerText();
  await page.waitForTimeout(800);
  await expect(page.locator('.score-timer strong')).toHaveText(clock);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  await returnFromSummary(page);
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 2');
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.getByLabel('Pesquisar jogador', { exact: true }).fill(target.player.name);
  await page.locator('.market-player-name').filter({ hasText: target.player.name }).first().click();
  await expect(page.locator('.market-sheet-watch')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Finalizar contratação' })).toBeEnabled();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Finalizar contratação' }).click();
  await expect(page.locator('.status-strip .status')).toContainText('Transferência concluída');
  const bought = await save(page);
  expect(bought.schemaVersion).toBe(3);
  expect(bought.management.watchlist).toContain(target.player.id);
  expect(bought.management.transfers).toHaveLength(1);
  expect(bought.origin).toEqual(original.origin);
  await page.getByRole('button', { name: 'Simular rodada rapidamente', exact: true }).click();
  const played = await save(page);
  expect(Object.keys(played.management.ratingTotals).length).toBeGreaterThan(0);
  page.once('dialog', dialog => dialog.accept()); await load(page, played);
  expect(await save(page)).toEqual(played);
  expect(errors).toEqual([]);
});
test('gestão: ativação explícita, competição real, ficha por teclado e mobile sem overflow', async ({ page }) => {
  await page.goto('/'); await loadLegacyCareer(page);
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  page.once('dialog', dialog => dialog.dismiss()); await page.getByRole('button', { name: 'Ativar gestão', exact: true }).click();
  expect((await save(page)).schemaVersion).toBe(1);
  page.once('dialog', dialog => dialog.accept()); await page.getByRole('button', { name: 'Ativar gestão', exact: true }).click();
  expect((await save(page)).schemaVersion).toBe(3);
  await page.getByLabel('Status', { exact: true }).selectOption('Livre');
  await expect(page.getByText('Não há agentes livres nesta base. Nenhum jogador sem clube foi inventado.')).toBeVisible();
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  await expect(page.locator('#competition-picker option')).toHaveCount(1);
  const trigger = page.locator('.standings-table .club-link').first(); await trigger.click();
  await expect(page.locator('.club-quick-view')).toBeVisible();
  await page.keyboard.press('Escape'); await expect(page.locator('.club-quick-view')).toHaveCount(0); await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 375, height: 812 });
  for (const tab of ['Classificação', 'Tabela de Rodadas', 'Artilharia & Líderes']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  for (const tab of ['Clube', 'Elenco & Tática', 'Campeonatos & Ligas', 'Mercado', 'Finanças']) {
    await page.getByRole('navigation', { name: 'Telas da carreira' }).getByRole('button', { name: tab, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.screenshot({ path: test.info().outputPath('gestao-mobile.png'), fullPage: true });
});
