import { test, expect, type Page } from '@playwright/test';
import { calendarDataset } from '../helpers/calendarDataset';
import { advanceCalendarToMatch, finishCalendarMatchdayUI } from './calendarDecisions';

async function save(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

test('temporadas: virada explícita, base, histórico e save continuam na temporada seguinte', async ({ page }) => {
  test.setTimeout(180000);
  const pack = calendarDataset(6);
  pack.clubs = pack.clubs.slice(0, 2);
  pack.source.selectedClubCount = 2;
  pack.source.selectedPlayerCount = pack.clubs.reduce((sum, club) => sum + club.players.length, 0);
  pack.competitions = [{ ...pack.competitions[0], clubIds: pack.clubs.map(club => club.id), doubleRound: false, promotionSlots: 0, relegationSlots: 0 }];
  await page.route('**/dados/manifest.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, packages: [{ id: pack.namespace, namespace: pack.namespace, path: 'season-test.json', name: 'Fixture de temporada' }] }) }));
  await page.route('**/dados/season-test.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(pack) }));
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('input[name=club]').first().check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Avançar para Temporada 2028', exact: true })).toHaveCount(0);
  await advanceCalendarToMatch(page);
  await expect(page.getByRole('button', { name: 'Simular partidas da data', exact: true })).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Simular partidas da data', exact: true }).click();
  await finishCalendarMatchdayUI(page);
  const next = page.getByRole('button', { name: 'Avançar para Temporada 2028', exact: true });
  await expect(next).toBeVisible();
  page.once('dialog', dialog => dialog.dismiss());
  await next.click();
  await expect(next).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await next.click();
  await expect(page.locator('.topbar time')).toHaveText('01/01/2028');
  await expect(page.getByRole('heading', { name: 'Leva da Base', exact: true })).toBeVisible();
  const promote = page.getByRole('button', { name: /^Promover / }).first();
  await expect(promote).toBeEnabled();
  const promotedName = (await promote.getAttribute('aria-label'))!.replace(/^Promover /, '');
  await promote.click();
  await expect(page.getByRole('button', { name: `Promover ${promotedName}`, exact: true })).toHaveCount(0);
  const release = page.getByRole('button', { name: /^Dispensar / }).first();
  if (await release.count()) {
    page.once('dialog', dialog => dialog.accept());
    await release.click();
  }
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  await page.getByRole('button', { name: 'Histórico de Temporadas', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Temporada 2027', exact: true })).toBeVisible();
  await expect(page.getByText(/Campeão:/).first()).toBeVisible();
  const stored = await save(page);
  expect(stored.seasonYear).toBe(2028);
  expect(stored.fixtures.every((fixture: { id: string }) => fixture.id.startsWith('s2028/'))).toBe(true);
  expect(Object.keys(stored.results)).toHaveLength(0);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({ name: 'seasons.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(stored)) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  expect(await save(page)).toEqual(stored);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('season-history-375.png'), fullPage: true });
  await advanceCalendarToMatch(page);
  await expect(page.getByRole('button', { name: 'Jogar rodada', exact: true })).toBeVisible({ timeout: 30000 });
  expect(errors).toEqual([]);
});
