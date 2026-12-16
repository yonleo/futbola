import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import { createCareer, autoLineup } from '../src/domain/game';
import { startDetailedMatch, stepMinute, pauseMatch, resumeMatch, finishDetailedMatch, applyMatchDecision, teamStrength, pitchPlayers } from '../src/domain/matchEngine';
import { migrateCareer, startRound, finishRound, commitRound, detailedStandings, topScorers, pauseRound, resumeRound, decideRound, recoverPlayers, stepMinute as roundStep } from '../src/domain/roundSimulator';
import { DEFAULT_TACTICS, FORMATIONS } from '../src/domain/tactics';
import type { Dataset } from '../src/domain/types';
const clubs = (data as Dataset).clubs;
const initial = (seed = 12345) => startDetailedMatch(clubs[0], clubs[7], { seed, homeAI: false, awayAI: false });
function substitute(state: ReturnType<typeof initial>, n = 1) {
  for (let i = 0; i < n; i++) {
    const out = Object.values(state.home.players).find(player => player.status === 'playing' && player.player.position !== 'GK')!;
    const input = Object.values(state.home.players).find(player => player.status === 'bench' && player.player.position !== 'GK')!;
    state = applyMatchDecision(state, 'home', { type: 'substitute', outgoingId: out.player.id, incomingId: input.player.id });
  }
  return state;
}
test('detailed: determinismo, JSON/retomada, pausa e imutabilidade com decisões iguais', () => {
  let first = initial(), second = initial();
  for (let minute = 0; minute < 45; minute++) { first = stepMinute(first); second = stepMinute(second); }
  const before = JSON.stringify(first);
  first = applyMatchDecision(first, 'home', { type: 'tactics', tactics: { ...DEFAULT_TACTICS, mentality: 'ultraAttacking', style: 'highPress', formation: '3-5-2' } });
  second = applyMatchDecision(second, 'home', { type: 'tactics', tactics: { ...DEFAULT_TACTICS, mentality: 'ultraAttacking', style: 'highPress', formation: '3-5-2' } });
  assert.notEqual(before, JSON.stringify(first));
  const paused = pauseMatch(first); assert.equal(stepMinute(paused), paused);
  const restored = JSON.parse(JSON.stringify(resumeMatch(paused)));
  assert.deepEqual(finishDetailedMatch(restored), finishDetailedMatch(second));
  assert.deepEqual(initial(), initial());
});
test('detailed: cinco substituições, energia cheia, proíbe reentrada e função de goleiro', () => {
  let state = initial();
  for (let i = 0; i < 20; i++) state = stepMinute(state);
  const before = JSON.stringify(state);
  const next = substitute(state);
  assert.equal(JSON.stringify(state), before);
  const event = next.result.events.find(event => event.type === 'substitution')!;
  assert.equal(next.home.players[event.otherPlayerId!].energy, 100);
  assert.equal(next.home.players[event.playerId!].status, 'substituted');
  const on = next.home.lineup.find((id, slot) => slot > 0 && id)!;
  assert.throws(() => applyMatchDecision(next, 'home', { type: 'substitute', outgoingId: on, incomingId: event.playerId! }), /inválida/);
  const five = substitute(next, 4); assert.equal(five.home.substitutions, 5);
  assert.throws(() => substitute(five), /cinco/);
});
test('detailed: substituição altera setor imediatamente e mudança tática muda a continuação', () => {
  let state = initial(42);
  while (state.minute < 30) state = stepMinute(state);
  const outId = state.home.lineup[9]!;
  const reserve = Object.values(state.home.players).find(player => player.status === 'bench' && player.player.position === 'FW')!;
  const tired = structuredClone(state);
  tired.home.players[outId].energy = 0;
  // Atualiza apenas cópia usada como entrada para a experiência controlada.
  tired.home.players[reserve.player.id].player.attributes.finishing = 100;
  const strength = teamStrength(tired.home).attack;
  const changed = applyMatchDecision(tired, 'home', { type: 'substitute', outgoingId: outId, incomingId: reserve.player.id });
  assert(teamStrength(changed.home).attack > strength);
  const tactical = applyMatchDecision(state, 'home', { type: 'tactics', tactics: { ...DEFAULT_TACTICS, mentality: 'ultraAttacking', style: 'longBall' } });
  assert.equal(tactical.rngState, state.rngState);
  assert.equal(tactical.minute, state.minute);
  assert.notDeepEqual(finishDetailedMatch(tactical).result.homeStats, finishDetailedMatch(state).result.homeStats);
});
test('detailed: rendimento perde força por energia, formação muda coordenadas/setores', () => {
  const state = initial();
  const tired = structuredClone(state.home);
  for (const player of Object.values(tired.players)) player.energy = 20;
  assert(teamStrength(tired).attack < teamStrength(state.home).attack);
  for (const formation of Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]) {
    const changed = applyMatchDecision(state, 'home', { type: 'tactics', tactics: { ...DEFAULT_TACTICS, formation } });
    const pitch = pitchPlayers(changed.home);
    assert.equal(pitch.length, 11); assert(pitch.every(player => player.x >= 0 && player.x <= 100 && player.y >= 0 && player.y <= 100));
  }
});
test('detailed: estatísticas, eventos, momentum e notas conciliam ao final', () => {
  for (const seed of [0, 1, 7, 42, 12345, 4294967295]) {
    const state = finishDetailedMatch(initial(seed)), r = state.result;
    assert(state.minute >= 93 && state.minute <= 97);
    assert.equal(r.momentumByMinute.length, state.minute);
    assert(r.momentumByMinute.every((point, index) => point.minute === index + 1 && point.value >= -100 && point.value <= 100));
    for (const side of ['home', 'away'] as const) {
      const stats = side === 'home' ? r.homeStats : r.awayStats;
      const goals = side === 'home' ? r.homeGoals : r.awayGoals;
      const events = r.events.filter(event => event.teamId === state[side].id);
      const shots = events.filter(event => event.type === 'shot' || event.type === 'goal');
      assert.equal(shots.length, stats.shots);
      assert.equal(events.filter(event => event.type === 'goal').length, goals);
      assert.equal(shots.filter(event => event.onTarget).length, stats.onTarget);
      assert.equal(stats.shots, stats.offTarget + stats.onTarget + (stats.blockedShots ?? 0));
      assert.equal(stats.saves, (side === 'home' ? r.awayStats.onTarget - r.awayGoals : r.homeStats.onTarget - r.homeGoals));
      assert.equal(events.filter(event => event.type === 'yellow').length, stats.yellowCards);
      assert.equal(events.filter(event => event.type === 'red').length, stats.redCards);
      assert(stats.passesCompleted <= stats.passesAttempted);
      assert(Math.abs(stats.xg - shots.reduce((sum, event) => sum + event.quality!, 0)) <= .00051);
      const actions = Object.values(state[side].players).map(player => player.actions);
      assert.equal(actions.reduce((sum, action) => sum + action.goals, 0), goals);
      assert.equal(actions.reduce((sum, action) => sum + action.passesAttempted, 0), stats.passesAttempted);
      assert.equal(actions.reduce((sum, action) => sum + action.saves, 0), stats.saves);
    }
    assert(Math.abs(r.homeStats.possession + r.awayStats.possession - 100) < 1e-8);
    assert(Object.values(r.ratings).every(rating => rating >= 3 && rating <= 10 && Math.abs(rating * 10 - Math.round(rating * 10)) < 1e-8));
    assert(r.mvp && r.ratings[r.mvp.playerId] === r.mvp.rating);
    for (const event of r.events.filter(event => ['goal', 'red', 'substitution'].includes(event.type) && event.minute > 0)) assert(r.momentumByMinute[event.minute - 1].eventIds.includes(event.id));
  }
});
test('detailed: rodada simultânea, decisões próprias, pausa e fechamento único atualizam carreira', () => {
  const old = createCareer(data as Dataset, clubs[0].id, 12345);
  const career = migrateCareer(old), before = JSON.stringify(career);
  let round = startRound(career);
  const paused = pauseRound(round); assert.equal(roundStep(paused), paused);
  round = resumeRound(paused);
  const own = round.matches.find(match => [match.state.home.id, match.state.away.id].includes(old.managedClubId))!;
  round = decideRound(round, { fixtureId: own.fixtureId, command: { type: 'tactics', tactics: { ...DEFAULT_TACTICS, style: 'tikiTaka' } } });
  const other = round.matches.find(match => match !== own && ![match.state.home.id, match.state.away.id].includes(old.managedClubId))!;
  assert.throws(() => decideRound(round, { fixtureId: other.fixtureId, command: { type: 'tactics', tactics: DEFAULT_TACTICS } }), /próprio/);
  for (let i = 0; i < 10; i++) { round = roundStep(round); assert(round.matches.every(match => match.state.minute === round.minute)); }
  const final = finishRound(round), next = commitRound(career, final);
  assert.equal(JSON.stringify(career), before);
  assert.deepEqual(next.origin, old);
  assert.equal(next.round, 2);
  assert.equal(Object.keys(next.results).length, 10);
  assert(detailedStandings(next).every(row => row.played === 1));
  const totalGoals = Object.values(next.results).reduce((sum, r) => sum + r.homeGoals + r.awayGoals, 0);
  assert.equal(topScorers(next).reduce((sum, row) => sum + row.goals, 0), totalGoals);
  assert(Object.values(next.players).some(player => player.energy < 100));
  assert.throws(() => commitRound(next, final), /repetido/);
});
test('detailed: suspensão, fadiga persistente e recuperação explícita entre rodadas', () => {
  const career = migrateCareer(createCareer(data as Dataset, clubs[0].id, 12345));
  const unavailable = career.origin.lineup[1];
  career.players[unavailable].suspendedGames = 1;
  career.players[unavailable].energy = 40;
  const round = startRound(career);
  const own = round.matches.find(match => [match.state.home.id, match.state.away.id].includes(career.origin.managedClubId))!;
  const team = own.state.home.id === career.origin.managedClubId ? own.state.home : own.state.away;
  assert(!team.lineup.includes(unavailable));
  const next = commitRound(career, finishRound(round));
  assert.equal(next.players[unavailable].suspendedGames, 0);
  assert.equal(next.players[unavailable].energy, 40);
  const rested = recoverPlayers(next, 3);
  assert.equal(rested.players[unavailable].energy, 64);
  assert.equal(next.players[unavailable].energy, 40);
  assert.throws(() => recoverPlayers(next, -1), /Dias/);
});
test('detailed: IA substitui cansados e ajusta mentalidade; expulsos não voltam', () => {
  let ai = startDetailedMatch(clubs[0], clubs[7], { seed: 1, homeAI: true, awayAI: true });
  while (ai.minute < 74) ai = stepMinute(ai);
  const leading = structuredClone(ai);
  leading.result.homeGoals = 3; leading.result.awayGoals = 0;
  const adjusted = stepMinute(leading);
  assert.equal(adjusted.home.tactics.mentality, 'defensive');
  assert.equal(adjusted.away.tactics.mentality, 'attacking');
  assert(adjusted.home.substitutions > 0 && adjusted.away.substitutions > 0);
  assert(adjusted.result.events.some(event => event.type === 'substitution'));
  let sentOff: ReturnType<typeof initial> | null = null;
  for (let seed = 0; seed < 100 && !sentOff; seed++) {
    let candidate = initial(seed);
    while (candidate.status !== 'finished') {
      candidate = stepMinute(candidate);
      if (Object.values(candidate.home.players).some(player => player.status === 'sentOff')) { sentOff = candidate; break; }
    }
  }
  assert(sentOff, 'lote fixo deve produzir uma expulsão');
  const red = Object.values(sentOff.home.players).find(player => player.status === 'sentOff')!;
  assert(!sentOff.home.lineup.includes(red.player.id));
  const reserve = Object.values(sentOff.home.players).find(player => player.status === 'bench')!;
  assert.throws(() => applyMatchDecision(sentOff!, 'home', { type: 'substitute', outgoingId: red.player.id, incomingId: reserve.player.id }), /inválida/);
});
test('detailed: táticas têm efeitos agregados sobre passes, posse, chances e desgaste', () => {
  let possessionPasses = 0, directPasses = 0, pressureEnergy = 0, lowEnergy = 0, possessionShare = 0, directShare = 0;
  for (let seed = 0; seed < 30; seed++) {
    const options = { seed, homeAI: false, awayAI: false };
    const possession = finishDetailedMatch(startDetailedMatch(clubs[0], clubs[7], { ...options, homeTactics: { ...DEFAULT_TACTICS, style: 'possession' } }));
    const direct = finishDetailedMatch(startDetailedMatch(clubs[0], clubs[7], { ...options, homeTactics: { ...DEFAULT_TACTICS, style: 'longBall' } }));
    const pressure = finishDetailedMatch(startDetailedMatch(clubs[0], clubs[7], { ...options, homeTactics: { ...DEFAULT_TACTICS, style: 'highPress' } }));
    const low = finishDetailedMatch(startDetailedMatch(clubs[0], clubs[7], { ...options, homeTactics: { ...DEFAULT_TACTICS, style: 'lowBlock' } }));
    possessionPasses += possession.result.homeStats.passesAttempted; directPasses += direct.result.homeStats.passesAttempted;
    possessionShare += possession.result.homeStats.possession; directShare += direct.result.homeStats.possession;
    pressureEnergy += Object.values(pressure.home.players).reduce((sum, player) => sum + player.energy, 0);
    lowEnergy += Object.values(low.home.players).reduce((sum, player) => sum + player.energy, 0);
  }
  assert(possessionPasses > directPasses); assert(possessionShare > directShare); assert(pressureEnergy < lowEnergy);
});
