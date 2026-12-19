import { test, expect, type Page } from '@playwright/test';
import { loadLegacyCareer, openLineup, expectMatchdayShell, returnFromSummary } from './legacyCareer';
import type { Career } from '../../src/domain/types';
import type { DetailedCareer } from '../../src/domain/detailedTypes';
import { createSchedule } from '../../src/domain/game';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { routeHistoricalPackages } from './historicalPackages';

test.beforeEach(async ({ page }) => { await routeHistoricalPackages(page); });

async function start(page: Page) {
  await page.goto('/');
  await loadLegacyCareer(page);
  await expect(page.getByRole('heading', { name: 'Equipe' })).toBeVisible();
}
async function exportCareer<T = Career>(page: Page): Promise<T> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(await download.failure()).toBeNull();
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function importCareer(page: Page, career: Career | object) {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'carreira-teste.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(career)),
  });
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false');
}
async function play(page: Page, nextRound: number) {
  await page.getByRole('button', { name: 'Simular rodada rapidamente', exact: true }).click();
  if (nextRound <= 38) await expect(page.locator('.topbar .ux-date > span')).toContainText(`Rodada ${nextRound} de 38`);
  else await expect(page.getByRole('heading', { name: /^Campeão:/ })).toBeVisible();
}

test('React: pesquisa, escalação, download/upload determinístico e 38 rodadas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Escolha seu clube', exact: true })).toBeVisible();
  await expect(page.locator('input[name="club"]')).toHaveCount(20);
  await expect(page.getByRole('button', { name: 'Iniciar carreira' })).toBeDisabled();
  await page.getByLabel('Pesquisar clube').fill('clube inexistente');
  await expect(page.getByText('Nenhum clube encontrado. Tente outro nome.')).toBeVisible();
  const clubName = 'São Paulo';
  await page.getByLabel('Pesquisar clube').fill('sao paulo');
  await expect(page.locator('input[name="club"]')).toHaveCount(1);
  await expect(page.locator('.club-option')).toContainText(clubName);
  await page.locator('input[name="club"]').check();
  await page.getByRole('button', { name: 'Iniciar carreira' }).click();
  await expect(page.locator('.career-heading')).toContainText(clubName);
  const modern = await exportCareer<import('../../src/domain/calendarTypes').CalendarCareer>(page);
  expect(modern.engineVersion).toBe('detailed-1');
  expect(modern.simulationModel).toBe('attributes-1');
  expect(modern.schemaVersion).toBe(4);
  expect(modern.architectureVersion).toBe('calendar-1');
  expect(modern.origin.clubs.find(club => club.id === modern.humanManagers[0].clubId)?.name).toBe(clubName);
  expect(modern.management).toBeDefined();
  expect(modern.attributeDevelopment).toBeDefined();
  await loadLegacyCareer(page, { clubName, replaceCurrent: true });
  await openLineup(page);
  const lineup = await page.locator('.lineup-row select').evaluateAll(elements => elements.map(el => (el as HTMLSelectElement).value));
  expect(new Set(lineup).size).toBe(11);
  expect(await page.locator('#slot-0 optgroup').count()).toBe(1);
  for (let slot = 1; slot < 11; slot++) {
    await expect(page.locator(`#slot-${slot} option[value="${lineup[0]}"]`)).toHaveCount(0);
  }
  await expect(page.locator(`#slot-2 option[value="${lineup[1]}"]`)).toBeDisabled();
  const reserve = await page.locator('#slot-1 option:not(:disabled)').evaluateAll(options =>
    options.map(option => ({ value: (option as HTMLOptionElement).value, selected: (option as HTMLOptionElement).selected })).find(option => !option.selected)!.value);
  await page.locator('#slot-1').selectOption(reserve);
  await expect(page.locator('#slot-1')).toHaveValue(reserve);
  await page.getByRole('button', { name: 'Autoescalar' }).click();
  expect(await page.locator('.lineup-row select').evaluateAll(elements => elements.map(el => (el as HTMLSelectElement).value))).toEqual(lineup);
  await page.getByLabel('Tática', { exact: true }).selectOption('attacking');
  await play(page, 2);
  await play(page, 3);
  const saved = await exportCareer(page);
  expect(saved.round).toBe(3);
  expect(saved.mentality).toBe('attacking');
  expect(saved.fixtures.filter(fixture => fixture.result)).toHaveLength(20);
  await play(page, 4);
  const expected = await exportCareer(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Escolha seu clube' })).toBeVisible();
  await importCareer(page, saved);
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  await openLineup(page);
  await expect(page.getByLabel('Tática', { exact: true })).toHaveValue('attacking');
  await play(page, 4);
  expect(await exportCareer(page)).toEqual(expected);
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  await page.getByRole('button', { name: 'Tabela de Rodadas', exact: true }).click();
  await expect(page.locator('#games-round')).toHaveValue('3');
  await expect(page.locator('.games-table tbody tr')).toHaveCount(10);
  await expect(page.getByRole('heading', { name: 'Detalhes da partida' })).toBeVisible();
  await page.locator('.score-cell button').first().click();
  await expect(page.locator('.match-stats')).toBeVisible();
  await page.locator('#games-round').selectOption('38');
  await expect(page.getByText(/^A jogar ·/)).toBeVisible();
  for (let round = 4; round <= 38; round++) await play(page, round + 1);
  await expect(page.getByRole('button', { name: 'Jogar rodada' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Classificação', exact: true }).click();
  await expect(page.locator('.standings-table tbody tr')).toHaveCount(20);
  const gamesPlayed = await page.locator('.standings-table tbody tr').evaluateAll(rows => rows.map(row => row.children[3].textContent));
  expect(gamesPlayed.every(value => value === '38')).toBe(true);
  const final = await exportCareer(page);
  expect(final.round).toBe(39);
  expect(final.fixtures.every(fixture => fixture.result)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('temporada-completa.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('React: importação inválida, confirmações e aviso de progresso não exportado', async ({ page }) => {
  await start(page);
  await play(page, 2);
  const saved = await exportCareer(page);
  await play(page, 3);
  await importCareer(page, { schemaVersion: 999 });
  await expect(page.getByRole('alert')).toContainText('Formato de save inválido');
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 3 de 38');
  page.once('dialog', async dialog => {
    expect(dialog.type()).toBe('confirm');
    expect(dialog.message()).toContain('progresso não exportado');
    await dialog.dismiss();
  });
  await importCareer(page, saved);
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 3 de 38');
  const navigationDismissed = page.waitForEvent('dialog').then(async dialog => {
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
  });
  await page.evaluate(() => { window.location.href = 'about:blank'; });
  await navigationDismissed;
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 3 de 38');
  page.once('dialog', async dialog => { expect(dialog.type()).toBe('confirm'); await dialog.accept(); });
  await importCareer(page, saved);
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 2 de 38');
  await importCareer(page, saved); // Sem handler: confirmação é recusada pelo Playwright.
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 2 de 38');
  await page.getByRole('button', { name: 'Nova carreira' }).click();
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 2 de 38');
  page.once('dialog', async dialog => { expect(dialog.type()).toBe('confirm'); await dialog.accept(); });
  await page.getByRole('button', { name: 'Nova carreira' }).click();
  await expect(page.getByRole('heading', { name: 'Escolha seu clube' })).toBeVisible();
});

test('React e HTML: saves compatíveis e clube de folga pode continuar', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  const original = await exportCareer(page);
  const small = structuredClone(original);
  small.clubs = small.clubs.slice(0, 3);
  small.fixtures = createSchedule(small.clubs.map(club => club.id));
  expect(small.fixtures.filter(fixture => fixture.round === 1).every(fixture => fixture.homeId !== small.managedClubId && fixture.awayId !== small.managedClubId)).toBe(true);
  page.once('dialog', dialog => dialog.accept());
  await importCareer(page, small);
  await page.getByRole('button', { name: 'Clube', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Próximo jogo', exact: true }).getByText('Seu clube folga na rodada 1.')).toBeVisible();
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCount(0);
  await expectMatchdayShell(page);
  await page.getByRole('button', { name: 'Finalizar rodada', exact: true }).click();
  await returnFromSummary(page);
  await expect(page.locator('.topbar .ux-date > span')).toContainText('Rodada 2 de 6');
  const afterBye = await exportCareer(page);
  expect(afterBye.round).toBe(2);
  await page.goto(pathToFileURL(path.resolve('Jogar-Brasfoot.html')).href);
  const fileChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Carregar', exact: true }).click();
  await (await fileChooser).setFiles({ name: 'folga.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(small)) });
  await expect(page.getByText('Carreira carregada.')).toBeVisible();
  await expect(page.getByText('Seu clube folga na rodada 1.')).toBeVisible();
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await expect(page.locator('header')).toContainText('Rodada 2 de 6');
  expect(await exportCareer(page)).toEqual(afterBye);
  const badChooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Carregar', exact: true }).click();
  await (await badChooser).setFiles({ name: 'invalido.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByRole('alert')).toContainText('Formato de save inválido');
  expect(await exportCareer(page)).toEqual(afterBye);
  await page.goto('/');
  await importCareer(page, afterBye);
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  expect(await exportCareer(page)).toEqual(afterBye);
  expect(errors).toEqual([]);
});

test('React: teclado e largura estreita sem overflow da página', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Escolha seu clube', exact: true })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
  await page.getByLabel('Pesquisar clube').focus();
  await page.keyboard.type('sao paulo');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Iniciar carreira' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.career-heading h1')).toBeFocused();
  await openLineup(page);
  await expect(page.locator('#training-focus')).toBeVisible();
  await loadLegacyCareer(page, { clubName: 'São Paulo', replaceCurrent: true });
  await expect(page.locator('.career-heading h1')).toBeFocused();
  await openLineup(page);
  await page.locator('#mentality').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  for (const view of ['Clube', 'Elenco & Tática', 'Campeonatos & Ligas', 'Mercado', 'Finanças']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await page.screenshot({ path: test.info().outputPath('elenco-mobile.png'), fullPage: true });
});
