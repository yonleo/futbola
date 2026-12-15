import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import type { Dataset } from '../src/domain/types';
import { createCareer } from '../src/domain/game';
import { migrateCareer, startRound, stepMinute, pauseRound, decideRound, finishRound, commitRound } from '../src/domain/roundSimulator';
import { decodeDetailedSave, encodeDetailedSave } from '../src/domain/detailedSave';

const dataset = data as Dataset;
function manyDecisions() {
  const career = migrateCareer(createCareer(dataset, dataset.clubs[0].id, 12345));
  let round = pauseRound(stepMinute(startRound(career)));
  const own = round.matches.find(match => [match.state.home.id, match.state.away.id].includes(career.origin.managedClubId))!;
  const side = own.state.home.id === career.origin.managedClubId ? 'home' : 'away';
  const rng = own.state.rngState;
  for (let index = 0; index < 101; index++) {
    round = decideRound(round, { fixtureId: own.fixtureId, command: { type: 'tactics', tactics: { ...career.tactics, mentality: index % 2 ? 'defensive' : 'attacking' } } });
  }
  const current = round.matches.find(match => match.fixtureId === own.fixtureId)!.state;
  assert.equal(current.minute, 1);
  assert.equal(current.rngState, rng);
  assert.equal(current.status, 'paused');
  assert.equal(current[side].tactics.mentality, 'attacking');
  assert.equal(current.decisions.length, 101);
  return { career: commitRound(career, finishRound(round)), fixtureId: own.fixtureId };
}

test('save detailed: 101 decisões pausadas no mesmo minuto continuam exportáveis sem perder eventos', () => {
  const { career, fixtureId } = manyDecisions();
  const result = career.results[fixtureId];
  assert(result.momentumByMinute[0].eventIds.length > 100);
  assert.equal(result.events.filter(event => event.type === 'tactics' && event.minute === 1).length, 101);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(career)), career);
});

test('save detailed: mais de 3000 eventos consistentes são aceitos; vínculos adulterados continuam rejeitados', () => {
  const { career, fixtureId } = manyDecisions();
  const result = career.results[fixtureId];
  const template = result.events.find(event => event.type === 'tactics')!;
  // Amplia apenas o histórico de comandos válidos, sem inventar ações/estatísticas esportivas.
  const extra = Array.from({ length: 3001 }, () => ({ ...structuredClone(template), minute: 1 }));
  result.events = [...result.events.filter(event => event.minute <= 1), ...extra, ...result.events.filter(event => event.minute > 1)]
    .map((event, index) => ({ ...event, id: `e${index + 1}` }));
  for (const point of result.momentumByMinute) point.eventIds = result.events.filter(event => event.minute === point.minute).map(event => event.id);
  assert(result.events.length > 3000);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(career)), career);
  const corrupted = structuredClone(career);
  corrupted.results[fixtureId].momentumByMinute[0].eventIds.pop();
  assert.throws(() => encodeDetailedSave(corrupted), /inconsistente/);
  const foreign = structuredClone(career);
  foreign.results[fixtureId].events.find(event => event.type === 'tactics')!.teamId = 'clube-inexistente';
  assert.throws(() => encodeDetailedSave(foreign), /inconsistente/);
});

test('save detailed: limite global de 32 MB permanece em vigor', () => {
  assert.throws(() => decodeDetailedSave(' '.repeat(32 * 1024 * 1024 + 1)), /excede 32 MB/);
});
