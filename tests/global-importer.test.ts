import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateDataPackage, validatePackageManifest } from '../src/domain/dataset';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const importer = require('../scripts/import-data.cjs');
const importedAt = '2026-12-18T00:00:00.000Z';
const sourceZip = process.env.BRASFOOT_SOURCE_ZIP || new URL('../referencias/brasfoot-next/database-main.zip', import.meta.url);
function squad(flags = true) {
  const header = ['name', 'position', 'side', 'age', 'country', 'potential', 'starter', ...(flags ? ['star', 'world_class'] : []), 'trait1', 'trait2'];
  return [header.join(','), ...Array.from({ length: 11 }, (_, i) => [`Atleta ${i}`, i === 0 ? 'GK' : i < 5 ? 'CB' : 'FW', 'R', '22', 'BRA', '5', i < 5 ? 'true' : 'false', ...(flags ? [i === 0 ? 'true' : 'false', i === 1 ? 'true' : 'false'] : []), '', ''].join(','))].join('\r\n');
}
function club(zip: any, country: string, id: string, level: number, flags = true) {
  const folder = `database-main/clubs/${country}/${id}/`;
  zip.file(folder + 'club.toml', `name = "${id}"\ncountry = "${country.toUpperCase()}"\nlevel = ${level}\nreputation = 4\n[stadium]\nname = "Campo"\ncapacity = 10000\n`);
  zip.file(folder + 'squad.csv', squad(flags));
}
function division(tier: number, teams: number, extra = '') {
  return `[[divisions]]\ndivision = ${tier}\nname = "Campeonato"\ndivision_name = "Divisão ${tier}"\nteams = ${teams}\ntwo_rounds = true\nrelegated = 1\nrelegated_directly = 1\npromotion_places = 0\n${extra}`;
}
function fixture() {
  const zip = new JSZip();
  zip.file('database-main/manifest.toml', 'format = 1\nname = "Fonte sintética"\nversion = "test-1"\n');
  zip.file('database-main/LICENSE', 'CC BY-SA 4.0 — fixture');
  zip.file('database-main/leagues/bra.toml', 'country = "BRA"\n' + division(1, 2) + division(2, 2, 'groups = 2\nknockout_teams = 2\nround_count = 3\n'));
  zip.file('database-main/leagues/eng.toml', 'country = "ENG"\n' + division(1, 2));
  for (const [id, level] of [['zeta', 30], ['alpha', 20], ['beta', 20], ['delta', 10], ['extra', 1]] as const) club(zip, 'bra', id, level);
  club(zip, 'eng', 'united', 20, false); club(zip, 'eng', 'city', 18, false);
  club(zip, 'nzl', 'without-league', 30);
  zip.file('database-main/scripts/run.js', 'throw new Error("must never execute")');
  // ZIP entry timestamps are part of the source bytes. Freeze them so two
  // synthetic archives stay identical even when builds cross a clock tick.
  zip.forEach((_name: string, entry: { date: Date }) => { entry.date = new Date(importedAt); });
  return zip;
}
async function build(zip = fixture(), options = {}) {
  return importer.buildGlobalPackages(await zip.generateAsync({ type: 'nodebuffer' }), { importedAt, ...options });
}
test('global countries, deterministic disjoint divisions, adaptation and optional real booleans', async () => {
  const result = await build(), [bra, eng] = result.packages;
  assert.deepEqual(result.packages.map((p: any) => p.namespace), ['bra', 'eng']);
  assert.deepEqual(result.report.totals, { countries: 2, clubs: 6, players: 66, competitions: 3, sizeBytes: result.manifest.packages.reduce((s: number, p: any) => s + p.sizeBytes, 0) });
  assert.deepEqual(bra.competitions.map((c: any) => c.clubIds), [['bra:zeta', 'bra:alpha'], ['bra:beta', 'bra:delta']]);
  assert.deepEqual(bra.competitions.map((c: any) => [c.promotionSlots, c.relegationSlots]), [[0, 1], [1, 0]]);
  assert(bra.competitions.every((c: any) => c.country === 'BRA' && c.pyramidId === 'bra-national' && c.format === 'league' && c.selection.includes('não composição')));
  assert(bra.competitions[1].selection.includes('adaptado'));
  assert.equal(result.report.countries[0].divisions[1].source.groups, 2);
  assert.deepEqual(result.report.countries[0].unallocatedClubIds, ['bra:extra']);
  assert.equal(bra.clubs[0].players[0].star, true);
  assert.equal(bra.clubs[0].players[1].world_class, true);
  assert.equal(bra.clubs[0].players[2].star, false);
  assert(!Object.hasOwn(eng.clubs[0].players[0], 'star'));
  assert(!Object.hasOwn(eng.clubs[0].players[0], 'world_class'));
  assert.deepEqual(await build(), result);
  result.packages.forEach((p: any) => assert.deepEqual(validateDataPackage(p), p));
  assert.deepEqual(validatePackageManifest(result.manifest), result.manifest);
  assert.equal(result.manifest.packages[0].region, 'CONMEBOL');
  assert.equal(result.manifest.packages[1].region, 'UEFA');
});
test('global only filters configured countries and rejects malformed selectors', async () => {
  assert.deepEqual((await build(fixture(), { only: 'BRA' })).packages.map((p: any) => p.namespace), ['bra']);
  await assert.rejects(build(fixture(), { only: 'nzl' }), /não possui liga/);
  await assert.rejects(build(fixture(), { only: '../bra' }), /três letras/);
});
test('invalid squads/flags omitted with report, never invented goalkeeper or booleans', async () => {
  const zip = fixture();
  zip.file('database-main/clubs/bra/zeta/squad.csv', squad().replaceAll(',GK,', ',CB,'));
  zip.file('database-main/clubs/bra/alpha/squad.csv', squad().replace('true,true,false', 'true,1,false'));
  const result = await build(zip), report = result.report.countries[0];
  assert.equal(report.omittedClubs.length, 2);
  assert(report.omittedClubs.some((c: any) => /Elenco insuficiente/.test(c.reason)));
  assert(report.omittedClubs.some((c: any) => /booleano inválido/.test(c.reason)));
  assert.deepEqual(result.packages[0].clubs.map((c: any) => c.id), ['bra:beta', 'bra:delta']);
  assert.equal(result.packages[0].competitions.length, 1);
  assert.equal(result.packages[0].competitions[0].relegationSlots, 0);
});
test('ZIP rejects traversal, symbolic links and ambiguous roots without extraction', async () => {
  const traversal = fixture(); traversal.file('../escape.txt', 'x');
  await assert.rejects(build(traversal), /Caminho inseguro/);
  const symlink = fixture(); symlink.file('database-main/link', '/elsewhere', { unixPermissions: 0o120777 });
  await assert.rejects(importer.buildGlobalPackages(await symlink.generateAsync({ type: 'nodebuffer', platform: 'UNIX' }), { importedAt }), /Link simbólico/);
  const duplicateRoot = fixture(); duplicateRoot.file('other/manifest.toml', 'format = 1');
  await assert.rejects(build(duplicateRoot), /único manifest/);
});
test('missing/corrupt/oversized optional crests fall back, required files bounded', async () => {
  const zip = fixture();
  zip.file('database-main/clubs/bra/zeta/crest.png', '<svg onload="alert(1)"></svg>');
  zip.file('database-main/clubs/bra/alpha/crest.png', Buffer.alloc(importer.GLOBAL_LIMITS.crestBytes + 1));
  const result = await build(zip);
  assert(result.packages[0].clubs.every((c: any) => !c.crest));
  assert.equal(result.report.countries[0].warnings.filter((w: string) => /escudo omitido/.test(w)).length, 2);
  const large = fixture(); large.file('database-main/leagues/bra.toml', 'x'.repeat(importer.GLOBAL_LIMITS.tomlBytes + 1));
  await assert.rejects(build(large), /Arquivo excede limite/);
});
test('40-team source division adapts to supported calendar inside civil year', async () => {
  const zip = fixture();
  zip.file('database-main/leagues/eng.toml', 'country = "ENG"\n' + division(1, 40, 'groups = 2\nknockout_teams = 4\n'));
  for (let i = 0; i < 38; i++) club(zip, 'eng', `club-${i}`, 15);
  const result = await build(zip, { only: 'eng' });
  assert.equal(result.packages[0].competitions[0].clubIds.length, 40);
  assert.equal(result.packages[0].competitions[0].schedule.intervalDays, 4);
  validateDataPackage(result.packages[0]);
});
test('writer validates before writing, preserves unrelated packages and emits exact bytes', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'futbola-global-import-'));
  try {
    const result = await build(), bad = structuredClone(result); bad.packages[0].clubs[0].players[0].star = 'true';
    await assert.rejects(importer.writeGlobalPackages(bad, directory));
    assert.deepEqual(fs.readdirSync(directory), []);
    await importer.writeGlobalPackages(result, directory);
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
    for (const entry of manifest.packages) assert.equal(fs.statSync(path.join(directory, entry.path)).size, entry.sizeBytes);
    await importer.writeGlobalPackages(await build(fixture(), { only: 'bra' }), directory);
    assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8')).packages.length, 2);
    assert.equal(fs.readFileSync(path.join(directory, 'LICENSE.txt'), 'utf8'), result.license);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('real global ZIP optional: countries validate with coherent pyramids', { skip: !fs.existsSync(sourceZip) ? 'ZIP externo ausente; defina BRASFOOT_SOURCE_ZIP para validação real, sem download.' : false }, async () => {
  const result = await importer.buildGlobalPackages(fs.readFileSync(sourceZip), { importedAt });
  result.packages.forEach((pack: any) => {
    validateDataPackage(pack);
    const divisions = pack.competitions;
    assert.equal(divisions[0].promotionSlots, 0);
    assert.equal(divisions.at(-1).relegationSlots, 0);
    for (let i = 1; i < divisions.length; i++) assert.equal(divisions[i - 1].relegationSlots, divisions[i].promotionSlots);
  });
  validatePackageManifest(result.manifest);
  assert(result.report.totals.countries >= 2);
});
