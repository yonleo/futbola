import { test, expect, type Page } from '@playwright/test';
import { loadLegacyCareer, openLineup, expectMatchdayShell, returnFromSummary } from './legacyCareer';
async function save(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString());
}
async function load(page: Page, source: unknown) {
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({ name: 'atributos.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
}
async function start(page: Page) {
  await page.goto('/');
  await loadLegacyCareer(page);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Ativar motor detalhado', exact: true }).click();
}
test('attributes: ativação explícita, ficha 18 atributos, treino, pausa e retomada determinística', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await start(page); const old = await save(page);
  expect(old.simulationModel).toBe('events-1'); expect(old.attributeDevelopment).toBeUndefined();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Ativar atributos individuais', exact: true }).click();
  expect(await save(page)).toEqual(old);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Ativar atributos individuais', exact: true }).click();
  await openLineup(page);
  await expect(page.locator('#training-focus')).toBeVisible();
  await page.locator('#training-focus').selectOption('passing');
  const expand = page.getByRole('button', { name: /^Expandir detalhes de / });
  const firstName = (await expand.first().getAttribute('aria-label'))!.replace('Expandir detalhes de ', '');
  await page.getByRole('button', { name: `Expandir detalhes de ${firstName}`, exact: true }).click();
  const sheet = page.getByRole('region', { name: `Detalhes de ${firstName}`, exact: true });
  await sheet.getByText('Ficha completa', { exact: true }).click();
  await expect(sheet.locator('tbody tr')).toHaveCount(18);
  await expect(sheet).toContainText('Overall derivado');
  const nextName = (await expand.first().getAttribute('aria-label'))!.replace('Expandir detalhes de ', '');
  await page.getByRole('button', { name: `Expandir detalhes de ${nextName}`, exact: true }).click();
  await expect(page.locator('.player-expansion:visible')).toHaveCount(2);
  await expect(sheet).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('attributes-375.png'), fullPage: true });
  const initial = await save(page);
  expect(initial.simulationModel).toBe('attributes-1'); expect(initial.origin).toEqual(old.origin);
  expect(initial.attributeDevelopment.focus).toBe('passing');
  expect(Object.keys(initial.attributeDevelopment.players)).toHaveLength(648);
  await page.getByRole('button', { name: 'Simular rodada rapidamente', exact: true }).click();
  const quick = await save(page); expect(quick.round).toBe(2);
  expect(Object.values(quick.results).every((r: any) => r.simulationModel === 'attributes-1')).toBe(true);
  await load(page, initial);
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expectMatchdayShell(page);
  await expect(page.locator('#training-focus')).toHaveCount(0);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  await returnFromSummary(page);
  expect(await save(page)).toEqual(quick);
  await load(page, quick); expect(await save(page)).toEqual(quick);
  const invalid = structuredClone(quick);
  const first: any = Object.values(invalid.attributeDevelopment.players)[0]; first.attributes.reflexo = 100;
  await page.locator('input[type=file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) });
  await expect(page.getByRole('alert')).toBeVisible(); expect(await save(page)).toEqual(quick);
  expect(errors).toEqual([]);
});
