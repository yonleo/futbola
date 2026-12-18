import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDataset } from './helpers/calendarDataset';
import { addCalendarManager, calendarNextFixture, createCalendarCareer } from '../src/domain/calendar';
import { assistantAdvice, applyAssistantSuggestion, scoutingPotentialEstimate, staffYouthAdjustment } from '../src/domain/assistantAdvice';
import { initializeStaff, staffFor } from '../src/domain/staff';
import { autoLineupForFormation } from '../src/domain/formations';
import { ATTRIBUTE_NAMES, type PlayerAttributes } from '../src/domain/attributes';
import type { CalendarCareer } from '../src/domain/calendarTypes';

function initial() {
  const data = calendarDataset(6);
  data.clubs = data.clubs.slice(0, 2);
  data.competitions = [{ ...data.competitions[0], clubIds: data.clubs.map(c => c.id), promotionSlots: 0, relegationSlots: 0,
    doubleRound: false, schedule: { dates: ['2027-01-14'] } }];
  const c = createCalendarCareer(data, data.clubs[0].id, 317, 'Synthetic manager', {}, 'staff-injuries-1');
  initializeStaff(c);
  for (const club of data.clubs) for (const p of club.players) c.players[p.id].energy = 100;
  return c;
}
function actor(c: CalendarCareer) { return { managerId: c.humanManagers[0].id, clubId: c.humanManagers[0].clubId! }; }
function rival(c: CalendarCareer) {
  const a = actor(c), f = calendarNextFixture(c, a.clubId)!;
  return f.homeId === a.clubId ? f.awayId : f.homeId;
}
function twoHumans(c: CalendarCareer) {
  const id = rival(c);
  const next = addCalendarManager(c, { id: 'manager-2', name: 'Synthetic rival', clubId: id });
  next.managerStates['manager-2'].tactics = { formation: '4-3-3', gridFormation: '4-3-3', mentality: 'balanced', style: 'highPress' };
  next.managerStates['manager-2'].lineup = autoLineupForFormation(next.origin.clubs.find(x => x.id === id)!.players, '4-3-3');
  return next;
}
function attributes(n: number) { return Object.fromEntries(ATTRIBUTE_NAMES.map(key => [key, n])) as PlayerAttributes; }

test('assistant projection is deterministic, frozen, bounded and does not mutate career', () => {
  const c = initial(), a = actor(c), before = structuredClone(c), advice = assistantAdvice(c, a);
  assert.deepEqual(advice, assistantAdvice(c, a));
  assert.deepEqual(c, before);
  assert.ok(advice.suggestions.length > 0 && advice.suggestions.length <= 3);
  assert.ok(advice.confidence >= 0 && advice.confidence <= 1);
  assert.ok(Object.isFrozen(advice) && Object.isFrozen(advice.suggestions) && Object.isFrozen(advice.zoneStrengths));
  assert.ok(advice.suggestions.every(s => Object.isFrozen(s) && (!s.action || Object.isFrozen(s.action))));
});

test('paired prediction seeds have nested errors and approximate 30/15/2 percent rates', () => {
  const c = twoHumans(initial()), a = actor(c), assistant = staffFor(c, a.clubId, 'assistant_manager')!;
  const errors = [0, 0, 0];
  for (let seed = 0; seed < 1000; seed++) {
    c.origin.seed = seed;
    const wrong = [59, 60, 85].map((skill, index) => {
      assistant.attributes.leituraTatica = skill;
      const advice = assistantAdvice(c, a), error = advice.predictedStyle !== 'highPress';
      assert.equal(advice.confidence, [0.7, 0.85, 0.98][index]);
      if (error) errors[index]++;
      return error;
    });
    assert.ok(!wrong[2] || wrong[1]);
    assert.ok(!wrong[1] || wrong[0]);
  }
  assert.ok(errors[0] > 240 && errors[0] < 360, String(errors));
  assert.ok(errors[1] > 100 && errors[1] < 200, String(errors));
  assert.ok(errors[2] > 5 && errors[2] < 40, String(errors));
});

test('weak zone follows actual XI grid attributes and energy, not club reputation or prediction', () => {
  const c = twoHumans(initial()), a = actor(c), lineup = c.managerStates['manager-2'].lineup;
  for (const id of lineup) c.attributeDevelopment.players[id].attributes = attributes(80);
  c.attributeDevelopment.players[lineup[1]].attributes = attributes(15);
  let advice = assistantAdvice(c, a);
  assert.equal(advice.weakZone, 'left');
  assert.equal(advice.zoneStrengths.left, 15);
  assert.equal(advice.zoneStrengths.right, 80);
  c.attributeDevelopment.players[lineup[1]].attributes = attributes(90);
  c.attributeDevelopment.players[lineup[4]].attributes = attributes(10);
  advice = assistantAdvice(c, a);
  assert.equal(advice.weakZone, 'right');
  const before = advice.zoneStrengths.center;
  c.players[lineup[2]].energy = 0;
  assert.ok(assistantAdvice(c, a).zoneStrengths.center < before);
});

test('unavailable and fatigue recommendations use eligible reserves and execute exactly one slot', () => {
  const c = initial(), a = actor(c), state = c.managerStates[a.managerId], f = calendarNextFixture(c, a.clubId)!;
  const outgoing = state.lineup[1];
  c.disciplineByCompetition[f.competitionId][outgoing].suspendedGames = 1;
  c.players[state.lineup[2]].energy = 25;
  const before = structuredClone(c), advice = assistantAdvice(c, a), s = advice.suggestions[0];
  assert.equal(s.priority, 100);
  assert.ok(s.action?.type === 'lineup');
  const action = s.action;
  assert.equal(action.outgoingId, outgoing);
  assert.ok(!state.lineup.includes(action.incomingId));
  assert.equal(c.disciplineByCompetition[f.competitionId][action.incomingId].suspendedGames, 0);
  const next = applyAssistantSuggestion(c, a, s.id);
  const expected = [...state.lineup]; expected[action.slot] = action.incomingId;
  assert.deepEqual(next.managerStates[a.managerId].lineup, expected);
  assert.deepEqual(next.managerStates[a.managerId].tactics, state.tactics);
  assert.equal(next.transitions.length, c.transitions.length + 1);
  assert.deepEqual(next.transitions.at(-1), { type: 'assistantSuggestion', actor: a, suggestionId: s.id });
  assert.deepEqual(c, before);
  assert.throws(() => applyAssistantSuggestion(next, a, s.id), /obsoleta/);
});

test('tactics action edits only its shown fields and appends one transition', () => {
  const c = twoHumans(initial()), a = actor(c);
  staffFor(c, a.clubId, 'assistant_manager')!.attributes.leituraTatica = 99;
  const s = assistantAdvice(c, a).suggestions.find(s => s.action?.type === 'tactics');
  assert.ok(s?.action?.type === 'tactics');
  const next = applyAssistantSuggestion(c, a, s.id);
  const { type: _, ...patch } = s.action;
  assert.deepEqual(next.managerStates[a.managerId].tactics, { ...c.managerStates[a.managerId].tactics, ...patch });
  assert.deepEqual(next.managerStates[a.managerId].lineup, c.managerStates[a.managerId].lineup);
  assert.equal(next.transitions.length, c.transitions.length + 1);
});

test('relevant changes obsolete suggestions; missing staff/fixture and wrong authority reject', () => {
  const c = initial(), a = actor(c);
  c.players[c.managerStates[a.managerId].lineup[1]].energy = 20;
  const s = assistantAdvice(c, a).suggestions.find(s => s.action)!;
  const changed = structuredClone(c); changed.players[s.action!.type === 'lineup' ? s.action!.incomingId : c.managerStates[a.managerId].lineup[0]].energy--;
  assert.throws(() => applyAssistantSuggestion(changed, a, s.id), /obsoleta/);
  assert.throws(() => assistantAdvice(c, { ...a, clubId: rival(c) }), /autorizado/);
  const unemployed = structuredClone(c); unemployed.humanManagers[0].clubId = null;
  assert.throws(() => applyAssistantSuggestion(unemployed, a, s.id), /autorizado/);
  const noStaff = structuredClone(c); delete noStaff.staff!.clubs[a.clubId].assistant_manager;
  assert.throws(() => assistantAdvice(noStaff, a), /auxiliar/);
  const finished = structuredClone(c); finished.fixtures = [];
  assert.throws(() => assistantAdvice(finished, a), /partida/);
  const info = assistantAdvice(c, a).suggestions.find(s => !s.action);
  if (info) assert.throws(() => applyAssistantSuggestion(c, a, info.id), /sem ação/);
});

test('minutage dissatisfaction recommends one available rested candidate without resolving satisfaction', () => {
  const c = initial(), a = actor(c), roster = c.origin.clubs.find(x => x.id === a.clubId)!.players;
  const bench = roster.find(p => !c.managerStates[a.managerId].lineup.includes(p.id) && p.position !== 'GK')!;
  c.market!.satisfaction[bench.id] = { stage: 'dissatisfied', opportunities: 8, minutes: 0, deficitRuns: 6, recoveryRuns: 0, blockedFairOffers: 0 };
  const s = assistantAdvice(c, a).suggestions.find(s => s.priority === 70);
  assert.ok(s?.action?.type === 'lineup');
  assert.equal(s.action.incomingId, bench.id);
  const next = applyAssistantSuggestion(c, a, s.id);
  assert.deepEqual(next.market!.satisfaction, c.market!.satisfaction);
});

test('squad management notices early minutage dissatisfaction without changing player mood', () => {
  const c = initial(), a = actor(c), roster = c.origin.clubs.find(x => x.id === a.clubId)!.players;
  const candidate = roster.find(p => !c.managerStates[a.managerId].lineup.includes(p.id) && p.position !== 'GK')!;
  c.market!.satisfaction[candidate.id] = { stage: 'unsettled', opportunities: 5, minutes: 0, deficitRuns: 2, recoveryRuns: 0, blockedFairOffers: 0 };
  const assistant = staffFor(c, a.clubId, 'assistant_manager')!;
  assistant.attributes.gestaoElenco = 59;
  const before = structuredClone(c.market!.satisfaction);
  assert.ok(!assistantAdvice(c, a).suggestions.some(s => s.priority === 70));
  assistant.attributes.gestaoElenco = 60;
  const suggestion = assistantAdvice(c, a).suggestions.find(s => s.priority === 70);
  assert.ok(suggestion?.action?.type === 'lineup');
  assert.equal(suggestion.action.incomingId, candidate.id);
  const next = applyAssistantSuggestion(c, a, suggestion.id);
  assert.deepEqual(c.market!.satisfaction, before);
  assert.deepEqual(next.market!.satisfaction, before);
});

test('medical absence excludes bench options and invalidates a previously shown action', () => {
  const c = initial(), a = actor(c), state = c.managerStates[a.managerId];
  c.players[state.lineup[1]].energy = 20;
  const advice = assistantAdvice(c, a), s = advice.suggestions.find(s => s.action?.type === 'lineup')!;
  assert.ok(s.action?.type === 'lineup');
  const injuredId = s.action.incomingId;
  c.medical!.players[injuredId] = { history: [], active: {
    id: 'synthetic-injury', playerId: injuredId, clubId: a.clubId, occurredDate: c.currentDate,
    returnDate: '2027-03-01', transitionDays: 3, severity: 'moderate', cause: 'training', recurrence: false,
  } };
  assert.throws(() => applyAssistantSuggestion(c, a, s.id), /obsoleta/);
  assert.ok(assistantAdvice(c, a).suggestions.every(next => next.action?.type !== 'lineup' || next.action.incomingId !== injuredId));
});

test('scouting uncertainty narrows with skill and youth bonuses stay modest with neutral fallback', () => {
  const c = initial(), a = actor(c), scout = staffFor(c, a.clubId, 'head_of_youth_scouting')!, p = { ...c.origin.clubs[0].players[0], potential: 5 };
  Object.keys(scout.attributes).forEach(key => { scout.attributes[key] = 30; });
  const low = scoutingPotentialEstimate(c, a.clubId, p);
  Object.keys(scout.attributes).forEach(key => { scout.attributes[key] = 99; });
  const high = scoutingPotentialEstimate(c, a.clubId, p), bonus = staffYouthAdjustment(c, a.clubId);
  assert.ok(high.max - high.min < low.max - low.min);
  assert.ok(low.min <= 5 && high.min <= 5 && high.max >= 5 && low.max >= 5);
  assert.ok(bonus.qualityBonus >= 0 && bonus.qualityBonus <= 4 && bonus.potentialBonus >= 0 && bonus.potentialBonus <= 1);
  delete c.staff!.clubs[a.clubId].head_of_youth_scouting;
  assert.deepEqual(staffYouthAdjustment(c, a.clubId), { qualityBonus: 0, potentialBonus: 0 });
});
