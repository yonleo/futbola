import test from 'node:test';
import assert from 'node:assert/strict';
import { stepMinute } from '../src/domain/matchEngine';
import { resolveShotOutcome } from '../src/domain/attributeMatchEngine';
import { ATTRIBUTE_SEEDS, attributeClub, editAttributes, startAttributeFixture, HIGH_PRESS } from '../scripts/experiment-attributes';
import type { DetailedEvent, DetailedMatch } from '../src/domain/detailedTypes';

// Synthetic review regressions only. No dataset, private save or real ratings.
const seeds = Array.from({ length: 2400 }, (_, i) => (0x4ab11 + Math.imul(i + 1, 0x9e3779b1)) >>> 0);
const chains = (state: DetailedMatch) => [...new Set(state.result.events.map(e => e.sequenceId).filter(Boolean))].map(id => state.result.events.filter(e => e.sequenceId === id));
const shot = (events: DetailedEvent[]) => events.find(e => e.type === 'shot' || e.type === 'goal');
function episode(seed: number, restart?: 'corner' | 'freeKick' | 'penalty' | 'goalKick', zone: 'defensive' | 'attacking' = restart === 'goalKick' ? 'defensive' : 'attacking') {
  const state = startAttributeFixture(seed);
  state.possession = { side: 'home', zone, transition: false, ...(restart ? { restart } : {}) };
  return state;
}

test('attributes review: defensive/midfield fouls preserve their territorial restart, never teleport into the box', () => {
  let observed = 0;
  for (const seed of [6, ...seeds.slice(0, 240)]) {
    let state = episode(seed, 'goalKick');
    state = stepMinute(state);
    // Include next tick when a foul happens in the second episode.
    state = stepMinute(state);
    const groups = chains(state);
    for (let i = 0; i + 1 < groups.length; i++) {
      const foul = groups[i].find(e => e.type === 'foul' && e.zone !== 'attacking');
      if (!foul) continue;
      const next = groups[i + 1][0];
      assert.equal(next.type, 'recovery');
      assert.equal(next.zone, foul.zone, `seed${seed}: ${foul.zone} foul teleported to ${next.zone}`);
      assert(!groups[i + 1].some(e => e.delivery === 'penalty' || e.delivery === 'directFreeKick'), 'deep free-kick must build up before a shooting opportunity');
      observed++;
    }
  }
  assert(observed > 0, 'must actually observe deep fouls');
});

test('attributes review: a real foul can cause a causal injury event and lose energy without inventing persistence', () => {
  let injuries = 0;
  // Reproduced review seed, not a probabilistic search that can pass vacuously.
  for (const seed of [1169]) {
    const before = episode(seed, undefined, 'attacking');
    const after = stepMinute(before);
    for (const injury of after.result.events.filter(e => e.type === 'injury')) {
      const index = after.result.events.indexOf(injury);
      const preceding = after.result.events.slice(0, index).filter(e => e.sequenceId === injury.sequenceId);
      assert(preceding.some(e => e.type === 'foul'), 'injury must follow the actual foul in the same sequence');
      const side = injury.teamId === after.home.id ? 'home' : 'away';
      assert(injury.playerId && before[side].players[injury.playerId]);
      assert(before[side].players[injury.playerId].energy - after[side].players[injury.playerId].energy >= 8, 'pancada must reduce real live energy');
      injuries++;
    }
  }
  assert(injuries > 0, 'injury mechanism must not silently disappear from the new model');
});

test('attributes review: goal-kick progression and high recovery do not grant immunity from later fouls', () => {
  let afterGoalKick = 0, afterHighRecovery = 0;
  const home = editAttributes(attributeClub('home'), p => p.position === 'FW', { marcacao: 99, desarme: 99, folego: 99, velocidade: 99, explosao: 99 });
  const away = editAttributes(attributeClub('away'), () => true, { saidaDeBola: 15, passe: 15 });
  for (const seed of seeds) {
    const initial = episode(seed, 'goalKick');
    for (const chain of chains(stepMinute(initial))) {
      if (chain[0]?.phase !== 'restart' || chain[0].zone !== 'defensive') continue;
      if (chain.some(e => e.type === 'progression' && e.zone === 'attacking') && chain.some(e => e.type === 'foul' && e.zone === 'attacking')) afterGoalKick++;
    }
    const pressing = startAttributeFixture(seed, home, away, { homeTactics: HIGH_PRESS });
    pressing.possession = { side: 'away', zone: 'defensive', transition: false };
    for (const chain of chains(stepMinute(pressing))) {
      if (chain.some(e => e.type === 'interception' && e.description === 'Interceptação alta força contra-ataque curto.') && chain.some(e => e.type === 'foul' && e.zone === 'attacking')) afterHighRecovery++;
    }
    if (afterGoalKick > 1 && afterHighRecovery > 1) break;
  }
  assert(afterGoalKick > 0, 'a goalKick restart must expire after build-up, allowing attacking fouls');
  assert(afterHighRecovery > 0, 'winning high does not make the attack immune to a foul');
});

test('attributes review: crosses select a distinct real wide creator instead of crediting a replaced shooter', () => {
  // One elite aerial attacker is also an elite crosser. A second player is the
  // legitimate wide alternative; a third is creative centrally but cannot cross.
  let home = editAttributes(attributeClub('home'), () => true, { cruzamento: 1, drible: 1, velocidade: 1, explosao: 1, cabeceio: 1, forca: 1, armacao: 1, visaoDeJogo: 1, passe: 1 });
  home = editAttributes(home, (_, i) => i === 9, { cruzamento: 99, drible: 99, velocidade: 99, explosao: 99, cabeceio: 99, forca: 99 });
  home = editAttributes(home, (_, i) => i === 8, { cruzamento: 95, visaoDeJogo: 95, drible: 95, velocidade: 95, explosao: 95 });
  home = editAttributes(home, (_, i) => i === 5, { armacao: 99, visaoDeJogo: 99, passe: 99 });
  let chances = 0, actualWideCreator = 0;
  for (const seed of seeds.slice(0, 400)) {
    const initial = startAttributeFixture(seed, home);
    initial.possession = { side: 'home', zone: 'attacking', transition: false, restart: 'corner' };
    const chain = chains(stepMinute(initial))[0];
    const finish = shot(chain);
    if (!finish || finish.playerId !== 'home-9') continue;
    const pass = chain.find(e => e.type === 'pass' && e.phase === 'creation');
    assert(pass?.completed); assert.notEqual(pass.playerId, finish.playerId);
    chances++; actualWideCreator += Number(pass.playerId === 'home-8');
    if (finish.type === 'goal') assert.equal(finish.assistId, pass.playerId);
  }
  assert(chances > 10);
  assert(actualWideCreator > chances * .8, JSON.stringify({ chances, actualWideCreator }));
});

test('attributes review: GK can be penalty/free-kick specialist and CB can attack corners aerially', () => {
  let home = editAttributes(attributeClub('home'), () => true, { cobrancaDePenalti: 1, cobrancaDeFalta: 1, cabeceio: 1, forca: 1 });
  home = editAttributes(home, p => p.position === 'GK', { cobrancaDePenalti: 99, cobrancaDeFalta: 99 });
  home = editAttributes(home, (_, i) => i === 2, { cabeceio: 99, forca: 99 });
  let penalties = 0, freeKicks = 0, cbHeaders = 0;
  for (const seed of ATTRIBUTE_SEEDS) {
    for (const restart of ['penalty', 'freeKick', 'corner'] as const) {
      const initial = startAttributeFixture(seed, home);
      initial.possession = { side: 'home', zone: 'attacking', transition: false, restart };
      const finish = shot(chains(stepMinute(initial))[0]);
      if (!finish) continue;
      if (finish.delivery === 'penalty' || finish.delivery === 'directFreeKick') {
        assert.equal(finish.playerId, 'home-0', `${finish.delivery} must include the actual GK specialist`);
        if (finish.delivery === 'penalty') penalties++; else freeKicks++;
      }
      if (restart === 'corner' && finish.playerId === 'home-2') cbHeaders++;
    }
  }
  assert(penalties > 0 && freeKicks > 0 && cbHeaders > 0, JSON.stringify({ penalties, freeKicks, cbHeaders }));
});

test('attributes review: AI never replaces a player at64 energy with an exhausted zero-energy reserve', () => {
  const initial = startAttributeFixture(ATTRIBUTE_SEEDS[2], undefined, undefined, { homeAI: true });
  initial.minute = 54;
  for (const p of Object.values(initial.home.players)) p.energy = p.status === 'bench' ? 0 : 100;
  initial.home.players['home-9'].energy = 64;
  const after = stepMinute(initial);
  assert.equal(after.home.substitutions, 0);
  assert.equal(after.home.players['home-9'].status, 'playing');
  assert(!after.result.events.some(e => e.type === 'substitution' && e.teamId === after.home.id));
});

test('attributes review: capped conversion normalizes every non-goal outcome through the real loop helper', () => {
  const counts = { goal: 0, blocked: 0, save: 0, offTarget: 0 };
  const n = 100000;
  for (let i = 0; i < n; i++) counts[resolveShotOutcome(.96, .05, (i + .5) / n)]++;
  assert.deepEqual(counts, { goal: 96000, blocked: 200, save: 1520, offTarget: 2280 });
  assert.equal(resolveShotOutcome(.96, .05, .959999), 'goal');
  assert.equal(resolveShotOutcome(.96, .05, .960001), 'blocked');
  assert.equal(resolveShotOutcome(.96, .05, .97), 'save');
  assert.equal(resolveShotOutcome(.96, .05, .99999), 'offTarget');
  // Direct penalty/free-kick shots have no block mass, but saves and misses
  // remain possible when their conversion is capped too.
  assert.equal(resolveShotOutcome(.96, 0, .960001), 'save');
  assert.equal(resolveShotOutcome(.96, 0, .99999), 'offTarget');
});
