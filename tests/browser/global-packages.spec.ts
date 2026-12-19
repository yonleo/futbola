import { test, expect, type Page } from '@playwright/test';
import { calendarDataset } from '../helpers/calendarDataset';
import { createCalendarCareer } from '../../src/domain/calendar';
import { decodeCalendarSave, encodeCalendarSave } from '../../src/domain/calendarSave';
import type { PackageManifest } from '../../src/domain/dataset';
import type { ModernDataset } from '../../src/domain/types';

// Stage A only: public synthetic inputs; no generated packs, personal saves,
// patched reducers, injected controller state or source/schema helpers.
function packageFixture(namespace: string, country: string, name: string): ModernDataset {
  const source = calendarDataset(6);
  const clubs = source.clubs.slice(0, 2).map((club, index) => {
    const id = `${namespace}:club-${index}`;
    return {
      ...club, id, country, name: `${name} Clube ${index}`,
      players: club.players.map((player, p) => ({
        ...player, id: `${id}:player-${p}`, clubId: id, country,
      })),
    };
  });
  return {
    ...source, namespace, clubs,
    source: { ...source.source, selectedClubCount: 2, selectedPlayerCount: 32 },
    competitions: [{
      ...source.competitions[0], id: `${namespace}:division-one`, name: `${name} Divisão 1`,
      country, clubIds: clubs.map(club => club.id), doubleRound: false,
      promotionSlots: 0, relegationSlots: 0, schedule: { dates: ['2027-01-17'] },
    }],
  };
}
function worldFixture() {
  const definitions = [
    { namespace: 'global-bra', country: 'BRA', name: 'Brasil sintético', region: 'CONMEBOL' },
    { namespace: 'global-arg', country: 'ARG', name: 'Argentina sintética', region: 'CONMEBOL' },
    { namespace: 'global-eng', country: 'ENG', name: 'Inglaterra sintética', region: 'UEFA' },
    { namespace: 'global-jpn', country: 'JPN', name: 'Japão sintético', region: 'AFC' },
  ] as const;
  const packs = definitions.map(definition => packageFixture(definition.namespace, definition.country, definition.name));
  const manifest: PackageManifest = {
    version: 1,
    packages: definitions.map((definition, index) => ({
      id: definition.namespace, namespace: definition.namespace, name: definition.name,
      country: definition.country, region: definition.region,
      path: `synthetic/${definition.namespace}.json`,
      clubCount: 2, playerCount: 32, competitionCount: 1,
      divisions: [{ id: packs[index].competitions[0].id, name: packs[index].competitions[0].name, tier: 1, clubCount: 2 }],
    })),
  };
  return { packs, manifest };
}
async function routeCatalog(page: Page, fixture = worldFixture(), invalid?: () => string | undefined) {
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/\/dados\/.*\.json$/.test(path)) requests.push(path);
  });
  await page.route('**/dados/**/*.json', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/dados/manifest.json') {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(fixture.manifest) });
      return;
    }
    const index = fixture.manifest.packages.findIndex(entry => path === `/dados/${entry.path}`);
    if (index < 0) {
      await route.fulfill({ status: 404, body: 'Unexpected synthetic package request' });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      body: invalid?.() === fixture.manifest.packages[index].id ? '{"schemaVersion":2,"clubs":[]}' : JSON.stringify(fixture.packs[index]),
    });
  });
  return {
    ...fixture, requests,
    packageRequests: () => requests.filter(path => path !== '/dados/manifest.json'),
    count: (index: number) => requests.filter(path => path === `/dados/${fixture.manifest.packages[index].path}`).length,
  };
}
const packagePanel = (page: Page) => page.getByRole('region', { name: 'Ligas / Países Ativos', exact: true });
async function expectSelected(page: Page, names: string[]) {
  const boxes = packagePanel(page).getByRole('checkbox');
  const checked = await boxes.evaluateAll(inputs => inputs.filter(input => (input as HTMLInputElement).checked).map(input => input.closest('label')!.textContent!));
  expect(checked).toHaveLength(names.length);
  for (const name of names) expect(checked.some(label => label.startsWith(name))).toBe(true);
}
async function loadSelection(page: Page, clubCount: number) {
  await packagePanel(page).getByRole('button', { name: 'Carregar seleção', exact: true }).click();
  await expect(page.getByRole('radio')).toHaveCount(clubCount);
  await expect(packagePanel(page).getByRole('button', { name: 'Carregar seleção', exact: true })).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
}
async function download(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return decodeCalendarSave(Buffer.concat(chunks).toString('utf8'));
}
async function mobileThemes(page: Page) {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) {
      await page.getByRole('button', { name: theme === 'light' ? 'Ativar modo claro' : 'Ativar modo escuro', exact: true }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
}

test('global A: catálogo primeiro, presets sem downloads, só Brasil e mundo filtrável com nova carreira staff', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const world = await routeCatalog(page);
  const names = world.manifest.packages.map(entry => entry.name);
  await page.goto('/');
  await expect(packagePanel(page)).toBeVisible();
  await expect(packagePanel(page).getByRole('checkbox')).toHaveCount(4);
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(world.requests.length).toBeGreaterThan(0);
  expect(world.requests.every(path => path === '/dados/manifest.json')).toBe(true);
  await expect(packagePanel(page)).toContainText('1 países selecionados · 2 clubes · 32 jogadores');
  const presets = packagePanel(page).getByRole('group', { name: 'Seleções rápidas de ligas', exact: true });
  for (const [preset, selected] of [
    ['América do Sul', names.slice(0, 2)],
    ['América do Sul + Big 5 Europa', names.slice(0, 3)],
    ['Mundo Completo', names],
    ['Só Brasil', names.slice(0, 1)],
  ] as const) {
    await presets.getByRole('button', { name: preset, exact: true }).click();
    await expectSelected(page, [...selected]);
    expect(world.packageRequests()).toEqual([]);
  }
  await mobileThemes(page);
  await loadSelection(page, 2);
  expect(world.count(0)).toBe(1);
  expect([world.count(1), world.count(2), world.count(3)]).toEqual([0, 0, 0]);
  await page.getByRole('radio').first().check();
  await expect(page.getByRole('button', { name: 'Iniciar carreira', exact: true })).toBeEnabled();
  await presets.getByRole('button', { name: 'Mundo Completo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Iniciar carreira', exact: true })).toBeDisabled();
  expect([world.count(1), world.count(2), world.count(3)]).toEqual([0, 0, 0]);
  await loadSelection(page, 8);
  for (let index = 0; index < world.packs.length; index++) expect(world.count(index)).toBeGreaterThan(0);
  await expect(page.getByRole('combobox', { name: 'País', exact: true }).locator('option')).toHaveCount(5);
  await page.getByRole('combobox', { name: 'País', exact: true }).selectOption('ENG');
  await expect(page.getByRole('radio')).toHaveCount(2);
  await page.getByRole('combobox', { name: 'Divisão', exact: true }).selectOption(world.packs[2].competitions[0].id);
  await page.getByLabel('Pesquisar clube', { exact: true }).fill('inglaterra sintetica clube 1');
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(page.getByRole('radio')).toHaveAttribute('value', world.packs[2].clubs[1].id);
  await mobileThemes(page);
  await page.getByRole('radio').check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Avançar Calendário', exact: true })).toBeVisible();
  const career = await download(page);
  expect(career.origin.rulesVersion).toBe('ux-stadium-setpieces-1');
  expect(career.origin.clubs).toHaveLength(8);
  expect(career.humanManagers[0].clubId).toBe(world.packs[2].clubs[1].id);
  expect(career.staff).toBeDefined();
  expect(errors).toEqual([]);
});

test('global A: catálogo adapta presets às regiões instaladas e exige seleção explícita não vazia', async ({ page }) => {
  const fixture = worldFixture();
  fixture.manifest.packages = fixture.manifest.packages.slice(2);
  fixture.packs = fixture.packs.slice(2);
  const world = await routeCatalog(page, fixture);
  await page.goto('/');
  await expect(packagePanel(page)).toBeVisible();
  await expect(packagePanel(page).getByRole('button', { name: 'Só Brasil', exact: true })).toHaveCount(0);
  await expect(packagePanel(page).getByRole('button', { name: 'América do Sul', exact: true })).toHaveCount(0);
  await expect(packagePanel(page).getByRole('button', { name: 'Carregar seleção', exact: true })).toBeDisabled();
  await packagePanel(page).getByRole('button', { name: 'América do Sul + Big 5 Europa', exact: true }).click();
  await expectSelected(page, [fixture.manifest.packages[0].name]);
  const england = packagePanel(page).getByRole('checkbox', { name: /^Inglaterra sintética/ });
  await england.uncheck();
  await expect(packagePanel(page).getByRole('button', { name: 'Carregar seleção', exact: true })).toBeDisabled();
  await england.check();
  expect(world.packageRequests()).toEqual([]);
  await loadSelection(page, 2);
  expect(world.count(0)).toBe(1);
  expect(world.count(1)).toBe(0);
});

test('global A: pacote único continua automático sem alterar o padrão staff', async ({ page }) => {
  const fixture = worldFixture();
  fixture.manifest.packages = fixture.manifest.packages.slice(0, 1);
  fixture.packs = fixture.packs.slice(0, 1);
  const world = await routeCatalog(page, fixture);
  await page.goto('/');
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(packagePanel(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Carregar seleção', exact: true })).toHaveCount(0);
  expect(world.count(0)).toBe(1);
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Iniciar carreira', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Comissão Técnica / Staff', exact: true })).toBeVisible();
  expect((await download(page)).origin.rulesVersion).toBe('ux-stadium-setpieces-1');
});

test('global A: save staff autossuficiente importa antes de selecionar qualquer pacote', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const world = await routeCatalog(page);
  const pack = packageFixture('save-only', 'BRA', 'Save independente');
  const original = createCalendarCareer(pack, pack.clubs[0].id, 404, 'Treinador sintético', undefined, 'staff-injuries-1');
  const text = encodeCalendarSave(original);
  await page.goto('/');
  await expect(packagePanel(page)).toBeVisible();
  expect(world.packageRequests()).toEqual([]);
  await page.locator('input[type=file]').setInputFiles({ name: 'synthetic-self-contained-v4.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.status-strip .status')).toHaveText('Carreira carregada.');
  await expect(page.getByRole('heading', { name: pack.clubs[0].name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Comissão Técnica / Staff', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Auxiliar técnico', exact: true })).toBeVisible();
  expect(await download(page)).toEqual(original);
  expect(world.packageRequests()).toEqual([]);
  expect(errors).toEqual([]);
});

test('global A: pacote selecionado inválido não produz mundo parcial e retry revalida toda a seleção', async ({ page }) => {
  let invalidId: string | undefined = 'global-arg';
  const world = await routeCatalog(page, worldFixture(), () => invalidId);
  await page.goto('/');
  await expect(packagePanel(page)).toBeVisible();
  await packagePanel(page).getByRole('button', { name: 'América do Sul', exact: true }).click();
  await packagePanel(page).getByRole('button', { name: 'Carregar seleção', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(/inválido|incompatível/i);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Iniciar carreira', exact: true })).toHaveCount(0);
  expect(world.count(0)).toBe(1); expect(world.count(1)).toBe(1);
  expect([world.count(2), world.count(3)]).toEqual([0, 0]);
  await mobileThemes(page);
  invalidId = undefined;
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click();
  await expect(page.getByRole('radio')).toHaveCount(4);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(world.count(0)).toBe(2); expect(world.count(1)).toBe(2);
  expect([world.count(2), world.count(3)]).toEqual([0, 0]);
  await page.getByRole('radio').first().check();
  await expect(page.getByRole('button', { name: 'Iniciar carreira', exact: true })).toBeEnabled();
  invalidId = 'global-eng';
  await packagePanel(page).getByRole('button', { name: 'Mundo Completo', exact: true }).click();
  await packagePanel(page).getByRole('button', { name: 'Carregar seleção', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  // Previously validated selection may remain visible, but may not become a new partial career.
  await expect(page.getByRole('radio')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Iniciar carreira', exact: true })).toBeDisabled();
});
