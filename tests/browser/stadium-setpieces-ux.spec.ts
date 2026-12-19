import { test, expect, type Page } from '@playwright/test';
import { calendarDataset } from '../helpers/calendarDataset';
import { validateDataPackage } from '../../src/domain/dataset';
import {
  acknowledgeCalendarEvent, advanceDay, calendarPauseReason, createCalendarCareer,
} from '../../src/domain/calendar';
import type { CalendarCareer } from '../../src/domain/calendarTypes';
import { calendarCash, stadiumExpansionOptions, startStadiumExpansion } from '../../src/domain/calendarEconomy';
import { decodeCalendarSave, encodeCalendarSave } from '../../src/domain/calendarSave';
import { acknowledgeProfessional, respondJobOffer } from '../../src/domain/managerCareer';
import { respondMarket } from '../../src/domain/negotiation';
import { advanceCalendarToMatch, finishCalendarMatchdayUI } from './calendarDecisions';

// A source-only synthetic package: no injected money, forged save state, private
// fixtures or generated packages. Three-letter synthetic nationalities satisfy
// the schema without enough compatriots to create unrelated national fixtures.
function uxPackage(playerCount = 24, matchDate = '2027-01-03') {
  const pack = calendarDataset(6);
  pack.clubs = pack.clubs.slice(0, 2);
  for (const [clubIndex, club] of pack.clubs.entries()) {
    const templates = club.players;
    club.capacity = 12000;
    club.players = Array.from({ length: playerCount }, (_, index) => {
      const template = templates[index < 16 ? index : 2 + (index - 16) % 14];
      const nationality = clubIndex * playerCount + index;
      return {
        ...template, id: `${club.id}:ux-${index}`, name: `Atleta UX ${clubIndex}-${String(index).padStart(2, '0')}`,
        country: `A${String.fromCharCode(65 + Math.floor(nationality / 26))}${String.fromCharCode(65 + nationality % 26)}`,
        overall: 99,
      };
    });
  }
  pack.source.selectedClubCount = 2;
  pack.source.selectedPlayerCount = playerCount * 2;
  pack.competitions = [{
    ...pack.competitions[0], clubIds: pack.clubs.map(club => club.id), doubleRound: false,
    promotionSlots: 0, relegationSlots: 0, schedule: { dates: [matchDate] },
  }];
  return validateDataPackage(pack);
}

async function routePackage(page: Page, pack: ReturnType<typeof uxPackage>) {
  await page.route('**/dados/manifest.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({
    version: 1, packages: [{ id: pack.namespace, namespace: pack.namespace, path: 'test-ux-stadium.json', name: 'Fixture UX sintética' }],
  }) }));
  await page.route('**/dados/test-ux-stadium.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(pack) }));
}
async function start(page: Page, pack = uxPackage()) {
  await routePackage(page, pack);
  await page.goto('/');
  await page.locator('input[name=club]').first().check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.locator('.squad-pitch-token')).toHaveCount(11);
  return pack;
}
async function save(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await pending).createReadStream()) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as CalendarCareer;
}
async function load(page: Page, text: string) {
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({ name: 'synthetic-ux-v4.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.', { timeout: 30000 });
}
const formatted = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value);
const civil = (date: string) => date.split('-').reverse().join('/');

function clearDecisions(career: CalendarCareer): CalendarCareer {
  for (let guard = 0; guard < 50; guard++) {
    const reason = calendarPauseReason(career);
    if (reason?.type !== 'decision') return career;
    if (!reason.eventId) throw new Error('Public decision lacks its event identifier.');
    const managerId = reason.managerId ?? career.humanManagers[0].id;
    const manager = career.humanManagers.find(candidate => candidate.id === managerId);
    if (!manager?.clubId) throw new Error('Fixture manager unexpectedly unemployed.');
    const actor = { managerId, clubId: manager.clubId };
    if (reason.decisionKind === 'notice') career = acknowledgeProfessional(career, managerId, reason.eventId);
    else if (reason.decisionKind === 'employment') career = respondJobOffer(career, managerId, reason.eventId, false);
    else if (reason.decisionKind === 'market') career = respondMarket(career, actor, reason.eventId.slice('negotiation:'.length), 'reject');
    else career = acknowledgeCalendarEvent(career, actor, reason.eventId);
  }
  throw new Error('Public decision loop exceeded its fixture bound.');
}

test('UX: fullscreen, native pregame moves, manual/Auto takers and mobile themes', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  const pack = await start(page);
  const initial = await save(page);
  expect(initial.origin.rulesVersion).toBe('ux-stadium-setpieces-1');
  const shell = await page.locator('.app-shell').boundingBox();
  expect(shell).not.toBeNull();
  expect(shell!.x).toBe(0);
  expect(shell!.width).toBe(1440);

  const keeper = page.locator('.squad-pitch-token[data-slot="0"]');
  const outgoingId = (await keeper.getAttribute('data-player-id'))!;
  const incomingId = pack.clubs[0].players.find(player => player.position === 'GK' && player.id !== outgoingId)!.id;
  await page.locator(`.bench-player[data-player-id="${incomingId}"]`).dragTo(keeper);
  await expect(keeper).toHaveAttribute('data-player-id', incomingId);
  await expect(page.locator(`.bench-player[data-player-id="${outgoingId}"]`)).toHaveCount(1);
  await expect(page.locator('.squad-pitch-token')).toHaveCount(11);

  const movedToken = page.locator('.squad-pitch-token[data-slot="1"]');
  const movedId = await movedToken.getAttribute('data-player-id');
  await movedToken.dragTo(page.locator('.ux-anchor-target[data-anchor-id="wb-l"]'));
  await expect(movedToken).toHaveAttribute('data-anchor-id', 'wb-l');
  await expect(movedToken).toHaveAttribute('data-player-id', movedId!);
  const moved = await save(page);
  expect(moved.managerStates['manager-1'].lineup[0]).toBe(incomingId);
  expect(moved.managerStates['manager-1'].tactics.anchors![1]).toBe('wb-l');
  expect(moved.players).toEqual(initial.players);

  await page.getByText('Cobradores', { exact: true }).click();
  const manualId = moved.managerStates['manager-1'].lineup[9];
  for (const label of ['Pênaltis', 'Faltas', 'Escanteios']) await page.getByLabel(label, { exact: true }).selectOption(manualId);
  const manual = await save(page);
  expect(manual.managerStates['manager-1'].setPieceTakers).toEqual({ penalty: manualId, freeKick: manualId, corner: manualId });
  await page.getByLabel('Pênaltis', { exact: true }).selectOption('');
  const automatic = await save(page);
  expect(automatic.managerStates['manager-1'].setPieceTakers).toEqual({ penalty: null, freeKick: manualId, corner: manualId });

  await page.setViewportSize({ width: 375, height: 812 });
  for (const theme of ['dark', 'light'] as const) {
    if (theme === 'light') await page.getByRole('button', { name: 'Ativar modo claro', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const name of ['Elenco & Tática', 'Mercado', 'Finanças']) {
      await page.getByRole('navigation', { name: 'Telas da carreira' }).getByRole('button', { name, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}, ${theme}, 375px`).toBe(true);
    }
  }
  await load(page, JSON.stringify(automatic));
  expect(await save(page)).toEqual(automatic);
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await page.getByText('Cobradores', { exact: true }).click();
  await expect(page.getByLabel('Pênaltis', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Faltas', { exact: true })).toHaveValue(manualId);
  expect(errors).toEqual([]);
});

test('UX: live native drop makes one atomic substitution, pauses and persists taker command', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  const pack = await start(page);
  await advanceCalendarToMatch(page);
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await expect(page.locator('.matchday-shell')).toBeVisible();
  await expect(page.locator('.main-nav')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCount(0);
  // Shortcuts apply only outside interactive controls; press on the real main.
  const main = page.locator('.matchday-shell');
  await main.click({ position: { x: 2, y: 2 } });
  const speed = page.getByLabel('Velocidade da simulação', { exact: true });
  for (const [key, value] of [['1', '1'], ['2', '2'], ['3', '4'], ['4', '8']]) {
    await page.keyboard.press(key);
    await expect(speed).toHaveValue(value);
  }
  await page.keyboard.press('1');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeVisible();
  const controls = page.locator('.live-decisions');
  await expect(controls.getByText(/Substituições: 0\/5/)).toBeVisible();
  const keeperIds = pack.clubs[0].players.filter(player => player.position === 'GK').map(player => player.id);
  // Read the actual bench DOM: the source starter may differ after real training.
  const reserveIds = await page.locator('.ux-live-reserve[data-live-player-id]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-live-player-id')));
  const reserveKeeper = keeperIds.find(id => reserveIds.includes(id));
  expect(reserveKeeper).toBeTruthy();
  const outgoingId = keeperIds.find(id => id !== reserveKeeper)!;
  const incoming = page.locator(`.ux-live-reserve[data-live-player-id="${reserveKeeper}"]`);
  const outgoing = page.locator(`.pitch-token[data-live-player-id="${outgoingId}"]`);
  await expect(incoming).toHaveAttribute('draggable', 'true');
  await expect(outgoing).toBeVisible();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await incoming.dragTo(outgoing);
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeVisible();
  await expect(controls.getByText(/Substituições: 1\/5/)).toBeVisible();
  await expect(page.locator(`.pitch-token[data-live-player-id="${reserveKeeper}"]`)).toBeVisible();
  await expect(page.locator(`.pitch-token[data-live-player-id="${outgoingId}"]`)).toHaveCount(0);
  await expect(page.locator(`.ux-live-reserve[data-live-player-id="${outgoingId}"]`)).toHaveCount(0);
  await expect(controls.locator('.coach-rosters-removed')).toContainText('não pode retornar');
  const moving = page.locator(`.ux-live-side[data-club-id="${pack.clubs[0].id}"] .pitch-token[data-anchor-id="fb-l"]`);
  const movingId = (await moving.getAttribute('data-live-player-id'))!;
  await moving.dragTo(page.locator(`.ux-live-side[data-club-id="${pack.clubs[0].id}"] .ux-live-anchor[data-anchor-id="wb-l"]`));
  await expect(page.locator(`.pitch-token[data-live-player-id="${movingId}"]`)).toHaveAttribute('data-anchor-id', 'wb-l');
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeVisible();
  await expect(controls.getByText(/Substituições: 1\/5/)).toBeVisible();
  // An unrelated outfield name remains available for a manual live preference.
  await controls.getByText('Cobradores', { exact: true }).click();
  const taker = controls.getByLabel('Pênaltis', { exact: true });
  await expect(taker).toBeVisible();
  await expect(taker.locator('option[value=""]')).toHaveCount(1);
  await expect(taker.locator('option')).not.toHaveCount(1);
  const takerId = await taker.locator('option').evaluateAll(options => (options as HTMLOptionElement[]).find(option => option.value && !option.disabled)?.value);
  expect(takerId).toBeTruthy();
  await taker.selectOption(takerId!);
  await expect(taker).toHaveValue(takerId!);
  await expect(controls.getByText(/Substituições: 1\/5/)).toBeVisible();
  await finishCalendarMatchdayUI(page);
  const played = await save(page);
  const decisions = played.transitions.flatMap(transition => transition.type === 'matchday' ? transition.decisions : []);
  expect(decisions.filter(decision => decision.command.type === 'substitute' && decision.command.outgoingId === outgoingId && decision.command.incomingId === reserveKeeper)).toHaveLength(1);
  expect(decisions.some(decision => decision.command.type === 'tactics' && decision.command.setPieceTakers?.penalty === takerId)).toBe(true);
  expect(decisions.some(decision => decision.command.type === 'tactics' && decision.command.moveSlot?.anchorId === 'wb-l')).toBe(true);
  await load(page, JSON.stringify(played));
  expect(await save(page)).toEqual(played);
  expect(errors).toEqual([]);
});

test('UX: stadium cancellation, upfront debit, real progress and publicly completed save', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const pack = await start(page, uxPackage(24, '2027-04-15'));
  const before = await save(page);
  const actor = { managerId: before.humanManagers[0].id, clubId: before.humanManagers[0].clubId! };
  const quote = stadiumExpansionOptions(before, actor.clubId).find(option => option.size === 'small')!;
  expect(quote.allowed).toBe(true);
  await page.getByRole('button', { name: 'Finanças', exact: true }).click();
  const stadium = page.locator('.ux-stadium-card');
  await expect(stadium.getByRole('heading', { name: 'Estádio & Ampliação', exact: true })).toBeVisible();
  await expect(stadium.getByRole('button', { name: /^Iniciar ampliação / })).toHaveCount(3);
  const small = stadium.getByRole('button', { name: 'Iniciar ampliação pequena', exact: true });
  page.once('dialog', dialog => dialog.dismiss());
  await small.click();
  expect(await save(page)).toEqual(before);
  page.once('dialog', dialog => dialog.accept());
  await small.click();
  const active = await save(page);
  expect(active.stadiumProjects).toHaveLength(1);
  const project = active.stadiumProjects![0];
  expect(project.status).toBe('active');
  expect(calendarCash(active, actor.clubId)).toBe(calendarCash(before, actor.clubId) - quote.cost);
  expect(active.management.economy.clubs[actor.clubId].stadiumCapacity).toBe(12000);
  expect(active.management.economy.ledger.filter(entry => entry.type === 'stadium')).toHaveLength(1);
  const progress = stadium.getByRole('region', { name: 'Obra de estádio em andamento', exact: true });
  await expect(progress).toContainText(`capacidade final ${formatted(project.targetCapacity)}`);
  await expect(progress.locator(`time[datetime="${project.completionDate}"]`)).toHaveText(civil(project.completionDate));
  for (const button of await stadium.getByRole('button', { name: /^Iniciar ampliação / }).all()) await expect(button).toBeDisabled();
  await load(page, JSON.stringify(active));
  expect(await save(page)).toEqual(active);

  // Build an independent, legitimate completion by public calendar transitions.
  // No direct currentDate, capacity, project-status or ledger mutation is used.
  let completed = createCalendarCareer(pack, actor.clubId, 4, 'Treinador UX sintético', {}, 'ux-stadium-setpieces-1');
  completed = startStadiumExpansion(completed, actor, 'small');
  const completionDate = completed.stadiumProjects![0].completionDate;
  for (let day = 0; completed.currentDate < completionDate && day < 100; day++) completed = advanceDay(clearDecisions(completed));
  expect(completed.currentDate).toBe(completionDate);
  expect(completed.stadiumProjects![0].status).toBe('completed');
  const encoded = encodeCalendarSave(completed);
  expect(decodeCalendarSave(encoded)).toEqual(completed);
  await load(page, encoded);
  await page.getByRole('button', { name: 'Finanças', exact: true }).click();
  await expect(stadium.locator('.ux-stadium-completed')).toContainText(`Ampliação concluída em ${civil(completionDate)}`);
  await expect(stadium.locator('.ux-stadium-completed')).toContainText(`capacidade entregue ${formatted(quote.targetCapacity)}`);
  await expect(stadium.locator('dl > div').filter({ has: page.getByText('Capacidade atual', { exact: true }) }).locator('dd')).toHaveText(`${formatted(quote.targetCapacity)} lugares`);
  await expect(stadium.getByRole('region', { name: 'Obra de estádio em andamento', exact: true })).toHaveCount(0);
  expect((await save(page)).management.economy.clubs[actor.clubId].stadiumCapacity).toBe(quote.targetCapacity);
  expect(errors).toEqual([]);
});

test('UX: market pages are bounded at 50 and filters reset on import and new career', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await start(page, uxPackage(70));
  const initial = await save(page);
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  const market = page.getByRole('region', { name: 'Mercado contratual', exact: true });
  const pages = market.getByRole('navigation', { name: 'Páginas do mercado contratual', exact: true });
  const rows = market.locator('.market-results tbody tr');
  await expect(rows).toHaveCount(50);
  await expect(pages.getByRole('status')).toHaveText('Exibindo 1–50 de 70');
  await pages.getByRole('button', { name: 'Próxima', exact: true }).click();
  await expect(rows).toHaveCount(20);
  await expect(pages.getByRole('status')).toHaveText('Exibindo 51–70 de 70');
  await expect(pages.getByRole('button', { name: 'Próxima', exact: true })).toBeDisabled();
  const search = market.getByLabel('Pesquisar jogador no mercado contratual', { exact: true });
  await search.fill('Atleta UX 1-00');
  await expect(rows).toHaveCount(1);
  await expect(pages.getByRole('status')).toHaveText('Exibindo 1–1 de 1');
  await expect(pages.getByText('Página 1 de 1', { exact: true })).toBeVisible();
  await search.fill('');
  await expect(rows).toHaveCount(50);
  await pages.getByRole('button', { name: 'Próxima', exact: true }).click();
  await market.getByLabel('Posição no mercado contratual', { exact: true }).selectOption('GK');
  await expect(rows).toHaveCount(2);
  await expect(pages.getByText('Página 1 de 1', { exact: true })).toBeVisible();
  await market.getByLabel('Ordenar mercado contratual', { exact: true }).selectOption('age-desc');
  await search.fill('Atleta UX');
  await load(page, JSON.stringify(initial));
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(market.getByLabel('Posição no mercado contratual', { exact: true })).toHaveValue('');
  await expect(market.getByLabel('Ordenar mercado contratual', { exact: true })).toHaveValue('name-asc');
  await expect(rows).toHaveCount(50);
  await expect(pages.getByRole('status')).toHaveText('Exibindo 1–50 de 70');
  await search.fill('Nenhum atleta com este nome');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Nova carreira', exact: true }).click();
  await page.locator('input[name=club]').first().check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await page.getByRole('button', { name: 'Mercado', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(rows).toHaveCount(50);
  await expect(pages.getByRole('status')).toHaveText('Exibindo 1–50 de 70');
  expect(errors).toEqual([]);
});
