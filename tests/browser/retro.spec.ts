import { test, expect, type Page } from '@playwright/test';
import { loadLegacyCareer } from './legacyCareer';
async function start(page: Page) {
  await page.goto('/');
  await loadLegacyCareer(page);
  await expect(page.getByRole('heading', { name: 'Escalação 4-3-3', exact: true })).toBeVisible();
}
async function download(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const buffers: Buffer[] = [];
  for await (const chunk of stream) buffers.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(buffers).toString());
}
test('retrô: rodada persiste entre abas, pausa estável e resultado igual ao modo rápido', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  const original = await download(page);
  expect(original.engineVersion).toBe('mvp-1');
  expect(original.schemaVersion).toBe(1);
  await page.getByRole('button', { name: 'Simular rodada rapidamente', exact: true }).click();
  const quick = await download(page);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({ name: 'base.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
  await expect(page.getByRole('status')).toHaveText('Carreira carregada.');
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await expect(page.locator('.mini-score')).toBeVisible();
  await expect.poll(async () => Number((await page.locator('.mini-score .clock').innerText()).replace('′', ''))).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  const clock = await page.locator('.mini-score .clock').innerText();
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Carregar', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  await expect(page.locator('.standings-table')).toBeVisible();
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.getByLabel('Pesquisar jogador', { exact: true }).fill('teste sem resultado');
  await expect(page.getByText('Nenhum jogador encontrado. Altere a pesquisa ou os filtros.')).toBeVisible();
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await expect(page.locator('#mentality')).toBeDisabled();
  await expect(page.locator('#slot-0')).toBeDisabled();
  await page.getByRole('button', { name: 'Voltar à rodada ao vivo', exact: true }).click();
  await expect(page.locator('.mini-score .clock')).toHaveText(clock);
  await page.getByRole('button', { name: 'Avançar minuto', exact: true }).click();
  const newMinute = Number(clock.replace('′', '')) + 1;
  await expect(page.locator('.mini-score .clock')).toHaveText(`${String(newMinute).padStart(2, '0')}′`);
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await expect(page.getByLabel('Pesquisar jogador')).toHaveValue('teste sem resultado');
  await expect.poll(async () => Number((await page.locator('.mini-score .clock').innerText()).replace('′', ''))).toBeGreaterThan(newMinute);
  await page.getByRole('button', { name: 'Voltar à rodada ao vivo', exact: true }).click();
  await page.getByRole('button', { name: 'Finalizar rodada', exact: true }).click();
  await expect(page.locator('.brand')).toContainText('Rodada 2 de 38');
  await expect(page.locator('.mini-score')).toHaveCount(0);
  expect(await download(page)).toEqual(quick);
  expect(errors).toEqual([]);
});
test('retrô: ordenação acessível, filtros reais, cabeçalho fixo e 375px', async ({ page }) => {
  await start(page);
  const ageHeader = page.locator('.roster-table th').filter({ hasText: 'Idade' });
  await ageHeader.getByRole('button').click();
  await expect(ageHeader).toHaveAttribute('aria-sort', 'ascending');
  const ages = await page.locator('.roster-table tbody tr td:nth-child(3)').allTextContents();
  expect(ages.map(Number)).toEqual(ages.map(Number).sort((a, b) => a - b));
  expect(await page.locator('.roster-table th').first().evaluate(element => getComputedStyle(element).position)).toBe('sticky');
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.getByLabel('Posição', { exact: true }).selectOption('GK');
  const positions = await page.locator('.market-table tbody tr td:nth-child(2)').allTextContents();
  expect(positions.length).toBeGreaterThan(0);
  expect(positions.every(position => position === 'GOL')).toBe(true);
  await page.setViewportSize({ width: 375, height: 812 });
  for (const view of ['Clube', 'Elenco & Tática', 'Rodada', 'Campeonatos & Ligas', 'Mercado']) {
    await page.getByRole('navigation', { name: 'Telas da carreira' }).getByRole('button', { name: view, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.screenshot({ path: test.info().outputPath('retro-mobile.png'), fullPage: true });
});
