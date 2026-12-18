import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarDataset } from './helpers/calendarDataset';
import {
  acknowledgeCalendarEvent, addCalendarManager, advanceDay, advanceUntilNextPause,
  calendarCurrentClubs, calendarNextFixture, calendarPauseReason, commitCalendarMatchday,
  createCalendarCareer, setCalendarFocus, setCalendarLineup, setCalendarTactics,
  startCalendarMatchday, updateCalendarCapacity,
} from '../src/domain/calendar';
import { calendarCareerView, calendarDetailedView } from '../src/domain/calendarView';
import { calendarCash, calendarEntry } from '../src/domain/calendarEconomy';
import { decodeCalendarSave } from '../src/domain/calendarSave';
import { decodeCareerSave, encodeCareerSave } from '../src/domain/save';
import { advanceToNextSeason } from '../src/domain/seasonTransition';
import {
  acknowledgeProfessional, applyManager, evaluateDismissals, financialRefresh,
  initializeProfessional, managerCareerView, professionalDay, professionalMatch,
  professionalPayroll, professionalSeason, resignManager, respondJobOffer,
} from '../src/domain/managerCareer';
import { autoLineupForFormation, formationAnchors, moveAnchor } from '../src/domain/formations';
import { decideRound, finishRound, resumeRound, stepMinute } from '../src/domain/roundSimulator';
import { startDetailedMatch } from '../src/domain/matchEngine';
import { DEFAULT_TACTICS } from '../src/domain/tactics';
import { marketNegotiations, proposeMarket, respondMarket } from '../src/domain/negotiation';
import type { Negotiation } from '../src/domain/contracts';
import { addDays } from '../src/domain/dates';
import type { CalendarCareer, CalendarMatchday } from '../src/domain/calendarTypes';

// Derive small, entirely synthetic worlds from the shared fixture. No personal
// save, generated dataset, source JSON, legacy executable or external I/O is used.
function dataset(count = 2, dates = ['2027-01-14']) {
  const data = calendarDataset(6);
  data.clubs = data.clubs.slice(0, count);
  for (const club of data.clubs) club.players[2].age = 20;
  data.source.selectedClubCount = count;
  data.source.selectedPlayerCount = count * 16;
  data.competitions = [{
    ...data.competitions[0], clubIds: data.clubs.map(c => c.id),
    doubleRound: count === 2 && dates.length === 2,
    promotionSlots: 0, relegationSlots: 0, schedule: { dates },
  }];
  return data;
}
function initial(seed = 317, count = 2, dates?: string[]) {
  const data = dataset(count, dates);
  return createCalendarCareer(data, data.clubs[0].id, seed, 'Pessoa sintética', {}, 'manager-career-1');
}
function actor(c: CalendarCareer, id = 'manager-1') {
  const human = c.humanManagers.find(m => m.id === id);
  assert.ok(human && human.clubId !== null);
  return { managerId: human.id, clubId: human.clubId };
}
function professional(c: CalendarCareer) {
  assert.ok(c.professional);
  return c.professional;
}
function roundtrip(c: CalendarCareer) {
  // Every save assertion receives a state reached exclusively through public
  // career reducers. Isolated hook tests below deliberately never call this.
  assert.deepEqual(decodeCareerSave(encodeCareerSave(c)), c);
}
function tamper(c: CalendarCareer, change: (bad: CalendarCareer) => void) {
  const bad = structuredClone(c);
  change(bad);
  assert.throws(() => decodeCalendarSave(JSON.stringify(bad)));
}
function settleDecision(c: CalendarCareer): CalendarCareer {
  const reason = calendarPauseReason(c);
  assert.equal(reason?.type, 'decision');
  assert.ok(reason.eventId);
  if (reason.decisionKind === 'notice') {
    assert.ok(reason.managerId);
    return acknowledgeProfessional(c, reason.managerId, reason.eventId);
  }
  if (reason.decisionKind === 'employment') {
    assert.ok(reason.managerId);
    return respondJobOffer(c, reason.managerId, reason.eventId, false);
  }
  if (reason.decisionKind === 'market') {
    assert.ok(reason.managerId && reason.eventId.startsWith('negotiation:'));
    return respondMarket(c, actor(c, reason.managerId), reason.eventId.slice('negotiation:'.length), 'reject');
  }
  const owner = reason.managerId ?? c.humanManagers.find(m => m.clubId !== null)!.id;
  return acknowledgeCalendarEvent(c, actor(c, owner), reason.eventId);
}
function clearDecisions(c: CalendarCareer): CalendarCareer {
  for (let guard = 0; calendarPauseReason(c)?.type === 'decision'; guard++) {
    assert.ok(guard < 30, 'Finite private decisions');
    c = settleDecision(c);
  }
  return c;
}
function nextMatch(c: CalendarCareer): CalendarCareer {
  for (let guard = 0; guard < 40; guard++) {
    c = advanceUntilNextPause(clearDecisions(c));
    if (calendarPauseReason(c)?.type !== 'decision') return c;
  }
  throw new Error('No matchday reached.');
}
function play(c: CalendarCareer): CalendarCareer {
  return commitCalendarMatchday(c, { ...finishRound(startCalendarMatchday(c)), date: c.currentDate });
}
function awaitApplication(c: CalendarCareer, managerId: string, vacancyId: string) {
  for (let guard = 0; guard < 5; guard++) {
    const offer = professional(c).offers.find(o => o.managerId === managerId && o.vacancyId === vacancyId && o.status === 'pending');
    if (offer) return { career: c, offer };
    c = advanceDay(clearDecisions(c));
  }
  throw new Error('Application response did not arrive within its seeded 1–3 days.');
}

test('professional initialization is neutral, seeded, grid-ready and freezes signed salary', () => {
  const c = initial(), original = structuredClone(c), s = professional(c);
  const profile = s.profiles['manager-1'];
  assert.deepEqual(c, initial());
  assert.equal(c.origin.rulesVersion, 'manager-career-1');
  assert.equal(s.model, 'manager-career-1');
  assert.equal(profile.reputation, 20);
  assert.equal(profile.tacticalSkill, 50);
  assert.equal(profile.preferredStyle, 'buildUp');
  assert.equal(profile.preferredFormation, '4-3-3');
  assert.ok(profile.salaryMonthly > 0);
  assert.equal(c.managerStates['manager-1'].tactics.gridFormation, '4-3-3');
  const club = calendarCurrentClubs(c).find(x => x.id === actor(c).clubId)!;
  assert.deepEqual(c.managerStates['manager-1'].lineup, autoLineupForFormation(club.players, '4-3-3', [], Object.fromEntries(Object.entries(c.players).map(([id, p]) => [id, p.energy]))));
  assert.ok(c.origin.clubs.every(x => s.profiles[s.clubManagers[x.id]]));
  assert.ok(s.vacancies.length > 0 && s.vacancies.length < c.origin.clubs.length);
  initializeProfessional(c);
  assert.deepEqual(c, original, 'Idempotent initialization never reprices or regenerates');
  const played = play(nextMatch(c));
  assert.notEqual(professional(played).profiles['manager-1'].reputation, profile.reputation);
  assert.equal(professional(played).profiles['manager-1'].salaryMonthly, profile.salaryMonthly);
  assert.deepEqual(c, original);
  roundtrip(played);
  tamper(played, x => professional(x).profiles['manager-1'].salaryMonthly++);
});

test('pregame grid and live slot movement preserve player order, replay and reject tampering', () => {
  let c = initial();
  const who = actor(c), before = structuredClone(c), lineup = [...c.managerStates[who.managerId].lineup];
  const anchors = moveAnchor('4-4-2', undefined, 1, 'wb-l');
  c = setCalendarTactics(c, who, { ...DEFAULT_TACTICS, gridFormation: '4-4-2', anchors });
  assert.deepEqual(c.managerStates[who.managerId].lineup, lineup);
  assert.deepEqual(before, initial());
  roundtrip(c);
  c = nextMatch(c);
  let round: CalendarMatchday = startCalendarMatchday(c);
  for (let minute = 0; minute < 12; minute++) round = { ...stepMinute(round), date: c.currentDate };
  const own = round.matches.find(m => [m.state.home.id, m.state.away.id].includes(who.clubId))!;
  const side = own.state.home.id === who.clubId ? 'home' : 'away';
  const liveLineup = [...own.state[side].lineup], tactics = own.state[side].tactics;
  const pristine = structuredClone(round);
  assert.throws(() => decideRound(round, { ...who, fixtureId: own.fixtureId, command: { type: 'tactics', tactics, moveSlot: { slot: 1, anchorId: 'cb-l' } } }));
  assert.deepEqual(round, pristine);
  round = { ...decideRound(round, { ...who, fixtureId: own.fixtureId, command: { type: 'tactics', tactics: { ...tactics, style: 'counter' }, moveSlot: { slot: 1, anchorId: 'fb-l' } } }), date: c.currentDate };
  const moved = round.matches.find(m => m.fixtureId === own.fixtureId)!.state[side];
  assert.equal(moved.tactics.anchors![1], 'fb-l');
  assert.deepEqual(moved.lineup, liveLineup);
  c = commitCalendarMatchday(c, { ...finishRound(round), date: c.currentDate });
  assert.equal(c.managerStates[who.managerId].tactics.anchors![1], 'fb-l');
  const transition = [...c.transitions].reverse().find(t => t.type === 'matchday');
  assert.ok(transition?.type === 'matchday');
  assert.equal(transition.decisions[0].minute, 12);
  assert.deepEqual(transition.decisions[0].command.type === 'tactics' && transition.decisions[0].command.moveSlot, { slot: 1, anchorId: 'fb-l' });
  roundtrip(c);
  tamper(c, x => { professional(x).profiles['manager-1'].tacticalSkill++; });
  tamper(c, x => { x.managerStates[who.managerId].tactics.anchors![1] = 'wb-l'; });
  tamper(c, x => {
    const t = [...x.transitions].reverse().find(t => t.type === 'matchday');
    assert.ok(t?.type === 'matchday' && t.decisions[0].command.type === 'tactics');
    t.decisions[0].command.moveSlot!.anchorId = 'wb-l';
  });
});

test('resignation yields null projections, interim control and revokes every ex-club command', () => {
  const base = initial(), who = actor(base), before = structuredClone(base);
  let c = resignManager(base, who.managerId);
  assert.deepEqual(base, before);
  assert.equal(c.humanManagers[0].clubId, null);
  assert.equal(calendarCareerView(c), null);
  assert.equal(calendarDetailedView(c), null);
  assert.equal(calendarNextFixture(c), undefined);
  assert.deepEqual(c.managerStates[who.managerId].lineup, []);
  assert.notEqual(professional(c).clubManagers[who.clubId], who.managerId);
  assert.ok(professional(c).profiles[professional(c).clubManagers[who.clubId]]);
  assert.equal(managerCareerView(c, who.managerId).currentPassage, null);
  assert.equal(managerCareerView(c, who.managerId).career.passages[0].exitReason, 'resigned');
  assert.throws(() => resignManager(c, who.managerId));
  for (const command of [
    () => setCalendarTactics(c, who, DEFAULT_TACTICS),
    () => setCalendarLineup(c, who, before.managerStates[who.managerId].lineup),
    () => setCalendarFocus(c, who, 'passing'),
    () => updateCalendarCapacity(c, who, 12345),
  ]) assert.throws(command, /não autorizado/);
  const reason = calendarPauseReason(c);
  assert.ok(reason?.type === 'decision' && reason.eventId);
  assert.throws(() => acknowledgeCalendarEvent(c, who, reason.eventId!));
  c = acknowledgeProfessional(c, who.managerId, reason.eventId);
  const vacancy = professional(c).vacancies.find(v => v.clubId !== who.clubId && v.status === 'open')!;
  c = applyManager(c, who.managerId, vacancy.id);
  const response = awaitApplication(c, who.managerId, vacancy.id);
  assert.equal(response.career.humanManagers[0].clubId, null, 'Application success does not auto-hire');
  const salary = response.offer.salaryMonthly, expiry = response.offer.contractEndSeason;
  c = respondJobOffer(response.career, who.managerId, response.offer.id, true);
  assert.equal(c.humanManagers[0].clubId, vacancy.clubId);
  assert.equal(professional(c).profiles[who.managerId].salaryMonthly, salary);
  assert.equal(professional(c).profiles[who.managerId].contractEndSeason, expiry);
  assert.equal(professional(c).humanCareers[who.managerId].passages.length, 2);
  assert.ok(calendarCareerView(c));
  assert.throws(() => setCalendarFocus(c, who, 'passing'), /não autorizado/);
  assert.throws(() => respondJobOffer(c, who.managerId, response.offer.id, true));
  roundtrip(c);
  tamper(c, x => { x.humanManagers[0].clubId = who.clubId; });
  tamper(c, x => { professional(x).offers[0].salaryMonthly++; });
});

test('seeded application has delayed response, frozen terms and employed acceptance requires resignation', () => {
  const base = initial(), who = actor(base), vacancy = professional(base).vacancies.find(v => v.status === 'open')!;
  const applied = applyManager(base, who.managerId, vacancy.id);
  assert.deepEqual(applied, applyManager(base, who.managerId, vacancy.id));
  const application = professional(applied).applications[0];
  assert.ok(application.responseDate > application.date && application.responseDate <= addDays(application.date, 3));
  assert.equal(application.status, 'pending');
  assert.throws(() => applyManager(applied, who.managerId, vacancy.id));
  assert.throws(() => applyManager(base, 'intruder', vacancy.id));
  const first = awaitApplication(applied, who.managerId, vacancy.id);
  assert.deepEqual(first, awaitApplication(applied, who.managerId, vacancy.id));
  assert.equal(first.career.humanManagers[0].clubId, who.clubId);
  assert.throws(() => respondJobOffer(first.career, who.managerId, first.offer.id, true), /demiss|deix|vínculo|clube|resign/i);
  const paused = calendarPauseReason(first.career);
  assert.ok(paused?.type === 'decision' && paused.decisionKind === 'employment');
  assert.throws(() => acknowledgeCalendarEvent(first.career, who, first.offer.id));
  assert.throws(() => advanceDay(first.career));
  let c = resignManager(first.career, who.managerId);
  c = clearResignationNotice(c, who.managerId);
  // Hook isolation only: even extreme later context changes cannot reprice an
  // already issued offer. These deliberately mutated clones are not saved.
  const changedContext = structuredClone(c);
  professional(changedContext).profiles[who.managerId].reputation = 99;
  changedContext.living!.clubs[first.offer.clubId].reputation.value = 99;
  const frozenHire = respondJobOffer(changedContext, who.managerId, first.offer.id, true);
  assert.equal(professional(frozenHire).profiles[who.managerId].salaryMonthly, first.offer.salaryMonthly);
  assert.equal(professional(frozenHire).profiles[who.managerId].contractEndSeason, first.offer.contractEndSeason);
  const expiredContext = structuredClone(c);
  expiredContext.currentDate = addDays(first.offer.expiresDate, 1);
  assert.throws(() => respondJobOffer(expiredContext, who.managerId, first.offer.id, true), /expirada/);
  c = respondJobOffer(c, who.managerId, first.offer.id, true);
  assert.equal(professional(c).profiles[who.managerId].salaryMonthly, first.offer.salaryMonthly);
  assert.equal(professional(c).profiles[who.managerId].contractEndSeason, first.offer.contractEndSeason);
  roundtrip(c);
});
function clearResignationNotice(c: CalendarCareer, managerId: string) {
  for (const notice of professional(c).notices.filter(n => n.managerId === managerId && !n.acknowledged)) c = acknowledgeProfessional(c, managerId, notice.id);
  return c;
}

test('multi-human professional decisions pause globally but views and acknowledgement stay private', () => {
  let c = initial(411, 4, ['2027-01-14', '2027-01-21', '2027-01-28']);
  c = addCalendarManager(c, { id: 'manager-2', name: 'Outra pessoa', clubId: c.origin.clubs[1].id });
  const first = actor(c), second = actor(c, 'manager-2');
  c = resignManager(c, second.managerId);
  const reason = calendarPauseReason(c);
  assert.ok(reason?.type === 'decision' && reason.eventId);
  assert.equal(reason.managerId, second.managerId);
  assert.equal(reason.decisionKind, 'notice');
  assert.throws(() => advanceDay(c));
  assert.throws(() => startCalendarMatchday(c));
  assert.throws(() => acknowledgeProfessional(c, first.managerId, reason.eventId!));
  assert.throws(() => acknowledgeCalendarEvent(c, first, reason.eventId!));
  assert.equal(managerCareerView(c, first.managerId).notices.length, 0);
  assert.equal(managerCareerView(c, second.managerId).notices.length, 1);
  const privateView = managerCareerView(c, second.managerId);
  privateView.notices[0].label = 'Changed outside';
  assert.notEqual(managerCareerView(c, second.managerId).notices[0].label, 'Changed outside');
  c = acknowledgeProfessional(c, second.managerId, reason.eventId);
  assert.throws(() => acknowledgeProfessional(c, second.managerId, reason.eventId!));
  assert.ok(calendarCareerView(c, first.managerId));
  assert.equal(calendarCareerView(c, second.managerId), null);
  c = resignManager(c, first.managerId);
  c = clearDecisions(c);
  assert.ok(c.humanManagers.every(m => m.clubId === null));
  assert.equal(calendarPauseReason(c), null);
  const beforeDate = c.currentDate;
  c = advanceDay(c);
  assert.equal(c.currentDate, addDays(beforeDate, 1));
  roundtrip(c);
});

test('job offers are private to the applying human while the shared calendar waits for their response', () => {
  let c = initial(503, 4, ['2027-01-14', '2027-01-21', '2027-01-28']);
  const vacancy = professional(c).vacancies.find(v => v.status === 'open')!;
  const secondClub = c.origin.clubs.find(club => club.id !== actor(c).clubId && club.id !== vacancy.clubId)!;
  c = addCalendarManager(c, { id: 'manager-2', name: 'Outro candidato', clubId: secondClub.id });
  const first = actor(c), second = actor(c, 'manager-2');
  c = applyManager(c, second.managerId, vacancy.id);
  const response = awaitApplication(c, second.managerId, vacancy.id);
  c = response.career;
  assert.equal(managerCareerView(c, second.managerId).offers.length, 1);
  assert.equal(managerCareerView(c, first.managerId).offers.length, 0);
  assert.equal(managerCareerView(c, first.managerId).applications.length, 0);
  const reason = calendarPauseReason(c);
  assert.ok(reason?.type === 'decision');
  assert.equal(reason.managerId, second.managerId);
  assert.equal(reason.decisionKind, 'employment');
  assert.throws(() => respondJobOffer(c, first.managerId, response.offer.id, false));
  assert.throws(() => acknowledgeCalendarEvent(c, first, response.offer.id));
  assert.throws(() => advanceDay(c));
  c = respondJobOffer(c, second.managerId, response.offer.id, false);
  assert.equal(professional(c).offers.find(o => o.id === response.offer.id)!.status, 'rejected');
  assert.equal(c.humanManagers[1].clubId, second.clubId);
  roundtrip(c);
});

test('isolated non-saveable market setup: counter, seller and auction decisions globally pause for their owner', () => {
  let base = initial(521);
  base = addCalendarManager(base, { id: 'manager-2', name: 'Contraparte humana', clubId: base.origin.clubs[1].id });
  const first = actor(base), second = actor(base, 'manager-2');
  const playerId = base.origin.clubs[1].players[3].id;
  // Deliberate direct negotiation-stage setup. The pause/response hook is under
  // test here, not a saveable reconstruction of the earlier negotiation steps.
  const negotiation: Negotiation = {
    id: 'isolated:negotiation', playerId, kind: 'buy', buyerClubId: first.clubId, sellerClubId: second.clubId,
    buyerManagerId: first.managerId, sellerManagerId: second.managerId,
    terms: { fee: 1000, salaryMonthly: 1000, signingBonus: 0, seasons: 1, promisedRole: 'rotation' },
    createdDate: base.currentDate, responseDate: base.currentDate, round: 1,
    stage: 'counter', reason: 'Resposta explícita necessária', improved: false,
  };
  for (const stage of ['counter', 'human_seller', 'auction'] as const) {
    const c = structuredClone(base), expected = stage === 'human_seller' ? second : first;
    c.market!.negotiations.push({ ...structuredClone(negotiation), stage,
      ...(stage === 'auction' ? { auctionCanImprove: true, warningDeadline: addDays(c.currentDate, 1) } : {}),
    });
    const reason = calendarPauseReason(c);
    assert.ok(reason?.type === 'decision');
    assert.equal(reason.decisionKind, 'market');
    assert.equal(reason.managerId, expected.managerId);
    assert.equal(reason.eventId, `negotiation:${negotiation.id}`);
    assert.throws(() => advanceDay(c));
    assert.throws(() => startCalendarMatchday(c));
    assert.throws(() => acknowledgeCalendarEvent(c, expected, reason.eventId!));
    const rejected = respondMarket(c, expected, negotiation.id, 'reject');
    assert.equal(calendarPauseReason(rejected)?.decisionKind, undefined, 'Rejecting explicitly releases active negotiation pause');
    if (stage === 'auction') {
      const improved = structuredClone(c);
      improved.market!.negotiations[0].improved = true;
      assert.equal(calendarPauseReason(improved), null, 'Already improved auction cannot deadlock the clock');
      const expired = structuredClone(c);
      expired.currentDate = addDays(c.currentDate, 1);
      assert.equal(calendarPauseReason(expired), null, 'Expired improvement window cannot deadlock the clock');
    }
  }
});

test('successor hired into the same club cannot see or answer predecessor private negotiations', () => {
  let c = initial(527);
  c = addCalendarManager(c, { id: 'manager-2', name: 'Futuro sucessor', clubId: c.origin.clubs[1].id });
  const first = actor(c), second = actor(c, 'manager-2');
  const playerId = c.origin.clubs[0].players[3].id;
  const salary = c.market!.contracts[playerId].salaryMonthly;
  c = proposeMarket(c, first, playerId, 'renew', {
    fee: 0, salaryMonthly: Math.ceil(salary * 1.1), signingBonus: 0, seasons: 1, promisedRole: 'important',
  });
  const negotiationId = c.market!.negotiations[0].id;
  assert.equal(c.market!.negotiations[0].buyerManagerId, first.managerId);
  assert.equal(marketNegotiations(c, first).length, 1);
  assert.equal(marketNegotiations(c, second).length, 0);
  c = clearResignationNotice(resignManager(c, first.managerId), first.managerId);
  const vacancy = professional(c).vacancies.find(v => v.clubId === first.clubId && v.status === 'open')!;
  c = clearResignationNotice(resignManager(c, second.managerId), second.managerId);
  c = applyManager(c, second.managerId, vacancy.id);
  const response = awaitApplication(c, second.managerId, vacancy.id);
  c = respondJobOffer(response.career, second.managerId, response.offer.id, true);
  c = clearResignationNotice(c, second.managerId);
  const successor = actor(c, second.managerId);
  assert.equal(successor.clubId, first.clubId);
  assert.equal(marketNegotiations(c, successor).length, 0);
  assert.throws(() => respondMarket(c, successor, negotiationId, 'reject'));
  roundtrip(c);
  // Reopen only an isolated clone to prove identity guards, not merely the
  // departure's normal rejection of all pending predecessor proposals.
  const isolated = structuredClone(c);
  isolated.market!.negotiations.find(n => n.id === negotiationId)!.stage = 'counter';
  assert.equal(marketNegotiations(isolated, successor).length, 0);
  assert.throws(() => respondMarket(isolated, successor, negotiationId, 'reject'), /privada/);
  assert.notEqual(calendarPauseReason(isolated)?.decisionKind, 'market');
});

test('all-unemployed time resolves AI matches and season end without phantom human fixture', () => {
  let c = clearDecisions(resignManager(initial(533), 'manager-1'));
  let matches = 0;
  for (let guard = 0; guard < 40; guard++) {
    assert.equal(calendarNextFixture(c), undefined);
    c = advanceUntilNextPause(c);
    const reason = calendarPauseReason(c);
    assert.notEqual(reason?.type, 'matchday');
    if (reason?.type === 'finished') break;
    c = settleDecision(c);
    matches = Object.keys(c.results).length;
  }
  assert.equal(calendarPauseReason(c)?.type, 'finished');
  assert.equal(Object.keys(c.results).length, 1);
  assert.ok(matches <= 1);
  assert.equal(professional(c).totals['manager-1'].matches, 0);
  assert.equal(professional(c).humanCareers['manager-1'].passages[0].totals.matches, 0);
  assert.ok(Object.values(professional(c).totals).some(t => t.matches === 1));
  roundtrip(c);
});

test('isolated non-saveable board setup: recovery cancels ultimatum and only three subsequent own matches dismiss', () => {
  // Direct approval mutation is intentional hook isolation, NOT a valid save or
  // a claim that arbitrary setup states can pass the public replay codec.
  let c = initial(599, 4, ['2027-01-14', '2027-01-21', '2027-01-28']);
  const who = actor(c), other = c.origin.clubs[1].id;
  const board = () => c.living!.clubs[who.clubId].board;
  board().boardApproval = 19;
  evaluateDismissals(c, new Set([who.clubId]));
  assert.equal(professional(c).ultimata[who.clubId].matches, 0);
  evaluateDismissals(c, new Set([other]));
  assert.equal(professional(c).ultimata[who.clubId].matches, 0, 'Another club cannot consume grace');
  board().boardApproval = 20;
  professionalDay(c);
  assert.equal(professional(c).ultimata[who.clubId], undefined);
  board().boardApproval = 0;
  evaluateDismissals(c, new Set([who.clubId]));
  assert.equal(professional(c).ultimata[who.clubId].matches, 0);
  for (let match = 1; match <= 3; match++) {
    c = nextMatch(c);
    board().boardApproval = 0;
    c = play(c);
    if (match < 3) {
      assert.equal(c.humanManagers[0].clubId, who.clubId);
      assert.equal(professional(c).ultimata[who.clubId].matches, match);
    }
  }
  assert.equal(c.humanManagers[0].clubId, null);
  assert.equal(professional(c).humanCareers[who.managerId].passages[0].exitReason, 'dismissed');
  assert.equal(professional(c).totals[who.managerId].matches, 3);
  assert.equal(professional(c).ultimata[who.clubId], undefined);
  assert.equal(professional(c).notices.filter(n => n.kind === 'dismissed' && n.managerId === who.managerId).length, 1);
});

test('career statistics use actual score, player minutes, young minutes and live style intervals once', () => {
  let c = nextMatch(initial(677));
  const who = actor(c), before = structuredClone(c);
  let round: CalendarMatchday = startCalendarMatchday(c);
  for (let minute = 0; minute < 15; minute++) round = { ...stepMinute(round), date: c.currentDate };
  const fixtureId = round.matches[0].fixtureId;
  round = { ...decideRound(round, { ...who, fixtureId, command: { type: 'tactics', tactics: { ...c.managerStates[who.managerId].tactics, style: 'highPress' } } }), date: c.currentDate };
  for (let minute = 15; minute < 30; minute++) round = { ...stepMinute(resumeRound(round)), date: c.currentDate };
  const live = round.matches[0].state;
  const side = live.home.id === who.clubId ? 'home' : 'away';
  const outgoing = Object.values(live[side].players).find(p => p.status === 'playing' && p.player.position !== 'GK')!;
  const incoming = Object.values(live[side].players).find(p => p.status === 'bench' && p.player.position !== 'GK')!;
  round = { ...decideRound(round, { ...who, fixtureId, command: { type: 'substitute', outgoingId: outgoing.player.id, incomingId: incoming.player.id } }), date: c.currentDate };
  const final: CalendarMatchday = { ...finishRound(round), date: c.currentDate }, match = final.matches[0].state, team = match[side];
  c = commitCalendarMatchday(c, final);
  const totals = professional(c).totals[who.managerId], result = c.results[fixtureId];
  assert.equal(totals.matches, 1);
  assert.equal(totals.goalsFor, side === 'home' ? result.homeGoals : result.awayGoals);
  assert.equal(totals.goalsAgainst, side === 'home' ? result.awayGoals : result.homeGoals);
  assert.equal(totals.wins + totals.draws + totals.losses, 1);
  assert.equal(totals.minutes, Object.values(team.players).reduce((sum, p) => sum + p.actions.minutes, 0));
  assert.equal(totals.youngMinutes, Object.values(team.players).filter(p => p.player.age <= 21).reduce((sum, p) => sum + p.actions.minutes, 0));
  assert.equal(totals.styleMinutes.buildUp, 15);
  assert.equal(totals.styleMinutes.highPress, match.endMinute - 15);
  assert.equal(Object.values(totals.styleMinutes).reduce((sum, n) => sum + n!, 0), match.endMinute);
  assert.deepEqual(professional(c).humanCareers[who.managerId].passages[0].totals, totals);
  assert.equal(team.players[outgoing.player.id].actions.minutes, 30);
  assert.ok(team.players[incoming.player.id].actions.minutes > 0);
  assert.throws(() => commitCalendarMatchday(c, final));
  roundtrip(c);
  const isolated = structuredClone(c), snapshot = structuredClone(professional(isolated));
  professionalMatch(isolated, before, final);
  assert.deepEqual(professional(isolated), snapshot, 'Internal reprocessing cannot double-count matches or titles');
  tamper(c, x => professional(x).totals[who.managerId].youngMinutes++);
});

test('public monthly payroll charges each frozen coach contract once and refreshes tenure finances', () => {
  let c = initial(733, 2, ['2027-01-30', '2027-02-02']);
  const who = actor(c), signedSalary = professional(c).profiles[who.managerId].salaryMonthly;
  const passage = professional(c).humanCareers[who.managerId].passages[0];
  assert.equal(passage.cashBaseline, calendarCash(c, who.clubId));
  assert.equal(passage.finances.net, 0, 'Inherited cash is not credited as performance');
  assert.equal(passage.finances.index, 50);
  c = play(nextMatch(c));
  c = clearDecisions(c);
  while (c.currentDate < '2027-02-01') c = advanceDay(clearDecisions(c));
  const entries = c.management.economy.ledger.filter(e => e.id.startsWith('coach-wages:'));
  assert.equal(entries.length, c.origin.clubs.length);
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  const own = entries.find(e => e.clubId === who.clubId)!;
  assert.equal(own.amount, -signedSalary);
  assert.equal(own.date, '2027-01-31');
  assert.equal(own.managerId, who.managerId);
  const current = professional(c).humanCareers[who.managerId].passages[0];
  assert.equal(current.finances.months, 1);
  assert.deepEqual(current.financialMonths, ['2027-01']);
  assert.equal(current.finances.net, c.management.economy.ledger.slice(current.ledgerStartIndex).filter(e => e.clubId === who.clubId).reduce((sum, e) => sum + e.amount, 0));
  const isolated = structuredClone(c);
  isolated.currentDate = '2027-01-31'; // Hook-only duplicate call, not saveable.
  const ledger = structuredClone(isolated.management.economy.ledger);
  professionalPayroll(isolated);
  professionalPayroll(isolated);
  assert.deepEqual(isolated.management.economy.ledger, ledger);
  roundtrip(c);
  tamper(c, x => { x.management.economy.ledger.find(e => e.id === own.id)!.amount--; });
});

test('isolated non-saveable financial setup excludes inherited transactions and recurring windfalls', () => {
  const c = initial(811), who = actor(c), p = professional(c).humanCareers[who.managerId].passages[0];
  // Synthetic ledger injection isolates classifications; it is deliberately not
  // offered to the save codec as a replayable career.
  p.inheritedContractIds.push('inherited:deal');
  calendarEntry(c, { id: 'isolated:inherited', clubId: who.clubId, type: 'transfer', amount: 9000000, contractId: 'inherited:deal' });
  calendarEntry(c, { id: 'isolated:auto', clubId: who.clubId, type: 'commercial', amount: 7000000 });
  financialRefresh(c);
  assert.equal(p.finances.net, 16000000);
  assert.equal(p.finances.inheritedDeals, 9000000);
  assert.equal(p.finances.automaticIncome, 7000000);
  assert.equal(p.finances.index, 50);
  const before = structuredClone(p);
  financialRefresh(c);
  assert.deepEqual(p, before);
});

test('season transition ages existing coaches once and titles remain unique through replay', () => {
  let c = initial(877);
  c = addCalendarManager(c, { id: 'manager-2', name: 'Segundo treinador', clubId: c.origin.clubs[1].id });
  c = play(nextMatch(c));
  assert.equal(calendarPauseReason(c)?.type, 'finished');
  const champion = c.competitionStates[0].championId!;
  const winner = c.humanManagers.find(m => m.clubId === champion)!.id;
  assert.equal(professional(c).humanCareers[winner].titles.length, 1);
  assert.equal(Object.values(professional(c).humanCareers).reduce((sum, r) => sum + r.titles.length, 0), 1);
  const title = structuredClone(professional(c).humanCareers[winner].titles[0]);
  const ages = Object.fromEntries(Object.entries(professional(c).profiles).map(([id, p]) => [id, p.age]));
  roundtrip(c);
  c = advanceToNextSeason(clearDecisions(c));
  for (const [id, age] of Object.entries(ages)) assert.equal(professional(c).profiles[id].age, age + 1);
  assert.deepEqual(professional(c).humanCareers[winner].titles, [title]);
  assert.equal(professional(c).lastSeasonYear, 2028);
  const isolated = structuredClone(c), snapshot = structuredClone(professional(c));
  professionalSeason(isolated);
  professionalSeason(isolated);
  assert.deepEqual(professional(isolated), snapshot);
  roundtrip(c);
  tamper(c, x => professional(x).profiles[winner].age++);
  tamper(c, x => professional(x).humanCareers[winner].titles.push(title));
});

test('unmarked, living and market v4 saves never silently acquire professional rules or grid commands', () => {
  for (const rules of [undefined, 'living-club-1', 'market-contracts-1'] as const) {
    const data = dataset();
    let c = createCalendarCareer(data, data.clubs[0].id, 919, 'Compatibilidade', {}, rules);
    assert.equal(c.professional, undefined);
    assert.equal(c.origin.rulesVersion, rules);
    assert.equal(c.managerStates['manager-1'].tactics.gridFormation, undefined);
    assert.throws(() => setCalendarTactics(c, actor(c), { ...DEFAULT_TACTICS, gridFormation: '4-4-2' }));
    assert.throws(() => setCalendarTactics(c, actor(c), { ...DEFAULT_TACTICS, anchors: formationAnchors('4-4-2') }));
    c = advanceUntilNextPause(c);
    const round = startCalendarMatchday(c), fixtureId = round.matches[0].fixtureId;
    assert.equal(round.matches[0].state.tacticalRules, undefined);
    assert.throws(() => decideRound(round, { ...actor(c), fixtureId, command: { type: 'tactics', tactics: DEFAULT_TACTICS, moveSlot: { slot: 1, anchorId: 'wb-l' } } }));
    assert.throws(() => decideRound(round, { ...actor(c), fixtureId, command: { type: 'tactics', tactics: { ...DEFAULT_TACTICS, gridFormation: '4-4-2' } } }));
    assert.throws(() => startDetailedMatch(data.clubs[0], data.clubs[1], { seed: 1, simulationModel: 'attributes-1', homeTactics: { ...DEFAULT_TACTICS, gridFormation: '4-4-2' } }));
    c = commitCalendarMatchday(c, { ...finishRound(round), date: c.currentDate });
    assert.equal(c.professional, undefined);
    assert.equal(c.management.economy.ledger.some(e => e.id.startsWith('coach-wages:')), false);
    roundtrip(c);
  }
  const marked = initial(919);
  tamper(marked, x => { delete x.origin.rulesVersion; });
  tamper(marked, x => { delete x.professional; });
});
