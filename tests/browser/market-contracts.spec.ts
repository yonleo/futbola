import { test, expect, type Page } from '@playwright/test';
import { routeHistoricalPackages } from './historicalPackages';

test.beforeEach(async ({ page }) => { await routeHistoricalPackages(page); });
async function save(page:Page){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Salvar',exact:true}).click();const chunks:Buffer[]=[];for await(const chunk of await(await pending).createReadStream())chunks.push(Buffer.from(chunk));return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
test('mercado contratual: gavetas, listagem, proposta privada e retomada v4',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.locator('input[name=club]').first().check();await page.getByRole('button',{name:'Iniciar carreira',exact:true}).click();
 const buttons=page.getByRole('button',{name:/^Expandir detalhes de /});await buttons.nth(0).click();await buttons.nth(0).click();
 const actions=page.locator('.player-expansion:visible .ux-player-actions > summary');
 await expect(actions).toHaveCount(2);
 for(let index=0;index<2;index++){
  const disclosure=actions.nth(index);await expect(disclosure).toBeVisible();
  const container=disclosure.locator('..');if(await container.getAttribute('open')===null)await disclosure.click();
  await expect(container).toHaveAttribute('open','');
 }
 await expect(page.getByText('Salário mensal contratual',{exact:true})).toHaveCount(2);
 const listing=page.getByRole('button',{name:'Listar para venda',exact:true}).first();await listing.click();await expect(listing).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Mercado',exact:true}).click();
 const market=page.getByRole('region',{name:'Mercado contratual',exact:true});
 await market.getByRole('button',{name:'Agentes Livres',exact:true}).click();await expect(market.getByText('Nenhum agente livre corresponde aos filtros no registro atual.')).toBeVisible();
 await market.getByRole('button',{name:'Empréstimos',exact:true}).click();await expect(market.getByRole('heading',{name:'Empréstimos recebidos',exact:true})).toBeVisible();
 await market.getByRole('button',{name:'Mercado',exact:true}).click();await market.getByRole('button',{name:/^Propor contrato a /}).first().click();
 const form=market.getByRole('form',{name:/^Proposta para /});await form.getByLabel('Taxa de compra (R$)',{exact:true}).fill('1');await form.getByLabel('Salário mensal (R$)',{exact:true}).fill('1000');await form.getByRole('button',{name:'Enviar proposta',exact:true}).click();
 await market.getByRole('button',{name:/^Negociações Pendentes/}).click();await expect(market.getByText('Aguardando clube',{exact:true})).toBeVisible();
 const state=await save(page);expect(state.origin.rulesVersion).toBe('ux-stadium-setpieces-1');expect(state.market.negotiations).toHaveLength(1);expect(Object.values(state.market.listings)).toContain('sale');
 await page.setViewportSize({width:375,height:812});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:test.info().outputPath('market-375.png'),fullPage:true});
 await page.getByRole('button',{name:'Ativar modo claro',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
 page.once('dialog',d=>d.accept());await page.locator('input[type=file]').setInputFiles({name:'market-v4.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(state))});await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');expect(await save(page)).toEqual(state);expect(errors).toEqual([]);
});
