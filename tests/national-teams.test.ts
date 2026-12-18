import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalendarCareer } from '../src/domain/calendar';
import type { CalendarCareer } from '../src/domain/calendarTypes';
import type { ModernDataset } from '../src/domain/types';
import { attributeClub, flatAttributes } from '../scripts/experiment-attributes';
import { advanceNationalTeams, initializeNationalTeams, internationalStarCompetitions, nationalTeamClubs, onInternationalDuty, resetNationalTeamsSeason } from '../src/domain/nationalTeams';
import { addDays } from '../src/domain/dates';
import { applyInjury } from '../src/domain/injuries';

// Synthetic legitimate input: nationality/positions configured before creation.
function dataset(countries = ['BRA', 'ARG'], year = 2027, count = 26): ModernDataset {
  const clubs = countries.map((country, i) => {
    const club = attributeClub(`national-test:club-${i}`); club.country = country;
    club.reputation = 5; // Source scale is 0..10; living-club projects it to 0..100.
    while (club.players.length < count) {
      const p = structuredClone(club.players[club.players.length % 22]);
      p.id = `${club.id}-${club.players.length}`; club.players.push(p);
    }
    club.players = club.players.slice(0, count).map((p, index) => ({ ...p, country,
      position: index < (count >= 26 ? 3 : 2) ? 'GK' as const : index < 8 ? 'CB' as const : index < 12 ? 'FB' as const : index < 19 ? 'MF' as const : 'FW' as const }));
    return club;
  });
  return { schemaVersion: 2, namespace: 'national-test',
    source: { name: 'Synthetic national team fixture', version: '1', importedAt: '2026-12-18T00:00:00.000Z', selectedClubCount: clubs.length, selectedPlayerCount: clubs.length * count }, clubs,
    competitions: [{ id: 'national-test:league', name: 'Synthetic league', season: year, selection: 'Synthetic', tier: 1,
      promotionSlots: 0, relegationSlots: 0, doubleRound: false, format: 'league', scope: 'club', clubIds: clubs.map(club => club.id), schedule: { startDate: `${year}-01-03`, intervalDays: 7 } }] };
}
function career(countries?: string[], year = 2027, count = 26, seed = 41): CalendarCareer {
  const d = dataset(countries, year, count);
  return createCalendarCareer(d, d.clubs[0].id, seed, 'Synthetic manager', { seasonYear: year }, 'global-competitions-1');
}
// Unit helper moves only isolated NT clock; integration owns public reducer/replay.
function tick(c: CalendarCareer, from: string, until: string): void {
  for (let date = from; date <= until; date = addDays(date, 1)) { c.currentDate = date; advanceNationalTeams(c); }
}

test('national teams: old unmarked careers are strict no-ops', () => {
  const d = dataset(), c = createCalendarCareer(d, d.clubs[0].id, 1), before = JSON.stringify(c);
  initializeNationalTeams(c); advanceNationalTeams(c); resetNationalTeamsSeason(c);
  assert.equal(JSON.stringify(c), before); assert.equal(onInternationalDuty(c, d.clubs[0].players[0].id), false);
  assert.deepEqual(nationalTeamClubs(c), []); assert.deepEqual(internationalStarCompetitions(c), []);
});

test('national teams: real active nationality/region, viable rosters and exact duty interval', () => {
  const c = career(['BRA', 'ARG', 'URU', 'XXX']);
  assert.deepEqual(c.international!.teams.map(t => t.country), ['ARG', 'BRA', 'URU']);
  assert(c.international!.teams.every(t => t.region === 'CONMEBOL'));
  const before = JSON.stringify(c.origin); tick(c, '2027-03-20', '2027-03-20'); assert.equal(c.international!.callUps.length, 3);
  for (const call of c.international!.callUps) {
    assert.equal(call.playerIds.length, 26);
    const club = nationalTeamClubs(c).find(team => team.id === call.teamId)!; assert.equal(club.players.filter(p => p.position === 'GK').length, 3);
    for (const id of call.playerIds) {
      assert(c.players[id]); assert(onInternationalDuty(c, id)); assert(!onInternationalDuty(c, id, '2027-03-19')); assert(!onInternationalDuty(c, id, '2027-04-01'));
    }
    assert(club.players.every(p => p.clubId !== call.teamId));
  }
  assert.equal(JSON.stringify(c.origin), before);
});

test('national teams: fewer18 or fewer2 keepers never gains fabricated players', () => {
  const d = dataset(['BRA', 'ARG', 'URU'], 2027, 18);
  d.clubs[1].players.pop(); d.clubs[2].players[1].position = 'MF'; d.source.selectedPlayerCount = d.clubs.reduce((sum, club) => sum + club.players.length, 0);
  const c = createCalendarCareer(d, d.clubs[0].id, 1, 'Synthetic', {}, 'global-competitions-1');
  assert.deepEqual(c.international!.teams.map(t => t.country), ['BRA']); assert.equal(c.international!.fixtures.length, 0);
});

test('national teams: current ability ranks callups, out excluded and doubtful unnecessary excluded', () => {
  const d = dataset(['BRA', 'ARG'], 2027, 30); d.clubs[0].players[29].individualAttributes = flatAttributes(95);
  const c = createCalendarCareer(d, d.clubs[0].id, 22, 'Synthetic', {}, 'global-competitions-1');
  const pool = d.clubs[0].players, out = pool[3].id, doubtful = pool[4].id;
  c.medical!.players[out] = applyInjury({ history: [] }, { id: 'unit-out', playerId: out, clubId: d.clubs[0].id, occurredDate: '2027-03-19', returnDate: '2027-04-20', transitionDays: 3, severity: 'moderate', cause: 'training', recurrence: false });
  c.medical!.players[doubtful] = applyInjury({ history: [] }, { id: 'unit-doubtful', playerId: doubtful, clubId: d.clubs[0].id, occurredDate: '2027-03-18', returnDate: '2027-03-22', transitionDays: 3, severity: 'minor', cause: 'training', recurrence: false });
  tick(c, '2027-03-20', '2027-03-20'); const call = c.international!.callUps.find(call => call.teamId === 'nt:BRA')!;
  assert(call.playerIds.includes(pool[29].id)); assert(!call.playerIds.includes(out)); assert(!call.playerIds.includes(doubtful)); assert.equal(call.playerIds.length, 26);
});

test('national teams: attributes AI deterministic, shared energy/actions, club authority and counters untouched', () => {
  const c = career(), twin = structuredClone(c), original = structuredClone(c.players), origin = JSON.stringify(c.origin), managers = JSON.stringify(c.managerStates);
  tick(c, '2027-03-20', '2027-03-22'); tick(twin, '2027-03-20', '2027-03-22'); assert.deepEqual(c, twin);
  assert.equal(Object.keys(c.international!.results).length, 1); const result = Object.values(c.international!.results)[0];
  assert.equal(result.simulationModel, 'attributes-1'); assert(result.events.length > 0); assert(Object.keys(result.ratings).length >= 22);
  const stats = Object.entries(c.international!.stats); assert(stats.length >= 22); assert(stats.some(([id]) => c.players[id].energy < original[id].energy));
  assert.equal(stats.reduce((sum, [, row]) => sum + row.goals, 0), result.homeGoals + result.awayGoals);
  for (const [id, row] of stats) {
    assert(row.minutes > 0); assert.equal(c.players[id].goals, original[id].goals); assert.equal(c.players[id].yellowCards, original[id].yellowCards);
    assert.equal(c.medical!.players[id].lastMatchDate, '2027-03-22'); const annual = c.living!.performances[id];
    assert.equal(annual.internationalAppearances, 1); assert(!annual.clubId.startsWith('nt:')); assert.equal(annual.leagueAppearances, 0); assert.equal(annual.leagueMatches, 0);
  }
  assert.equal(JSON.stringify(c.origin), origin); assert.equal(JSON.stringify(c.managerStates), managers); assert.equal(Object.keys(c.results).length, 0);
  const once = JSON.stringify(c); advanceNationalTeams(c); assert.equal(JSON.stringify(c), once);
});

test('national teams: genuine seeded injuries persist real club ID shared history without quotas', () => {
  let found = false;
  for (let seed = 1; seed <= 12 && !found; seed++) {
    const c = career(undefined, 2027, 26, seed); tick(c, '2027-03-20', '2027-03-27');
    for (const [id, r] of Object.entries(c.medical!.players)) for (const injury of r.history) {
      found = true; assert.equal(injury.playerId, id); assert(!injury.clubId.startsWith('nt:')); assert(injury.occurredDate >= '2027-03-22'); assert(injury.returnDate > injury.occurredDate);
      assert(Object.values(c.international!.results).some(result => result.events.some(event => event.injury?.id === injury.id)));
    }
  }
  assert(found, 'At least one real contact/effort event across these legitimate independent games');
});

test('national teams: qualifiers then adapted World groups/knockout finish, all5 windows and compact next year', () => {
  const c = career(['BRA', 'ARG', 'URU', 'CHI'], 2030); tick(c, '2030-03-20', '2030-03-31'); assert(c.international!.competitions.some(comp => comp.id.includes(':qualifier:')));
  tick(c, '2030-06-01', '2030-06-15'); const world = c.international!.competitions.find(comp => comp.id.endsWith(':world'))!; assert(world);
  const state = c.international!.states.find(state => state.competitionId === world.id)!; assert.equal(state.completed, true); assert(state.championId);
  assert.equal(c.international!.fixtures.filter(f => f.competitionId === world.id).length, 7); assert(internationalStarCompetitions(c).some(comp => comp.reach === 'world'));
  for (const [from, until] of [['09-01', '09-14'], ['10-01', '10-14'], ['11-08', '11-21']]) tick(c, `2030-${from}`, `2030-${until}`);
  assert(c.international!.states.every(state => state.completed)); assert.equal(new Set(c.international!.callUps.map(call => call.from.slice(5, 7))).size, 5);
  const matches = Object.keys(c.international!.results).length;
  // Labelled unit reset; public season reducer/replay checked by integration owner.
  c.seasonYear = 2031; c.currentDate = '2031-01-01'; c.seasonStartDate = '2031-01-01'; c.seasonEndDate = '2031-12-31'; resetNationalTeamsSeason(c);
  assert.equal(c.international!.year, 2031); assert.equal(c.international!.history[0].matches, matches);
  assert(c.international!.history[0].champions.some(champion => champion.competitionId === world.id)); assert.deepEqual(c.international!.results, {}); assert.deepEqual(c.international!.stats, {});
  assert(!JSON.stringify(c.international!.history).includes('momentumByMinute'));
});

test('national teams: fewer4 viable nations only real friendlies, upperyear3000 civil and bounded', () => {
  const c = career(['BRA', 'ARG'], 3000); tick(c, '3000-06-01', '3000-06-15'); assert(!c.international!.competitions.some(comp => comp.format === 'group-knockout'));
  assert.equal(Object.keys(c.international!.results).length, 2); assert(c.international!.fixtures.every(f => f.date.startsWith('3000-')));
});
