import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { advanceRound, autoLineup, createCareer, standings, validateLineup } from '../src/domain/game';
import { careerView } from '../src/domain/careerView';
import { decodeDetailedSave, encodeDetailedSave } from '../src/domain/detailedSave';
import {
  commitRound, decideRound, detailedStandings, finishRound, migrateCareer,
  pauseRound, prepareNextRound, resumeRound, startRound, stepMinute,
} from '../src/domain/roundSimulator';
import type { DetailedCareer, DetailedRound } from '../src/domain/detailedTypes';
import type { Dataset } from '../src/domain/types';

// A mesma base local de testes do projeto; nenhum save pessoal é usado como fixture.
const data: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
const initial = (clubId = data.clubs[0].id, seed = 12345): DetailedCareer =>
  migrateCareer(createCareer(data, clubId, seed));
const playRound = (career: DetailedCareer): DetailedCareer => commitRound(career, finishRound(startRound(career)));

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function changedLineup(career: DetailedCareer): string[] {
  const club = career.origin.clubs.find(club => club.id === career.origin.managedClubId)!;
  const lineup = [...(career.lineup ?? career.origin.lineup)];
  const reserve = club.players.find(player => player.position !== 'GK' && !lineup.includes(player.id));
  assert(reserve, 'fixture precisa de um reserva de linha próprio');
  lineup[1] = reserve.id;
  assert.equal(validateLineup(club, lineup), null);
  return lineup;
}
function managedTeam(round: DetailedRound) {
  const match = round.matches.find(match => [match.state.home.id, match.state.away.id].includes(round.managedClubId));
  assert(match);
  return match.state.home.id === round.managedClubId ? match.state.home : match.state.away;
}

test('integração detailed: contrato e save v2 antigos dispensam lineup e restedRound', () => {
  for (const career of [initial(), playRound(initial())]) {
    // O contrato tipado e o JSON anterior à integração não contêm os novos campos.
    const legacy: DetailedCareer = { ...career };
    delete legacy.lineup;
    delete legacy.restedRound;
    const decoded = decodeDetailedSave(JSON.stringify(legacy));
    assert.deepEqual(decoded, legacy);
    assert.equal(Object.hasOwn(decoded, 'lineup'), false);
    assert.equal(Object.hasOwn(decoded, 'restedRound'), false);
    assert.deepEqual(decodeDetailedSave(encodeDetailedSave(decoded)), legacy);
    assert.deepEqual(careerView(decoded).lineup, legacy.origin.lineup);
    assert.deepEqual(managedTeam(startRound(decoded)).lineup, legacy.origin.lineup);
  }
});

test('integração detailed: lineup própria sobrevive ao save e é usada como mandante e visitante', () => {
  const fixture = initial().origin.fixtures[0];
  for (const clubId of [fixture.homeId, fixture.awayId]) {
    const career = initial(clubId);
    const originBefore = structuredClone(career.origin);
    const edited: DetailedCareer = { ...career, lineup: changedLineup(career), restedRound: career.round };
    const decoded = decodeDetailedSave(encodeDetailedSave(edited));
    assert.deepEqual(decoded, edited);
    assert.notDeepEqual(decoded.lineup, decoded.origin.lineup);
    assert.deepEqual(careerView(decoded).lineup, edited.lineup);
    const round = startRound(decoded);
    assert.deepEqual(managedTeam(round).lineup, edited.lineup);
    assert.deepEqual(decoded.origin, originBefore);
    for (const match of round.matches) for (const team of [match.state.home, match.state.away]) {
      if (team.id !== clubId) {
        assert.deepEqual(team.lineup, autoLineup(decoded.origin.clubs.find(club => club.id === team.id)!));
      }
    }
  }
});

test('integração detailed: codec rejeita goleiro fora do slot 0, elenco estrangeiro e lineup inválida', () => {
  const career = initial();
  const own = career.origin.clubs.find(club => club.id === career.origin.managedClubId)!;
  const other = career.origin.clubs.find(club => club.id !== own.id)!;
  const lineup = career.origin.lineup;
  const reserveKeeper = own.players.find(player => player.position === 'GK' && player.id !== lineup[0]);
  assert(reserveKeeper, 'fixture precisa de um segundo goleiro');
  const invalid: [string, string[]][] = [
    ['goleiro trocado com jogador de linha', [lineup[1], lineup[0], ...lineup.slice(2)]],
    ['sem goleiro no gol', [own.players.find(player => player.position !== 'GK' && !lineup.includes(player.id))!.id, ...lineup.slice(1)]],
    ['segundo goleiro em campo', [lineup[0], reserveKeeper.id, ...lineup.slice(2)]],
    ['goleiro adversário', [autoLineup(other)[0], ...lineup.slice(1)]],
    ['jogador de linha adversário', [lineup[0], autoLineup(other)[1], ...lineup.slice(2)]],
    ['escalação inteira adversária', autoLineup(other)],
    ['ID inexistente', [lineup[0], 'jogador-inexistente', ...lineup.slice(2)]],
    ['jogador duplicado', [lineup[0], lineup[2], ...lineup.slice(2)]],
    ['dez jogadores', lineup.slice(0, 10)],
    ['doze jogadores', [...lineup, reserveKeeper.id]],
  ];
  const before = JSON.stringify(career);
  for (const [label, selected] of invalid) {
    const broken: DetailedCareer = { ...career, lineup: selected };
    assert.throws(() => decodeDetailedSave(JSON.stringify(broken)), /detailed-1/, label);
    assert.throws(() => encodeDetailedSave(broken), /detailed-1/, label);
  }
  assert.equal(JSON.stringify(career), before);
});

test('integração detailed: projeção Career é somente leitura e mantém históricos v1 e v2 sem duplicar', () => {
  const old = advanceRound(createCareer(data, data.clubs[0].id, 12345));
  const career = freeze(playRound(migrateCareer(old)));
  const before = JSON.stringify(career);
  const view = careerView(career);
  assert.equal(JSON.stringify(career), before);
  assert.equal(view.round, 3);
  assert.equal(career.origin.round, 2);
  assert.equal(view.managedClubId, career.origin.managedClubId);
  assert.deepEqual(view.clubs, career.origin.clubs);
  assert.deepEqual(view.source, career.origin.source);
  assert.deepEqual(view.competition, career.origin.competition);
  assert.deepEqual(view.lineup, career.origin.lineup);
  assert.notEqual(view.lineup, career.origin.lineup);
  assert.equal(view.fixtures.length, career.origin.fixtures.length);
  assert.equal(view.fixtures.filter(fixture => fixture.result).length, 20);
  assert.deepEqual(standings(view), detailedStandings(career));
  for (const fixture of view.fixtures) {
    const detailed = career.results[fixture.id];
    if (!detailed) {
      assert.deepEqual(fixture, career.origin.fixtures.find(original => original.id === fixture.id));
      continue;
    }
    assert.deepEqual(fixture.result, {
      homeGoals: detailed.homeGoals, awayGoals: detailed.awayGoals, seed: detailed.seed,
      homeStats: { shots: detailed.homeStats.shots, onTarget: detailed.homeStats.onTarget, xg: detailed.homeStats.xg },
      awayStats: { shots: detailed.awayStats.shots, onTarget: detailed.awayStats.onTarget, xg: detailed.awayStats.xg },
      events: detailed.events.filter(event => event.type === 'goal' || event.type === 'shot').map(event => ({
        minute: event.minute, teamId: event.teamId, playerId: event.playerId!, type: event.type, quality: event.quality!,
      })),
    });
  }
  // Os arrays e resultados construídos pela projeção não são os dados detalhados.
  view.lineup.reverse();
  const projected = view.fixtures.find(fixture => career.results[fixture.id])!.result!;
  projected.homeGoals++;
  projected.homeStats.shots++;
  projected.events.length = 0;
  assert.equal(JSON.stringify(career), before);
});

test('integração detailed: projeção reduz mentalidades extremas sem editar tática ou origem', () => {
  const career = initial();
  for (const [mentality, expected] of [
    ['ultraDefensive', 'defensive'], ['defensive', 'defensive'], ['balanced', 'balanced'],
    ['attacking', 'attacking'], ['ultraAttacking', 'attacking'],
  ] as const) {
    const edited = freeze({ ...career, lineup: changedLineup(career), tactics: { ...career.tactics, mentality } });
    const before = JSON.stringify(edited);
    const view = careerView(edited);
    assert.equal(view.mentality, expected);
    assert.deepEqual(view.lineup, edited.lineup);
    assert.notEqual(view.lineup, edited.lineup);
    assert.equal(JSON.stringify(edited), before);
    assert.equal(edited.origin.mentality, 'balanced');
  }
});

test('integração detailed: prepareNextRound recupera três dias x oito com teto, uma vez por rodada', () => {
  const career = initial();
  const energies = [0, 40, 76, 90, 100];
  Object.values(career.players).forEach((record, index) => { record.energy = energies[index % energies.length]; });
  freeze(career);
  const before = JSON.stringify(career);
  const rested = prepareNextRound(career);
  assert.equal(rested.restedRound, career.round);
  for (const [id, record] of Object.entries(career.players)) {
    assert.deepEqual(rested.players[id], { ...record, energy: Math.min(100, record.energy + 3 * 8) });
  }
  assert.deepEqual({ ...rested, players: career.players, restedRound: undefined }, { ...career, restedRound: undefined });
  assert.deepEqual(prepareNextRound(rested), rested);
  assert.equal(JSON.stringify(career), before);
});

test('integração detailed: descanso persistido não se repete após recarregar e renova na rodada seguinte', () => {
  const career = initial();
  for (const record of Object.values(career.players)) record.energy = 40;
  const rested = prepareNextRound(career);
  const restored = decodeDetailedSave(encodeDetailedSave(rested));
  assert(Object.values(restored.players).every(record => record.energy === 64));
  assert.equal(restored.restedRound, 1);
  assert.deepEqual(prepareNextRound(restored), restored);
  assert.deepEqual(prepareNextRound(decodeDetailedSave(encodeDetailedSave(prepareNextRound(restored)))), restored);
  const after = playRound(restored);
  assert.equal(after.round, 2);
  assert.equal(after.restedRound, 1);
  assert(Object.values(after.players).some(record => record.energy < 64), 'fechamento deve preservar fadiga real');
  const saved = decodeDetailedSave(encodeDetailedSave(after));
  const next = prepareNextRound(saved);
  assert.equal(next.restedRound, 2);
  for (const [id, record] of Object.entries(saved.players)) {
    assert.equal(next.players[id].energy, Math.min(100, record.energy + 24));
  }
  assert.deepEqual(prepareNextRound(decodeDetailedSave(encodeDetailedSave(next))), next);
});

test('integração detailed: codec rejeita marcador de descanso futuro ou fora do contrato', () => {
  const career = initial();
  for (const restedRound of [career.round + 1, 0, -1, 1.5, 64]) {
    const broken = { ...career, restedRound };
    assert.throws(() => decodeDetailedSave(JSON.stringify(broken)), /detailed-1/);
    assert.throws(() => encodeDetailedSave(broken), /detailed-1/);
  }
});

test('integração detailed: origem congelada sobrevive a edição, decisão, descanso, rodada e save', () => {
  const source = freeze(createCareer(data, data.clubs[0].id, 12345));
  const sourceBefore = JSON.stringify(source);
  const career = migrateCareer(source);
  assert.notEqual(career.origin, source);
  freeze(career.origin);
  const before = JSON.stringify(career);
  const edited: DetailedCareer = {
    ...career, lineup: changedLineup(career),
    tactics: { ...career.tactics, mentality: 'ultraAttacking', formation: '4-3-3', style: 'highPress' },
  };
  const ready = prepareNextRound(edited);
  let round = startRound(ready);
  for (let minute = 0; minute < 30; minute++) round = stepMinute(round);
  const own = round.matches.find(match => [match.state.home.id, match.state.away.id].includes(source.managedClubId))!;
  const changedTactics = { ...ready.tactics, mentality: 'ultraDefensive' as const, style: 'lowBlock' as const };
  round = decideRound(round, { fixtureId: own.fixtureId, command: { type: 'tactics', tactics: changedTactics } });
  const next = commitRound(ready, finishRound(round));
  assert.equal(next.round, 2);
  assert.deepEqual(next.lineup, edited.lineup);
  assert.deepEqual(next.tactics, changedTactics);
  assert.deepEqual(next.origin, source);
  assert.equal(JSON.stringify(source), sourceBefore);
  assert.equal(JSON.stringify(career), before);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(next)), next);
  assert.deepEqual(careerView(next).lineup, edited.lineup);
  assert.equal(careerView(next).mentality, 'defensive');
  assert.deepEqual(next.origin.lineup, source.lineup);
  assert(next.origin.fixtures.every(fixture => fixture.result === null));
});

test('integração detailed: finishRound rápido e passos por minuto produzem rodada e carreira idênticas', () => {
  for (const seed of [0, 12345]) {
    const base = initial(undefined, seed);
    const career = freeze(prepareNextRound({ ...base, lineup: changedLineup(base) }));
    const before = JSON.stringify(career);
    let prefix = startRound(career);
    for (let minute = 0; minute < 30; minute++) prefix = stepMinute(prefix);
    const own = prefix.matches.find(match => [match.state.home.id, match.state.away.id].includes(career.origin.managedClubId))!;
    prefix = decideRound(prefix, {
      fixtureId: own.fixtureId,
      command: { type: 'tactics', tactics: { ...career.tactics, mentality: 'attacking', style: 'longBall' } },
    });
    const prefixBefore = JSON.stringify(prefix);
    const quick = finishRound(pauseRound(prefix));
    let stepped = resumeRound(pauseRound(prefix));
    while (stepped.status !== 'finished') stepped = stepMinute(stepped);
    assert.deepEqual(quick, stepped);
    assert(quick.minute >= 93 && quick.minute <= 97);
    assert.deepEqual(commitRound(career, quick), commitRound(career, stepped));
    assert.deepEqual(
      decodeDetailedSave(encodeDetailedSave(commitRound(career, quick))),
      decodeDetailedSave(encodeDetailedSave(commitRound(career, stepped))),
    );
    assert.equal(JSON.stringify(prefix), prefixBefore);
    assert.equal(JSON.stringify(career), before);
  }
});

test('integração detailed: temporada de 38 rodadas mantém save v2 íntegro e origem preservada', () => {
  let career = initial();
  career = { ...career, lineup: changedLineup(career) };
  const originBefore = JSON.stringify(career.origin);
  assert.equal(Math.max(...career.origin.fixtures.map(fixture => fixture.round)), 38);
  for (let round = 1; round <= 38; round++) {
    const ready = prepareNextRound(career);
    const restored = decodeDetailedSave(encodeDetailedSave(ready));
    assert.deepEqual(restored, ready, `save pré-rodada ${round}`);
    assert.deepEqual(prepareNextRound(restored), restored, `descanso único na rodada ${round}`);
    const next = playRound(restored);
    assert.equal(next.round, round + 1);
    assert.equal(next.restedRound, round);
    assert.equal(Object.keys(next.results).length, round * 10);
    assert.equal(JSON.stringify(next.origin), originBefore);
    assert.deepEqual(next.lineup, career.lineup);
    const saved = encodeDetailedSave(next);
    career = decodeDetailedSave(saved);
    assert.deepEqual(career, next, `save pós-rodada ${round}`);
    assert.deepEqual(JSON.parse(encodeDetailedSave(career)), JSON.parse(saved));
  }
  const table = detailedStandings(career);
  assert.equal(career.round, 39);
  assert.equal(Object.keys(career.results).length, 380);
  assert.equal(table.length, 20);
  assert(table.every(row => row.played === 38 && row.played === row.wins + row.draws + row.losses && row.points === row.wins * 3 + row.draws));
  assert.equal(table.reduce((sum, row) => sum + row.goalsFor, 0), table.reduce((sum, row) => sum + row.goalsAgainst, 0));
  const goals = Object.values(career.results).reduce((sum, result) => sum + result.homeGoals + result.awayGoals, 0);
  assert.equal(Object.values(career.players).reduce((sum, record) => sum + record.goals, 0), goals);
  assert.equal(table.reduce((sum, row) => sum + row.goalsFor, 0), goals);
  assert(Object.values(career.players).every(record => record.energy >= 0 && record.energy <= 100));
  assert.deepEqual(standings(careerView(career)), table);
  assert.equal(careerView(career).fixtures.filter(fixture => fixture.result).length, 380);
  assert.throws(() => startRound(career), /terminou/);
  assert.equal(JSON.stringify(career.origin), originBefore);
});
