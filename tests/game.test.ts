import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCareer, createSchedule, advanceRound, standings, autoLineup, simulateMatch, validateLineup } from '../src/domain/game';
import { decodeSave, encodeSave } from '../src/domain/save';
import type { Dataset } from '../src/domain/types';
const data: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
const initial = () => createCareer(data, data.clubs[0].id, 12345);
import { migrateCareer, startRound, finishRound, commitRound, detailedStandings } from '../src/domain/roundSimulator';
import { encodeDetailedSave, decodeDetailedSave } from '../src/domain/detailedSave';

test('detailed-1: rodada completa reproduzível, save versionado e classificação conciliada', () => {
  const career = migrateCareer(initial());
  assert.equal(career.simulationModel, 'events-1');
  const a = commitRound(career, finishRound(startRound(career)));
  assert(Object.values(a.results).every(result => result.simulationModel === 'events-1' && result.context?.competitionId === career.origin.competition.id));
  const b = commitRound(career, finishRound(startRound(career)));
  assert.deepEqual(a, b);
  const table = detailedStandings(a);
  assert(table.every(row => row.played === 1));
  assert.equal(table.reduce((sum, row) => sum + row.goalsFor, 0), table.reduce((sum, row) => sum + row.goalsAgainst, 0));
  const restored = decodeDetailedSave(encodeDetailedSave(a));
  assert.deepEqual(restored, a);
  assert.deepEqual(commitRound(restored, finishRound(startRound(restored))), commitRound(a, finishRound(startRound(a))));
  const broken = structuredClone(a);
  Object.values(broken.results)[0].homeGoals++;
  assert.throws(() => decodeDetailedSave(JSON.stringify(broken)));
  assert.throws(() => decodeSave(encodeDetailedSave(a)), /incompatível/);
});
test('dados reais importados: 20 clubes, 648 atletas e IDs únicos', () => {
  assert.equal(data.clubs.length, 20);
  assert.equal(data.clubs.flatMap(c => c.players).length, 648);
  assert.equal(new Set(data.clubs.flatMap(c => c.players.map(p => p.id))).size, 648);
  for (const c of data.clubs) assert.equal(validateLineup(c, autoLineup(c)), null);
});
test('calendário: 380 jogos, 38 rodadas, 19 mandos, confronto ida/volta', () => {
  const c = initial(); assert.equal(c.fixtures.length, 380);
  for (let r = 1; r <= 38; r++) {
    const fixtures = c.fixtures.filter(f => f.round === r);
    assert.equal(fixtures.length, 10); assert.equal(new Set(fixtures.flatMap(f => [f.homeId, f.awayId])).size, 20);
  }
  assert.equal(new Set(c.fixtures.map(f => f.homeId + ':' + f.awayId)).size, 380);
  for (const club of c.clubs) { assert.equal(c.fixtures.filter(f => f.homeId === club.id).length, 19); assert.equal(c.fixtures.filter(f => f.awayId === club.id).length, 19); }
});
test('calendário não depende de 20 clubes e admite folgas', () => {
  const f = createSchedule(['a', 'b', 'c']); assert.equal(f.length, 6);
  for (let r = 1; r <= 6; r++) assert.equal(f.filter(x => x.round === r).length, 1);
  assert.throws(() => createSchedule(['a', 'a']));
});
test('escalação rejeita duplicação, goleiro fora de posição e atleta externo', () => {
  const c = initial(), club = c.clubs[0]; const ids = autoLineup(club);
  assert(validateLineup(club, [ids[0], ...ids.slice(0, 10)]));
  assert(validateLineup(club, [ids[1], ids[0], ...ids.slice(2)]));
  assert(validateLineup(club, ['externo', ...ids.slice(1)]));
});
test('rodada é imutável, reproduzível e independente da ordem de processamento', () => {
  const c = initial(), before = JSON.stringify(c), a = advanceRound(c), b = advanceRound(c);
  assert.equal(JSON.stringify(c), before); assert.deepEqual(a, b);
  const reordered = { ...c, fixtures: [...c.fixtures].reverse() };
  const second = advanceRound(reordered);
  for (const f of a.fixtures.filter(f => f.result)) assert.deepEqual(f.result, second.fixtures.find(x => x.id === f.id)!.result);
});
test('uma temporada completa mantém invariantes e não avança após o fim', () => {
  let c = initial();
  for (let r = 1; r <= 38; r++) { c = advanceRound(c); assert.equal(c.round, r + 1); }
  const table = standings(c);
  assert(table.every(t => t.played === 38 && t.points === 3 * t.wins + t.draws && t.played === t.wins + t.draws + t.losses));
  assert.equal(table.reduce((n, t) => n + t.goalsFor, 0), table.reduce((n, t) => n + t.goalsAgainst, 0));
  for (const f of c.fixtures) {
    const r = f.result!; assert.equal(r.events.filter(e => e.type === 'goal').length, r.homeGoals + r.awayGoals);
    assert(r.homeStats.shots >= r.homeStats.onTarget && r.homeStats.onTarget >= r.homeGoals);
    assert(r.awayStats.shots >= r.awayStats.onTarget && r.awayStats.onTarget >= r.awayGoals);
  }
  assert.throws(() => advanceRound(c), /terminou/); assert.deepEqual(decodeSave(encodeSave(c)), c);
});
test('save/load preserva continuação; rejects versões, calendário e eventos adulterados', () => {
  const c = advanceRound(initial()); assert.deepEqual(advanceRound(decodeSave(encodeSave(c))), advanceRound(c));
  assert.throws(() => decodeSave('{')); assert.throws(() => decodeSave(JSON.stringify({ ...c, schemaVersion: 999 })));
  const broken = structuredClone(c); broken.fixtures[0].awayId = broken.fixtures[0].homeId; assert.throws(() => decodeSave(JSON.stringify(broken)));
  const score = structuredClone(c); score.fixtures[0].result!.homeGoals += 1; assert.throws(() => decodeSave(JSON.stringify(score)));
  assert.throws(() => decodeSave(' '.repeat(8 * 1024 * 1024 + 1)));
});
test('save rejeita elencos adversários inviáveis e seed histórica inconsistente', () => {
  const c = advanceRound(initial());
  const broken = structuredClone(c); broken.clubs[1].players.filter(p => p.position === 'GK').forEach(p => p.position = 'MF');
  assert.throws(() => decodeSave(JSON.stringify(broken)));
  const seed = structuredClone(c); seed.fixtures[0].result!.seed = (seed.fixtures[0].result!.seed + 1) >>> 0;
  assert.throws(() => decodeSave(JSON.stringify(seed)));
});
test('amostra sintética: superioridade e mando afetam probabilidades sem eliminar zebras', () => {
  const base = structuredClone(data.clubs[0]);
  const strong = structuredClone(base), weak = structuredClone(base);
  strong.players.forEach(p => { p.overall = 85; Object.keys(p.attributes).forEach(k => p.attributes[k as keyof typeof p.attributes] = 85); });
  weak.players.forEach(p => { p.overall = 55; Object.keys(p.attributes).forEach(k => p.attributes[k as keyof typeof p.attributes] = 55); });
  let wins = 0, losses = 0, goals = 0, neutralGoals = 0, homeGoals = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const r = simulateMatch(strong, weak, autoLineup(strong), autoLineup(weak), 'balanced', 'balanced', seed, true);
    wins += Number(r.homeGoals > r.awayGoals); losses += Number(r.homeGoals < r.awayGoals); goals += r.homeGoals + r.awayGoals;
    neutralGoals += simulateMatch(base, base, autoLineup(base), autoLineup(base), 'balanced', 'balanced', seed, true).homeGoals;
    homeGoals += simulateMatch(base, base, autoLineup(base), autoLineup(base), 'balanced', 'balanced', seed, false).homeGoals;
  }
  assert(wins > 550 && losses > 0 && wins < 990, `${wins} vitórias, ${losses} derrotas`); assert(homeGoals > neutralGoals);
  assert(goals / 1000 < 5);
});
