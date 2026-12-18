import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCalendarCareer, calendarCurrentClubs, calendarCompetitions, calendarPauseReason, advanceUntilNextPause, startCalendarMatchday, commitCalendarMatchday, acknowledgeCalendarEvent } from '../src/domain/calendar';
import { advanceToNextSeason, pendingYouthIntake, promoteYouthPlayer, releaseYouthPlayer, retirementProbability, seasonHistory, shiftSeasonDate } from '../src/domain/seasonTransition';
import { encodeCalendarSave, decodeCalendarSave } from '../src/domain/calendarSave';
import { finishRound } from '../src/domain/roundSimulator';
import { ATTRIBUTE_NAMES } from '../src/domain/attributes';
import { calendarCash } from '../src/domain/calendarEconomy';
import type { Dataset, Competition } from '../src/domain/types';
import type { CalendarCareer } from '../src/domain/calendarTypes';
const original: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
function fixture(count = 6): Dataset {
  const clubs = structuredClone(original.clubs.slice(0, count)).map((club, n) => {
    const keepers = club.players.filter(p => p.position === 'GK').slice(0, 2);
    const field = club.players.filter(p => p.position !== 'GK').slice(0, 14);
    return { ...club, players: [...keepers, ...field].map((p, index) => ({ ...p, age: index === 0 ? 45 : index === 2 ? 43 : 20 + n })) };
  });
  const league = (id: string, ids: string[], tier: number): Competition => ({ id, name: id, season: 2027, selection: 'test', doubleRound: false, tier, promotionSlots: tier === 2 ? 1 : 0, relegationSlots: tier === 1 && count === 6 ? 1 : 0, clubIds: ids, format: 'league' });
  const competitions: Competition[] = count === 6 ? [league('test:upper', clubs.slice(0, 3).map(c => c.id), 1), league('test:lower', clubs.slice(3).map(c => c.id), 2), { ...league('test:cup', clubs.map(c => c.id), 1), format: 'cup', promotionSlots: 0, relegationSlots: 0, cup: { legs: 1, titlePrize: 123000, advancePrize: 10000 } }] : [league('test:only', clubs.map(c => c.id), 1)];
  return { ...structuredClone(original), clubs, competitions };
}
function complete(c: CalendarCareer): CalendarCareer {
  let iterations = 0;
  while (calendarPauseReason(c)?.type !== 'finished') {
    assert.ok(++iterations < 100);
    c = advanceUntilNextPause(c);
    const reason = calendarPauseReason(c);
    if (reason?.type === 'decision') {
      const manager = c.humanManagers[0];
      assert.ok(manager.clubId !== null);
      c = acknowledgeCalendarEvent(c, { managerId: 'manager-1', clubId: manager.clubId }, reason.eventId!);
    }
    if (reason?.type === 'matchday') c = commitCalendarMatchday(c, { ...finishRound(startCalendarMatchday(c)), date: c.currentDate });
  }
  return c;
}
function resolveYouth(c: CalendarCareer): CalendarCareer {
  const manager = c.humanManagers[0];
  assert.ok(manager.clubId !== null);
  const actor = { managerId: 'manager-1', clubId: manager.clubId };
  const pending = pendingYouthIntake(c, actor.clubId);
  for (const [index, player] of pending.entries()) c = index === 0 ? promoteYouthPlayer(c, player.id, actor) : releaseYouthPlayer(c, player.id, actor);
  return c;
}

test('three consecutive 6-club seasons: promotion, history, retirement, youth, ledger and replay', () => {
  const data = fixture(), untouched = structuredClone(data);
  let c = createCalendarCareer(data, data.clubs[0].id, 7182);
  const origin = structuredClone(c.origin), actor = { managerId: 'manager-1', clubId: data.clubs[0].id };
  assert.equal(c.seasonState, undefined);
  assert.throws(() => advanceToNextSeason(c), /todas as competições/);
  for (let season = 0; season < 3; season++) {
    c = complete(resolveYouth(c));
    const previous = c;
    const previousLedger = structuredClone(c.management.economy.ledger);
    const finances = c.origin.clubs.map(club => calendarCash(c, club.id));
    const developed = structuredClone(c.attributeDevelopment.players);
    const ages = new Map(calendarCurrentClubs(c).flatMap(club => club.players.map(player => [player.id, player.age] as const)));
    c = advanceToNextSeason(c);
    assert.deepEqual(advanceToNextSeason(previous), c);
    assert.equal(c.seasonYear, 2028 + season);
    assert.equal(seasonHistory(c).length, season + 1);
    assert.equal(Object.keys(c.results).length, 0);
    assert.deepEqual(c.management.ratingTotals, {});
    assert.ok(Object.values(c.players).every(p => p.energy === 100 && p.goals === 0 && p.assists === 0 && p.yellowCards === 0 && p.redCards === 0));
    assert.ok(Object.values(c.disciplineByCompetition).every(d => Object.values(d).every(p => p.suspendedGames === 0 && p.yellowCycle === 0)));
    assert.deepEqual(c.management.economy.ledger, previousLedger);
    assert.deepEqual(c.origin.clubs.map(club => calendarCash(c, club.id)), finances);
    const history = seasonHistory(c).at(-1)!;
    const upper = history.competitions.find(x => x.competitionId === 'test:upper')!, lower = history.competitions.find(x => x.competitionId === 'test:lower')!;
    assert.ok(calendarCompetitions(c).find(x => x.id === 'test:upper')!.clubIds.includes(lower.table![0].clubId));
    assert.ok(calendarCompetitions(c).find(x => x.id === 'test:lower')!.clubIds.includes(upper.table!.at(-1)!.clubId));
    assert.ok(history.competitions.find(x => x.format === 'cup')!.runnerUpId);
    assert.equal(history.matches.length, previous.fixtures.length);
    assert.ok(history.annualPlayers.every(p => p.seasonYear === previous.seasonYear && p.appearances > 0 && p.averageRating >= 3 && p.averageRating <= 10));
    assert.equal(history.annualPlayers.reduce((s, p) => s + p.goals, 0), history.matches.reduce((s, m) => s + m.homeGoals + m.awayGoals, 0));
    for (const club of calendarCurrentClubs(c)) {
      assert.ok(club.players.some(p => p.position === 'GK'));
      assert.ok(club.players.filter(p => p.position !== 'GK').length >= 10);
      if (club.id !== actor.clubId) {
        assert.ok(club.players.length >= 18);
        assert.ok(club.players.filter(p => p.position === 'GK').length >= 2);
      }
      for (const player of club.players) {
        if (developed[player.id]) {
          assert.deepEqual(c.attributeDevelopment.players[player.id].attributes, developed[player.id].attributes);
          assert.equal(player.age, ages.get(player.id)! + 1);
        }
        assert.ok(player.age <= (player.position === 'GK' ? 44 : 42));
      }
    }
    for (const youth of pendingYouthIntake(c, actor.clubId)) {
      assert.ok(youth.age >= 16 && youth.age <= 18);
      assert.match(youth.id, /:newgen:s\d{4}:/);
      assert.equal(Object.keys(youth.individualAttributes!).length, ATTRIBUTE_NAMES.length);
      assert.equal(c.players[youth.id], undefined);
    }
    assert.throws(() => promoteYouthPlayer(c, pendingYouthIntake(c, actor.clubId)[0].id, { ...actor, managerId: 'intruder' }), /não autorizado/);
    assert.ok(c.seasonState!.retired.length >= data.clubs.length * 2);
    assert.ok(c.seasonState!.retired.every(r => !calendarCurrentClubs(c).some(club => club.players.some(p => p.id === r.player.id))));
    assert.deepEqual(c.origin, origin);
  }
  c = resolveYouth(c);
  const text = encodeCalendarSave(c);
  assert.ok(new TextEncoder().encode(text).length <= 32 * 1024 * 1024);
  assert.deepEqual(decodeCalendarSave(text), c);
  assert.deepEqual(data, untouched);
  const ids = c.management.economy.ledger.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('title:test:cup'));
  assert.ok(ids.includes('s2028:title:test:cup'));
  assert.ok(ids.includes('s2029:title:test:cup'));
  const tampered = JSON.parse(text);
  tampered.seasonState.history[0].matches[0].homeGoals++;
  assert.throws(() => decodeCalendarSave(JSON.stringify(tampered)), /inconsistente/);
});

test('ten seasons keep compact score archives, namespaces and frozen source without duplicate growth', () => {
  const data = fixture(2);
  let c = createCalendarCareer(data, data.clubs[0].id, 123);
  for (let i = 0; i < 10; i++) c = advanceToNextSeason(complete(resolveYouth(c)));
  assert.equal(c.seasonState!.history.length, 10);
  assert.equal(c.seasonState!.history.flatMap(h => h.matches).length, 10);
  assert.ok(c.seasonState!.history.every(h => h.matches.every(m => !('events' in m) && !('momentumByMinute' in m))));
  const text = encodeCalendarSave(c);
  assert.ok(Buffer.byteLength(text) < 32 * 1024 * 1024);
  assert.deepEqual(decodeCalendarSave(text), c);
  const ids = c.seasonState!.youth.map(y => y.player.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('explicit dates shift anniversaries, leap policy and default weekdays regenerate', () => {
  assert.equal(shiftSeasonDate('2028-02-29', 2029), '2029-02-28');
  const data = fixture(2);
  data.competitions![0].schedule = { dates: ['2027-02-28'] };
  let c = complete(createCalendarCareer(data, data.clubs[0].id, 19, 'Test', { preseasonEndDate: '2027-02-20', events: [{ id: 'renewal', date: '2027-01-02', label: 'Decision', requiresDecision: true }] }));
  c = advanceToNextSeason(c);
  assert.equal(c.fixtures[0].date, '2028-02-28');
  assert.equal(c.seasonState!.options.events[0].date, '2028-01-02');
  const defaultCareer = advanceToNextSeason(complete(createCalendarCareer(fixture(2), data.clubs[0].id, 19)));
  assert.equal(new Date(`${defaultCareer.fixtures[0].date}T00:00:00Z`).getUTCDay(), 0);
  assert.equal(retirementProbability(33, 'FW'), 0);
  assert.equal(retirementProbability(34, 'GK'), 0);
  assert.equal(retirementProbability(43, 'FW'), 1);
  assert.equal(retirementProbability(45, 'GK'), 1);
  assert.ok(retirementProbability(38, 'GK') < retirementProbability(38, 'FW'));
});

test('ambiguous and mismatched pyramids fail without mutating career', () => {
  const data = fixture();
  data.competitions![1].promotionSlots = 0;
  const c = complete(createCalendarCareer(data, data.clubs[0].id, 19));
  const before = structuredClone(c);
  assert.throws(() => advanceToNextSeason(c), /Vagas incompatíveis/);
  assert.deepEqual(c, before);
});
