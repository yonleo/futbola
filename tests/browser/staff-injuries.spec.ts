import { test, expect, type Page } from '@playwright/test';
import { calendarDataset } from '../helpers/calendarDataset';
import { acknowledgeCalendarEvent, advanceDay, calendarClubFinance, calendarPauseReason, createCalendarCareer, finishCalendarMatchday, startCalendarMatchday } from '../../src/domain/calendar';
import { decodeCalendarSave, encodeCalendarSave } from '../../src/domain/calendarSave';
import type { CalendarCareer } from '../../src/domain/calendarTypes';
import { acknowledgeProfessional, respondJobOffer } from '../../src/domain/managerCareer';
import { respondMarket } from '../../src/domain/negotiation';
import { assistantAdvice, applyAssistantSuggestion } from '../../src/domain/assistantAdvice';
import { injuryStatus } from '../../src/domain/injuries';
import { STAFF_ATTRIBUTES, STAFF_ROLES, staffFor, staffOffer } from '../../src/domain/staff';
import { advanceCalendarToMatch } from './calendarDecisions';

// Synthetic public inputs only. No injected medical records, edited save fields,
// forced RNG draws, production changes, or private browser/controller state.
function dataset() {
  const pack = calendarDataset(6);
  pack.clubs = pack.clubs.slice(0, 2);
  pack.source.selectedClubCount = 2;
  pack.source.selectedPlayerCount = 32;
  pack.competitions = [{ ...pack.competitions[0], clubIds: pack.clubs.map(c => c.id), doubleRound: false, promotionSlots: 0, relegationSlots: 0, schedule: { dates: ['2027-01-14'] } }];
  return pack;
}
function initial(seed: number) {
  const pack = dataset();
  return createCalendarCareer(pack, pack.clubs[0].id, seed, 'Treinador sintético', undefined, 'staff-injuries-1');
}
function actor(c: CalendarCareer) {
  const manager = c.humanManagers[0];
  if (!manager.clubId) throw new Error('Synthetic manager unexpectedly unemployed');
  return { managerId: manager.id, clubId: manager.clubId };
}
function resolveDecisions(c: CalendarCareer): CalendarCareer {
  for (let count = 0; count < 50; count++) {
    const pause = calendarPauseReason(c);
    if (pause?.type !== 'decision') return c;
    if (!pause.eventId) throw new Error('Decision missing public event id');
    const managerId = pause.managerId ?? c.humanManagers[0].id;
    if (pause.decisionKind === 'notice') c = acknowledgeProfessional(c, managerId, pause.eventId);
    else if (pause.decisionKind === 'employment') c = respondJobOffer(c, managerId, pause.eventId, false);
    else if (pause.decisionKind === 'market') c = respondMarket(c, actor(c), pause.eventId.replace(/^negotiation:/, ''), 'reject');
    else c = acknowledgeCalendarEvent(c, actor(c), pause.eventId);
  }
  throw new Error('Synthetic calendar decisions did not settle');
}
function toDate(c: CalendarCareer, date: string) {
  while (c.currentDate < date) c = advanceDay(resolveDecisions(c));
  return resolveDecisions(c);
}
let doubtfulCache: { career: CalendarCareer; playerId: string } | undefined;
function doubtfulFixture() {
  if (doubtfulCache) return doubtfulCache;
  for (let seed = 1; seed <= 600; seed++) {
    const career = toDate(initial(seed), '2027-01-13');
    const player = career.origin.clubs[0].players.find(p => {
      const record = career.medical!.players[p.id];
      return record.active?.cause === 'training' && injuryStatus(record, career.currentDate) === 'doubtful' && record.active.returnDate > '2027-01-14';
    });
    if (player) {
      // Encoding replays every real reducer transition before upload.
      decodeCalendarSave(encodeCalendarSave(career));
      return doubtfulCache = { career, playerId: player.id };
    }
  }
  throw new Error('No real seeded training injury in transition before Jan 14');
}
let liveCache: CalendarCareer | undefined;
function liveFixture() {
  if (liveCache) return liveCache;
  for (let seed = 1; seed <= 80; seed++) {
    const career = toDate(initial(seed), '2027-01-14');
    const round = finishCalendarMatchday(startCalendarMatchday(career));
    if (round.medicalPause?.canSubstitute) {
      decodeCalendarSave(encodeCalendarSave(career));
      return liveCache = career;
    }
  }
  throw new Error('No real seeded human match injury before full time');
}
async function open(page: Page) {
  const pack = dataset();
  await page.route('**/dados/manifest.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: 1, packages: [{ id: pack.namespace, namespace: pack.namespace, path: 'staff-test.json', name: 'Comissão sintética' }] }) }));
  await page.route('**/dados/staff-test.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(pack) }));
  await page.goto('/');
}
async function upload(page: Page, career: CalendarCareer | string, replace = false) {
  if (replace) page.once('dialog', d => d.accept());
  const text = typeof career === 'string' ? career : encodeCalendarSave(career);
  await page.locator('input[type=file]').setInputFiles({ name: 'synthetic-staff-v4.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
}
async function download(page: Page): Promise<{ text: string; career: CalendarCareer }> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await pending).createReadStream()) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString('utf8');
  return { text, career: decodeCalendarSave(text) };
}
async function roundtrip(page: Page) {
  const saved = await download(page);
  await upload(page, saved.text, true);
  expect((await download(page)).career).toEqual(saved.career);
  return saved.career;
}
async function mobileThemes(page: Page) {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const theme of ['light', 'dark']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) {
      await page.getByRole('button', { name: theme === 'light' ? 'Ativar modo claro' : 'Ativar modo escuro', exact: true }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
}

test('staff: quatro funções e atributos reais, confirmação, multa, pool, contratação, renovação e replay', async ({ page }) => {
  test.setTimeout(150000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const initialCareer = initial(404), a = actor(initialCareer);
  await open(page); await upload(page, initialCareer);
  await page.getByRole('button', { name: 'Comissão Técnica / Staff', exact: true }).click();
  const labels = ['Auxiliar técnico', 'Chefe de observação da base', 'Médico-chefe', 'Preparador físico'];
  for (const [index, role] of STAFF_ROLES.entries()) {
    const member = staffFor(initialCareer, a.clubId, role)!;
    const panel = page.getByRole('region', { name: labels[index], exact: true });
    await expect(panel.getByRole('heading', { name: member.name, exact: true })).toBeVisible();
    // Scope to the incumbent, not the available candidates in collapsed details.
    const attributes = panel.locator('.staff-attributes').first().getByRole('progressbar');
    await expect(attributes).toHaveCount(3);
    for (const [i, key] of STAFF_ATTRIBUTES[role].entries()) await expect(attributes.nth(i)).toHaveAttribute('value', String(member.attributes[key]));
  }
  const panel = page.getByRole('region', { name: labels[0], exact: true });
  const incumbent = staffFor(initialCareer, a.clubId, 'assistant_manager')!;
  await panel.getByRole('button', { name: 'Dispensar profissional', exact: true }).click();
  const confirm = page.getByRole('region', { name: 'Confirmar alteração na comissão', exact: true });
  await expect(confirm).toContainText('multa rescisória');
  expect((await download(page)).career.staff).toEqual(initialCareer.staff);
  await confirm.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await panel.getByRole('button', { name: 'Dispensar profissional', exact: true }).click();
  await confirm.getByRole('button', { name: 'Confirmar dispensa', exact: true }).click();
  await expect(panel.getByText(/Cargo vago/)).toBeVisible();
  const dismissed = (await download(page)).career;
  expect(calendarClubFinance(dismissed, a.clubId).cash).toBe(calendarClubFinance(initialCareer, a.clubId).cash - incumbent.terminationFee);
  expect(dismissed.staff!.pool).toContain(incumbent.id);
  const candidate = dismissed.staff!.pool.map(id => dismissed.staff!.members[id]).filter(m => m.role === 'assistant_manager' && m.id !== incumbent.id).sort((x, y) => x.salaryMonthly - y.salaryMonthly)[0];
  const offer = staffOffer(dismissed, a, candidate.id);
  await panel.getByRole('button', { name: `Contratar ${candidate.name}`, exact: true }).click();
  await confirm.getByRole('button', { name: 'Confirmar contratação', exact: true }).click();
  const hired = (await download(page)).career;
  expect(staffFor(hired, a.clubId, 'assistant_manager')!.id).toBe(candidate.id);
  expect(hired.staff!.pool).not.toContain(candidate.id);
  expect(calendarClubFinance(hired, a.clubId).cash).toBe(calendarClubFinance(dismissed, a.clubId).cash - offer.signingBonus);
  const renewal = staffOffer(hired, a, candidate.id);
  await panel.getByRole('button', { name: 'Renovar contrato', exact: true }).click();
  await confirm.getByRole('button', { name: 'Confirmar renovação', exact: true }).click();
  const renewed = (await download(page)).career;
  expect(staffFor(renewed, a.clubId, 'assistant_manager')!.contractEndSeason).toBe(renewal.contractEndSeason);
  expect(calendarClubFinance(renewed, a.clubId).cash).toBe(calendarClubFinance(hired, a.clubId).cash - renewal.signingBonus);
  await mobileThemes(page); await roundtrip(page);
  expect(errors).toEqual([]);
});

test('auxiliar: aplicar executa exatamente a sugestão exibida sem alterar outros campos', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const career = initial(404), a = actor(career);
  const advice = assistantAdvice(career, a), suggestion = advice.suggestions.find(s => s.action)!;
  expect(suggestion).toBeTruthy();
  const expected = applyAssistantSuggestion(career, a, suggestion.id);
  await open(page); await upload(page, career);
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await page.getByText('Conselhos do auxiliar', { exact: true }).click();
  const panel = page.getByRole('region', { name: 'Análise do auxiliar', exact: true });
  await expect(panel.getByText(suggestion.preview, { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: `Aplicar sugestão: ${suggestion.title}`, exact: true }).click();
  expect((await download(page)).career).toEqual(expected);
  await roundtrip(page); expect(errors).toEqual([]);
});

test('médico: lesão real, ícone/ficha e sacrifício confirmado na véspera persistem até a fixture', async ({ page }) => {
  test.setTimeout(240000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const { career, playerId } = doubtfulFixture(), a = actor(career);
  const player = career.origin.clubs[0].players.find(p => p.id === playerId)!;
  await open(page); await upload(page, career);
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  const row = page.locator('tr.roster-player').filter({ hasText: player.name });
  await expect(row.getByRole('img', { name: 'Em transição médica', exact: true })).toBeVisible();
  await row.getByRole('button', { name: `Expandir detalhes de ${player.name}`, exact: true }).click();
  const details = page.getByRole('region', { name: `Detalhes de ${player.name}`, exact: true });
  await expect(details.getByText(/Previsão médica de alta/)).toBeVisible();
  page.once('dialog', d => d.dismiss());
  await details.getByRole('checkbox', { name: 'Escalar no sacrifício', exact: true }).click();
  await expect(details.getByRole('checkbox')).not.toBeChecked();
  page.once('dialog', d => d.accept());
  await details.getByRole('checkbox', { name: 'Escalar no sacrifício', exact: true }).check();
  await expect(details.getByRole('checkbox')).toBeChecked();
  const authorized = (await download(page)).career;
  const permission = authorized.medical!.players[playerId].sacrifice!;
  expect(permission.managerId).toBe(a.managerId);
  expect(authorized.fixtures.find(f => f.id === permission.fixtureId)!.date).toBe('2027-01-14');
  await advanceCalendarToMatch(page);
  const matchday = (await download(page)).career;
  expect(matchday.currentDate).toBe('2027-01-14');
  expect(matchday.medical!.players[playerId].sacrifice).toEqual(permission);
  expect(injuryStatus(matchday.medical!.players[playerId], matchday.currentDate)).toBe('doubtful');
  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  await expect(details.getByRole('checkbox')).toBeChecked();
  await mobileThemes(page); await roundtrip(page); expect(errors).toEqual([]);
});

for (const response of ['substitute', 'ten'] as const) test(`ao vivo: Simular Restante para na lesão real; resposta ${response} e replay`, async ({ page }) => {
  test.setTimeout(240000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const career = liveFixture();
  const predicted = finishCalendarMatchday(startCalendarMatchday(career));
  const firstPause = predicted.medicalPause!;
  const injured = predicted.matches.find(m => m.fixtureId === firstPause.fixtureId)!;
  const team = injured.state.home.id === firstPause.clubId ? injured.state.home : injured.state.away;
  const player = team.players[firstPause.playerId];
  await open(page); await upload(page, career);
  await page.getByRole('button', { name: 'Jogar rodada', exact: true }).click();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  const banner = page.getByRole('alert', { name: 'Pausa médica', exact: true });
  await expect(banner).toContainText(player.player.name);
  await expect(banner).toContainText(`${firstPause.minute}′`);
  await expect(page.getByRole('button', { name: 'Simular Restante', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeDisabled();
  // Repeated manual stepping is disabled, so the minute cannot silently advance.
  await expect(page.getByRole('button', { name: 'Avançar minuto', exact: true })).toBeDisabled();
  const controls = page.locator('.live-decisions');
  let incomingId: string | undefined;
  if (response === 'substitute') {
    await banner.getByRole('button', { name: 'Escolher substituto', exact: true }).click();
    await expect(controls.locator('select[id$="-outgoing"]')).toHaveValue(player.player.id);
    const input = controls.locator('select[id$="-incoming"]');
    incomingId = await input.locator('option').evaluateAll(options => (options as HTMLOptionElement[]).find(o => o.value && !o.disabled)!.value);
    await input.selectOption(incomingId);
    await controls.getByRole('button', { name: 'Confirmar substituição', exact: true }).click();
    await expect(controls.getByText(/Substituições: 1\/5/)).toBeVisible();
  } else {
    await banner.getByRole('button', { name: 'Continuar com um a menos', exact: true }).click();
    await expect(controls.getByText(/Substituições: 0\/5/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeEnabled();
  }
  await expect(banner).toHaveCount(0);
  for (let interruptions = 0; interruptions < 30; interruptions++) {
    if (await page.getByRole('button', { name: 'Voltar ao Menu Principal', exact: true }).isVisible()) break;
    if (await banner.isVisible()) await banner.getByRole('button', { name: 'Continuar com um a menos', exact: true }).click();
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Simular Restante', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Voltar ao Menu Principal', exact: true }).click();
  const saved = await roundtrip(page);
  const matchday = saved.transitions.find(t => t.type === 'matchday');
  expect(matchday?.type === 'matchday' && matchday.decisions.some(d => d.command.type === 'substitute' && d.command.outgoingId === player.player.id && d.command.incomingId === incomingId)).toBe(response === 'substitute');
  expect(saved.medical!.players[player.player.id].history.some(i => i.cause === 'contact' || i.cause === 'effort')).toBe(true);
  expect(errors).toEqual([]);
});
