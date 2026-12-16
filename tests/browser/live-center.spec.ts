import { test, expect, type Page } from '@playwright/test';
async function start(page: Page) {
  await page.goto('/'); await page.locator('input[name=club]').first().check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  page.once('dialog', dialog => dialog.accept()); await page.getByRole('button', { name: 'Ativar motor detalhado' }).click();
  await page.getByRole('button', { name: 'Acompanhar ao vivo' }).click();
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
  await expect(page.getByRole('region', {name:'Placar da partida'})).toBeVisible();
  await expect(page.getByRole('progressbar', {name:'Tempo da partida'})).toBeVisible();
  await expect(page.locator('.match-pitch-field button')).toHaveCount(22);
  await page.getByLabel('Velocidade da simulação').selectOption('4');
  const clock = await page.locator('.mini-score .clock').innerText();
  await page.getByRole('button', {name:'Jogos da Rodada & Tabela ao Vivo',exact:true}).click();
  await expect(page.locator('.round-scoreboard button')).toHaveCount(10);
  await expect(page.locator('.live-standings tbody tr')).toHaveCount(20);
  await page.getByRole('button', {name:'Minha Partida',exact:true}).click();
  await expect(page.locator('.mini-score .clock')).toHaveText(clock);
  await page.getByRole('button', {name:'Continuar',exact:true}).click();
  await page.locator('.live-decisions').getByLabel('Estilo de jogo',{exact:true}).selectOption('counter');
  await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeVisible();
  await expect(page.locator('.status-strip')).toContainText('Rodada pausada');
  await page.getByRole('button',{name:'Avançar minuto',exact:true}).click();
  page.once('dialog', dialog => dialog.dismiss()); await page.getByRole('button',{name:'Simular Restante',exact:true}).click();
  await expect(page.locator('.mini-score')).toBeVisible();
  await page.getByLabel('Velocidade da simulação').selectOption('turbo');
  await page.getByRole('button',{name:'Continuar',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Resumo da rodada',exact:true})).toBeVisible({timeout:30000});
  await expect(page.getByRole('button',{name:'Voltar ao Clube',exact:true})).toBeVisible();
  expect((await save(page)).round).toBe(2);
  await page.getByRole('button',{name:'Voltar ao Clube',exact:true}).click();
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
  await expect(page.locator('.live-decisions [role=status]')).toContainText('1/5');
  await expect(page.locator('.live-decisions').getByLabel('Sai',{exact:true})).toHaveValue('');
  await expect(page.getByRole('button',{name:'Continuar',exact:true})).toBeVisible();
  await expect(page.locator('.coach-rosters-removed')).toContainText('não pode retornar');
});

test('central ao vivo: celular sem overflow e resumo não bloqueia save',async({page})=>{
  await page.setViewportSize({width:375,height:812});await start(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('live-center-mobile.png'),fullPage:true});
  await page.getByRole('button',{name:'Jogos da Rodada & Tabela ao Vivo',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Minha Partida',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Simular Restante',exact:true}).click();
  await expect(page.getByRole('button',{name:'Salvar',exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
