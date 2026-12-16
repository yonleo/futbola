import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOverall } from '../src/domain/attributes';
import { minuteEnergyCost, actionEnergyCost } from '../src/domain/energy';
import { attributeTeamStrength } from '../src/domain/attributeMatchEngine';
import { startDetailedMatch, stepMinute, finishDetailedMatch, applyMatchDecision, pauseMatch, resumeMatch } from '../src/domain/matchEngine';
import { tacticalModifiers, DEFAULT_TACTICS } from '../src/domain/tactics';
import type { Club } from '../src/domain/types';
import type { DetailedEvent, DetailedMatch } from '../src/domain/detailedTypes';
import {
  ATTRIBUTE_SEEDS, attributeClub, editAttributes, startAttributeFixture,
  advanceTo, shotEvents, HIGH_PRESS, syntheticProfiles, profileClub, receivingAssay, sameChanceProbabilities,
} from '../scripts/experiment-attributes';

// Synthetic independent fixtures; no real player evaluations or dataset/save I/O.
const seeds = ATTRIBUTE_SEEDS.slice(0, 40);
// More opportunities, not looser assertions, for isolated shot contrasts.
const conversionSeeds = Array.from({ length: 2000 }, (_, i) => (0xa771b + Math.imul(i + 1, 0x9e3779b1)) >>> 0);
function firstSequence(state: DetailedMatch): DetailedEvent[] {
  const sequenceId = state.result.events.find(e => e.type === 'recovery')?.sequenceId;
  assert(sequenceId, 'controlled first episode must really execute');
  return state.result.events.filter(e => e.sequenceId === sequenceId);
}
function restartEpisode(seed: number, restart: 'penalty' | 'freeKick' | 'corner', home = attributeClub('home'), away = attributeClub('away')) {
  const state = startAttributeFixture(seed, home, away);
  state.possession = { side: 'home', zone: 'attacking', transition: false, restart };
  return { state: stepMinute(state), initial: state };
}
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze); Object.freeze(value);
  }
  return value;
}
function close(actual: number, expected: number, tolerance = 1e-8) {
  assert(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
}

test('attributes-1: public routing, deterministic quick/live and serializable immutable snapshots', () => {
  const home = attributeClub('home'), away = attributeClub('away');
  const input = JSON.stringify([home, away]);
  for (const seed of seeds.slice(0, 6)) {
    const initial = deepFreeze(startAttributeFixture(seed, home, away));
    const quick = finishDetailedMatch(initial);
    let live = advanceTo(initial, 35);
    const paused = pauseMatch(live);
    assert.strictEqual(stepMinute(paused), paused);
    live = resumeMatch(JSON.parse(JSON.stringify(paused)) as DetailedMatch);
    live = advanceTo(live, live.endMinute);
    assert.deepEqual(live, quick);
    assert.equal(live.simulationModel, 'attributes-1');
    assert.equal(live.result.simulationModel, 'attributes-1');
    assert.equal(live.status, 'finished');
    assert.equal(initial.minute, 0);
    assert.equal(initial.result.events.length, 0);
  }
  assert.equal(JSON.stringify([home, away]), input);
  const defaultState = startDetailedMatch(home, away, { seed: 1 });
  assert.equal(defaultState.simulationModel, 'events-1', 'new attribute model remains opt-in');
});

test('attributes-1: passes, assists, shots, saves and real defensive actions reconcile causally', () => {
  let totalShots = 0, totalPasses = 0, totalFouls = 0;
  for (const seed of seeds.slice(0, 16)) {
    const state = finishDetailedMatch(startAttributeFixture(seed, undefined, undefined, { homeTactics: HIGH_PRESS }));
    assert.equal(new Set(state.result.events.map(e => e.id)).size, state.result.events.length);
    close(state.result.homeStats.possession + state.result.awayStats.possession, 100);
    assert.equal(state.result.momentumByMinute.length, state.minute);
    for (const side of ['home', 'away'] as const) {
      const team = state[side], rival = side === 'home' ? 'away' : 'home';
      const stats = side === 'home' ? state.result.homeStats : state.result.awayStats;
      const oppositeStats = side === 'home' ? state.result.awayStats : state.result.homeStats;
      const goals = side === 'home' ? state.result.homeGoals : state.result.awayGoals;
      const rivalGoals = side === 'home' ? state.result.awayGoals : state.result.homeGoals;
      const events = state.result.events.filter(e => e.teamId === team.id);
      const shots = shotEvents(state, team.id), passes = events.filter(e => e.type === 'pass');
      totalShots += shots.length; totalPasses += passes.length; totalFouls += stats.fouls;
      assert.equal(shots.length, stats.shots);
      assert.equal(shots.filter(e => e.type === 'goal').length, goals);
      assert.equal(shots.filter(e => e.outcome === 'save' || e.outcome === 'goal').length, stats.onTarget);
      assert.equal(shots.filter(e => e.outcome === 'offTarget').length, stats.offTarget);
      assert.equal(shots.filter(e => e.outcome === 'blocked').length, stats.blockedShots);
      assert.equal(stats.shots, stats.onTarget + stats.offTarget + (stats.blockedShots ?? 0));
      assert.equal(stats.saves, oppositeStats.onTarget - rivalGoals);
      assert.equal(passes.length, stats.passesAttempted);
      assert.equal(passes.filter(e => e.completed).length, stats.passesCompleted);
      close(stats.xg, shots.reduce((sum, e) => sum + e.quality!, 0), .0011);
      for (const shot of shots) {
        const chain = state.result.events.filter(e => e.sequenceId === shot.sequenceId);
        assert(chain.some(e => e.type === 'recovery' && e.teamId === team.id));
        assert(!chain.slice(0, chain.indexOf(shot)).some(e => e.type === 'turnover'));
        if (shot.delivery !== 'penalty' && shot.delivery !== 'directFreeKick') {
          const creator = chain.find(e => e.phase === 'creation' && e.type === 'pass');
          assert(creator && creator.completed && creator.teamId === team.id);
          assert.notEqual(creator.playerId, shot.playerId);
          if (shot.type === 'goal') assert.equal(shot.assistId, creator.playerId);
        } else assert.equal(shot.assistId, undefined);
      }
      for (const card of events.filter(e => e.type === 'red' || e.type === 'yellow')) {
        assert(events.some(e => e.type === 'foul' && e.playerId === card.playerId && e.minute === card.minute && events.indexOf(e) < events.indexOf(card)));
      }
      for (const p of Object.values(team.players)) {
        assert(p.energy >= 0 && p.energy <= 100);
        assert.equal(p.actions.tackles, events.filter(e => e.type === 'tackle' && e.playerId === p.player.id).length);
        assert.equal(p.actions.interceptions, events.filter(e => e.type === 'interception' && e.playerId === p.player.id).length);
        if (p.status === 'sentOff') assert(!team.lineup.includes(p.player.id));
      }
      assert.equal(Object.values(team.players).reduce((sum, p) => sum + p.actions.goals, 0), goals);
      assert.equal(Object.values(team.players).reduce((sum, p) => sum + p.actions.saves, 0), stats.saves);
      assert(state[rival].id !== team.id);
    }
  }
  assert(totalShots > 0 && totalPasses > 0 && totalFouls > 0, 'not a vacuous empty match');
});

test('attributes-1: synthetic equal-overall FWs produce real tackles/interceptions under high press', () => {
  const profiles = syntheticProfiles();
  assert.equal(calculateOverall(profiles.pressing, 'FW'), calculateOverall(profiles.technical, 'FW'));
  assert(profiles.pressing.marcacao > profiles.technical.marcacao);
  assert(profiles.pressing.desarme > profiles.technical.desarme);
  assert(profiles.pressing.folego > profiles.technical.folego);
  assert(profiles.technical.drible > profiles.pressing.drible);
  const counts = (club: Club) => {
    let tackles = 0, interceptions = 0, offensive = 0;
    for (const seed of seeds) {
      const state = finishDetailedMatch(startAttributeFixture(seed, club, undefined, { homeTactics: HIGH_PRESS }));
      const ids = new Set(club.players.slice(0, 11).filter(p => p.position === 'FW').map(p => p.id));
      for (const p of Object.values(state.home.players).filter(p => ids.has(p.player.id))) {
        tackles += p.actions.tackles; interceptions += p.actions.interceptions;
      }
      offensive += state.result.events.filter(e => e.type === 'interception' && ids.has(e.playerId!) && e.description === 'Interceptação alta força contra-ataque curto.').length;
    }
    return { tackles, interceptions, offensive };
  };
  const strong = counts(profileClub(profiles.pressing, 24));
  const weak = counts(profileClub(profiles.technical, 34));
  assert(strong.tackles > 0, 'FW tackles are real events, not a fictional pressure badge');
  assert(strong.offensive > 0, 'FW must recover the ball high in actual sequences');
  assert(strong.tackles + strong.interceptions > weak.tackles + weak.interceptions, JSON.stringify({ strong, weak }));
  assert(strong.offensive > weak.offensive, JSON.stringify({ strong, weak }));
});

test('attributes-1: technical receiving quality is isolated from pressing volume and age', () => {
  const profiles = syntheticProfiles();
  const pressing = receivingAssay(profileClub(profiles.pressing, 24));
  const technical = receivingAssay(profileClub(profiles.technical, 24));
  assert(pressing.shots > 10 && technical.shots > 10);
  assert(technical.keyPasses > pressing.keyPasses, JSON.stringify({ pressing, technical }));
  assert(technical.xgCreated > pressing.xgCreated, JSON.stringify({ pressing, technical }));
  // The actual 200-episode sample has few shots; neither raw goals nor the
  // mixed header/open-play rate is asserted superior. Use the engine's actual
  // probability helper to isolate the same received open-play chance instead.
  const probabilities = sameChanceProbabilities(profileClub(profiles.pressing, 24), profileClub(profiles.technical, 24));
  assert(probabilities.openPlay.technical > probabilities.openPlay.pressing, JSON.stringify(probabilities));
  assert(probabilities.header.technical < probabilities.header.pressing, 'peripheral aerial weakness must not be hidden');
});

test('attributes-1: finalization20 versus99 changes real first-episode conversion, not shot count/quality', () => {
  const lowClub = editAttributes(attributeClub('home'), p => p.position === 'FW', { finalizacao: 20 });
  const highClub = editAttributes(attributeClub('home'), p => p.position === 'FW', { finalizacao: 99 });
  let lowGoals = 0, highGoals = 0, pairedOpenShots = 0;
  for (const seed of conversionSeeds) {
    const run = (club: Club) => {
      const state = startAttributeFixture(seed, club);
      state.possession = { side: 'home', zone: 'attacking', transition: false };
      return firstSequence(stepMinute(state)).find(e => e.type === 'shot' || e.type === 'goal');
    };
    const low = run(lowClub), high = run(highClub);
    assert.equal(!!low, !!high, 'finalization must not generate opportunities');
    if (!low || !high) continue;
    close(low.quality!, high.quality!);
    assert.equal(low.delivery, high.delivery);
    if (low.delivery !== 'openPlay') continue;
    pairedOpenShots++;
    lowGoals += Number(low.type === 'goal'); highGoals += Number(high.type === 'goal');
  }
  assert(pairedOpenShots > 10);
  assert(highGoals > lowGoals, JSON.stringify({ pairedOpenShots, lowGoals, highGoals }));
});

test('attributes-1: individual passing increases completed circulation in paired first build-ups', () => {
  const sample = ATTRIBUTE_SEEDS;
  const run = (value: number) => {
    const home = editAttributes(attributeClub('home'), () => true, { passe: value, saidaDeBola: value, armacao: value, visaoDeJogo: value });
    let completed = 0, attempted = 0;
    for (const seed of sample) {
      const state = startAttributeFixture(seed, home);
      state.possession = { side: 'home', zone: 'defensive', transition: false, restart: 'goalKick' };
      const events = firstSequence(stepMinute(state));
      const passes = events.filter(e => e.type === 'pass' && e.phase === 'progression' && e.teamId === home.id);
      completed += passes.filter(e => e.completed).length; attempted += passes.length;
    }
    return { completed, attempted };
  };
  const low = run(20), high = run(95);
  assert(low.attempted > 0 && high.attempted > 0);
  assert(high.completed / high.attempted > low.completed / low.attempted, JSON.stringify({ low, high }));
});

test('attributes-1: penalties select the specialist, not overall/position; GK penalty defense affects conversion', () => {
  let home = editAttributes(attributeClub('home'), () => true, { cobrancaDePenalti: 10 });
  home = editAttributes(home, (_, index) => index === 5, { cobrancaDePenalti: 99, finalizacao: 15 });
  const specialist = home.players[5].id;
  const run = (defense: number) => {
    const away = editAttributes(attributeClub('away'), p => p.position === 'GK', { defesaDePenalti: defense });
    let goals = 0, saves = 0;
    for (const seed of ATTRIBUTE_SEEDS) {
      const { state } = restartEpisode(seed, 'penalty', home, away);
      const shot = firstSequence(state).find(e => e.type === 'shot' || e.type === 'goal');
      assert(shot);
      assert.equal(shot.delivery, 'penalty');
      assert.equal(shot.playerId, specialist);
      assert.equal(shot.assistId, undefined);
      close(shot.quality!, .76);
      goals += Number(shot.type === 'goal'); saves += Number(shot.outcome === 'save');
    }
    return { goals, saves };
  };
  const low = run(1), high = run(99);
  assert(high.goals < low.goals, JSON.stringify({ low, high }));
  assert(high.saves > low.saves, JSON.stringify({ low, high }));
});

test('attributes-1: GK reflexes reduce real open-play/header goals on identical first chances', () => {
  let shots = 0, weakGoals = 0, strongGoals = 0, weakSaves = 0, strongSaves = 0;
  for (const seed of conversionSeeds) {
    const run = (reflexo: number) => {
      const away = editAttributes(attributeClub('away'), p => p.position === 'GK', { reflexo });
      const initial = startAttributeFixture(seed, undefined, away);
      initial.possession = { side: 'home', zone: 'attacking', transition: false };
      return firstSequence(stepMinute(initial)).find(e => e.type === 'shot' || e.type === 'goal');
    };
    const weak = run(1), strong = run(99);
    assert.equal(!!weak, !!strong);
    if (!weak || !strong) continue;
    shots++;
    close(weak.quality!, strong.quality!);
    assert.equal(weak.playerId, strong.playerId);
    weakGoals += Number(weak.type === 'goal'); strongGoals += Number(strong.type === 'goal');
    weakSaves += Number(weak.outcome === 'save'); strongSaves += Number(strong.outcome === 'save');
  }
  assert(shots > 10);
  assert(strongGoals < weakGoals, JSON.stringify({ shots, weakGoals, strongGoals }));
  assert(strongSaves > weakSaves, JSON.stringify({ shots, weakSaves, strongSaves }));
});

test('attributes-1: direct free-kicks select the free-kick specialist; corner headers have a causal cross', () => {
  let home = editAttributes(attributeClub('home'), () => true, { cobrancaDeFalta: 10, cruzamento: 10, cabeceio: 10 });
  home = editAttributes(home, (_, index) => index === 6, { cobrancaDeFalta: 99, cruzamento: 99, velocidade: 99, drible: 99 });
  home = editAttributes(home, (_, index) => index === 9, { cabeceio: 99, forca: 99 });
  let direct = 0, headers = 0, specialistCrosses = 0;
  for (const seed of ATTRIBUTE_SEEDS) {
    for (const restart of ['freeKick', 'corner'] as const) {
      const chain = firstSequence(restartEpisode(seed, restart, home).state);
      const shot = chain.find(e => e.type === 'shot' || e.type === 'goal');
      if (!shot) continue;
      if (shot.delivery === 'directFreeKick') {
        direct++; assert.equal(shot.playerId, home.players[6].id);
        assert.equal(chain.filter(e => e.phase === 'creation' && e.type === 'pass').length, 0);
      } else {
        headers++;
        assert(['header', 'crossFreeKick'].includes(shot.delivery!));
        const cross = chain.find(e => e.phase === 'creation' && e.type === 'pass');
        assert(cross?.completed);
        assert.notEqual(cross.playerId, shot.playerId);
        specialistCrosses += Number(cross.playerId === home.players[6].id);
        if (shot.type === 'goal') assert.equal(shot.assistId, cross.playerId);
      }
    }
  }
  assert(direct > 0 && headers > 0 && specialistCrosses > headers / 2, JSON.stringify({ direct, headers, specialistCrosses }));
});

test('attributes-1: sent-off FW leaves a real sector vacancy and performs no further actions', () => {
  const initial = startAttributeFixture(ATTRIBUTE_SEEDS[0]);
  const strength = attributeTeamStrength(initial.home);
  const id = initial.home.lineup[9]!;
  const p = initial.home.players[id];
  // Controlled expulsion isolates availability from the probability of a card.
  initial.home.lineup[9] = null; p.status = 'sentOff'; p.slot = null; p.leftAt = 0; p.actions.redCards = 1;
  const reduced = attributeTeamStrength(initial.home);
  assert.equal(reduced.count, strength.count - 1);
  assert(reduced.attack < strength.attack);
  const final = advanceTo(initial, 20);
  assert.equal(final.home.players[id].actions.minutes, 0);
  assert.equal(final.home.players[id].energy, 100);
  assert(!final.result.events.some(e => e.playerId === id));
  assert.throws(() => applyMatchDecision(final, 'home', { type: 'substitute', outgoingId: id, incomingId: initial.home.players['home-20'].player.id }), /inválida/);
});

test('attributes-1: five legal substitutions preserve actual bench energy and forbid reentry', () => {
  const initial = advanceTo(startAttributeFixture(ATTRIBUTE_SEEDS[1]), 10);
  initial.home.players['home-20'].energy = 30;
  const rng = initial.rngState;
  let next = applyMatchDecision(pauseMatch(initial), 'home', { type: 'substitute', outgoingId: 'home-9', incomingId: 'home-20' });
  assert.equal(next.home.players['home-20'].energy, 30, 'bench does not receive fictitious recovery');
  assert.equal(next.home.players['home-9'].status, 'substituted');
  assert.equal(next.rngState, rng);
  assert.equal(initial.home.players['home-9'].status, 'playing');
  assert.throws(() => applyMatchDecision(next, 'home', { type: 'substitute', outgoingId: 'home-20', incomingId: 'home-9' }), /inválida/);
  for (const index of [1, 2, 3, 4]) next = applyMatchDecision(next, 'home', { type: 'substitute', outgoingId: `home-${index}`, incomingId: `home-${index + 11}` });
  assert.equal(next.home.substitutions, 5);
  assert.throws(() => applyMatchDecision(next, 'home', { type: 'substitute', outgoingId: 'home-5', incomingId: 'home-16' }), /cinco/);
  const playing = stepMinute(resumeMatch(next));
  assert.equal(playing.home.players['home-20'].actions.minutes, 1);
  assert(playing.home.players['home-20'].energy < 30);
  assert.equal(playing.home.players['home-9'].actions.minutes, next.home.players['home-9'].actions.minutes);
});

test('attributes-1: action expenditure exceeds passive cost; resting bench is unchanged', () => {
  let actionResidual = 0;
  const high = editAttributes(attributeClub('home'), p => p.position === 'FW', { folego: 95 });
  const low = editAttributes(attributeClub('home'), p => p.position === 'FW', { folego: 20 });
  const a = high.players[9], b = low.players[9];
  for (const action of ['press', 'sprint', 'tackle'] as const) {
    assert(actionEnergyCost(a, action) > 0);
    assert(actionEnergyCost(a, action) < actionEnergyCost(b, action));
  }
  for (const seed of seeds.slice(0, 10)) {
    let state = startAttributeFixture(seed, high, undefined, { homeTactics: HIGH_PRESS });
    const before = state; state = stepMinute(state);
    for (const id of before.home.lineup) {
      if (!id) continue;
      const p = state.home.players[id];
      const passive = minuteEnergyCost(p.player, tacticalModifiers(HIGH_PRESS).stamina, 1);
      const actual = before.home.players[id].energy - p.energy;
      assert(actual + 1e-8 >= passive);
      actionResidual += actual - passive;
    }
    for (const p of Object.values(state.home.players).filter(p => p.status === 'bench')) {
      assert.equal(p.energy, 100); assert.equal(p.actions.minutes, 0);
    }
  }
  assert(actionResidual > 0, 'engine must charge action energy, not passive minutes only');
});

test('attributes-1: substitute passive clock uses player minutes, not match minute', () => {
  // GK cannot sprint/press/tackle, giving an exact passive-cost observation.
  const initial = startAttributeFixture(ATTRIBUTE_SEEDS[3]);
  initial.minute = 75;
  initial.home.players['home-11'].energy = 30;
  const next = applyMatchDecision(initial, 'home', { type: 'substitute', outgoingId: 'home-0', incomingId: 'home-11' });
  const p = next.home.players['home-11'];
  const after = stepMinute(next).home.players['home-11'];
  close(p.energy - after.energy, minuteEnergyCost(p.player, tacticalModifiers(DEFAULT_TACTICS).stamina, 1));
  assert.equal(after.actions.minutes, 1);
});
