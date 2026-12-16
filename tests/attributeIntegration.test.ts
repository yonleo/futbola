import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCareer } from '../src/domain/game';
import { hash } from '../src/domain/random';
import { getPlayerAttributes, playerOverall } from '../src/domain/attributes';
import { developPlayer } from '../src/domain/development';
import { recoverPlayerEnergy } from '../src/domain/energy';
import { currentClubs, marketPlayers, transferPreview, upgradeManagement, finalizeTransfer } from '../src/domain/management';
import { careerView } from '../src/domain/careerView';
import { decodeCareerSave, encodeCareerSave } from '../src/domain/save';
import { activateIndividualAttributes, commitRound, finishRound, migrateCareer, prepareNextRound, recoverPlayers, setTrainingFocus, startRound, stepMinute } from '../src/domain/roundSimulator';
import type { Dataset } from '../src/domain/types';

const data: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
const initial = () => migrateCareer(createCareer(data, data.clubs[0].id, 12345));
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}

test('attributes integração: ativação explícita imutável, projeção, save v2/v3 e foco', () => {
  for (const original of [initial(), upgradeManagement(initial())]) {
    const before = structuredClone(original);
    const career = activateIndividualAttributes(freeze(original));
    assert.deepEqual(original, before);
    assert.deepEqual(career.origin, before.origin);
    assert.equal(career.simulationModel, 'attributes-1');
    assert.equal(Object.keys(career.attributeDevelopment!.players).length, Object.keys(career.players).length);
    assert.strictEqual(activateIndividualAttributes(career), career);
    for (const club of currentClubs(career)) for (const player of club.players) {
      assert.deepEqual(player.individualAttributes, career.attributeDevelopment!.players[player.id].attributes);
      assert.equal(player.overall, playerOverall(player));
    }
    assert.deepEqual(careerView(career).clubs, currentClubs(career));
    const trained = setTrainingFocus(career, 'physical');
    assert.equal(career.attributeDevelopment!.focus, 'balanced');
    assert.equal(trained.attributeDevelopment!.focus, 'physical');
    assert.deepEqual(decodeCareerSave(encodeCareerSave(trained)), trained);
    assert.throws(() => setTrainingFocus(before, 'physical'));
    assert.throws(() => setTrainingFocus(career, 'invalid' as 'physical'));
  }
  const classic = createCareer(data, data.clubs[0].id, 12345);
  assert.deepEqual(decodeCareerSave(encodeCareerSave(classic)), classic);
  const events = initial();
  const reopened = decodeCareerSave(encodeCareerSave(events));
  assert.ok(reopened.schemaVersion !== 1);
  assert.equal(reopened.simulationModel, 'events-1');
  assert.equal(events.attributeDevelopment, undefined);
});

test('attributes integração: evolução usa minutos/notas reais uma vez, rápida igual a passos e descanso individual idempotente', () => {
  const career = setTrainingFocus(activateIndividualAttributes(initial()), 'passing');
  const originBefore = structuredClone(career.origin);
  const round = finishRound(startRound(career));
  let stepped = startRound(career);
  while (stepped.status !== 'finished') stepped = stepMinute(stepped);
  const next = commitRound(freeze(career), round);
  assert.deepEqual(commitRound(career, stepped), next);
  assert.throws(() => commitRound(next, round));
  let unused = 0;
  for (const club of currentClubs(career)) for (const player of club.players) {
    const team = round.matches.flatMap(m => [m.state.home, m.state.away]).find(t => t.id === club.id);
    const live = team?.players[player.id];
    const expected = developPlayer(player, { seed: hash(`${career.origin.seed}:development:${career.round}:${player.id}`), minutes: live?.actions.minutes ?? 0, rating: live?.rating ?? 6,
      focus: club.id === career.origin.managedClubId ? 'passing' : 'balanced', phase: 'round', round: career.round });
    assert.deepEqual(next.attributeDevelopment!.players[player.id], { attributes: getPlayerAttributes(expected.player), lastDelta: expected.development.deltas, overallDelta: expected.development.overallDelta });
    if (!live?.actions.minutes) unused++;
  }
  assert.ok(unused > 0);
  assert.deepEqual(next.origin, originBefore);
  assert.deepEqual(decodeCareerSave(encodeCareerSave(next)), next);
  const rested = recoverPlayers(next, 3);
  for (const club of currentClubs(next)) for (const player of club.players) assert.equal(rested.players[player.id].energy, recoverPlayerEnergy(player, next.players[player.id].energy, 3));
  const prepared = prepareNextRound(next);
  assert.strictEqual(prepareNextRound(prepared), prepared);
  assert.deepEqual(decodeCareerSave(encodeCareerSave(prepared)), prepared);
  assert.throws(() => commitRound(setTrainingFocus(career, 'physical'), round));
});

test('attributes codec: rejeita mapa incompleto/estranho, limites, foco/modelo e deltas inválidos', () => {
  const career = activateIndividualAttributes(initial());
  const id = Object.keys(career.players)[0];
  const mutate = (change: (value: any) => void) => { const raw = structuredClone(career); change(raw); assert.throws(() => decodeCareerSave(JSON.stringify(raw))); };
  mutate(raw => delete raw.attributeDevelopment.players[id]);
  mutate(raw => raw.attributeDevelopment.players.extra = raw.attributeDevelopment.players[id]);
  mutate(raw => delete raw.attributeDevelopment.players[id].attributes.passe);
  mutate(raw => raw.attributeDevelopment.players[id].attributes.passe = 100);
  mutate(raw => raw.attributeDevelopment.players[id].attributes.passe = 0);
  mutate(raw => raw.attributeDevelopment.players[id].attributes.extra = 50);
  mutate(raw => raw.attributeDevelopment.players[id].attributes.passe = 50.1234567);
  mutate(raw => raw.attributeDevelopment.players[id].lastDelta.passe = 99);
  mutate(raw => raw.attributeDevelopment.players[id].lastDelta.extra = 1);
  mutate(raw => raw.attributeDevelopment.focus = 'invalid');
  mutate(raw => raw.simulationModel = 'events-1');
  mutate(raw => delete raw.attributeDevelopment);
  mutate(raw => raw.attributeDevelopment.model = 'events-1');
});

test('attributes gestão: evolução não reescreve economia ou invalida transferência histórica', () => {
  const original = upgradeManagement(initial());
  const candidate = marketPlayers(original).find(row => row.club.id !== original.origin.managedClubId && !transferPreview(original, row.player.id).reason);
  assert.ok(candidate);
  const bought = finalizeTransfer(original, candidate.player.id, transferPreview(original, candidate.player.id).askingPrice, false);
  const career = activateIndividualAttributes(bought);
  for (const state of Object.values(career.attributeDevelopment!.players)) for (const name of Object.keys(state.attributes) as (keyof typeof state.attributes)[]) state.attributes[name] = 99;
  assert.deepEqual(marketPlayers(career).map(p => [p.player.id, p.value, p.salary]), marketPlayers(bought).map(p => [p.player.id, p.value, p.salary]));
  assert.deepEqual(transferPreview(career, candidate.player.id), transferPreview(bought, candidate.player.id));
  assert.deepEqual(decodeCareerSave(encodeCareerSave(career)), career);
  assert.ok(currentClubs(career).find(c => c.id === career.origin.managedClubId)!.players.some(p => p.id === candidate.player.id && p.overall === 99));
});

test('attributes codec: pênalti e faltas cobram origem causal, sem criador/assistência direta', () => {
  for (const delivery of ['penalty', 'directFreeKick', 'crossFreeKick'] as const) {
    const sample = (seed: number) => {
      const career = activateIndividualAttributes(migrateCareer(createCareer(data, data.clubs[0].id, seed)));
      const finished = finishRound(startRound(career));
      return { finished, next: commitRound(career, finished) };
    };
    let { finished, next } = sample(12345);
    for (let offset = 1; offset <= 20 && !Object.values(next.results).some(result => result.events.some(event => event.delivery === delivery)); offset++) ({ finished, next } = sample(12345 + offset));
    assert.deepEqual(decodeCareerSave(encodeCareerSave(next)), next);
    const fixtureId = Object.keys(next.results).find(id => next.results[id].events.some(event => event.delivery === delivery));
    assert.ok(fixtureId, `fixture tem ${delivery}`);
    const result = next.results[fixtureId];
    const shot = result.events.find(event => event.delivery === delivery)!;
    const recovery = result.events.find(event => event.sequenceId === shot.sequenceId && event.type === 'recovery')!;
    const raw = structuredClone(next);
    raw.results[fixtureId].events.find(event => event.id === recovery.id)!.phase = 'recovery';
    assert.throws(() => decodeCareerSave(JSON.stringify(raw)));
    // Remove prior foul, reconciling counts/momentum so the causal link is tested.
    const missingFoul = structuredClone(next);
    const changed = missingFoul.results[fixtureId];
    const before = changed.events.slice(0, changed.events.findIndex(event => event.id === recovery.id));
    const foul = [...before].reverse().find(event => event.type === 'foul')!;
    assert.ok(foul);
    assert.equal(foul.zone, 'attacking');
    const movedFoul = structuredClone(next);
    const movedResult = movedFoul.results[fixtureId];
    // Keep the entire prior possession internally valid while moving its foul to
    // midfield: omit only its last progression and reconcile momentum links.
    const removed = new Set(movedResult.events.filter(event => event.sequenceId === foul.sequenceId && event.zone === 'attacking' && (event.type === 'progression' || event.type === 'interception' && event.teamId === shot.teamId)).map(event => event.id));
    const highRecoveries = movedResult.events.filter(event => removed.has(event.id) && event.type === 'interception').length;
    if (highRecoveries) (shot.teamId === finished.matches.find(match => match.fixtureId === fixtureId)!.state.home.id ? movedResult.homeStats : movedResult.awayStats).offensiveRecoveries! -= highRecoveries;
    movedResult.events = movedResult.events.filter(event => !removed.has(event.id)).map(event => event.sequenceId === foul.sequenceId && event.zone === 'attacking' ? { ...event, zone: 'midfield' as const } : event);
    for (const point of movedResult.momentumByMinute) point.eventIds = point.eventIds.filter(id => !removed.has(id));
    assert.throws(() => decodeCareerSave(JSON.stringify(movedFoul)), `${delivery} exige falta anterior no ataque`);
    changed.events = changed.events.filter(event => event.id !== foul.id);
    (foul.teamId === finished.matches.find(match => match.fixtureId === fixtureId)!.state.home.id ? changed.homeStats : changed.awayStats).fouls--;
    changed.momentumByMinute.find(point => point.minute === foul.minute)!.eventIds = changed.momentumByMinute.find(point => point.minute === foul.minute)!.eventIds.filter(id => id !== foul.id);
    assert.throws(() => decodeCareerSave(JSON.stringify(missingFoul)));
    if (delivery !== 'crossFreeKick') {
      const creator = structuredClone(next);
      const r = creator.results[fixtureId];
      const recoveryIndex = r.events.findIndex(event => event.id === recovery.id);
      const team = finished.matches.find(match => match.fixtureId === fixtureId)!.state;
      const side = team.home.id === shot.teamId ? 'home' : 'away';
      const other = Object.keys(team[side].players).find(id => id !== shot.playerId)!;
      const pass = { id: 'forged-creator', minute: shot.minute, teamId: shot.teamId, type: 'pass' as const, sequenceId: shot.sequenceId, playerId: other, zone: 'attacking' as const, phase: 'creation' as const, completed: true };
      r.events.splice(recoveryIndex + 1, 0, pass);
      const stats = side === 'home' ? r.homeStats : r.awayStats;
      stats.passesAttempted++; stats.passesCompleted++; stats.passAccuracy = stats.passesCompleted / stats.passesAttempted * 100;
      r.momentumByMinute.find(point => point.minute === shot.minute)!.eventIds = r.events.filter(event => event.minute === shot.minute).map(event => event.id);
      assert.throws(() => decodeCareerSave(JSON.stringify(creator)));
    }
  }
});

test('attributes integração: temporada 38 rodadas com histórico misto preserva origem e save até32MB', () => {
  let career = initial();
  career = commitRound(career, finishRound(startRound(career)));
  const firstResults = structuredClone(career.results);
  const originBefore = structuredClone(career.origin);
  career = activateIndividualAttributes(career);
  while (career.round <= 38) {
    career = prepareNextRound(career);
    career = commitRound(career, finishRound(startRound(career)));
  }
  assert.equal(career.round, 39);
  assert.equal(Object.keys(career.results).length, 380);
  assert.deepEqual(career.origin, originBefore);
  for (const [id, result] of Object.entries(firstResults)) assert.deepEqual(career.results[id], result);
  assert.ok(Object.values(career.results).some(result => result.simulationModel === 'events-1'));
  assert.ok(Object.values(career.results).some(result => result.simulationModel === 'attributes-1'));
  const text = encodeCareerSave(career);
  assert.ok(new TextEncoder().encode(text).length <= 32 * 1024 * 1024);
  assert.deepEqual(decodeCareerSave(text), career);
});
