import test from 'node:test';
import assert from 'node:assert/strict';
import { DATA_LIMITS, DataPackageError, mergeDataPackages, validateDataPackage, validatePackageManifest } from '../src/domain/dataset';
import type { PackageManifest } from '../src/domain/dataset';
import type { ModernDataset } from '../src/domain/types';
import { loadPackageCatalog, loadSelectedPackages, loadDataPackages, loadLocalPackages } from '../src/data/loadPackages';
import { createCalendarCareer } from '../src/domain/calendar';
import { decodeCareerSave, encodeCareerSave } from '../src/domain/save';

function fixture(namespace = 'pack-a', clubCount = 2, competitionCount = 1): ModernDataset {
  const clubs = Array.from({ length: clubCount }, (_, n) => {
    const id = `${namespace}:club-${n}`;
    return {
      id, name: `Clube ${n}`, country: 'BRA', state: '', sourceLevel: 10, reputation: 5, stadium: 'Estádio sintético', capacity: 1000,
      players: Array.from({ length: 11 }, (_, i) => ({
        id: `${id}:player-${i}`, clubId: id, name: `Atleta ${i}`, position: i ? 'MF' as const : 'GK' as const,
        side: 'B' as const, age: 24, country: 'BRA', potential: 5, sourceStarter: true, traits: [], overall: 60,
        attributes: { passing: 60, finishing: 60, defending: 60, goalkeeping: 60, stamina: 60 },
      })),
    };
  });
  return {
    schemaVersion: 2, namespace,
    source: { name: 'Fonte sintética', version: '1', importedAt: '2026-12-18T00:00:00.000Z', selectedClubCount: clubs.length, selectedPlayerCount: clubs.length * 11 },
    clubs,
    competitions: Array.from({ length: competitionCount }, (_, n) => ({
      id: `${namespace}:league-${n}`, name: `Divisão ${n + 1}`, season: 2027, selection: 'Fixture sintética', doubleRound: true,
      tier: n + 1, promotionSlots: 0, relegationSlots: 0,
      clubIds: (competitionCount === 1 ? clubs : clubs.slice(n * 2, n * 2 + 2)).map(c => c.id),
      format: 'league' as const, schedule: { startDate: '2027-01-03', intervalDays: 2 },
    })),
  };
}
function manifest(ids = ['pack-a', 'pack-b']): PackageManifest {
  return { version: 1, packages: ids.map(id => ({ id, namespace: id, name: id, path: `${id}.json` })) };
}
function filesFetcher(files: Record<string, unknown>, calls: string[] = []): typeof fetch {
  return (async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'same-origin');
    const value = files[String(input)];
    return value instanceof Response ? value : value === undefined ? new Response('missing', { status: 404 }) : Response.json(value);
  }) as typeof fetch;
}
const code = (expected: string) => (error: unknown) => error instanceof DataPackageError && error.code === expected;

test('limites globais são finitos e dimensionados ao catálogo da fonte', () => {
  assert.deepEqual(DATA_LIMITS, { packages: 64, manifestBytes: 256 * 1024, packageBytes: 24 * 1024 * 1024, totalBytes: 96 * 1024 * 1024, clubs: 2048, playersPerClub: 100, players: 100_000, competitions: 160, competitionClubs: 64 });
});
test('liga com 36 e 64 clubes valida calendário, sem elevar o teto além de 64', () => {
  for (const count of [36, 64]) {
    const pack = fixture('large-league', count);
    pack.competitions[0].prizeByPosition = Array(count).fill(0);
    assert.equal(validateDataPackage(pack).competitions[0].clubIds.length, count);
  }
  assert.throws(() => validateDataPackage(fixture('too-large', 65)), code('package'));
});
test('36 clubes são jogáveis e persistem em save v4 sem migração dos modelos antigos', () => {
  const data = validateDataPackage(fixture('league-save', 36));
  const career = createCalendarCareer(data, data.clubs[0].id, 123);
  assert.equal(career.fixtures.length, 36 * 35);
  assert.deepEqual(decodeCareerSave(encodeCareerSave(career)), career);
});
test('mais de 64 competições sobrevivem a merge e ao replay inicial v4', () => {
  const a = fixture('country-a', 80, 40), b = fixture('country-b', 80, 40);
  const merged = mergeDataPackages([a, b]);
  assert.equal(merged.competitions.length, 80);
  assert.equal(merged.clubs.length, 160);
  assert.equal(merged.source.selectedPlayerCount, 1760);
  assert.deepEqual(merged.provenance, [a.source, b.source]);
  const career = createCalendarCareer(merged, merged.clubs[0].id, 3);
  assert.deepEqual(decodeCareerSave(encodeCareerSave(career)), career);
});
test('metadados opcionais do catálogo mantêm manifestos antigos e flags booleanas', () => {
  const old = manifest(['pack-a']);
  assert.deepEqual(validatePackageManifest(old), old);
  const full = structuredClone(old);
  Object.assign(full.packages[0], { country: 'BRA', region: 'CONMEBOL', clubCount: 2, playerCount: 22, competitionCount: 1,
    sizeBytes: 5000, divisions: [{ id: 'division-1', name: 'Primeira divisão', tier: 1, clubCount: 2 }] });
  assert.deepEqual(validatePackageManifest(full), full);
  const pack = fixture();
  Object.assign(pack.clubs[0].players[0], { star: true, world_class: false });
  assert.deepEqual(validateDataPackage(pack).clubs[0].players[0], pack.clubs[0].players[0]);
  for (const field of ['star', 'world_class']) {
    const invalid = structuredClone(pack);
    Object.assign(invalid.clubs[0].players[0], { [field]: 'true' });
    assert.throws(() => validateDataPackage(invalid), code('package'));
  }
});
test('catálogo rejeita metadados inseguros, desconhecidos, não finitos ou incoerentes', () => {
  for (const metadata of [
    { country: 'bra' }, { country: 'BR' }, { region: 'South America' }, { region: '<script>' },
    { clubCount: -1 }, { clubCount: DATA_LIMITS.clubs + 1 }, { playerCount: Infinity }, { playerCount: 22.5 },
    { clubCount: 3, playerCount: 22 }, { competitionCount: 161 }, { sizeBytes: 0 }, { sizeBytes: DATA_LIMITS.packageBytes + 1 },
    { confederation: 'UEFA' }, { divisions: [{ id: '../x', name: 'X', tier: 1, clubCount: 2 }] },
    { divisions: [{ id: 'safe', name: 'X', tier: 0, clubCount: 2 }] },
    { divisions: [{ id: 'safe', name: 'X', tier: 1, clubCount: 65 }] },
    { divisions: [{ id: 'safe', name: 'X', tier: 1, clubCount: 2, surprise: true }] },
    { divisions: Array(2).fill({ id: 'safe', name: 'X', tier: 1, clubCount: 2 }) },
  ]) {
    const input = manifest(); Object.assign(input.packages[0], metadata);
    assert.throws(() => validatePackageManifest(input), code('manifest'), JSON.stringify(metadata));
  }
  assert.throws(() => validatePackageManifest(manifest(Array.from({ length: DATA_LIMITS.packages + 1 }, (_, i) => `pack-${i}`))), code('manifest'));
});
test('carrega somente catálogo, reutiliza catálogo validado e busca somente seleção', async () => {
  const calls: string[] = [];
  const fetcher = filesFetcher({ './dados/manifest.json': manifest(), './dados/pack-b.json': fixture('pack-b') }, calls);
  const catalog = await loadPackageCatalog({ fetch: fetcher });
  assert.deepEqual(calls, ['./dados/manifest.json']);
  const result = await loadSelectedPackages(['pack-b'], { fetch: fetcher, catalog });
  assert.equal(result.namespace, 'pack-b');
  assert.deepEqual(calls, ['./dados/manifest.json', './dados/pack-b.json']);
});
test('catálogo reaproveitado preserva base relativa customizada e não altera entrada', async () => {
  const calls: string[] = [];
  const fetcher = filesFetcher({ './custom/data/manifest.json': manifest(['pack-a']), './custom/data/pack-a.json': fixture() }, calls);
  const catalog = await loadPackageCatalog({ fetch: fetcher, manifestUrl: './custom/data/manifest.json' });
  const before = structuredClone(catalog);
  await loadSelectedPackages(['pack-a'], { fetch: fetcher, catalog });
  assert.deepEqual(catalog, before);
  assert.deepEqual(calls, ['./custom/data/manifest.json', './custom/data/pack-a.json']);
});
test('seleção inválida ou desconhecida rejeita antes de buscar qualquer pacote', async () => {
  for (const ids of [[], ['missing'], ['pack-a', 'missing'], ['pack-a', 'pack-a'], ['../pack-a'], ['https://x'], ['__proto__']]) {
    const calls: string[] = [];
    await assert.rejects(loadSelectedPackages(ids, { catalog: manifest(), fetch: filesFetcher({}, calls) }), code('manifest'));
    assert.deepEqual(calls, []);
  }
});
test('catálogo recebido é revalidado contra traversal/colisão e não é autoridade confiável', async () => {
  for (const path of ['../pack.json', '/pack.json', 'https://x/p.json', '%2e%2e/p.json', 'a\\b.json', 'a.json?x', 'a.json#x']) {
    const catalog = manifest(); catalog.packages[1].path = path;
    await assert.rejects(loadSelectedPackages(['pack-a'], { catalog, fetch: filesFetcher({}) }), code('manifest'));
  }
  const catalog = manifest(); catalog.packages[1].namespace = catalog.packages[0].namespace;
  await assert.rejects(loadSelectedPackages(['pack-a'], { catalog, fetch: filesFetcher({}) }), code('manifest'));
});
test('seleção com falha é tudo-ou-nada e retry começa do zero', async () => {
  const calls: string[] = [];
  const files: Record<string, unknown> = { './dados/pack-a.json': fixture(), './dados/pack-b.json': new Response('invalid') };
  const options = { catalog: manifest(), fetch: filesFetcher(files, calls) };
  await assert.rejects(loadSelectedPackages(['pack-a', 'pack-b'], options), code('json'));
  files['./dados/pack-b.json'] = fixture('pack-b');
  assert.equal((await loadSelectedPackages(['pack-a', 'pack-b'], options)).clubs.length, 4);
  assert.deepEqual(calls, ['./dados/pack-a.json', './dados/pack-b.json', './dados/pack-a.json', './dados/pack-b.json']);
});
test('cancelamento inicial não busca nada e signal direto continua compatível', async () => {
  const controller = new AbortController(); controller.abort();
  const calls: string[] = [];
  await assert.rejects(loadPackageCatalog(controller.signal), code('aborted'));
  await assert.rejects(loadSelectedPackages(['pack-a'], controller.signal), code('aborted'));
  await assert.rejects(loadDataPackages({ signal: controller.signal, fetch: filesFetcher({}, calls) }), code('aborted'));
  assert.deepEqual(calls, []);
});
test('abortar durante stream pendente cancela leitor e rejeita toda seleção', async () => {
  const controller = new AbortController();
  const calls: string[] = [];
  let cancelled = false;
  const fetcher = (async (input: string | URL | Request) => {
    calls.push(String(input));
    if (String(input).endsWith('pack-a.json')) return Response.json(fixture());
    return new Response(new ReadableStream({ start() { queueMicrotask(() => controller.abort()); }, cancel() { cancelled = true; } }));
  }) as typeof fetch;
  await assert.rejects(loadSelectedPackages(['pack-a', 'pack-b'], { signal: controller.signal, catalog: manifest(), fetch: fetcher }), code('aborted'));
  assert.equal(cancelled, true);
  assert.equal(calls.length, 2);
});
test('redirecionamento é proibido mesmo em fetch injetado que ignore redirect:error', async () => {
  const response = Response.json(fixture());
  Object.defineProperty(response, 'redirected', { value: true });
  await assert.rejects(loadSelectedPackages(['pack-a'], { catalog: manifest(), fetch: filesFetcher({ './dados/pack-a.json': response }) }), code('network'));
});
test('seleção rejeita namespace/contagens divergentes sem devolver banco parcial', async () => {
  const catalog = manifest(['pack-a']);
  await assert.rejects(loadSelectedPackages(['pack-a'], { catalog, fetch: filesFetcher({ './dados/pack-a.json': fixture('foreign') }) }), code('package'));
  catalog.packages[0].clubCount = 3;
  await assert.rejects(loadSelectedPackages(['pack-a'], { catalog, fetch: filesFetcher({ './dados/pack-a.json': fixture() }) }), code('package'));
});
test('wrappers existentes carregam todos pacotes e seguem mesma API de opções', async () => {
  for (const load of [loadDataPackages, loadLocalPackages]) {
    const calls: string[] = [];
    const files = { './dados/manifest.json': manifest(), './dados/pack-a.json': fixture(), './dados/pack-b.json': fixture('pack-b') };
    assert.equal((await load({ fetch: filesFetcher(files, calls) })).clubs.length, 4);
    assert.deepEqual(calls, Object.keys(files));
  }
});
test('limites de bytes incluem UTF-8 no domínio e limites reais sem Content-Length', async () => {
  const catalog = manifest(['pack-a']);
  await assert.rejects(loadPackageCatalog({ fetch: filesFetcher({ './dados/manifest.json': new Response(' '.repeat(DATA_LIMITS.manifestBytes + 1)) }) }), code('size'));
  await assert.rejects(loadSelectedPackages(['pack-a'], { catalog, fetch: filesFetcher({ './dados/pack-a.json': new Response('{}', { headers: { 'content-length': String(DATA_LIMITS.packageBytes + 1) } }) }) }), code('size'));
  const over = { padding: 'á'.repeat(DATA_LIMITS.packageBytes / 2) };
  assert.throws(() => validateDataPackage(over), code('size'));
});
test('merge puro também aplica 96MiB, mesmo quando cada pacote é menor que 24MiB', () => {
  const packs = Array.from({ length: 5 }, (_, i) => {
    const pack = fixture(`bulky-${i}`, 140);
    pack.competitions = Array.from({ length: 3 }, (_, n) => ({ ...pack.competitions[0],
      id: `${pack.namespace}:league-${n}`, tier: n + 1, clubIds: pack.clubs.slice(n * 64, (n + 1) * 64).map(club => club.id) }));
    for (const club of pack.clubs) club.crest = `data:image/png;base64,${'A'.repeat(149_976)}`;
    assert.equal(validateDataPackage(pack).clubs.length, 140);
    return pack;
  });
  assert.throws(() => mergeDataPackages(packs), code('size'));
});
test('loader acumula bytes reais entre pacotes, incluindo espaços e manifesto', async () => {
  const ids = ['one', 'two', 'three', 'four', 'five'];
  const catalog = manifest(ids);
  let calls = 0;
  const fetcher = (async (input: string | URL | Request) => {
    calls++;
    const ns = String(input).split('/').at(-1)!.slice(0, -5);
    const json = JSON.stringify(fixture(ns));
    const body = json + ' '.repeat(DATA_LIMITS.packageBytes - new TextEncoder().encode(json).byteLength);
    return new Response(body);
  }) as typeof fetch;
  await assert.rejects(loadSelectedPackages(ids, { catalog, fetch: fetcher }), code('size'));
  assert.equal(calls, 4);
});
