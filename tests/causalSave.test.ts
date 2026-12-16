import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import { createCareer } from '../src/domain/game';
import { migrateCareer, startRound, finishRound, commitRound } from '../src/domain/roundSimulator';
import { decodeDetailedSave, encodeDetailedSave } from '../src/domain/detailedSave';
import { startDetailedMatch, finishDetailedMatch } from '../src/domain/matchEngine';
import * as legacy from '../src/domain/legacyMatchEngine';
import type { Dataset } from '../src/domain/types';
const dataset = data as Dataset;
function completed() {
  const career = migrateCareer(createCareer(dataset, dataset.clubs[0].id, 12345));
  return commitRound(career, finishRound(startRound(career)));
}
test('events-1 save: circulação compacta é lossless e preserva eventos decisivos acessíveis', () => {
  const career = completed(), before = JSON.stringify(career);
  const text = encodeDetailedSave(career), raw = JSON.parse(text);
  assert.equal(raw.simulationModel, 'events-1');
  assert(Object.values(raw.results).every((r: any) => r.packedEvents?.rows.length > 0));
  assert(Buffer.byteLength(text) < Buffer.byteLength(before) * .75);
  assert.deepEqual(decodeDetailedSave(text), career);
  assert.equal(JSON.stringify(career), before);
  for (const [id, r] of Object.entries(career.results)) {
    assert.deepEqual(raw.results[id].events.filter((e: any) => e.type === 'goal'), r.events.filter(e => e.type === 'goal'));
  }
  assert.deepEqual(decodeDetailedSave(JSON.stringify(career)), career, 'JSON causal expandido válido também é aceito');
});
test('events-1 save: índices, dicionários e cadeia causal adulterados são rejeitados', () => {
  const career = completed(), raw = JSON.parse(encodeDetailedSave(career));
  const id = Object.keys(raw.results)[0];
  for (const mutate of [
    (r: any) => { r.packedEvents.rows[0][0] = 999999; },
    (r: any) => { r.packedEvents.rows[0][3] = 99999; },
    (r: any) => { r.packedEvents.rows[1][0] = r.packedEvents.rows[0][0]; },
    (r: any) => { r.packedEvents.ids.push(r.packedEvents.ids[0]); },
    (r: any) => { r.packedEvents.rows[0][4] = 99; },
  ]) {
    const broken = structuredClone(raw); mutate(broken.results[id]);
    assert.throws(() => decodeDetailedSave(JSON.stringify(broken)));
  }
  const expanded = structuredClone(career), result = expanded.results[id];
  result.events.find(e => e.type === 'pass')!.completed = !result.events.find(e => e.type === 'pass')!.completed;
  assert.throws(() => encodeDetailedSave(expanded), /inconsistente/);
  const missing = structuredClone(career); missing.results[id].events.find(e => e.type === 'recovery')!.type = 'turnover';
  assert.throws(() => encodeDetailedSave(missing), /inconsistente/);
});
test('events-1 save: assistência deve corresponder ao passe de criação mesmo com totais ajustados', () => {
  const career = completed();
  const result = Object.values(career.results).find(r => r.events.some(e => e.type === 'goal' && e.assistId))!;
  const goal = result.events.find(e => e.type === 'goal' && e.assistId)!;
  const creation = result.events.find(e => e.type === 'pass' && e.phase === 'creation' && e.sequenceId === goal.sequenceId)!;
  assert.equal(creation.playerId, goal.assistId);
  const replacement = career.origin.clubs.find(c => c.id === goal.teamId)!.players.find(p => p.id !== goal.assistId && p.id !== goal.playerId)!;
  career.players[goal.assistId!].assists--;
  career.players[replacement.id].assists++;
  goal.assistId = replacement.id;
  assert.throws(() => decodeDetailedSave(JSON.stringify(career)), /inconsistente/);
});

test('events-1 save: cartão exige falta antecedente do mesmo infrator', () => {
  const career = completed();
  const result = Object.values(career.results).find(r => r.events.some(e => e.type === 'yellow'))!;
  const yellow = result.events.find(e => e.type === 'yellow')!;
  const foul = result.events.find(e => e.type === 'foul' && e.sequenceId === yellow.sequenceId)!;
  assert.equal(foul.playerId, yellow.playerId);
  const changedCulprit = structuredClone(career);
  const alteredFoul = Object.values(changedCulprit.results).flatMap(r => r.events).find(e => e.id === foul.id && e.sequenceId === foul.sequenceId && e.teamId === foul.teamId && e.minute === foul.minute);
  // Result-local IDs can repeat: mutate the matching result directly instead.
  const resultId = Object.entries(career.results).find(([, r]) => r === result)![0];
  assert(alteredFoul);
  changedCulprit.results[resultId].events.find(e => e.id === foul.id)!.playerId = career.origin.clubs.find(c => c.id === foul.teamId)!.players.find(p => p.id !== foul.playerId)!.id;
  assert.throws(() => decodeDetailedSave(JSON.stringify(changedCulprit)), /inconsistente/);
  result.events = result.events.filter(e => e !== foul);
  (foul.teamId === career.origin.fixtures.find(f => f.id === resultId)!.homeId ? result.homeStats : result.awayStats).fouls--;
  result.momentumByMinute[foul.minute - 1].eventIds = result.momentumByMinute[foul.minute - 1].eventIds.filter(id => id !== foul.id);
  assert.throws(() => decodeDetailedSave(JSON.stringify(career)), /inconsistente/);
});

test('legacy detailed: carreira sem marca continua no loop anterior e save sem packing', () => {
  const career = migrateCareer(createCareer(dataset, dataset.clubs[0].id, 42));
  delete career.simulationModel;
  const round = startRound(career), match = round.matches[0];
  assert.equal(match.state.simulationModel, undefined);
  const ownHome = match.state.home.id === career.origin.managedClubId;
  const home = career.origin.clubs.find(c => c.id === match.state.home.id)!;
  const away = career.origin.clubs.find(c => c.id === match.state.away.id)!;
  const expected = legacy.finishDetailedMatch(legacy.startDetailedMatch(home, away, {
    seed: match.state.result.seed, homeAI: !ownHome, awayAI: ownHome,
    homeTactics: ownHome ? career.tactics : undefined, awayTactics: ownHome ? undefined : career.tactics,
  }));
  assert.deepEqual(finishDetailedMatch(match.state), expected);
  const next = commitRound(career, finishRound(round));
  const text = encodeDetailedSave(next);
  assert(!text.includes('packedEvents'));
  assert.deepEqual(decodeDetailedSave(text), next);
  const direct = startDetailedMatch(home, away, { seed: 1, simulationModel: 'legacy' });
  assert.deepEqual(direct, legacy.startDetailedMatch(home, away, { seed: 1 }));
});
