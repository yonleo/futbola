import assert from 'node:assert/strict';
import test from 'node:test';
import type { Club, Competition, ModernDataset, Position } from '../src/domain/types';
import type { CalendarCareer, CalendarMatchday, CalendarOptions } from '../src/domain/calendarTypes';
import type { CalendarFixture } from '../src/domain/competitionTypes';
import type { DetailedResult, DetailedStats } from '../src/domain/detailedTypes';
import {
  acknowledgeCalendarEvent, acknowledgeCalendarMedicalPause, advanceDay, calendarCurrentClubs,
  calendarPauseReason, commitCalendarMatchday, createCalendarCareer, finishCalendarMatchday,
  medicallyAvailable, postponeUnavailableInternationalFixtures, startCalendarMatchday,
} from '../src/domain/calendar';
import { buildCompetitionPlan, buildContinentalCompetitions } from '../src/domain/competitions';
import { decodeCalendarSave, encodeCalendarSave } from '../src/domain/calendarSave';
import { onInternationalDuty, nationalTeamClubs } from '../src/domain/nationalTeams';
import { advanceToNextSeason } from '../src/domain/seasonTransition';
import { acknowledgeProfessional, respondJobOffer } from '../src/domain/managerCareer';
import { respondMarket } from '../src/domain/negotiation';
import { isInternationalWindow } from '../src/domain/dates';
import { STAFF_ROLES, staffFor } from '../src/domain/staff';

// Self-contained synthetic source. No generated packages, personal saves or legacy files.
function world(count = 4, country = 'BRA'): ModernDataset {
  const namespace = 'continental-test';
  const clubs: Club[] = Array.from({ length: count }, (_, n) => {
    const id = `${namespace}:club-${String(n).padStart(3, '0')}`;
    return {
      id, name: `Clube sintético ${n}`, country, state: '', sourceLevel: 10,
      reputation: 5, stadium: `Campo ${n}`, capacity: 10000,
      players: Array.from({ length: 18 }, (_, p) => ({
        id: `${id}:player-${p}`, clubId: id, name: `Atleta ${n}-${p}`,
        position: (p < 2 ? 'GK' : p < 6 ? 'CB' : p < 8 ? 'FB' : p < 13 ? 'MF' : 'FW') as Position,
        side: 'B' as const, age: 24, country, potential: 6, sourceStarter: p !== 1 && p < 12,
        traits: [], overall: 60, attributes: { passing: 60, finishing: 60, defending: 60, goalkeeping: 60, stamina: 60 },
      })),
    };
  });
  // More than 64 clubs is only used for pure qualification/planning, never a giant real season.
  const groups = count > 64 ? [clubs.slice(0, 36), clubs.slice(36)] : [clubs];
  const competitions: Competition[] = groups.map((group, n) => ({
    id: `${namespace}:league-${n}`, name: `Liga sintética ${n}`, season: 2027, tier: 1,
    country, selection: 'Fixture sintética, não composição oficial', format: 'league', scope: 'club',
    clubIds: group.map(c => c.id), doubleRound: false, promotionSlots: 0, relegationSlots: 0,
  }));
  return { schemaVersion: 2, namespace, clubs, competitions,
    source: { name: 'Fonte sintética internacional', version: '1', importedAt: '2026-12-18T00:00:00.000Z',
      selectedClubCount: count, selectedPlayerCount: count * 18 } };
}
function globalCareer(data = world(), options: CalendarOptions = {}, seed = 41): CalendarCareer {
  return createCalendarCareer(data, data.clubs[0].id, seed, 'Treinador sintético', options, 'global-competitions-1');
}
function actor(c: CalendarCareer) {
  const manager = c.humanManagers[0]; assert.ok(manager.clubId);
  return { managerId: manager.id, clubId: manager.clubId };
}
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
  throw new Error('Unbounded synthetic private decisions');
}
function finish(round: CalendarMatchday): CalendarMatchday {
  for (let guard = 0; guard < 40; guard++) {
    round = finishCalendarMatchday(round);
    if (round.status === 'finished') return round;
    assert.ok(round.medicalPause); round = acknowledgeCalendarMedicalPause(round);
  }
  throw new Error('Unbounded medical pauses');
}
function roundtrip(c: CalendarCareer) {
  assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)), c);
}
function tamper(c: CalendarCareer, change: (bad: CalendarCareer) => void) {
  const bad = structuredClone(c); change(bad);
  assert.throws(() => decodeCalendarSave(JSON.stringify(bad)));
}
function generated(data: ModernDataset, year = 2027) {
  return buildContinentalCompetitions(data.competitions, data.clubs, year, 41);
}
function emptyStats(): DetailedStats {
  return { possession: 50, possessionUnits: 0, shots: 0, onTarget: 0, offTarget: 0, bigChances: 0,
    xg: 0, corners: 0, fouls: 0, yellowCards: 0, redCards: 0, saves: 0,
    passesAttempted: 0, passesCompleted: 0, passAccuracy: 0 };
}
// Deliberately isolated ranking input: valid score contracts, not claimed replayable career results.
function rankingScore(homeGoals: number, awayGoals: number): DetailedResult {
  return { homeGoals, awayGoals, homeStats: emptyStats(), awayStats: emptyStats(), events: [],
    seed: 1, momentumByMinute: [], ratings: {}, mvp: null };
}

test('global constructor is seeded, inclusive and keeps generated competitions separate from immutable source', () => {
  const data = world(8), original = structuredClone(data), c = globalCareer(data);
  assert.deepEqual(globalCareer(data), c);
  assert.deepEqual(data, original);
  assert.equal(c.origin.rulesVersion, 'global-competitions-1');
  assert.equal(c.global?.model, 'global-competitions-1');
  assert.equal(c.international?.model, 'global-competitions-1');
  assert.ok(c.living && c.market && c.professional && c.staff && c.medical);
  assert.deepEqual(c.origin.competitions, original.competitions);
  assert.ok(c.global!.competitions.length);
  assert.ok(c.global!.competitions.every(comp => comp.generated));
  assert.ok(c.fixtures.some(f => c.global!.competitions.some(comp => comp.id === f.competitionId)));
  assert.equal(Object.keys(c.medical!.players).length, 8 * 18);
  for (const club of calendarCurrentClubs(c)) for (const role of STAFF_ROLES) assert.equal(staffFor(c, club.id, role)?.clubId, club.id);
  roundtrip(c);
  tamper(c, bad => { bad.global!.competitions[0].clubIds.reverse(); });
  tamper(c, bad => { bad.global!.competitions[0].name += ' adulterada'; });
  tamper(c, bad => { bad.fixtures[0].date = '2027-12-30'; });
  const grouped = c.competitionStates.find(state => state.groups?.length);
  assert.ok(grouped, 'Small loaded world must use its adapted real groups');
  tamper(c, bad => { bad.competitionStates.find(s => s.competitionId === grouped.competitionId)!.groups![0].clubIds.reverse(); });
});

test('real continental group match records performance without granting domestic league quorum and replays', () => {
  const data = world(4);
  data.competitions[0].schedule = { startDate: '2027-07-01', intervalDays: 7 };
  let c = globalCareer(data, { seasonStartDate: '2027-02-01' });
  const first = c.fixtures[0];
  assert.ok(c.global!.competitions.some(comp => comp.id === first.competitionId));
  assert.equal(first.stage.startsWith('group'), true);
  while (c.currentDate < first.date) c = advanceDay(clearDecisions(c));
  c = commitCalendarMatchday(clearDecisions(c), finish(startCalendarMatchday(clearDecisions(c))));
  assert.ok(Object.keys(c.results).length > 0);
  const rows = Object.values(c.living!.performances);
  assert.ok(rows.some(row => row.appearances > 0));
  for (const row of rows) {
    assert.equal(row.leagueAppearances, 0, 'Continental groups are not the domestic league');
    assert.equal(row.leagueMatches, 0, 'Continental matches cannot inflate the domestic quorum denominator');
  }
  roundtrip(c);
});

test('UEFA primary 36 and adapted secondary are disjoint; pots and eight distinct opponents are deterministic', () => {
  const data = world(72, 'ENG'), original = structuredClone(data), comps = generated(data);
  const primary = comps.find(comp => comp.region === 'UEFA' && comp.continental === 'primary')!;
  const secondary = comps.find(comp => comp.region === 'UEFA' && comp.continental === 'secondary')!;
  assert.ok(primary && secondary);
  assert.equal(primary.format, 'league-phase-knockout');
  assert.equal(primary.clubIds.length, 36);
  assert.equal(secondary.clubIds.length, 32);
  assert.equal(secondary.format, 'group-knockout');
  assert.equal(new Set([...primary.clubIds, ...secondary.clubIds]).size, 68);
  assert.deepEqual(generated(data), comps); assert.deepEqual(data, original);
  // Plan only: no 36-club real match simulation or entire huge season.
  const plan = buildCompetitionPlan([primary, secondary], 2027, '2027-01-01', '2027-12-31', 41, { global: true });
  assert.deepEqual(buildCompetitionPlan([primary, secondary], 2027, '2027-01-01', '2027-12-31', 41, { global: true }), plan);
  const pots = plan.states[primary.id].leaguePhase!.pots;
  assert.deepEqual(pots.map(pot => pot.length), [9, 9, 9, 9]);
  assert.equal(new Set(pots.flat()).size, 36);
  assert.ok(plan.fixtures.every(f => !isInternationalWindow(f.date)));
  for (const id of primary.clubIds) {
    const own = plan.fixtures.filter(f => f.competitionId === primary.id && [f.homeId, f.awayId].includes(id));
    assert.equal(own.length, 8);
    assert.equal(new Set(own.map(f => f.homeId === id ? f.awayId : f.homeId)).size, 8);
    assert.equal(own.filter(f => f.homeId === id).length, 4);
  }
});

test('loaded UEFA subset uses sixteen-team fallback, omits insufficient regions and never fabricates clubs', () => {
  const sixteen = world(16, 'ENG'), comps = generated(sixteen);
  const primary = comps.find(comp => comp.continental === 'primary')!;
  assert.equal(primary.format, 'group-knockout'); assert.equal(primary.clubIds.length, 16);
  assert.equal(comps.filter(comp => comp.continental === 'secondary').length, 0);
  const available = new Set(sixteen.clubs.map(club => club.id));
  assert.ok(comps.every(comp => comp.clubIds.every(id => available.has(id))));
  assert.deepEqual(generated(world(3, 'ENG')).filter(comp => comp.region === 'UEFA'), []);
});

test('season-two pure qualification uses prior league and cup/continental winners with deduplicated intercontinental entrants', () => {
  const data = world(72, 'ENG');
  // Isolated ranking fixture, deliberately NOT a saveable or fully simulated prior career.
  const league = data.competitions[1], winner = data.clubs[71].id;
  const domesticCup: Competition = { ...league, id: 'continental-test:domestic-cup', format: 'cup',
    clubIds: league.clubIds, cup: { legs: 1 }, doubleRound: false };
  const oldPrimary: Competition = { ...domesticCup, id: 'global:old-primary', generated: 'continental-1',
    continental: 'primary', region: 'UEFA' };
  const oldSecondary: Competition = { ...oldPrimary, id: 'global:old-secondary', continental: 'secondary' };
  const fixtures: CalendarFixture[] = [{ id: 'ranking-only', competitionId: league.id, date: '2027-01-01',
    round: 1, stage: 'league', homeId: winner, awayId: data.clubs[36].id }];
  const previous = { competitions: [...data.competitions, domesticCup, oldPrimary, oldSecondary], fixtures,
    results: { 'ranking-only': rankingScore(9, 0) },
    champions: { [domesticCup.id]: data.clubs[70].id, [oldPrimary.id]: data.clubs[69].id, [oldSecondary.id]: data.clubs[69].id } };
  const comps = buildContinentalCompetitions(data.competitions, data.clubs, 2028, 41, previous);
  const primary = comps.find(comp => comp.region === 'UEFA' && comp.continental === 'primary')!;
  assert.ok(primary.clubIds.includes(winner), 'Previous league campaign must override source-only ranking');
  assert.ok(primary.clubIds.includes(data.clubs[70].id), 'Domestic cup champion must earn its prior-season place');
  assert.ok(primary.clubIds.includes(data.clubs[69].id), 'Previous continental champion must retain its earned place');
  for (const comp of comps) assert.equal(new Set(comp.clubIds).size, comp.clubIds.length);
  for (const comp of comps.filter(comp => comp.generated === 'intercontinental-1')) {
    assert.equal(comp.clubIds.filter(id => id === data.clubs[69].id).length, 1, 'Same club holding two titles enters once');
  }
});

function nationalWorld(): ModernDataset {
  const data = world(8);
  const countries = ['BRA', 'ARG', 'URU', 'CHI'];
  for (const [n, club] of data.clubs.entries()) for (const player of club.players) player.country = countries[Math.floor(n / 2)];
  data.competitions[0].schedule = { startDate: '2027-04-03', intervalDays: 7 };
  return data;
}
function beforeNationalMatch() {
  const data = nationalWorld();
  return globalCareer(data, { seasonStartDate: '2027-03-19' });
}

test('public daily reducers create actual-player callups, simulate national matches and replay energy/medical/stat ledgers exactly', () => {
  let c = beforeNationalMatch(); const source = structuredClone(c.origin), original = structuredClone(c);
  assert.equal(c.international!.teams.length, 4);
  assert.equal(Object.keys(c.international!.results).length, 0);
  c = advanceDay(clearDecisions(c));
  assert.equal(c.currentDate, '2027-03-20');
  const calls = c.international!.callUps;
  assert.equal(calls.length, 4);
  const active = new Map(calendarCurrentClubs(c).flatMap(club => club.players).map(p => [p.id, p]));
  for (const call of calls) {
    assert.ok(call.playerIds.length >= 18);
    assert.equal(new Set(call.playerIds).size, call.playerIds.length);
    assert.ok(call.playerIds.every(id => active.has(id) && onInternationalDuty(c, id)));
    assert.ok(call.playerIds.filter(id => active.get(id)!.position === 'GK').length >= 2);
    assert.ok(call.playerIds.every(id => !medicallyAvailable(c, id, active.get(id)!.clubId)));
  }
  roundtrip(c);
  const before = structuredClone(c.players), owners = Object.fromEntries([...active].map(([id, p]) => [id, p.clubId]));
  c = advanceDay(clearDecisions(c));
  assert.equal(c.currentDate, '2027-03-21');
  assert.equal(Object.keys(c.international!.results).length, 2);
  assert.equal(Object.keys(c.results).length, 0, 'National results must not masquerade as club fixtures');
  const appearances = Object.entries(c.international!.stats);
  assert.ok(appearances.length >= 44);
  assert.ok(appearances.some(([id]) => c.players[id].energy < before[id].energy), 'Actual matches consume the same persistent energy');
  for (const [id, stats] of appearances) {
    assert.ok(stats.minutes > 0);
    assert.equal(c.medical!.players[id].lastMatchDate, c.currentDate);
    assert.equal(c.players[id].goals, before[id].goals);
    assert.equal(c.players[id].assists, before[id].assists);
    assert.equal(c.players[id].yellowCards, before[id].yellowCards);
    assert.equal(c.players[id].redCards, before[id].redCards);
    assert.ok(c.living!.performances[id].internationalAppearances! >= 1);
    assert.equal(c.living!.performances[id].leagueAppearances, 0, 'National games do not satisfy domestic league award quorum');
    assert.equal(c.living!.performances[id].leagueMatches, 0);
  }
  for (const projected of nationalTeamClubs(c)) for (const p of projected.players) assert.equal(p.clubId, owners[p.id]);
  assert.deepEqual(c.origin, source); assert.deepEqual(beforeNationalMatch(), original);
  roundtrip(c);
  tamper(c, bad => { bad.international!.callUps[0].playerIds.pop(); });
  tamper(c, bad => { bad.international!.stats[appearances[0][0]].minutes++; });
  tamper(c, bad => { bad.international!.results[Object.keys(bad.international!.results)[0]].homeGoals++; });
  tamper(c, bad => { bad.international!.processedDates.pop(); });
  tamper(c, bad => { bad.players[appearances[0][0]].energy--; });
});

test('isolated club-consumer projection excludes called players and postpones only genuine international roster shortages', () => {
  // Intentionally injected current-date/callup fixture. This is a rare helper test, NOT a codec replay fixture.
  const c = globalCareer(world(2)), club = calendarCurrentClubs(c)[0], called = club.players[2];
  c.currentDate = '2027-03-20';
  c.fixtures = [{ ...c.fixtures[0], date: c.currentDate }];
  c.international!.callUps = [{ teamId: 'nt:BRA', from: '2027-03-20', until: '2027-03-31', playerIds: [called.id] }];
  const session = startCalendarMatchday(c);
  assert.ok(session.matches.every(m => !m.state.home.players[called.id] && !m.state.away.players[called.id]));
  postponeUnavailableInternationalFixtures(c);
  assert.equal(c.global!.postponements.length, 0, 'One missing player with a viable roster does not postpone');
  c.international!.callUps[0].playerIds = club.players.map(p => p.id);
  const beforeResults = structuredClone(c.results);
  postponeUnavailableInternationalFixtures(c);
  assert.equal(c.global!.postponements.length, 1);
  const notice = c.global!.postponements[0];
  assert.equal(notice.from, '2027-03-20'); assert.ok(notice.to > '2027-03-31');
  assert.equal(c.fixtures[0].date, notice.to);
  assert.deepEqual(c.results, beforeResults);
  assert.match(notice.reason, /seleção/);
  assert.equal(calendarPauseReason(c)?.eventId, notice.id);
  postponeUnavailableInternationalFixtures(c);
  assert.equal(c.global!.postponements.length, 1);
});

test('public compact global season transition rebuilds current year without migrating origin or losing club systems', () => {
  const data = world(2);
  data.competitions[0].schedule = { dates: ['2027-01-02'] };
  let c = globalCareer(data, { seasonStartDate: '2027-01-01', seasonEndDate: '2027-01-05', preseasonEndDate: '2027-01-01' });
  const origin = structuredClone(c.origin);
  c = advanceDay(clearDecisions(c));
  c = clearDecisions(c);
  c = commitCalendarMatchday(c, finish(startCalendarMatchday(c)));
  assert.equal(calendarPauseReason(clearDecisions(c))?.type, 'finished');
  c = advanceToNextSeason(clearDecisions(c));
  assert.equal(c.seasonYear, 2028);
  assert.equal(c.international!.year, 2028);
  assert.deepEqual(c.international!.results, {});
  assert.deepEqual(c.international!.callUps, []);
  assert.equal(c.international!.history.at(-1)!.year, 2027);
  assert.ok(c.living && c.market && c.professional && c.staff && c.medical && c.global);
  assert.deepEqual(c.origin, origin);
  roundtrip(c);
  tamper(c, bad => { bad.international!.year--; });
});

test('old v4 rule marks keep their exact systems and never receive global or national state during replay', () => {
  const data = world(2);
  data.competitions[0].schedule = { dates: ['2027-01-03'] };
  for (const mark of [undefined, 'living-club-1', 'market-contracts-1', 'manager-career-1', 'staff-injuries-1'] as const) {
    const original = createCalendarCareer(data, data.clubs[0].id, 41, 'Sintético', {}, mark);
    assert.equal(original.global, undefined); assert.equal(original.international, undefined);
    const c = advanceDay(clearDecisions(original));
    assert.equal(c.global, undefined); assert.equal(c.international, undefined);
    assert.equal(c.origin.rulesVersion, mark);
    assert.equal(Boolean(c.living), Boolean(original.living));
    assert.equal(Boolean(c.market), Boolean(original.market));
    assert.equal(Boolean(c.professional), Boolean(original.professional));
    assert.equal(Boolean(c.staff), Boolean(original.staff));
    assert.equal(Boolean(c.medical), Boolean(original.medical));
    roundtrip(c);
    assert.equal(original.currentDate, '2027-01-01');
  }
});
