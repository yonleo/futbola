import { test, expect, type Page } from '@playwright/test';
import { routeHistoricalPackages } from './historicalPackages';

test.beforeEach(async ({ page }) => { await routeHistoricalPackages(page); });

async function save(page: Page) {
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  const stream=await (await pending).createReadStream(),chunks:Buffer[]=[];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
test('clube vivo: ofertas, ingresso, estratégia, reputação e save v4 sem redesign',async({page})=>{
  test.setTimeout(120000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await page.locator('input[name=club]').first().check();
  await page.getByRole('button',{name:'Iniciar carreira',exact:true}).click();
  await page.getByRole('button',{name:'Clube',exact:true}).click();
  await expect(page.getByRole('region',{name:'Meu clube',exact:true}).getByText('Reputação do clube',{exact:true})).toBeVisible();
  await expect(page.getByText('Aprovação da diretoria',{exact:true})).toBeVisible();
  await expect(page.getByText('Aprovação da torcida',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Finanças',exact:true}).click();
  await expect(page.locator('button[aria-label^="Assinar"]')).toHaveCount(9);
  await expect(page.getByText(/uma cota coletiva não representa uma emissora exclusiva/)).toBeVisible();
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Assinar Patrocínio master, perfil Agressivo',exact:true}).click();
  await expect(page.getByText(/Contrato vigente: Agressivo/)).toBeVisible();
  await expect(page.locator('button[aria-label^="Assinar"]')).toHaveCount(6);
  await page.locator('#commercial-ticket').fill('99');
  await page.getByRole('button',{name:'Aplicar ingresso',exact:true}).click();
  await expect(page.locator('#commercial-ticket-note')).toContainText('99');
  await page.getByRole('button',{name:'Popular',exact:true}).click();
  const state=await save(page),clubId=state.humanManagers[0].clubId;
  expect(state.origin.rulesVersion).toBe('ux-stadium-setpieces-1');
  expect(state.living.clubs[clubId].commercial.ticketPrice).toBe(99);
  expect(state.living.clubs[clubId].commercial.membership).toBe('popular');
  expect(state.living.clubs[clubId].commercial.contracts[0].endYear-state.seasonYear).toBe(2);
  await page.setViewportSize({width:375,height:812});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:test.info().outputPath('commercial-375.png'),fullPage:true});
  page.once('dialog',d=>d.accept());
  await page.locator('input[type=file]').setInputFiles({name:'living-v4.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(state))});
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  expect(await save(page)).toEqual(state);expect(errors).toEqual([]);
});

test('estrelas da fonte são exibidas no elenco e ficha sem inferir pelo overall',async({page})=>{
 const { calendarDataset }=await import('../helpers/calendarDataset');
 const pack=calendarDataset(6);
 pack.clubs[0].players[0].world_class=true;
 pack.clubs[0].players[2].star=true;
 await page.route('**/dados/manifest.json',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({version:1,packages:[{id:pack.namespace,namespace:pack.namespace,path:'living-test.json',name:'Teste sintético'}]})}));
 await page.route('**/dados/living-test.json',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(pack)}));
 await page.goto('/');await page.locator('input[name=club]').first().check();
 await page.getByRole('button',{name:'Iniciar carreira',exact:true}).click();
 const roster=page.getByRole('region',{name:'Elenco',exact:true});
 await expect(roster.getByRole('img',{name:'Estrela vermelha',exact:true})).toHaveCount(1);
 await expect(roster.getByRole('img',{name:'Estrela amarela',exact:true})).toHaveCount(1);
 const state=await save(page),stars=state.living.stars;
 expect(stars[pack.clubs[0].players[0].id].level).toBe('red');
 expect(stars[pack.clubs[0].players[2].id].level).toBe('yellow');
 expect(stars[pack.clubs[0].players[3].id].level).toBe('none');
});
