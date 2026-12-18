import { expect, type Page } from '@playwright/test';
import { returnFromSummary } from './legacyCareer';

// Quick simulation can stop at a real medical decision instead of completing.
// Resolve each pause with an eligible substitute (or explicitly play with fewer
// players when none exists), then require the actual summary before returning.
export async function finishCalendarMatchdayUI(page: Page, returnToMenu = true) {
  const summary = page.getByRole('heading', { name: 'Resumo Final da Rodada', exact: true });
  const medical = page.getByRole('alert', { name: 'Pausa médica', exact: true });
  const finish = page.getByRole('button', { name: 'Simular Restante', exact: true });
  for (let interruptions = 0; interruptions < 30; interruptions++) {
    await expect(summary.or(medical).or(finish).first()).toBeVisible({ timeout: 30000 });
    if (await summary.isVisible()) {
      if (returnToMenu) await returnFromSummary(page);
      return;
    }
    if (await medical.isVisible()) {
      await expect(finish).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Avançar minuto', exact: true })).toBeDisabled();
      const choose = medical.getByRole('button', { name: 'Escolher substituto', exact: true });
      if (await choose.isVisible()) {
        await choose.click();
        const controls = page.locator('.live-decisions');
        const incoming = controls.locator('select[id$="-incoming"]');
        const eligible = await incoming.locator('option').evaluateAll(options =>
          (options as HTMLOptionElement[]).find(option => option.value && !option.disabled)?.value);
        expect(eligible, 'Medical pause offers a real eligible substitute').toBeTruthy();
        await incoming.selectOption(eligible!);
        await controls.getByRole('button', { name: 'Confirmar substituição', exact: true }).click();
      } else {
        await medical.getByRole('button', { name: 'Continuar com um a menos', exact: true }).click();
      }
      await expect(medical).toHaveCount(0);
    }
    await expect(finish).toBeEnabled();
    page.once('dialog', dialog => dialog.accept());
    await finish.click();
  }
  throw new Error('Matchday did not reach its summary after 30 medical decisions.');
}

// Keep the real manager-career flow: resolve interruptions through their UI,
// never by changing saves, dismissing domain pauses, or using an older ruleset.
export async function advanceCalendarToMatch(page: Page) {
  const primary = page.locator('.topbar .main-action');
  for (let decisions = 0; decisions < 100; decisions++) {
    await expect(primary).toBeVisible({ timeout: 30000 });
    const action = (await primary.innerText()).replace('▶', '').trim();
    if (action === 'Jogar rodada' && await primary.isDisabled()) {
      // Daily training can leave a starter medically unavailable. Use the same
      // eligible-player selection as the manager, without authorizing sacrifice.
      await expect(page.locator('#round-lineup-error')).toContainText('Há atleta afastado ou em transição');
      await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
      await page.getByRole('button', { name: 'Autoescalar', exact: true }).click();
    }
    await expect(primary).toBeEnabled();
    if (action === 'Jogar rodada') return;
    if (action === 'Avançar Calendário') {
      await primary.click();
      await expect(primary).toBeVisible({ timeout: 30000 });
      continue;
    }
    if (action === 'Ver proposta de trabalho' || action === 'Ver aviso profissional') {
      await primary.click();
      const panel = page.locator('#manager-career-panel');
      const response = panel.getByRole('button', {
        name: action === 'Ver proposta de trabalho' ? 'Recusar proposta' : 'Reconhecer aviso', exact: true,
      }).first();
      await expect(response).toBeVisible();
      await response.click();
      continue;
    }
    if (action === 'Revisar negociação') {
      await primary.click();
      const market = page.getByRole('region', { name: 'Mercado contratual', exact: true });
      await market.getByRole('button', { name: /^Negociações Pendentes/ }).click();
      // Refuse the actual pending player negotiation rather than acknowledging
      // its mandatory decision as though it were an informational notice.
      const pending = market.getByRole('region', { name: 'Negociações Pendentes', exact: true });
      const decision = pending.locator('.market-player-sheet').filter({
        has: page.getByRole('button', { name: /^(Aceitar termos de |Melhorar proposta de )/ }),
      }).first();
      const response = decision.getByRole('button', { name: /^Recusar proposta de / });
      await expect(response).toBeVisible();
      await response.click();
      continue;
    }
    if (action === 'Reconhecer evento') {
      await primary.click();
      continue;
    }
    throw new Error(`Unexpected calendar interruption before match: ${action}`);
  }
  throw new Error('Calendar did not reach the next match after 100 advances/decisions.');
}
