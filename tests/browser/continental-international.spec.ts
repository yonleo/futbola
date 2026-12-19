import { test, expect, type Page } from '@playwright/test';
import { advanceDay, calendarPauseReason, createCalendarCareer } from '../../src/domain/calendar';
import type { CalendarCareer } from '../../src/domain/calendarTypes';
import { decodeCalendarSave, encodeCalendarSave } from '../../src/domain/calendarSave';
import { mergeDataPackages, type PackageManifest } from '../../src/domain/dataset';
import type { ModernDataset, Position } from '../../src/domain/types';

// Stage B uses only public synthetic packages and public career/save APIs.
// Never replace installed packages, inject React state, or migrate a staff save.
function syntheticWorld() {
  const definitions = [
    { namespace: 'international-bra', country: 'BRA', name: 'Brasil de teste B' },
    { namespace: 'international-arg', country: 'ARG', name: 'Argentina de teste B' },
  ];
  const packs: ModernDataset[] = definitions.map(definition => {
    const clubs = Array.from({ length: 4 }, (_, index) => {
      const id = `${definition.namespace}:club-${index}`;
      // A stronger first club guarantees real human-club call-ups without flags,
      // patched RNG, modified medical state or a fabricated selection roster.
      const level = index === 0 ? 80 : 50;
      return {
        id, name: `${definition.name} Clube ${index}`, country: definition.country,
        state: '', sourceLevel: 10, reputation: 5, stadium: `Campo sintético ${index}`, capacity: 10000,
        players: Array.from({ length: 24 }, (_, p) => ({
          id: `${id}:player-${p}`, clubId: id, name: `${definition.country} Atleta ${index}-${p}`,
          position: (p < 3 ? 'GK' : p < 9 ? 'CB' : p < 13 ? 'FB' : p < 19 ? 'MF' : 'FW') as Position,
          side: 'B' as const, age: 24, country: definition.country, potential: 8,
          sourceStarter: p === 0 || p >= 3 && p < 13, traits: [], overall: level,
          attributes: { passing: level, finishing: level, defending: level, goalkeeping: level, stamina: level },
        })),
      };
    });
    return {
      schemaVersion: 2, namespace: definition.namespace,
      source: { name: 'Fonte sintética internacional B', version: '1', importedAt: '2026-12-18T00:00:00.000Z', selectedClubCount: 4, selectedPlayerCount: 96 },
      clubs,
      competitions: [{
        id: `${definition.namespace}:league`, name: `${definition.name} Liga`, tier: 1,
        country: definition.country, region: 'CONMEBOL', season: 2027, selection: 'Fixture sintética B',
        format: 'league', scope: 'club', doubleRound: false, promotionSlots: 0, relegationSlots: 0,
        clubIds: clubs.map(club => club.id), schedule: { dates: ['2027-04-11', '2027-04-18', '2027-04-25'] },
      }],
    };
  });
  const manifest: PackageManifest = {
    version: 1,
    packages: definitions.map((definition, index) => ({
      id: definition.namespace, namespace: definition.namespace, name: definition.name,
      country: definition.country, region: 'CONMEBOL', path: `synthetic-b/${definition.namespace}.json`,
      clubCount: 4, playerCount: 96, competitionCount: 1,
      divisions: [{ id: packs[index].competitions[0].id, name: packs[index].competitions[0].name, tier: 1, clubCount: 4 }],
    })),
  };
  return { packs, manifest };
}

async function routeWorld(page: Page) {
  const world = syntheticWorld();
  const requests: string[] = [];
  await page.route('**/dados/**/*.json', async route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    if (path === '/dados/manifest.json') {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(world.manifest) });
      return;
    }
    const index = world.manifest.packages.findIndex(entry => path === `/dados/${entry.path}`);
    if (index < 0) {
      await route.fulfill({ status: 404, body: 'Unexpected international B package request' });
      return;
    }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(world.packs[index]) });
  });
  return { ...world, requests };
}

async function downloadCareer(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const chunks: Buffer[] = [];
  for await (const chunk of await (await pending).createReadStream()) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString('utf8');
  return { text, career: decodeCalendarSave(text) };
}

async function uploadCareer(page: Page, text: string, replace: boolean) {
  if (replace) page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type=file]').setInputFiles({
    name: 'synthetic-global-b-v4.json', mimeType: 'application/json', buffer: Buffer.from(text),
  });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
}

async function competitionsTab(page: Page, tab: 'Continentais' | 'Seleções') {
  await page.getByRole('button', { name: 'Campeonatos & Ligas', exact: true }).click();
  const button = page.getByRole('button', { name: tab, exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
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
  await page.setViewportSize({ width: 1280, height: 720 });
}

test('global B: seleção multipacote cria continentais com grupos e seleções reais, sem migrar saves', async ({ page }) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const world = await routeWorld(page);
  await page.goto('/');
  const panel = page.getByRole('region', { name: 'Ligas / Países Ativos', exact: true });
  await expect(panel.getByRole('checkbox')).toHaveCount(2);
  expect(world.requests.every(path => path === '/dados/manifest.json')).toBe(true);
  await panel.getByRole('button', { name: 'América do Sul', exact: true }).click();
  await expect(panel).toContainText('2 países selecionados · 8 clubes · 192 jogadores');
  await panel.getByRole('button', { name: 'Carregar seleção', exact: true }).click();
  await expect(page.getByRole('radio')).toHaveCount(8);
  await page.locator(`input[value="${world.packs[0].clubs[0].id}"]`).check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Avançar Calendário', exact: true })).toBeVisible();

  const initial = await downloadCareer(page);
  expect(initial.career.origin.rulesVersion).toBe('ux-stadium-setpieces-1');
  expect(initial.career.origin.clubs).toHaveLength(8);
  expect(initial.career.origin.competitions).toHaveLength(2);
  expect(initial.career.global?.model).toBe('global-competitions-1');
  expect(initial.career.international?.teams.map(team => team.country).sort()).toEqual(['ARG', 'BRA']);
  expect(initial.career.humanManagers.every(manager => !manager.clubId?.startsWith('nt:'))).toBe(true);
  const continental = initial.career.global!.competitions.find(competition => competition.format === 'group-knockout');
  expect(continental, 'Available CONMEBOL clubs create a genuine grouped continental').toBeDefined();
  const state = initial.career.competitionStates.find(item => item.competitionId === continental!.id)!;
  expect(state.groups!.length).toBeGreaterThan(0);

  await competitionsTab(page, 'Continentais');
  await page.locator('#calendar-competition-picker').selectOption(continental!.id);
  await expect(page.getByRole('heading', { name: 'Fase de grupos', exact: true })).toBeVisible();
  const names = new Map(initial.career.origin.clubs.map(club => [club.id, club.name]));
  for (const group of state.groups!) {
    const section = page.getByRole('region', { name: `Grupo ${group.id}`, exact: true });
    await expect(section.getByRole('table')).toBeVisible();
    await expect(section.getByRole('row')).toHaveCount(group.clubIds.length + 1);
    for (const id of group.clubIds) await expect(section).toContainText(names.get(id)!);
  }
  await expect(page.getByRole('table', { name: `Partidas de ${continental!.name}`, exact: true })).toContainText('A jogar');
  await mobileThemes(page);

  await competitionsTab(page, 'Seleções');
  const national = initial.career.international!;
  const comp = national.competitions[0];
  await page.locator('#calendar-competition-picker').selectOption(comp.id);
  const games = page.getByRole('table', { name: `Partidas de ${comp.name}`, exact: true });
  for (const team of national.teams) await expect(games).toContainText(team.name);
  await expect(games).not.toContainText('nt:');
  await expect(page.getByRole('region', { name: 'Convocações', exact: true })).toContainText('Nenhuma convocação registrada.');
  await uploadCareer(page, initial.text, true);
  expect((await downloadCareer(page)).career).toEqual(initial.career);
  expect(errors).toEqual([]);
});

test('global B: janela FIFA simula seleções por IA, mostra convocações/ausência e reexecuta save v4', async ({ page }) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const world = await routeWorld(page);
  const pack = mergeDataPackages(world.packs);
  let career: CalendarCareer = createCalendarCareer(pack, pack.clubs[0].id, 20270320, 'Treinador sintético B', {
    seasonStartDate: '2027-03-20',
  }, 'global-competitions-1');
  // Only public transitions advance time. No edited dates, call-ups or results;
  // a fresh March career avoids simulating eleven browser weeks to reach FIFA.
  for (const target of ['2027-03-21', '2027-03-22']) {
    expect(calendarPauseReason(career), 'No human club game or decision before this public daily step').toBeNull();
    career = advanceDay(career);
    expect(career.currentDate).toBe(target);
  }
  const national = career.international!;
  expect(national.callUps).toHaveLength(2);
  expect(Object.keys(national.results).length).toBeGreaterThan(0);
  expect(Object.values(national.stats).some(stats => stats.minutes > 0)).toBe(true);
  const call = national.callUps.find(item => item.teamId === 'nt:BRA')!;
  const calledHuman = pack.clubs[0].players.find(player => call.playerIds.includes(player.id));
  expect(calledHuman).toBeDefined();
  const ownership = career.market!.contracts[calledHuman!.id].ownerClubId;
  expect(ownership).toBe(pack.clubs[0].id);
  const text = encodeCalendarSave(career);
  expect(decodeCalendarSave(text)).toEqual(career);

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Ligas / Países Ativos', exact: true })).toBeVisible();
  await uploadCareer(page, text, false);
  expect(world.requests.every(path => path === '/dados/manifest.json')).toBe(true);
  await competitionsTab(page, 'Seleções');
  const playedFixture = national.fixtures.find(fixture => !!national.results[fixture.id])!;
  const comp = national.competitions.find(item => item.id === playedFixture.competitionId)!;
  const result = national.results[playedFixture.id];
  await page.locator('#calendar-competition-picker').selectOption(comp.id);
  const games = page.getByRole('table', { name: `Partidas de ${comp.name}`, exact: true });
  await expect(games).toContainText(`${result.homeGoals} × ${result.awayGoals}`);
  for (const team of national.teams) await expect(games).toContainText(team.name);
  await expect(games).not.toContainText('nt:');
  const callUps = page.getByRole('region', { name: 'Convocações', exact: true });
  const calledTeam = national.teams.find(team => team.id === call.teamId)!;
  await callUps.locator('summary').filter({ hasText: `${calledTeam.name} ·` }).click();
  await expect(callUps.getByText(calledHuman!.name, { exact: true })).toBeVisible();
  await mobileThemes(page);

  await page.getByRole('button', { name: 'Elenco & Tática', exact: true }).click();
  const roster = page.getByRole('region', { name: 'Elenco', exact: true });
  const row = roster.getByRole('row').filter({ hasText: calledHuman!.name });
  await expect(row.getByTitle('Ausente a serviço da seleção', { exact: true })).toHaveText('Convocado');
  const saved = await downloadCareer(page);
  expect(saved.career).toEqual(career);
  expect(saved.career.market!.contracts[calledHuman!.id].ownerClubId).toBe(ownership);
  await uploadCareer(page, saved.text, true);
  expect((await downloadCareer(page)).career).toEqual(career);
  expect(errors).toEqual([]);
});
