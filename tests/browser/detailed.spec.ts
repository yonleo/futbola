import { test, expect, type Page } from '@playwright/test';
import { loadLegacyCareer } from './legacyCareer';
async function download(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString());
}
async function start(page: Page) {
  await page.goto('/');
  await loadLegacyCareer(page);
}
async function load(page: Page, source: unknown) {
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({ name: 'carreira.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
}
async function migrate(page: Page) {
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Ativar motor detalhado', exact: true }).click();
  await expect(page.locator('#pregame-style')).toBeVisible();
}
test('detailed: migração explícita, decisões, cinco trocas, pausa entre abas e save v2', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await start(page);
  const classic = await download(page);
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Ativar motor detalhado', exact: true }).click();
  expect((await download(page)).schemaVersion).toBe(1);
  await migrate(page);
  await page.locator('#pregame-style').selectOption('highPress');
  await page.locator('#pregame-formation').selectOption('4-4-2');
  const initial = await download(page);
  expect(initial.schemaVersion).toBe(2); expect(initial.origin).toEqual(classic);
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled();
  const decisions = page.locator('.live-decisions');
  await decisions.getByLabel('Mentalidade', { exact: true }).selectOption('ultraAttacking');
  await decisions.getByLabel('Estilo de jogo', { exact: true }).selectOption('counter');
  await decisions.getByLabel('Formação', { exact: true }).selectOption('3-5-2');
  for (let i = 0; i < 5; i++) {
    const outgoing = decisions.getByLabel('Sai', { exact: true });
    const choice = await outgoing.locator('option').evaluateAll(options => (options as HTMLOptionElement[]).find(option => option.value && !option.textContent?.includes('GOL'))?.value);
    expect(choice).toBeTruthy(); await outgoing.selectOption(choice!);
    const incoming = decisions.getByLabel('Entra', { exact: true });
    const reserve = await incoming.locator('option').evaluateAll(options => (options as HTMLOptionElement[]).find(option => option.value)?.value);
    expect(reserve).toBeTruthy(); await incoming.selectOption(reserve!);
    await decisions.getByRole('button', { name: 'Confirmar substituição', exact: true }).click();
    await expect(decisions.getByRole('status')).toContainText(`${i + 1}/5`);
  }
  await expect(decisions.getByRole('button', { name: 'Confirmar substituição', exact: true })).toBeDisabled();
  const clock = await page.locator('.mini-score .clock').innerText();
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await page.waitForTimeout(800);
  await expect(page.locator('.mini-score .clock')).toHaveText(clock);
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await expect(page.locator('#pregame-style')).toBeDisabled();
  await page.getByRole('button', { name: 'Voltar à rodada ao vivo', exact: true }).click();
  await page.getByRole('button', { name: 'Avançar minuto', exact: true }).click();
  await expect(page.locator('.momentum-minute input')).toBeVisible();
  await page.locator('.momentum-minute input').focus(); await page.keyboard.press('ArrowLeft');
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('detailed-live-mobile.png'), fullPage: true });
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  await expect(page.locator('.brand')).toContainText('Rodada 2 de 38');
  const result = await download(page);
  const ownFixture = result.origin.fixtures.find((fixture: any) => fixture.round === 1 && [fixture.homeId, fixture.awayId].includes(result.origin.managedClubId));
  const match = result.results[ownFixture.id];
  expect(match.events.filter((event: any) => event.teamId === result.origin.managedClubId && event.type === 'substitution')).toHaveLength(5);
  expect(match.momentumByMinute.length).toBeGreaterThanOrEqual(93); expect(match.mvp).toBeTruthy();
  expect(result.tactics).toEqual({ mentality: 'ultraAttacking', style: 'counter', formation: '3-5-2' });
  await load(page, result); expect(await download(page)).toEqual(result);
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  await page.getByRole('button', { name: 'Tabela de Rodadas', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Notas dos jogadores', exact: true })).toBeVisible();
  await page.getByText('Ver dados do fluxo em tabela', { exact: true }).click();
  await expect(page.locator('.momentum-chart tbody tr')).toHaveCount(match.momentumByMinute.length);
  await page.getByRole('button', { name: 'Artilharia & Líderes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Artilharia & Líderes', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
test('detailed: 101 mudanças táticas no mesmo minuto preservam download e retomada', async ({ page }) => {
  await start(page); await migrate(page);
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await page.getByRole('button', { name: 'Avançar minuto', exact: true }).click();
  const clock = await page.locator('.mini-score .clock').innerText();
  const mentality = page.locator('.live-decisions').getByLabel('Mentalidade', { exact: true });
  for (let index = 0; index < 101; index++) await mentality.selectOption(index % 2 ? 'defensive' : 'attacking');
  await expect(page.locator('.mini-score .clock')).toHaveText(clock);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  const saved = await download(page);
  const minute = Number(clock.replace('′', ''));
  const fixture = saved.origin.fixtures.find((fixture: any) => fixture.round === 1 && [fixture.homeId, fixture.awayId].includes(saved.origin.managedClubId));
  const result = saved.results[fixture.id];
  expect(result.events.filter((event: any) => event.minute === minute && event.teamId === saved.origin.managedClubId && event.type === 'tactics')).toHaveLength(101);
  expect(result.momentumByMinute[minute - 1].eventIds.length).toBeGreaterThan(100);
  await load(page, saved);
  expect(await download(page)).toEqual(saved);
});

test('detailed: rodada rápida e ao vivo sem decisões geram o mesmo save e arquivo inválido preserva carreira', async ({ page }) => {
  await start(page); await migrate(page); const initial = await download(page);
  expect(initial.engineVersion).toBe('detailed-1');
  expect(initial.simulationModel).toBe('events-1');
  expect(initial.schemaVersion).toBe(2);
  await page.getByRole('button', { name: 'Simular rodada rapidamente', exact: true }).click();
  const quick = await download(page);
  await load(page, initial);
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  expect(await download(page)).toEqual(quick);
  await page.locator('input[type=file]').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...quick, lineup: ['bad'] })) });
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await download(page)).toEqual(quick);
});
