import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { attributeClub } from '../scripts/experiment-attributes';
import { attributeDecision, attributeTeamStrength, startAttributeMatch, stepAttributeMinute } from '../src/domain/attributeMatchEngine';
import { DEFAULT_TACTICS } from '../src/domain/tactics';
import { formationAnchors, gridSlots } from '../src/domain/formations';
import { neutralHumanProfile } from '../src/domain/managers';
import type { DetailedMatch, MatchOptions } from '../src/domain/detailedTypes';

const profile = (skill = 75) => ({ ...neutralHumanProfile(12, 'coach', 'Synthetic Coach', 'Synthetic', 2027), tacticalSkill: skill });
function fixture(options: Partial<MatchOptions> = {}) {
  const home = attributeClub('home'), away = attributeClub('away');
  return startAttributeMatch(home, away, {
    seed: 1, tacticalRules: 'manager-career-1', homeAI: true, awayAI: false,
    homeManagerProfile: profile(),
    homeLineup: home.players.slice(0, 11).map(p => p.id),
    awayLineup: away.players.slice(0, 11).map(p => p.id), ...options,
  });
}
function finish(state: DetailedMatch) {
  while (state.status !== 'finished') state = stepAttributeMinute(state);
  return state;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}

test('reactive coach: unmarked matches retain exact pre-change seeded snapshots', () => {
  const expected = new Map([
    [1, '32cee5294e2db4d79322826719ddf61f46ff4b0dcf953cbff8c3ca18b61f19ec'],
    [17, 'd77a7ca0b8174e60d19b766a57133505110b04febec7fd33671c3190a9144c09'],
    [998, '23a4fa66fe592ef2a565f7324e3b438109390b904d470c360871a64458af1f10'],
  ]);
  for (const [seed, hash] of expected) {
    const result = finish(startAttributeMatch(attributeClub('home'), attributeClub('away'), { seed }));
    assert.equal(createHash('sha256').update(JSON.stringify(result)).digest('hex'), hash);
    assert.equal(result.tacticalRules, undefined);
    assert.equal(result.home.managerProfile, undefined);
  }
});

test('reactive coach: grid auto-lineup, nonzero keeper anchor and explicit lineup validation', () => {
  const home = attributeClub('home'), away = attributeClub('away');
  const anchors = formationAnchors('4-5-1');
  [anchors[0], anchors[5]] = [anchors[5], anchors[0]];
  const tactics = { ...DEFAULT_TACTICS, gridFormation: '4-5-1', anchors };
  const s = startAttributeMatch(home, away, { seed: 12, tacticalRules: 'manager-career-1', homeTactics: tactics, awayAI: false });
  assert.equal(s.home.tactics.gridFormation, '4-5-1');
  assert.equal(s.home.players[s.home.lineup[5]!].player.position, 'GK');
  assert.equal(s.home.players[s.home.lineup[5]!].slot, 5);
  const strength = attributeTeamStrength(s.home);
  assert.equal(strength.count, 11);
  assert(Number.isFinite(strength.midfield));
  assert.doesNotThrow(() => stepAttributeMinute(s));
  const explicit = startAttributeMatch(home, away, { seed: 12, tacticalRules: 'manager-career-1', homeTactics: tactics, homeLineup: s.home.lineup as string[] });
  assert.deepEqual(explicit.home.lineup, s.home.lineup);
  assert.throws(() => fixture({ homeTactics: tactics }), /goleiro/);
});

test('reactive coach: grid decisions clone, record exactly once and preserve sent-off vacancies', () => {
  let s = fixture({ homeAI: false });
  s = stepAttributeMinute(s);
  const sentOff = s.home.players[s.home.lineup[2]!];
  sentOff.status = 'sentOff'; sentOff.slot = null; s.home.lineup[2] = null;
  const before = JSON.stringify(s);
  const next = attributeDecision(freeze(s), 'home', { type: 'tactics', tactics: s.home.tactics, moveSlot: { slot: 5, anchorId: 'am-l' } });
  assert.equal(JSON.stringify(s), before);
  assert.equal(next.home.tactics.anchors![5], 'am-l');
  assert.equal(next.home.lineup[2], null);
  assert.equal(next.decisions.length, 1);
  assert.equal(next.result.events.filter(e => e.type === 'tactics').length, 1);
  const event = next.result.events.at(-1)!;
  assert.equal(event.minute, 1);
  assert(next.result.momentumByMinute[0].eventIds.includes(event.id));
  assert.throws(() => attributeDecision(next, 'home', { type: 'tactics', tactics: next.home.tactics, moveSlot: { slot: 5, anchorId: 'gk' } }), /ocupada/);
  assert.throws(() => attributeDecision(next, 'home', { type: 'tactics', tactics: { ...next.home.tactics, gridFormation: 'invalid' } }));
});

test('reactive coach: substitutions retain bench energy and enforce availability, keeper and five changes', () => {
  let s = fixture({ homeAI: false });
  s.home.players['home-12'].energy = 43;
  const before = JSON.stringify(s);
  const next = attributeDecision(freeze(s), 'home', { type: 'substitute', outgoingId: 'home-1', incomingId: 'home-12' });
  assert.equal(JSON.stringify(s), before);
  assert.equal(next.home.players['home-12'].energy, 43);
  assert.equal(next.decisions.length, 1);
  assert.equal(next.result.events.length, 1);
  assert.throws(() => attributeDecision(next, 'home', { type: 'substitute', outgoingId: 'home-1', incomingId: 'home-13' }), /inválida/);
  assert.throws(() => attributeDecision(next, 'home', { type: 'substitute', outgoingId: 'home-0', incomingId: 'home-13' }), /goleiro/);
  s = next;
  for (const index of [2, 3, 4, 5]) s = attributeDecision(s, 'home', { type: 'substitute', outgoingId: `home-${index}`, incomingId: `home-${index + 11}` });
  assert.equal(s.home.substitutions, 5);
  assert.throws(() => attributeDecision(s, 'home', { type: 'substitute', outgoingId: 'home-6', incomingId: 'home-17' }), /cinco/);
  s.status = 'finished';
  assert.throws(() => attributeDecision(s, 'home', { type: 'tactics', tactics: s.home.tactics }), /terminou/);
});

test('reactive coach: same-minute real goal bypasses periodic cooldown', () => {
  let witnessed = false;
  for (let seed = 1; seed <= 80 && !witnessed; seed++) {
    const s = fixture({ seed });
    s.home.aiReaction!.lastMinute = 1;
    s.possession = { side: 'away', zone: 'attacking', transition: false, restart: 'penalty' };
    const next = stepAttributeMinute(freeze(s));
    if (!next.result.awayGoals) continue;
    const goal = next.result.events.find(e => e.type === 'goal' && e.teamId === next.away.id)!;
    const reaction = next.result.events.find(e => e.type === 'tactics' && e.teamId === next.home.id);
    assert(reaction);
    assert.equal(reaction.minute, goal.minute);
    assert(next.result.events.indexOf(reaction) > next.result.events.indexOf(goal));
    assert.equal(next.home.tactics.mentality, 'attacking');
    assert.equal(next.home.aiReaction!.goals, next.result.homeGoals + next.result.awayGoals);
    witnessed = true;
  }
  assert(witnessed, 'a real penalty goal must occur in the bounded fixture seeds');
});

test('reactive coach: same-minute real red reacts without refilling dismissed slot', () => {
  let witnessed = false;
  for (let seed = 1; seed <= 200 && !witnessed; seed++) {
    const s = fixture({ seed, homeTactics: { ...DEFAULT_TACTICS, style: 'highPress', mentality: 'ultraAttacking' } });
    for (const p of Object.values(s.home.players)) if (p.status === 'playing') p.actions.yellowCards = 1;
    const next = stepAttributeMinute(freeze(s));
    const red = next.result.events.find(e => e.type === 'red' && e.teamId === next.home.id);
    if (!red) continue;
    const reaction = next.result.events.find(e => e.type === 'tactics' && e.teamId === next.home.id);
    assert(reaction);
    assert.equal(reaction.minute, red.minute);
    assert.equal(next.home.tactics.style, 'counter');
    assert.equal(next.home.tactics.mentality, 'defensive');
    assert.equal(next.home.lineup.filter(Boolean).length, 11 - next.result.homeStats.redCards);
    assert.equal(next.home.players[red.playerId!].status, 'sentOff');
    assert(!next.home.lineup.includes(red.playerId!));
    witnessed = true;
  }
  assert(witnessed, 'a real second-yellow red must occur in bounded fixture seeds');
});

test('reactive coach: critical condition replaces tired players and goalkeeper before minute 55', () => {
  for (const id of ['home-0', 'home-5']) {
    const s = fixture({ initialEnergy: { [id]: 20 } });
    const next = stepAttributeMinute(freeze(s));
    const sub = next.result.events.find(e => e.type === 'substitution' && e.playerId === id);
    assert(sub, `${id} must be replaced on condition, not the old minute-55 gate`);
    assert.equal(sub.minute, 1);
    assert.equal(next.home.players[id].status, 'substituted');
    assert.equal(next.home.players[sub.otherPlayerId!].player.position === 'GK', id === 'home-0');
    assert.equal(next.home.players[sub.otherPlayerId!].energy, 100, 'post-minute entrant has not played that minute');
    assert.equal(next.decisions.length, 0, 'automatic policy is replayed, not recorded as a human decision');
    assert.equal(next.home.players[id].actions.minutes, 1);
  }
});

test('reactive coach: condition signal is checked after the current-minute energy cost', () => {
  const s = fixture({ initialEnergy: { 'home-5': 39.01 } });
  assert(s.home.players['home-5'].energy > 30 + 75 * .12);
  const next = stepAttributeMinute(s);
  const sub = next.result.events.find(e => e.type === 'substitution' && e.playerId === 'home-5');
  assert(sub);
  assert.equal(sub.minute, 1);
  assert(next.home.players['home-5'].energy < 39);
});

test('reactive coach: exhausted bench is not healed, critical signals do not cause repeated futile reactions', () => {
  const initialEnergy = Object.fromEntries(attributeClub('home').players.map(p => [p.id, 20]));
  let s = fixture({ initialEnergy });
  s = stepAttributeMinute(s);
  assert.equal(s.home.substitutions, 0);
  assert.equal(s.home.aiReaction!.lastMinute, 1);
  const before = JSON.stringify(s);
  const next = stepAttributeMinute(freeze(s));
  assert.equal(JSON.stringify(s), before);
  assert.equal(next.home.aiReaction!.lastMinute, 1);
  assert.equal(next.home.substitutions, 0);
});

test('reactive coach: profiles affect bounded timing and philosophy without a global strength boost', () => {
  const low = fixture({ homeManagerProfile: profile(0), initialEnergy: { 'home-5': 36 } });
  const high = fixture({ homeManagerProfile: profile(100), initialEnergy: { 'home-5': 36 } });
  assert.deepEqual(attributeTeamStrength(high.home), attributeTeamStrength(low.home));
  const lowStep = stepAttributeMinute(low), highStep = stepAttributeMinute(high);
  assert.equal(lowStep.home.substitutions, 0);
  assert.equal(highStep.home.substitutions, 1);
  assert.equal(highStep.rngState, lowStep.rngState, 'post-minute coaching consumes no random draws');
  const style = fixture({ homeManagerProfile: { ...profile(), preferredStyle: 'counter', preferredMentality: 'defensive' }, homeLineup: undefined });
  assert.equal(style.home.tactics.style, 'counter');
  assert.equal(style.home.tactics.mentality, 'defensive');
});

test('reactive coach: high tactical skill cannot guarantee a win over stronger players', () => {
  const results = [1, 17, 998].map(seed => finish(startAttributeMatch(attributeClub('home', 30), attributeClub('away', 90), {
    seed, tacticalRules: 'manager-career-1', homeAI: true, awayAI: true,
    homeManagerProfile: profile(100), awayManagerProfile: profile(1),
  })).result);
  assert(results.some(result => result.homeGoals < result.awayGoals));
});

test('reactive coach: periodic baseline checks every five minutes and respects a recent reaction cooldown', () => {
  let s = fixture({ homeManagerProfile: profile(75), homeTactics: { ...DEFAULT_TACTICS, mentality: 'ultraDefensive' } });
  // Late draw provides a controlled periodic signal without depending on a goal roll.
  s.minute = 4;
  const next = stepAttributeMinute(s);
  assert.equal(next.home.aiReaction!.lastMinute, 5);
  assert.equal(next.home.tactics.mentality, 'balanced');
  s = fixture({ homeManagerProfile: profile(75) });
  s.minute = 4; s.home.aiReaction!.lastMinute = 4;
  const cooled = stepAttributeMinute(s);
  if (cooled.result.homeGoals + cooled.result.awayGoals + cooled.result.homeStats.redCards + cooled.result.awayStats.redCards === 0) {
    assert.equal(cooled.home.aiReaction!.lastMinute, 4);
  }
});

test('reactive coach: deterministic quick/live and serialized snapshot continuation with grid decisions', () => {
  const initial = fixture({ homeTactics: { ...DEFAULT_TACTICS, gridFormation: '4-1-4-1' } });
  const quick = finish(freeze(initial));
  assert.deepEqual(finish(JSON.parse(JSON.stringify(initial)) as DetailedMatch), quick);
  let live = initial;
  while (live.minute < 18) live = stepAttributeMinute(live);
  live = attributeDecision(live, 'home', { type: 'tactics', tactics: live.home.tactics, moveSlot: { slot: 6, anchorId: 'am-l' } });
  const resumed = JSON.parse(JSON.stringify(live)) as DetailedMatch;
  assert.deepEqual(finish(freeze(live)), finish(resumed));
  for (const side of ['home', 'away'] as const) {
    const slots = gridSlots(quick[side].tactics.gridFormation!, quick[side].tactics.anchors);
    assert.equal(slots.length, 11);
    assert(quick[side].substitutions <= 5);
    for (const p of Object.values(quick[side].players)) if (p.status === 'sentOff') assert(!quick[side].lineup.includes(p.player.id));
  }
});
