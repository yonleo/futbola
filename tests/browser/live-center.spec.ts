import { test, expect, type Page } from '@playwright/test';
import { loadLegacyCareer, expectMatchdayShell, returnFromSummary } from './legacyCareer';
async function start(page: Page) {
  await page.goto('/'); await loadLegacyCareer(page);
  page.once('dialog', dialog => dialog.accept()); await page.getByRole('button', { name: 'Ativar motor detalhado' }).click();
  await page.getByRole('button', { name: 'Jogar rodada' }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
}
async function save(page: Page) {
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream(); const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return JSON.parse(Buffer.concat(chunks).toString());
}
test('central ao vivo: placar, velocidades, tabela projetada, decisão pausada e pós-jogo', async ({page}) => {
  const errors: string[] = [];page.on('pageerror', e => errors.push(e.message));
  await start(page);
  await expectMatchdayShell(page);
  await expect(page.getByRole('region', {name:'Placar da partida'})).toBeVisible();
  await expect(page.getByRole('progressbar', {name:'Tempo da partida'})).toBeVisible();
  await expect(page.locator('.match-pitch-field button')).toHaveCount(22);
  const speed = page.getByLabel('Velocidade da simulação');
  expect(await speed.locator('option').evaluateAll(options => options.map(option => ({ value: (option as HTMLOptionElement).value, label: option.textContent })))).toEqual([
    { value: '1', label: '1x' }, { value: '2', label: '2x' },
    { value: '4', label: '4x' }, { value: '8', label: '8x' },
  ]);
  await expect(page.getByText('Turbo', { exact: true })).toHaveCount(0);
  const frozenTime = new Date('2026-12-16T12:00:00Z');
  await page.clock.install({ time: frozenTime });
  await page.clock.pauseAt(new Date(frozenTime.getTime() + 1000));
  for (const [value, interval] of [['1', 1000], ['2', 500], ['4', 250], ['8', 125]] as const) {
    await speed.selectOption(value);
    const minute = Number((await page.locator('.score-timer strong').innerText()).replace('′', ''));
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
    await page.clock.runFor(interval - 1);
    await expect(page.locator('.score-timer strong')).toHaveText(`${String(minute).padStart(2, '0')}′`);
    await page.clock.runFor(1);
    await expect(page.locator('.score-timer strong')).toHaveText(`${String(minute + 1).padStart(2, '0')}′`);
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  }
  await speed.selectOption('4');
  const clock = await page.locator('.score-timer strong').innerText();
  await page.getByRole('button', {name:'Jogos da Rodada & Tabela ao Vivo',exact:true}).click();
  await expect(page.locator('.round-scoreboard button')).toHaveCount(10);
  await expect(page.locator('.live-standings tbody tr')).toHaveCount(20);
  await page.getByRole('button', {name:'Minha Partida',exact:true}).click();
  await expect(page.locator('.score-timer strong')).toHaveText(clock);
  await page.getByRole('button', {name:'Continuar',exact:true}).click();
  await page.locator('.live-decisions').getByLabel('Estilo de jogo',{exact:true}).selectOption('counter');
  await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeVisible();
  await expect(page.locator('.status-strip')).toContainText('Rodada pausada');
  await page.getByRole('button',{name:'Avançar minuto',exact:true}).click();
  page.once('dialog', dialog => dialog.dismiss()); await page.getByRole('button',{name:'Simular Restante',exact:true}).click();
  await expect(page.locator('.match-scoreboard')).toBeVisible();
  await speed.selectOption('8');
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
  // Every match ends before 110 minutes; drive genuine interval ticks at 8x.
  for (let minute = 0; minute < 110; minute++) {
    if (await page.getByRole('heading', { name: 'Resumo Final da Rodada', exact: true }).isVisible()) break;
    await page.clock.runFor(125);
  }
  await expect(page.getByRole('heading',{name:'Resumo Final da Rodada',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Voltar ao Menu Principal',exact:true})).toBeVisible();
  await expectMatchdayShell(page);
  await page.getByRole('button',{name:'Ver Classificação',exact:true}).click();
  await expect(page.locator('.live-standings tbody tr')).toHaveCount(20);
  await returnFromSummary(page);
  expect((await save(page)).round).toBe(2);
  expect(errors).toEqual([]);
});
test('central ao vivo: campo abre ações e prepara substituição em dois cliques', async ({page}) => {
  await start(page);
  await page.getByRole('button',{name:'Avançar minuto',exact:true}).click();
  const player = page.locator('.pitch-token-home .pitch-token-button').nth(1);
  await player.click();
  await expect(page.locator('.quick-player-card')).toBeVisible();
  await expect(page.locator('.quick-player-card')).toContainText('Passes certos / tentados');
  await page.getByRole('button',{name:'Substituir este jogador',exact:true}).click();
  await expect(page.locator('.live-decisions').getByLabel('Sai',{exact:true})).not.toHaveValue('');
  await page.locator('.coach-rosters-bench button:enabled').first().click();
  await expect(page.locator('.live-decisions [id$="-substitution-count"]')).toContainText('1/5');
  await expect(page.locator('.live-decisions').getByLabel('Sai',{exact:true})).toHaveValue('');
  await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeVisible();
  await expect(page.locator('.coach-rosters-removed')).toContainText('não pode retornar');
});

test('central ao vivo: celular sem overflow e resumo fullscreen exige retorno antes de salvar',async({page})=>{
  await page.setViewportSize({width:375,height:812});await start(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('live-center-mobile.png'),fullPage:true});
  await page.getByRole('button',{name:'Jogos da Rodada & Tabela ao Vivo',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Minha Partida',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Simular Restante',exact:true}).click();
  await returnFromSummary(page);
  await expect(page.getByRole('button',{name:'Salvar',exact:true})).toBeEnabled();
  expect((await save(page)).round).toBe(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
