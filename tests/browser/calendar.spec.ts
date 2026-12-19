import { test, expect, type Page } from '@playwright/test';
import { openLineup } from './legacyCareer';
import { calendarDataset } from '../helpers/calendarDataset';
import { advanceCalendarToMatch, finishCalendarMatchdayUI } from './calendarDecisions';
import { routeHistoricalPackages } from './historicalPackages';

test.beforeEach(async ({ page }) => { await routeHistoricalPackages(page); });

async function save(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function start(page: Page) {
  await page.goto('/');
  await page.locator('input[name=club]').first().check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Avançar Calendário', exact: true })).toBeVisible();
}
async function advance(page: Page) {
  await advanceCalendarToMatch(page);
  await expect(page.getByRole('button', { name: 'Jogar rodada', exact: true })).toBeVisible({ timeout: 30000 });
}
test('calendário: nova carreira, dias visuais, pausa na partida, relógio e save v4', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await start(page);
  const initial = await save(page);
  expect(initial.schemaVersion).toBe(4);
  expect(initial.architectureVersion).toBe('calendar-1');
  expect(initial.management.economy.model).toBe('calendar-ledger-1');
  expect(initial.currentDate).toBe('2027-01-01');
  expect(initial.fixtures.every((f: any) => f.id.startsWith('s2027/') && /^\d{4}-\d{2}-\d{2}$/.test(f.date))).toBe(true);
  await advance(page);
  const kickoff = await save(page);
  expect(kickoff.currentDate > initial.currentDate).toBe(true);
  expect(kickoff.transitions.filter((t: any) => t.type === 'advanceDay').length).toBeGreaterThan(0);
  const time = new Date('2026-12-16T12:00:00Z'); await page.clock.install({ time }); await page.clock.pauseAt(new Date(time.getTime() + 1000));
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await expect(page.locator('.score-timer strong')).toHaveText('00′');
  await page.clock.runFor(1000); await expect(page.locator('.score-timer strong')).toHaveText('01′');
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await page.clock.runFor(2000); await expect(page.locator('.score-timer strong')).toHaveText('01′');
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCount(0);
  page.once('dialog', d => d.accept()); await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  await finishCalendarMatchdayUI(page);
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeEnabled();
  const played = await save(page);
  expect(played.currentDate).toBe(kickoff.currentDate);
  expect(Object.keys(played.results)).toHaveLength(10);
  expect(played.management.economy.ledger.filter((e: any) => e.type === 'ticket')).toHaveLength(10);
  expect(played.management.economy.ledger.filter((e: any) => e.type === 'wages')).toHaveLength(0);
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await expect(page.locator('.finance-ledger')).toBeHidden();
  await page.getByRole('button', { name: 'Finanças', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gestão e extrato financeiro', exact: true })).toBeVisible();
  await expect(page.locator('.finance-ledger')).toContainText('Bilheteria');
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('calendar-finance-375.png'), fullPage: true });
  page.once('dialog', d => d.accept()); await page.locator('input[type=file]').setInputFiles({ name: 'calendar-v4.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(played)) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  expect(await save(page)).toEqual(played);
  expect(errors).toEqual([]);
});
test('calendário: duas divisões e copa carregadas, fases e recuperação entre torneios', async ({ page }) => {
  test.setTimeout(120000);
  const pack = calendarDataset();
  await page.route('**/dados/manifest.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, packages: [{ id: pack.namespace, namespace: pack.namespace, path: 'test-calendar.json', name: 'Fixture sintética' }] }) }));
  await page.route('**/dados/test-calendar.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(pack) }));
  await start(page);
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  await expect(page.locator('#calendar-competition-picker option')).toHaveCount(3);
  await page.locator('#calendar-competition-picker').selectOption(pack.competitions[2].id);
  await expect(page.getByRole('heading', { name: 'Chaveamento e fases', exact: true })).toBeVisible();
  await advance(page);
  await page.getByRole('button', { name: 'Simular partidas da data', exact: true }).click();
  await finishCalendarMatchdayUI(page);
  await expect(page.getByRole('button', { name: 'Avançar Calendário', exact: true })).toBeVisible();
  const first = await save(page);
  expect(Object.keys(first.results).length).toBeGreaterThan(0);
  await advance(page);
  const second = await save(page);
  expect(second.currentDate > first.currentDate).toBe(true);
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await openLineup(page);
  await expect(page.getByText('Suspensões para o próximo torneio:', { exact: false })).toBeVisible();
  expect(await page.locator('[role=alert]').count()).toBe(0);
});

test('calendário: botão do Corinthians avança de janeiro até Corinthians x Santos', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.locator('input[value="bra:corinthians"]').check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.locator('.topbar time')).toHaveText('01/01/2027');
  await page.getByRole('button', { name: 'Clube', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Próximo jogo', exact: true })).toContainText('Corinthians');
  await advanceCalendarToMatch(page);
  await expect(page.getByRole('button', { name: 'Jogar rodada', exact: true })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.topbar time')).toHaveText('17/01/2027');
  await page.getByRole('button', { name: 'Clube', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Próximo jogo', exact: true })).toContainText('0 dias restantes');
  expect(await page.locator('[role=alert]').count()).toBe(0);
  expect(errors).toEqual([]);
});
