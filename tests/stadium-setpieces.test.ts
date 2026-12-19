import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDataset } from './helpers/calendarDataset';
import { acknowledgeCalendarEvent, acknowledgeCalendarMedicalPause, advanceDay, calendarPauseReason, commitCalendarMatchday, createCalendarCareer, finishCalendarMatchday, startCalendarMatchday, updateCalendarCapacity } from '../src/domain/calendar';
import type { CalendarCareer, CalendarMatchday } from '../src/domain/calendarTypes';
import { calendarCash, calendarEntry, completeStadiumProjects, setCalendarCapacityState, stadiumCapacityLimit, stadiumExpansionOptions, startStadiumExpansion } from '../src/domain/calendarEconomy';
import { contractWages } from '../src/domain/contracts';
import { staffWages } from '../src/domain/staff';
import { acknowledgeProfessional, resignManager, respondJobOffer } from '../src/domain/managerCareer';
import { respondMarket } from '../src/domain/negotiation';
import { advanceToNextSeason } from '../src/domain/seasonTransition';
import { decodeCalendarSave, encodeCalendarSave } from '../src/domain/calendarSave';
import { addDays } from '../src/domain/dates';

// Synthetic calendarDataset reduced BEFORE construction; no private/generated data.
function dataset(capacity = 10000, date = '2027-01-03') {
  const data = calendarDataset(6);
  data.clubs = data.clubs.slice(0, 2);
  for (const club of data.clubs) {
    club.capacity = capacity;
    for (const player of club.players) player.overall = 99; // Source budget, not injected revenue.
  }
  data.source.selectedClubCount = 2; data.source.selectedPlayerCount = 32;
  data.competitions = [{ ...data.competitions[0], clubIds: data.clubs.map(c => c.id), doubleRound: false, promotionSlots: 0, relegationSlots: 0, schedule: { dates: [date] } }];
  return data;
}
function initial(capacity = 10000, date = '2027-01-03', rules: CalendarCareer['origin']['rulesVersion'] = 'ux-stadium-setpieces-1') {
  const data = dataset(capacity, date);
  return createCalendarCareer(data, data.clubs[0].id, 4, 'Treinador sintético', {}, rules);
}
function actor(c: CalendarCareer) {
  const manager = c.humanManagers[0]; assert.ok(manager.clubId);
  return { managerId: manager.id, clubId: manager.clubId };
}
function roundtrip(c: CalendarCareer) { assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)), c); }
function clearDecisions(c: CalendarCareer): CalendarCareer {
  for (let guard = 0; guard < 50; guard++) {
    const reason = calendarPauseReason(c);
    if (reason?.type !== 'decision') return c;
    assert.ok(reason.eventId);
    const managerId = reason.managerId ?? c.humanManagers[0].id;
    if (reason.decisionKind === 'notice') c = acknowledgeProfessional(c, managerId, reason.eventId);
    else if (reason.decisionKind === 'employment') c = respondJobOffer(c, managerId, reason.eventId, false);
    else if (reason.decisionKind === 'market') c = respondMarket(c, actor(c), reason.eventId.slice('negotiation:'.length), 'reject');
    else c = acknowledgeCalendarEvent(c, actor(c), reason.eventId);
  }
  throw new Error('Unbounded decisions');
}
function finish(round: CalendarMatchday): CalendarMatchday {
  for (let guard = 0; guard < 40; guard++) {
    round = finishCalendarMatchday(round);
    if (round.status === 'finished') return round;
    assert.ok(round.medicalPause); round = acknowledgeCalendarMedicalPause(round);
  }
  throw new Error('Unbounded medical pauses');
}
function monthly(c: CalendarCareer, clubId: string) {
  const coachId = c.professional!.clubManagers[clubId];
  return contractWages(c, clubId) + staffWages(c, clubId) + c.professional!.profiles[coachId].salaryMonthly;
}
// Deliberate direct-reducer fixture helper, never used in replay tests.
function cashExactly(c: CalendarCareer, amount: number) {
  calendarEntry(c, { id: 'synthetic-budget', clubId: actor(c).clubId, type: 'transfer', amount: amount - calendarCash(c, actor(c).clubId) });
}

test('stadium: explicit mark only; all historical calendar constructors remain unmigrated', () => {
  const c = initial(); assert.deepEqual(c.stadiumProjects, []); roundtrip(c);
  for (const rules of [undefined, 'living-club-1', 'market-contracts-1', 'manager-career-1', 'staff-injuries-1', 'global-competitions-1'] as const) {
    const data = dataset(), old = createCalendarCareer(data, data.clubs[0].id, 4, 'Histórico', {}, rules);
    const before = structuredClone(old);
    assert.equal(old.stadiumProjects, undefined);
    assert.ok(stadiumExpansionOptions(old, actor(old).clubId).every(option => !option.allowed));
    assert.throws(() => startStadiumExpansion(old, actor(old), 'small'), /não estão ativas/);
    completeStadiumProjects(old); assert.deepEqual(old, before); roundtrip(old);
  }
});

test('stadium: progressive living ceilings, exact three quotes, clamp/minimum and preserved source above 80000', () => {
  const c = initial(), id = actor(c).clubId, untouched = structuredClone(c.origin);
  for (const [rep, capacity] of [[0, 32000], [34.99, 32000], [35, 50000], [54.99, 50000], [55, 68000], [74.99, 68000], [75, 80000], [100, 80000]]) {
    c.living!.clubs[id].reputation.value = rep;
    assert.equal(stadiumCapacityLimit(c, id), capacity);
  }
  const options = stadiumExpansionOptions(c, id), seatPrice = Math.round(350 + 10000 / 80000 * 650);
  assert.deepEqual(options.map(x => [x.size, x.seatsAdded, x.days, x.cost, x.targetCapacity]), [
    ['small', 2500, 90, 2500 * seatPrice, 12500], ['medium', 5000, 150, 5000 * seatPrice, 15000], ['large', 10000, 240, Math.round(10000 * seatPrice * .95), 20000]
  ]);
  assert.ok(options.every(x => x.allowed && Number.isSafeInteger(x.cost)));
  c.living!.clubs[id].reputation.value = 20;
  c.management.economy.clubs[id].stadiumCapacity = 30500;
  assert.ok(stadiumExpansionOptions(c, id).every(x => x.allowed && x.seatsAdded === 1500 && x.targetCapacity === 32000));
  c.management.economy.clubs[id].stadiumCapacity = 31000;
  assert.ok(stadiumExpansionOptions(c, id).every(x => x.allowed && x.seatsAdded === 1000));
  c.management.economy.clubs[id].stadiumCapacity = 31001;
  assert.ok(stadiumExpansionOptions(c, id).every(x => !x.allowed && x.seatsAdded === 999));
  c.management.economy.clubs[id].stadiumCapacity = 40000;
  assert.ok(stadiumExpansionOptions(c, id).every(x => !x.allowed && x.seatsAdded === 0 && x.targetCapacity === 40000));
  const grandfather = initial(95000), gid = actor(grandfather).clubId;
  assert.equal(stadiumCapacityLimit(grandfather, gid), 95000);
  assert.ok(stadiumExpansionOptions(grandfather, gid).every(x => !x.allowed && x.targetCapacity === 95000));
  assert.throws(() => startStadiumExpansion(grandfather, actor(grandfather), 'small'), /origem preservada/);
  assert.deepEqual(c.origin, untouched);
  assert.throws(() => stadiumCapacityLimit(c, 'missing'), /inexistente/);
});

test('stadium: start is immutable, authorized, debit is linked and deterministic; concurrent work/setter blocked', () => {
  const c = initial(), a = actor(c), before = structuredClone(c), quote = stadiumExpansionOptions(c, a.clubId)[1];
  assert.throws(() => startStadiumExpansion(c, { ...a, managerId: 'intruder' }, 'small'), /não autorizado/);
  assert.throws(() => startStadiumExpansion(c, { ...a, clubId: c.origin.clubs[1].id }, 'small'), /não autorizado/);
  assert.throws(() => startStadiumExpansion(c, a, 'invalid' as never), /inválido/);
  const next = startStadiumExpansion(c, a, 'medium'), project = next.stadiumProjects![0];
  assert.deepEqual(startStadiumExpansion(c, a, 'medium'), next);
  assert.equal(project.completionDate, addDays(c.currentDate, 150));
  assert.equal(project.status, 'active'); assert.equal(project.managerId, a.managerId);
  assert.equal(calendarCash(next, a.clubId), calendarCash(c, a.clubId) - quote.cost);
  assert.equal(next.management.economy.clubs[a.clubId].stadiumCapacity, 10000);
  assert.deepEqual(next.management.economy.ledger.at(-1), { id: `stadium-start:${project.id}`, date: c.currentDate, sequence: c.transitions.length, type: 'stadium', projectId: project.id, clubId: a.clubId, managerId: a.managerId, amount: -quote.cost });
  assert.deepEqual(next.transitions.at(-1), { type: 'startStadiumExpansion', actor: a, size: 'medium' });
  assert.ok(stadiumExpansionOptions(next, a.clubId).every(option => !option.allowed && /ativa/.test(option.reason!)));
  assert.throws(() => startStadiumExpansion(next, a, 'small'), /ativa/);
  assert.throws(() => updateCalendarCapacity(c, a, 30000), /obra|ampliação/);
  assert.throws(() => setCalendarCapacityState(c, a, 30000), /obra|ampliação/);
  assert.deepEqual(c, before); roundtrip(next);
  const departed = resignManager(c, a.managerId);
  assert.throws(() => startStadiumExpansion(departed, a, 'small'), /não autorizado/);
});

test('stadium: affordability reserves exactly market cash and all monthly player/staff/coach wages', () => {
  const c = initial(), a = actor(c), option = stadiumExpansionOptions(c, a.clubId)[0], payroll = monthly(c, a.clubId);
  assert.ok(payroll > contractWages(c, a.clubId));
  cashExactly(c, option.cost + payroll - 1);
  assert.throws(() => startStadiumExpansion(c, a, 'small'), /Caixa insuficiente/);
  c.management.economy.ledger.at(-1)!.amount++;
  assert.ok(stadiumExpansionOptions(c, a.clubId)[0].allowed);
  const incoming = c.origin.clubs[1].players[0];
  c.market!.pendingTransfers.push({ id: 'synthetic-pending', playerId: incoming.id, kind: 'buy', fromClubId: incoming.clubId, toClubId: a.clubId, signedDate: c.currentDate, signedSequence: 0, effectiveDate: '2027-07-01', status: 'pending', terms: { fee: 100, signingBonus: 50, salaryMonthly: 1000, seasons: 1, promisedRole: 'rotation' } });
  assert.throws(() => startStadiumExpansion(c, a, 'small'), /Caixa insuficiente/);
  c.management.economy.ledger.at(-1)!.amount += 150;
  const next = startStadiumExpansion(c, a, 'small');
  assert.equal(calendarCash(next, a.clubId), payroll + 150);
  const unsafe = initial(); unsafe.management.economy.ledger.push({ id: 'unsafe', date: unsafe.currentDate, sequence: 0, clubId: actor(unsafe).clubId, type: 'transfer', amount: Number.MAX_SAFE_INTEGER });
  assert.throws(() => stadiumExpansionOptions(unsafe, actor(unsafe).clubId), /monetário inválido/);
});

test('stadium: completion reducer is idempotent and honors signed target after reputation drop and annual gap', () => {
  let c = initial(48000), a = actor(c);
  c.living!.clubs[a.clubId].reputation.value = 90;
  c = startStadiumExpansion(c, a, 'large');
  const origin = structuredClone(c.origin), project = c.stadiumProjects![0], last = c.management.economy.ledger.length;
  completeStadiumProjects(c); assert.equal(c.management.economy.ledger.length, last);
  c.living!.clubs[a.clubId].reputation.value = 1;
  c.currentDate = '2028-01-01';
  const cash = calendarCash(c, a.clubId);
  completeStadiumProjects(c);
  assert.equal(project.targetCapacity, 58000); assert.equal(project.completedDate, project.completionDate);
  assert.equal(c.management.economy.clubs[a.clubId].stadiumCapacity, 58000);
  assert.equal(calendarCash(c, a.clubId), cash);
  const entry = c.management.economy.ledger.at(-1)!;
  assert.equal(entry.date, '2028-01-01'); assert.equal(entry.type, 'capacity'); assert.equal(entry.amount, 0);
  assert.equal(entry.projectId, project.id); assert.equal(entry.previous, 48000); assert.equal(entry.next, 58000);
  const completed = structuredClone(c); completeStadiumProjects(c); assert.deepEqual(c, completed); assert.deepEqual(c.origin, origin);
});

test('stadium: public daily completion/replay and project/ledger adulteration rejection', () => {
  let c = startStadiumExpansion(initial(10000, '2027-05-01'), actor(initial()), 'small');
  const completionDate = c.stadiumProjects![0].completionDate, origin = structuredClone(c.origin);
  while (c.currentDate < completionDate) c = advanceDay(clearDecisions(c));
  assert.equal(c.stadiumProjects![0].status, 'completed');
  assert.equal(c.stadiumProjects![0].completedDate, completionDate);
  assert.equal(c.management.economy.clubs[actor(c).clubId].stadiumCapacity, 12500);
  assert.deepEqual(c.origin, origin); roundtrip(c);
  for (const change of [
    (bad: CalendarCareer) => { bad.stadiumProjects![0].targetCapacity++; },
    (bad: CalendarCareer) => { bad.stadiumProjects![0].completedDate = '2027-01-01'; },
    (bad: CalendarCareer) => { bad.management.economy.ledger.find(e => e.type === 'stadium')!.amount++; },
    (bad: CalendarCareer) => { bad.management.economy.ledger.find(e => e.projectId && e.type === 'capacity')!.projectId = 'forged'; }
  ]) {
    const bad = structuredClone(c); change(bad); assert.throws(() => decodeCalendarSave(JSON.stringify(bad)));
  }
});

test('stadium: early season closure completes contracted build in next civil year and replays unchanged source', () => {
  let c = initial(); const origin = structuredClone(c.origin), a = actor(c);
  c = startStadiumExpansion(c, a, 'large');
  while (calendarPauseReason(c)?.type !== 'finished') {
    c = clearDecisions(c);
    if (calendarPauseReason(c)?.type === 'matchday') c = commitCalendarMatchday(c, finish(startCalendarMatchday(c)));
    else c = advanceDay(c);
  }
  assert.equal(c.stadiumProjects![0].status, 'active'); roundtrip(c);
  c = advanceToNextSeason(c);
  assert.equal(c.currentDate, '2028-01-01'); assert.equal(c.stadiumProjects![0].status, 'completed');
  assert.equal(c.stadiumProjects![0].completedDate, c.stadiumProjects![0].completionDate);
  assert.equal(c.management.economy.clubs[a.clubId].stadiumCapacity, 20000);
  assert.deepEqual(c.origin, origin); roundtrip(c);
});
