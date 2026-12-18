import { test, expect } from '@playwright/test';
import { advanceCalendarToMatch, finishCalendarMatchdayUI } from './calendarDecisions';
import { routeHistoricalPackages } from './historicalPackages';

test.beforeEach(async ({ page }) => { await routeHistoricalPackages(page); });

test('modern UI: persistent theme, multiple comparisons, pitch/bench and dedicated matchday', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Ativar modo claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Ativar modo escuro' }).click();
  await page.locator('input[value="bra:corinthians"]').check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rodada', exact: true })).toHaveCount(0);
  await expect(page.locator('.squad-pitch-token')).toHaveCount(11);
  const reserveCount = await page.locator('.bench-player').count();
  expect(reserveCount).toBeGreaterThan(0);
  await page.locator('.player-expand').nth(0).click();
  await page.locator('.player-expand').nth(1).click();
  await expect(page.locator('.player-expansion:visible')).toHaveCount(2);
  await expect(page.locator('.player-expansion:visible progress').first()).toBeVisible();
  await page.locator('#pregame-formation').selectOption('4-4-2');
  await expect(page.getByRole('group', { name: 'Onze titulares em 4-4-2', exact: true })).toBeVisible();
  await page.locator('.squad-lineup-controls summary').click();
  const before = await page.locator('.squad-pitch-token').first().innerText();
  const alternative = await page.locator('#slot-0 option:not(:disabled)').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value));
  const value = await page.locator('#slot-0').inputValue();
  await page.locator('#slot-0').selectOption(alternative.find(v => v !== value)!);
  expect(await page.locator('.squad-pitch-token').first().innerText()).not.toBe(before);
  expect(await page.locator('.bench-player').count()).toBe(reserveCount);
  await page.setViewportSize({ width: 375, height: 812 });
  for (const name of ['Clube', 'Elenco & Tática', 'Campeonatos & Ligas', 'Mercado', 'Finanças']) {
    await page.getByRole('navigation', { name: 'Telas da carreira' }).getByRole('button', { name, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await advanceCalendarToMatch(page);
  await expect(page.getByRole('button', { name: 'Jogar rodada', exact: true })).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await expect(page.locator('.matchday-shell')).toBeVisible();
  await expect(page.locator('.main-nav')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  await finishCalendarMatchdayUI(page, false);
  await expect(page.getByRole('heading', { name: 'Resumo Final da Rodada', exact: true })).toBeVisible();
  await expect(page.locator('.final-score-list li')).toHaveCount(10);
  await page.getByRole('button', { name: 'Ver Classificação', exact: true }).click();
  await expect(page.locator('.live-standings')).toBeVisible();
  await page.getByRole('button', { name: 'Voltar ao Menu Principal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeEnabled();
  expect(errors).toEqual([]);
});
