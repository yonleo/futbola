import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { DATA_LIMITS, DataPackageError, mergeDataPackages, validateDataPackage, validatePackageManifest } from '../src/domain/dataset';
import { loadDataPackages } from '../src/data/loadPackages';
import type { Dataset, ModernDataset } from '../src/domain/types';
import { createModernCareer } from '../src/domain/roundSimulator';
import { encodeCareerSave, decodeCareerSave } from '../src/domain/save';
const require = createRequire(import.meta.url);
const { toDataPackage } = require('../scripts/import-data.cjs');
const importedAt = '2026-12-16T00:00:00.000Z';
function fixture(namespace = 'custom-test'): ModernDataset {
  const clubs = ['alpha', 'beta'].map(slug => ({
    id: `${namespace}:${slug}`, name: slug, country: 'BRA', state: '', sourceLevel: 10, reputation: 5,
    stadium: 'Estádio de teste', capacity: 1000,
    players: Array.from({ length: 11 }, (_, i) => ({
      id: `${namespace}:${slug}:player-${i}`, clubId: `${namespace}:${slug}`, name: `Atleta ${i}`,
      position: i === 0 ? 'GK' as const : 'MF' as const, side: 'B' as const, age: 24,
      country: 'BRA', potential: 5, sourceStarter: true, traits: [], overall: 60,
      attributes: { passing: 60, finishing: 60, defending: 60, goalkeeping: 60, stamina: 60 },
    })),
  }));
  return { schemaVersion: 2, namespace, source: { name: 'Fonte sintética', version: '1', importedAt, selectedClubCount: 2, selectedPlayerCount: 22 }, competitions: [{ id: `${namespace}:league`, name: 'Liga sintética', season: 2027, selection: 'Fixture de teste', doubleRound: true, tier: 1, promotionSlots: 0, relegationSlots: 0, clubIds: clubs.map(club => club.id) }], clubs };
}
function manifest(namespaces = ['custom-test']) {
  return { version: 1, packages: namespaces.map(namespace => ({ id: namespace, namespace, path: `${namespace}.json`, name: 'Teste' })) };
}
function fetchFiles(files: Record<string, unknown>, calls: string[] = []): typeof fetch {
  return (async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'same-origin');
    const value = files[String(input)];
    return value instanceof Response ? value : value === undefined ? new Response('missing', { status: 404 }) : Response.json(value);
  }) as typeof fetch;
}
test('pacote puro valida estrutura, proveniência e sem mutar entrada', () => {
  const input = fixture();
  const parsed = validateDataPackage(input);
  assert.deepEqual(parsed, input);
  assert.notEqual(parsed.clubs, input.clubs);
  assert.equal(parsed.source.selectedPlayerCount, 22);
});
test('pacote validado é jogável e persistível pela API moderna', () => {
  const data = validateDataPackage(fixture());
  const career = createModernCareer(data, data.clubs[0].id, 1);
  assert.deepEqual(decodeCareerSave(encodeCareerSave(career)), career);
});
test('pacote rejeita campos, elencos, vínculos e contagens inválidos', () => {
  const mutations: ((pack: ModernDataset) => void)[] = [
    pack => { pack.clubs[0].players[0].position = 'MF'; },
    pack => { pack.clubs[0].players[1].position = 'GK'; },
    pack => { pack.clubs[0].players[1].clubId = pack.clubs[1].id; },
    pack => { pack.clubs[0].players[1].id = pack.clubs[0].players[0].id; },
    pack => { pack.clubs[0].id = 'foreign:alpha'; },
    pack => { pack.clubs[0].id = 'custom-test:constructor'; },
    pack => { pack.clubs[0].crest = 'https://external.invalid/image.png'; },
    pack => { pack.clubs[0].players[0].overall = NaN; },
    pack => { pack.clubs[0].players[0].overall = 0; },
    pack => { pack.clubs[0].players[0].attributes.passing = 50.5; },
    pack => { pack.clubs[0].players[0].name = 'x'.repeat(201); },
    pack => { pack.clubs[0].state = 'x'.repeat(9); },
    pack => { pack.clubs[0].capacity = 300_001; },
    pack => { pack.source.version = 'x'.repeat(41); },
    pack => { pack.competitions[0].name = 'x'.repeat(101); },
    pack => { pack.source.selectedClubCount++; },
    pack => { pack.source.selectedPlayerCount++; },
    pack => { pack.source.importedAt = 'yesterday'; },
    pack => { pack.clubs[0].players[0].traits = Array(33).fill('trait'); },
    pack => { (pack as unknown as Record<string, unknown>).unexpected = true; },
  ];
  for (const mutate of mutations) { const pack = fixture(); mutate(pack); assert.throws(() => validateDataPackage(pack), DataPackageError); }
});
test('competições rejeitam inexistentes, duplicados, colisões e faixas impossíveis', () => {
  const mutations: ((pack: ModernDataset) => void)[] = [
    pack => { pack.competitions[0].clubIds[0] = 'custom-test:missing'; },
    pack => { pack.competitions[0].clubIds[0] = pack.competitions[0].clubIds[1]; },
    pack => { pack.competitions[0].id = pack.clubs[0].id; },
    pack => { pack.competitions[0].clubIds.push('custom-test:third'); },
    pack => { pack.competitions[0].promotionSlots = 3; },
    pack => { pack.competitions.push({ ...pack.competitions[0], id: 'custom-test:second' }); },
    pack => { pack.clubs.push({ ...pack.clubs[0], id: 'custom-test:orphan', players: pack.clubs[0].players.map(p => ({ ...p, id: p.id.replace(':alpha:', ':orphan:'), clubId: 'custom-test:orphan' })) }); pack.source.selectedClubCount++; pack.source.selectedPlayerCount += 11; },
    pack => { pack.competitions[0].tier = 0; },
  ];
  for (const mutate of mutations) { const pack = fixture(); mutate(pack); assert.throws(() => validateDataPackage(pack), DataPackageError); }
});
test('pacote aceita liga ímpar com folgas e faixas cobrindo participantes', () => {
  const pack = fixture();
  pack.clubs.push({ ...pack.clubs[0], id: 'custom-test:third', players: pack.clubs[0].players.map(p => ({ ...p, id: p.id.replace(':alpha:', ':third:'), clubId: 'custom-test:third' })) });
  pack.source.selectedClubCount++;
  pack.source.selectedPlayerCount += 11;
  pack.competitions[0].clubIds.push('custom-test:third');
  pack.competitions[0].promotionSlots = 1;
  pack.competitions[0].relegationSlots = 2;
  assert.equal(validateDataPackage(pack).clubs.length, 3);
});
test('manifesto rejeita duplicatas, reservados e caminhos externos ou traversal', () => {
  for (const path of ['../pack.json', '/pack.json', './pack.json', 'https://example.invalid/a.json', '//example.invalid/a.json', 'a\\b.json', 'a.json?x', 'a.json#x', '%2e%2e/a.json', 'manifest.json']) {
    const value = manifest(); value.packages[0].path = path;
    assert.throws(() => validatePackageManifest(value), DataPackageError, path);
  }
  assert.throws(() => validatePackageManifest(manifest(['custom-test', 'custom-test'])), /duplicada/);
  assert.throws(() => validatePackageManifest(manifest(['constructor'])), DataPackageError);
  assert.throws(() => validatePackageManifest({ version: 1, packages: [] }), DataPackageError);
  assert.throws(() => validatePackageManifest(manifest(Array.from({ length: DATA_LIMITS.packages + 1 }, (_, i) => `pack-${i}`))), DataPackageError);
});
test('merge preserva todas competições e fontes; rejeita namespace/ID duplicado sem sobrescrita', () => {
  const a = fixture('custom-a'), b = fixture('custom-b');
  const merged = mergeDataPackages([a, b]);
  assert.equal(merged.namespace, 'merged');
  assert.equal(merged.competitions.length, 2);
  assert.equal(merged.clubs.length, 4);
  assert.deepEqual(merged.provenance, [a.source, b.source]);
  assert.equal(merged.source.importedAt, importedAt);
  merged.clubs[0].name = 'Modificado';
  assert.equal(a.clubs[0].name, 'alpha');
  assert.throws(() => mergeDataPackages([a, a]), /Namespace repetido/);
  assert.throws(() => mergeDataPackages([]), DataPackageError);
});
test('loader carrega manifesto e todos pacotes locais com signal injetado', async () => {
  const calls: string[] = [];
  const signal = new AbortController().signal;
  const files = { './dados/manifest.json': manifest(['custom-a', 'custom-b']), './dados/custom-a.json': fixture('custom-a'), './dados/custom-b.json': fixture('custom-b') };
  const fake = fetchFiles(files, calls);
  const result = await loadDataPackages({ signal, fetch: ((input, init) => { assert.equal(init?.signal, signal); return fake(input, init); }) as typeof fetch });
  assert.equal(result.clubs.length, 4);
  assert.deepEqual(calls, Object.keys(files));
});
test('loader é atômico: um pacote ruim rejeita o conjunto, sem fallback silencioso', async () => {
  const bad = fixture('custom-b'); bad.clubs[0].players[0].position = 'MF';
  await assert.rejects(loadDataPackages({ fetch: fetchFiles({ './dados/manifest.json': manifest(['custom-a', 'custom-b']), './dados/custom-a.json': fixture('custom-a'), './dados/custom-b.json': bad }) }), error => error instanceof DataPackageError && error.packageId === 'custom-b');
  await assert.rejects(loadDataPackages({ fetch: fetchFiles({ './dados/manifest.json': manifest(), './dados/custom-test.json': fixture('other') }) }), /Namespace.*manifesto/);
});
test('loader explica HTTP, JSON, tamanho, origem e cancelamento', async () => {
  await assert.rejects(loadDataPackages({ fetch: fetchFiles({}) }), /HTTP 404/);
  await assert.rejects(loadDataPackages({ fetch: fetchFiles({ './dados/manifest.json': new Response('<html>') }) }), /JSON UTF-8/);
  await assert.rejects(loadDataPackages({ fetch: fetchFiles({ './dados/manifest.json': new Response('{}', { headers: { 'content-length': String(DATA_LIMITS.manifestBytes + 1) } }) }) }), /limite/);
  await assert.rejects(loadDataPackages({ fetch: fetchFiles({ './dados/manifest.json': new Response(' '.repeat(DATA_LIMITS.manifestBytes + 1)) }) }), /limite/);
  await assert.rejects(loadDataPackages({ manifestUrl: 'https://example.invalid/manifest.json', fetch: fetchFiles({}) }), /local/);
  const controller = new AbortController(); controller.abort();
  const calls: string[] = [];
  await assert.rejects(loadDataPackages({ signal: controller.signal, fetch: fetchFiles({}, calls) }), /cancelado/);
  assert.equal(calls.length, 0);
  await assert.rejects(loadDataPackages({ fetch: (async () => { throw Error('private network details'); }) as typeof fetch }), error => error instanceof DataPackageError && error.code === 'network' && !error.message.includes('private'));
});
test('transformação explícita preserva baseline e gera namespaces e homônimos determinísticos', () => {
  const modern = fixture();
  const baseline: Dataset = {
    schemaVersion: 1, source: { name: 'Sintético', version: '1', sha256: 'a'.repeat(64), license: 'Teste' },
    competition: { id: 'league', name: 'Liga sintética', season: 2027, selection: 'Fixture', doubleRound: true },
    clubs: modern.clubs.map(club => ({ ...club, id: `bra/${club.name}`, players: club.players.map((player, i) => ({ ...player, id: `bra/${club.name}/p-${i}`, clubId: `bra/${club.name}`, name: i < 2 ? 'João Silva' : player.name })) })),
  };
  const before = JSON.stringify(baseline);
  const result = toDataPackage(baseline, { namespace: 'custom-owner', importedAt });
  assert.deepEqual(toDataPackage(baseline, { namespace: 'custom-owner', importedAt }), result);
  assert.equal(JSON.stringify(baseline), before);
  validateDataPackage(result);
  assert.match(result.clubs[0].id, /^custom-owner:alpha$/);
  assert.match(result.clubs[0].players[0].id, /^custom-owner:alpha:joao-silva-[a-f0-9]{12}$/);
  assert.notEqual(result.clubs[0].players[0].id, result.clubs[0].players[1].id);
  assert.equal(result.clubs[0].players[0].overall, baseline.clubs[0].players[0].overall);
  assert.equal(result.source.sha256, baseline.source.sha256);
  assert.throws(() => toDataPackage(baseline, { namespace: '__proto__' }), /Namespace inválido/);
  baseline.clubs[1].id = baseline.clubs[0].id;
  assert.throws(() => toDataPackage(baseline), /duplicado/);
});
