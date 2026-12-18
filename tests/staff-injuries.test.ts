import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDataset } from './helpers/calendarDataset';
import {
  acknowledgeCalendarEvent, acknowledgeCalendarMedicalPause, advanceDay, advanceUntilNextPause,
  calendarCurrentClubs, calendarMedicalPause, calendarNextFixture, calendarPauseReason,
  commitCalendarMatchday, createCalendarCareer, finishCalendarMatchday, medicallyAvailable,
  reconcileMedicalPermissions, setCalendarLineup, setCalendarSacrifice, startCalendarMatchday, stepCalendarMatchday,
} from '../src/domain/calendar';
import type { CalendarCareer, CalendarMatchday } from '../src/domain/calendarTypes';
import { decodeCalendarSave, encodeCalendarSave } from '../src/domain/calendarSave';
import { calendarCash } from '../src/domain/calendarEconomy';
import { contractWages } from '../src/domain/contracts';
import { dismissStaff, hireStaff, renewStaff, STAFF_ROLES, staffFor, staffOffer, staffWages } from '../src/domain/staff';
import { advanceMedicalRecord, applyInjury, injuryStatus, type Injury } from '../src/domain/injuries';
import { acknowledgeProfessional, applyManager, resignManager, respondJobOffer } from '../src/domain/managerCareer';
import { respondMarket } from '../src/domain/negotiation';
import { decideRound } from '../src/domain/roundSimulator';
import { assistantAdvice, applyAssistantSuggestion, scoutingPotentialEstimate, staffYouthAdjustment } from '../src/domain/assistantAdvice';
import { getEffectivePlayerAttributes, recoverPlayerEnergy } from '../src/domain/energy';
import { getPlayerAttributes } from '../src/domain/attributes';
import { developPlayer } from '../src/domain/development';
import { createSatisfaction, recordSatisfaction } from '../src/domain/satisfaction';
import { advanceToNextSeason, pendingYouthIntake } from '../src/domain/seasonTransition';

// Synthetic data reduced before construction. Replay tests never mutate origin,
// ledger or RNG. Deliberately injected hook/session cases are labelled below.
function dataset(dates = ['2027-01-03']) {
  const d = calendarDataset(6);
  d.clubs = d.clubs.slice(0, 2);
  d.source.selectedClubCount = 2; d.source.selectedPlayerCount = 32;
  d.competitions = [{ ...d.competitions[0], clubIds: d.clubs.map(c => c.id),
    doubleRound: dates.length === 2, promotionSlots: 0, relegationSlots: 0, schedule: { dates } }];
  return d;
}
function initial(seed = 4, dates?: string[]) {
  const d = dataset(dates);
  return createCalendarCareer(d, d.clubs[0].id, seed, 'Treinador sintético', {}, 'staff-injuries-1');
}
function actor(c: CalendarCareer) {
  const m = c.humanManagers[0]; assert.ok(m.clubId);
  return { managerId: m.id, clubId: m.clubId };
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
  throw new Error('Unbounded private decisions');
}
function nextMatch(c: CalendarCareer): CalendarCareer {
  for (let guard = 0; guard < 30; guard++) {
    c = advanceUntilNextPause(clearDecisions(c));
    if (calendarPauseReason(c)?.type !== 'decision') return c;
  }
  throw new Error('No matchday');
}
function finishContinuing(round: CalendarMatchday): CalendarMatchday {
  for (let guard = 0; guard < 40; guard++) {
    round = finishCalendarMatchday(round);
    if (round.status === 'finished') return round;
    assert.ok(round.medicalPause); round = acknowledgeCalendarMedicalPause(round);
  }
  throw new Error('Unbounded medical pauses');
}
function injuredRound() {
  // Enumerated test seed 4 naturally injures human player-7 (effort, minute 59).
  const c = nextMatch(initial(4)), r = finishCalendarMatchday(startCalendarMatchday(c));
  assert.ok(r.medicalPause, 'Natural seeded injury must still be witnessed');
  return { c, r, pause: r.medicalPause };
}
function tamper(c: CalendarCareer, change: (bad: CalendarCareer) => void) {
  const bad = structuredClone(c); change(bad);
  assert.throws(() => decodeCalendarSave(JSON.stringify(bad)));
}

test('staff-injuries integration: constructor is deterministic, complete and explicitly version gated', () => {
  const c = initial(), snapshot = structuredClone(c);
  assert.deepEqual(initial(), c);
  assert.equal(c.staff?.model, 'staff-injuries-1'); assert.equal(c.medical?.model, 'staff-injuries-1');
  assert.equal(Object.keys(c.medical!.players).length, 32);
  for (const club of calendarCurrentClubs(c)) for (const role of STAFF_ROLES) assert.equal(staffFor(c, club.id, role)?.clubId, club.id);
  roundtrip(c); assert.deepEqual(c, snapshot);
  for (const rules of [undefined, 'living-club-1', 'market-contracts-1', 'manager-career-1'] as const) {
    const d = dataset(), old = createCalendarCareer(d, d.clubs[0].id, 4, 'Sintético', {}, rules);
    assert.equal(old.staff, undefined); assert.equal(old.medical, undefined);
    const advanced = advanceDay(old);
    assert.equal(advanced.staff, undefined); assert.equal(advanced.medical, undefined); roundtrip(advanced);
  }
});

test('staff-injuries integration: dismiss/hire/renew public transitions replay signed money and reject tampering', () => {
  let c = initial(); const a = actor(c), before = structuredClone(c);
  const own = staffFor(c, a.clubId, 'head_doctor')!, cash = calendarCash(c, a.clubId);
  c = dismissStaff(c, a, own.id);
  assert.equal(calendarCash(c, a.clubId), cash - own.terminationFee);
  assert.equal(staffFor(c, a.clubId, own.role), undefined); assert.deepEqual(initial(), before); roundtrip(c);
  const id = c.staff!.pool.find(id => c.staff!.members[id].role === own.role)!;
  const terms = staffOffer(c, a, id), offered = structuredClone(terms), priorCash = calendarCash(c, a.clubId);
  c = hireStaff(c, a, id, terms);
  assert.equal(calendarCash(c, a.clubId), priorCash - offered.signingBonus);
  terms.salaryMonthly = 1; assert.deepEqual(c.staff!.history.at(-1)!.terms, offered);
  const renewal = staffOffer(c, a, id), previousEnd = c.staff!.members[id].contractEndSeason;
  c = renewStaff(c, a, id, renewal);
  assert.ok(c.staff!.members[id].contractEndSeason > previousEnd);
  assert.deepEqual(c.transitions.slice(-3).map(t => t.type), ['staffDismiss', 'staffHire', 'staffRenew']); roundtrip(c);
  tamper(c, bad => { bad.staff!.members[id].salaryMonthly++; });
  tamper(c, bad => { bad.staff!.history.at(-1)!.terms.signingBonus++; });
  tamper(c, bad => { const t = bad.transitions.find(t => t.type === 'staffHire'); if (t?.type === 'staffHire') t.terms.salaryMonthly++; });
});

test('staff-injuries integration: real final match pays players/staff once with truthful breakdown and separate coach wages', () => {
  const c = nextMatch(initial()), a = actor(c), players = contractWages(c, a.clubId), staff = staffWages(c, a.clubId);
  const next = commitCalendarMatchday(c, finishContinuing(startCalendarMatchday(c)));
  const entries = next.management.economy.ledger.filter(e => e.id === `wages:2027-01:${a.clubId}`);
  assert.equal(entries.length, 1); assert.deepEqual(entries[0].wageBreakdown, { players, staff });
  assert.equal(entries[0].amount, -(players + staff));
  assert.ok(next.management.economy.ledger.some(e => e.managerId === a.managerId && e.id === `coach-wages:2027-01:${a.clubId}`));
  roundtrip(next);
  tamper(next, bad => { const e = bad.management.economy.ledger.find(e => e.wageBreakdown)!; e.wageBreakdown!.staff++; });
});

test('staff-injuries integration: club staff stay put through resignation and explicitly accepted public job', () => {
  let c = initial(4, ['2027-01-14']); const a = actor(c);
  const roles = structuredClone(c.staff!.clubs), members = structuredClone(c.staff!.members);
  c = resignManager(c, a.managerId);
  assert.equal(c.humanManagers[0].clubId, null);
  assert.deepEqual(c.staff!.clubs, roles); assert.deepEqual(c.staff!.members, members);
  assert.throws(() => dismissStaff(c, a, roles[a.clubId].head_doctor!)); roundtrip(c);
  c = clearDecisions(c);
  const vacancy = c.professional!.vacancies.find(v => v.status === 'open'); assert.ok(vacancy);
  c = applyManager(c, a.managerId, vacancy.id);
  let offer = c.professional!.offers.find(o => o.managerId === a.managerId && o.status === 'pending');
  for (let day = 0; !offer && day < 4; day++) {
    c = advanceDay(clearDecisions(c)); offer = c.professional!.offers.find(o => o.managerId === a.managerId && o.status === 'pending');
  }
  assert.ok(offer, 'Real seeded application must yield an offer');
  c = respondJobOffer(c, a.managerId, offer.id, true);
  assert.equal(c.humanManagers[0].clubId, offer.clubId);
  assert.deepEqual(c.staff!.clubs, roles); assert.deepEqual(c.staff!.members, members); roundtrip(c);
});

test('staff-injuries integration: real match pause, live substitute, finish and medical/satisfaction save replay', () => {
  const { c, r, pause } = injuredRound(), original = structuredClone(r);
  assert.equal(r.status, 'paused'); assert.equal(pause.canSubstitute, true);
  assert.deepEqual(stepCalendarMatchday(r), r); assert.deepEqual(finishCalendarMatchday(r), r);
  const match = r.matches.find(m => m.fixtureId === pause.fixtureId)!, team = match.state.home.id === pause.clubId ? match.state.home : match.state.away;
  const outgoing = team.players[pause.playerId]; assert.equal(outgoing.status, 'substituted');
  assert.equal(team.lineup[outgoing.medical!.injuredSlot!], null);
  const reserve = Object.values(team.players).find(p => p.status === 'bench' && (p.player.position === 'GK') === (outgoing.player.position === 'GK')); assert.ok(reserve);
  const substituted = { ...decideRound(r, { managerId: pause.managerId, clubId: pause.clubId, fixtureId: pause.fixtureId,
    command: { type: 'substitute', outgoingId: pause.playerId, incomingId: reserve.player.id } }), date: r.date } as CalendarMatchday;
  assert.deepEqual(r, original); assert.equal(calendarMedicalPause(substituted), undefined);
  const completed = finishContinuing(substituted), next = commitCalendarMatchday(c, completed);
  const event = completed.matches.flatMap(m => m.state.result.events).find(e => e.injury?.playerId === pause.playerId)!;
  assert.ok(event.injury); assert.deepEqual(next.medical!.players[pause.playerId].active, event.injury);
  assert.deepEqual(next.market!.satisfaction[pause.playerId], c.market!.satisfaction[pause.playerId], 'A real injury excuses even partial minutes');
  assert.equal(next.medical!.players[pause.playerId].lastMatchDate, c.currentDate); roundtrip(next);
  tamper(next, bad => { bad.medical!.players[pause.playerId].active!.returnDate = '2027-12-31'; });
  tamper(next, bad => { bad.medical!.players[pause.playerId].history = []; });
});

test('staff-injuries integration: acknowledge pause continues without resurrecting injured player', () => {
  const { c, r, pause } = injuredRound(), acknowledged = acknowledgeCalendarMedicalPause(r);
  assert.equal(calendarMedicalPause(acknowledged), undefined);
  const finished = finishContinuing(acknowledged);
  const team = [finished.matches[0].state.home, finished.matches[0].state.away].find(t => t.id === pause.clubId)!;
  assert.ok(!team.lineup.includes(pause.playerId)); assert.equal(team.players[pause.playerId].actions.minutes, pause.minute);
  roundtrip(commitCalendarMatchday(c, finished));
});

test('staff-injuries integration: five changes, empty bench or zero energy mean continue-only (isolated session, never saved)', () => {
  const { r, pause } = injuredRound();
  for (const mode of ['five', 'empty', 'exhausted'] as const) {
    const isolated = structuredClone(r), match = isolated.matches[0];
    const team = match.state.home.id === pause.clubId ? match.state.home : match.state.away;
    if (mode === 'five') team.substitutions = 5;
    else for (const p of Object.values(team.players)) if (p.status === 'bench') {
      if (mode === 'empty') p.status = 'substituted'; else p.energy = 0;
    }
    assert.equal(calendarMedicalPause(isolated)?.canSubstitute, false);
    const next = stepCalendarMatchday(acknowledgeCalendarMedicalPause(isolated)); assert.ok(next.minute > isolated.minute);
    const after = next.matches[0].state.home.id === pause.clubId ? next.matches[0].state.home : next.matches[0].state.away;
    assert.ok(!after.lineup.includes(pause.playerId));
  }
});

// Deliberately injected medical states below exercise hooks and are NOT saveable
// careers. Never encode/roundtrip them or represent their mutation as replay.
function isolatedDoubtful() {
  const c = initial(4, ['2027-01-03', '2027-01-14']), a = actor(c), playerId = c.managerStates[a.managerId].lineup[1];
  const injury: Injury = { id: 'isolated-medical', playerId, clubId: a.clubId, occurredDate: '2026-12-25',
    returnDate: '2027-01-05', transitionDays: 4, severity: 'minor', cause: 'training', recurrence: false };
  c.medical!.players[playerId] = applyInjury(c.medical!.players[playerId], injury);
  return { c, a, playerId, injury, fixtureId: calendarNextFixture(c)!.id };
}

test('staff-injuries integration: fixture sacrifice survives two days, consumes fixture and clears on alta (isolated medical state)', () => {
  let { c, a, playerId, injury, fixtureId } = isolatedDoubtful();
  const lineup = c.managerStates[a.managerId].lineup;
  assert.equal(injuryStatus(c.medical!.players[playerId], c.currentDate), 'doubtful');
  assert.throws(() => setCalendarLineup(c, a, lineup));
  c = setCalendarSacrifice(c, a, playerId, fixtureId, true);
  const permission = structuredClone(c.medical!.players[playerId].sacrifice);
  c = advanceDay(clearDecisions(c)); c = advanceDay(clearDecisions(c));
  assert.equal(c.currentDate, '2027-01-03'); assert.deepEqual(c.medical!.players[playerId].sacrifice, permission);
  assert.equal(medicallyAvailable(c, playerId, a.clubId, fixtureId), true);
  assert.equal(medicallyAvailable(c, playerId, a.clubId, 'another-fixture'), false);
  c = setCalendarLineup(c, a, lineup);
  c = commitCalendarMatchday(c, finishContinuing(startCalendarMatchday(clearDecisions(c))));
  assert.equal(c.medical!.players[playerId].sacrifice, undefined);
  const restored = applyInjury({ history: [] }, injury); restored.sacrifice = permission;
  const discharged = advanceMedicalRecord(restored, injury.returnDate);
  assert.equal(discharged.active, undefined); assert.equal(discharged.sacrifice, undefined);
  assert.equal(discharged.history.length, 1); assert.equal(injuryStatus(restored, '2026-12-29'), 'out');
});

test('staff-injuries integration: departing owner/manager revokes sacrifice, recurrence cannot shorten absence (isolated medical state)', () => {
  const { c, a, playerId, injury, fixtureId } = isolatedDoubtful();
  const authorized = setCalendarSacrifice(c, a, playerId, fixtureId, true);
  const left = structuredClone(authorized); left.humanManagers[0].clubId = null;
  reconcileMedicalPermissions(left); assert.equal(left.medical!.players[playerId].sacrifice, undefined);
  const sold = structuredClone(authorized);
  sold.market!.contracts[playerId].ownerClubId = c.origin.clubs[1].id;
  reconcileMedicalPermissions(sold); assert.equal(sold.medical!.players[playerId].sacrifice, undefined);
  const recurrence = applyInjury(authorized.medical!.players[playerId], { ...injury, id: 'isolated-recurrence', occurredDate: '2027-01-02', returnDate: '2027-01-04' });
  assert.equal(recurrence.active!.recurrence, true); assert.equal(recurrence.active!.returnDate, '2027-01-06');
  assert.equal(recurrence.sacrifice, undefined); assert.equal(applyInjury(recurrence, recurrence.active!), recurrence);
});

test('staff-injuries integration: natural seeded daily training injury replays and stops training only while out', () => {
  // Found by enumerating test seeds against the ordinary daily public reducer.
  const c = initial(18), next = advanceDay(c), entries = Object.entries(next.medical!.players).filter(([, r]) => r.active);
  assert.equal(entries.length, 1);
  const [id, record] = entries[0];
  assert.equal(id, 'calendar-test:club-0:player-4'); assert.equal(record.active!.cause, 'training');
  assert.equal(record.active!.occurredDate, next.currentDate); assert.deepEqual(advanceDay(c), next); roundtrip(next);
  const frozen = structuredClone(next.attributeDevelopment.players[id]), tomorrow = advanceDay(clearDecisions(next));
  if (injuryStatus(record, tomorrow.currentDate) === 'out') assert.deepEqual(tomorrow.attributeDevelopment.players[id], frozen);
  roundtrip(tomorrow);
});

test('staff-injuries integration: daily out-to-doubtful transition skips only unavailable training (isolated medical state)', () => {
  const { c, playerId, injury } = isolatedDoubtful();
  c.medical!.players[playerId] = applyInjury({ history: [] }, { ...injury, returnDate: '2027-01-05', transitionDays: 2 });
  assert.equal(injuryStatus(c.medical!.players[playerId], c.currentDate), 'out');
  const before = structuredClone(c.attributeDevelopment.players[playerId]);
  const out = advanceDay(c);
  assert.equal(injuryStatus(out.medical!.players[playerId], out.currentDate), 'out');
  assert.deepEqual(out.attributeDevelopment.players[playerId], before);
  const doubtful = advanceDay(clearDecisions(out));
  assert.equal(injuryStatus(doubtful.medical!.players[playerId], doubtful.currentDate), 'doubtful');
  assert.notDeepEqual(doubtful.attributeDevelopment.players[playerId], before);
});

test('staff-injuries integration: assistant advice is immutable, explicit and replayable; scouting preserves true potential', () => {
  let c = initial(); const a = actor(c), before = structuredClone(c), advice = assistantAdvice(c, a);
  assert.deepEqual(assistantAdvice(c, a), advice); assert.deepEqual(c, before);
  assert.ok(Object.isFrozen(advice) && Object.isFrozen(advice.suggestions));
  assert.ok(advice.suggestions.length >= 1 && advice.suggestions.length <= 3);
  const actionable = advice.suggestions.find(s => s.action); assert.ok(actionable);
  c = applyAssistantSuggestion(c, a, actionable.id); assert.equal(c.transitions.at(-1)!.type, 'assistantSuggestion');
  assert.throws(() => applyAssistantSuggestion(c, a, actionable.id)); roundtrip(c);
  const player = calendarCurrentClubs(c)[0].players[0], potential = player.potential;
  const estimate = scoutingPotentialEstimate(c, a.clubId, player), youth = staffYouthAdjustment(c, a.clubId);
  assert.ok(estimate.min <= potential && estimate.max >= potential);
  assert.ok(youth.qualityBonus >= 0 && youth.qualityBonus <= 4 && youth.potentialBonus >= 0 && youth.potentialBonus <= 1);
  assert.equal(player.potential, potential);
});

test('staff-injuries integration: sacrifice applies once, recovery caps, coaching boosts practice not match exposure', () => {
  const p = calendarCurrentClubs(initial())[0].players[2], base = getPlayerAttributes(p);
  const ordinary = getEffectivePlayerAttributes(p, 52), sacrificed = getEffectivePlayerAttributes(p, 52, false, { sacrifice: true });
  for (const key of ['velocidade', 'explosao', 'forca', 'folego'] as const) assert.ok(Math.abs(sacrificed[key] - ordinary[key] * .88) < 1e-10);
  assert.equal(sacrificed.passe, ordinary.passe);
  assert.deepEqual(getEffectivePlayerAttributes(p, 52, true, { sacrifice: true }), sacrificed); assert.deepEqual(getPlayerAttributes(p), base);
  const normal = recoverPlayerEnergy(p, 0, 1), enhanced = recoverPlayerEnergy(p, 0, 1, .15);
  assert.ok(Math.abs(enhanced - normal * 1.15) < 1e-10);
  assert.equal(recoverPlayerEnergy(p, 0, 1, 999), enhanced); assert.equal(recoverPlayerEnergy(p, 99, 2, .15), 100);
  const young = { ...p, age: 20 }, context = { seed: 4, minutes: 0, rating: 6, focus: 'balanced' as const };
  const ordinaryGrowth = developPlayer(young, context), trained = developPlayer(young, { ...context, staffTraining: { tacticalBonus: .12, physicalBonus: .12 } });
  assert.ok(trained.player.individualAttributes!.passe >= ordinaryGrowth.player.individualAttributes!.passe);
  const played = developPlayer(young, { ...context, minutes: 90 }), coachedPlayed = developPlayer(young, { ...context, minutes: 90, staffTraining: { tacticalBonus: .12, physicalBonus: .12 } });
  assert.ok(Math.abs((coachedPlayed.player.individualAttributes!.passe - played.player.individualAttributes!.passe)
    - (trained.player.individualAttributes!.passe - ordinaryGrowth.player.individualAttributes!.passe)) < .000003);
});

test('staff-injuries integration: staff and medical history persist across a real annual gap with youth records initialized', () => {
  const c = nextMatch(initial()), completed = clearDecisions(commitCalendarMatchday(c, finishContinuing(startCalendarMatchday(c))));
  const next = advanceToNextSeason(completed);
  assert.equal(next.seasonYear, completed.seasonYear + 1);
  for (const [id, member] of Object.entries(completed.staff!.members)) {
    assert.equal(next.staff!.members[id].age, member.age + 1);
    if (member.clubId && member.contractEndSeason >= next.seasonYear) {
      assert.equal(next.staff!.members[id].clubId, member.clubId);
      assert.equal(next.staff!.members[id].salaryMonthly, member.salaryMonthly);
    }
  }
  assert.equal(next.management.economy.ledger.filter(e => e.id.startsWith('wages:')).length,
    completed.management.economy.ledger.filter(e => e.id.startsWith('wages:')).length);
  for (const [id, record] of Object.entries(completed.medical!.players)) {
    assert.deepEqual(next.medical!.players[id].history, record.history);
    assert.equal(next.medical!.players[id].active, undefined);
    assert.equal(next.medical!.players[id].sacrifice, undefined);
  }
  const youth = pendingYouthIntake(next, actor(next).clubId); assert.ok(youth.length > 0);
  for (const p of youth) assert.ok(p.age >= 16 && p.age <= 18);
  for (const id of Object.keys(next.players)) assert.ok(next.medical!.players[id]);
  roundtrip(next);
});

test('staff-injuries integration: fitness limits older-player decline without changing default or exceeding maintenance cap', () => {
  const p = { ...calendarCurrentClubs(initial())[0].players[2], age: 36 };
  const base = getPlayerAttributes(p), context = { seed: 4, minutes: 0, rating: 6, focus: 'physical' as const };
  const plain = developPlayer(p, context);
  const neutral = developPlayer(p, { ...context, staffTraining: { tacticalBonus: 0, physicalBonus: 0 } });
  assert.deepEqual(neutral, plain);
  const maintained = developPlayer(p, { ...context, staffTraining: { tacticalBonus: 0, physicalBonus: .15 } });
  const capped = developPlayer(p, { ...context, staffTraining: { tacticalBonus: 0, physicalBonus: 999 } });
  assert.deepEqual(capped, maintained);
  for (const key of ['velocidade', 'explosao', 'forca', 'folego'] as const) {
    const loss = base[key] - plain.player.individualAttributes![key];
    const reduced = base[key] - maintained.player.individualAttributes![key];
    assert.ok(loss > 0 && reduced > 0 && reduced < loss);
    assert.ok(Math.abs(reduced / loss - .85) < .00002, 'At most 15% maintenance, not rejuvenation');
  }
  assert.equal(maintained.player.individualAttributes!.passe, plain.player.individualAttributes!.passe);
});

test('staff-injuries integration: medical excuse preserves satisfaction after partial minutes; mere bench does not', () => {
  let state = createSatisfaction();
  for (let i = 0; i < 8; i++) state = recordSatisfaction(state, { role: 'pillar', minutes: 0 });
  assert.equal(state.stage, 'dissatisfied'); const before = structuredClone(state);
  assert.deepEqual(recordSatisfaction(state, { role: 'pillar', minutes: 17, medicalExcused: true }), before);
  assert.deepEqual(recordSatisfaction(state, { role: 'pillar', minutes: 0, available: false }), before);
  assert.notDeepEqual(recordSatisfaction(state, { role: 'pillar', minutes: 0 }), before); assert.deepEqual(state, before);
});
