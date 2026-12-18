import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDataset } from './helpers/calendarDataset';
import { buildCompetitionPlan, advanceCompetitions, leagueStandings, resolveShootout } from '../src/domain/competitions';
import { addDays, daysBetween, isValidDate, competitionDates } from '../src/domain/dates';
import { validateDataPackage } from '../src/domain/dataset';
import { startDetailedMatch } from '../src/domain/matchEngine';
import type { CalendarResult, CompetitionPlan } from '../src/domain/competitionTypes';
import type { DetailedResult } from '../src/domain/detailedTypes';

const year = 2027, start = '2027-01-01', end = '2027-12-31';
const result = (homeGoals: number, awayGoals: number): DetailedResult => ({ homeGoals, awayGoals } as DetailedResult);
function assertNoOverlap(plan: CompetitionPlan) {
  const occupied = new Set<string>();
  for (const f of plan.fixtures) for (const id of [f.homeId, f.awayId]) {
    const key = `${f.date}/${id}`; assert.equal(occupied.has(key), false, key); occupied.add(key);
  }
}
test('calendar-1 valida pacote compartilhado sem duplicar elencos nem materializar defaults', () => {
  const pack = calendarDataset();
  assert.deepEqual(validateDataPackage(pack), pack);
  assert.equal(pack.clubs.length, 8);
  const old = calendarDataset(6);
  old.competitions = old.competitions.slice(0, 2).map(c => {
    const { format, scope, ...rest } = c; void format; void scope; return rest;
  });
  assert.deepEqual(validateDataPackage(old), old);
  assert.equal('format' in validateDataPackage(old).competitions[0], false);
  old.competitions.push({ ...old.competitions[0], id: 'calendar-test:duplicate' });
  assert.throws(() => validateDataPackage(old), /mais de uma/);
});
test('planos liga+copa são determinísticos, imutáveis, datados e sem conflitos', () => {
  const pack = calendarDataset(), before = structuredClone(pack);
  const plan = buildCompetitionPlan(pack.competitions, year, start, end, 100);
  assert.deepEqual(plan, buildCompetitionPlan(pack.competitions, year, start, end, 100));
  assert.deepEqual(pack, before);
  assertNoOverlap(plan);
  assert.ok(plan.fixtures.every(f => f.id.includes(f.homeId) && f.id.includes(f.awayId)));
  assert.ok(plan.fixtures.filter(f => f.stage === 'league').every(f => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 0));
  assert.ok(plan.fixtures.filter(f => f.tieId).every(f => new Date(`${f.date}T00:00:00Z`).getUTCDay() === 3));
  assert.notDeepEqual(plan.states, buildCompetitionPlan(pack.competitions, year, start, end, 101).states);
});
test('folgas da copa ímpar não geram jogos falsos e avanço espera fase completa', () => {
  const pack = calendarDataset(7), cup = pack.competitions[2]; cup.cup = { legs: 1 };
  const plan = buildCompetitionPlan([cup], year, start, end, 3);
  const state = plan.states[cup.id];
  assert.equal(state.ties.filter(t => !t.fixtureIds.length).length, 1);
  assert.equal(plan.fixtures.length, 3);
  assert.ok(plan.fixtures.every(f => f.homeId !== f.awayId));
  const results: Record<string, DetailedResult> = {};
  for (const f of plan.fixtures.slice(0, 2)) results[f.id] = result(1, 0);
  assert.deepEqual(advanceCompetitions(plan, [cup], results, year, start, end, 3), plan);
  for (const f of plan.fixtures) results[f.id] = result(1, 0);
  const next = advanceCompetitions(plan, [cup], results, year, start, end, 3);
  assert.equal(next.states[cup.id].stage, 2);
  assert.equal(next.fixtures.length, 5);
  assert.equal(plan.states[cup.id].stage, 1);
  assertNoOverlap(next);
});
test('copa ida/volta usa agregado por clube, sem gol fora, e pênaltis na última perna', () => {
  const cup = calendarDataset().competitions[2]; cup.clubIds = cup.clubIds.slice(0, 2); cup.cup = { legs: 2 };
  const plan = buildCompetitionPlan([cup], year, start, end, 5);
  const [first, second] = [...plan.fixtures].sort((a, b) => a.leg! - b.leg!);
  const results: Record<string, CalendarResult> = { [first.id]: result(2, 0), [second.id]: result(1, 0) };
  const won = advanceCompetitions(plan, [cup], results, year, start, end, 5);
  assert.equal(won.states[cup.id].championId, first.homeId);
  results[first.id] = result(1, 0);
  assert.throws(() => advanceCompetitions(plan, [cup], results, year, start, end, 5), /pênaltis/);
  results[second.id] = { ...results[second.id], shootout: { homeGoals: 4, awayGoals: 5, winnerId: second.awayId, kicks: [] } };
  assert.equal(advanceCompetitions(plan, [cup], results, year, start, end, 5).states[cup.id].championId, second.awayId);
  results[second.id].shootout!.winnerId = second.homeId;
  assert.throws(() => advanceCompetitions(plan, [cup], results, year, start, end, 5), /inconsistente/);
});
test('agenda rejeita colisão de fase futura, datas irreais, janela e regras incoerentes', () => {
  const pack = calendarDataset();
  pack.competitions[2].schedule = { dates: ['2027-01-20', '2027-01-27', '2027-02-03', '2027-02-10', '2027-02-21'] };
  assert.throws(() => buildCompetitionPlan(pack.competitions, year, start, end, 1), /sobreposto/);
  assert.throws(() => validateDataPackage(pack), /sobreposto/);
  assert.equal(isValidDate('2027-02-29'), false);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');
  assert.equal(daysBetween('2027-12-31', '2028-01-01'), 1);
  assert.throws(() => buildCompetitionPlan(calendarDataset().competitions, year, start, '2027-01-01', 1), /fora/);
  const c = calendarDataset().competitions[0]; c.schedule = { dates: ['2027-01-17'] };
  assert.throws(() => competitionDates(c, year, start, end, 2), /Quantidade/);
  c.format = 'group-knockout';
  assert.throws(() => buildCompetitionPlan([c], year, start, end, 1), /copa|grupo|cup|mata|formato/i);
  c.format = 'league'; c.scope = 'national-team'; delete c.schedule;
  assert.ok(buildCompetitionPlan([c], year, start, end, 1).fixtures.length > 0);
});
test('pacote valida agenda nova mesmo sem format explícito, preservando o default legado', () => {
  const pack = calendarDataset(6);
  pack.competitions = pack.competitions.slice(0, 2).map(({ format, scope, ...competition }) => {
    void format; void scope;
    return competition;
  });
  pack.competitions[0].schedule = { dates: ['2027-02-29'] };
  assert.throws(() => validateDataPackage(pack), /data|Data|Quantidade/);
  delete pack.competitions[0].schedule;
  assert.deepEqual(validateDataPackage(pack), pack);
});
test('tabela usa critérios configurados, forma e desempate final estável por ID', () => {
  const league = calendarDataset().competitions[0]; league.doubleRound = false;
  const plan = buildCompetitionPlan([league], year, start, end, 1);
  const results = Object.fromEntries(plan.fixtures.map(f => [f.id, result(0, 0)]));
  const table = leagueStandings(league, plan.fixtures, results);
  assert.equal(table.length, 4); assert.equal(table[0].points, 3);
  assert.equal(table[0].form.join(''), 'EEE');
  assert.deepEqual(table.map(t => t.clubId), [...league.clubIds].sort());
  league.tieBreakers = ['wins', 'points'];
  assert.deepEqual(leagueStandings(league, plan.fixtures, results), table);
  for (const f of plan.fixtures) results[f.id] = result(f.homeId === league.clubIds[0] ? 5 : 0, f.awayId === league.clubIds[0] ? 5 : 0);
  assert.equal(leagueStandings(league, plan.fixtures, results)[0].clubId, league.clubIds[0]);
});
test('copas de seis a oito clubes encerram sem duplicar adversários ou partidas', () => {
  for (const count of [6, 7, 8]) {
    const c = calendarDataset(count).competitions[2]; c.cup = { legs: 1 };
    let plan = buildCompetitionPlan([c], year, start, end, count);
    const results: Record<string, DetailedResult> = {};
    while (!plan.states[c.id].completed) {
      for (const f of plan.fixtures) results[f.id] ??= result(1, 0);
      plan = advanceCompetitions(plan, [c], results, year, start, end, count);
      assertNoOverlap(plan);
    }
    assert.equal(plan.fixtures.length, count - 1);
    assert.equal(new Set(plan.fixtures.map(f => f.id)).size, count - 1);
    assert.ok(c.clubIds.includes(plan.states[c.id].championId!));
    assert.deepEqual(advanceCompetitions(plan, [c], results, year, start, end, count), plan);
  }
});
test('pênaltis usam somente ativos, atributos individuais/energia e sequência reproduzível', () => {
  const pack = calendarDataset();
  const match = startDetailedMatch(pack.clubs[0], pack.clubs[1], { seed: 1, simulationModel: 'attributes-1' });
  const before = structuredClone(match);
  const shootout = resolveShootout(match.home, match.away, 9);
  assert.deepEqual(shootout, resolveShootout(match.home, match.away, 9));
  assert.deepEqual(match, before);
  assert.ok(shootout.homeGoals !== shootout.awayGoals);
  assert.equal(shootout.winnerId, shootout.homeGoals > shootout.awayGoals ? match.home.id : match.away.id);
  for (const kick of shootout.kicks) {
    const side = kick.clubId === match.home.id ? match.home : match.away;
    assert.equal(side.players[kick.playerId].status, 'playing');
  }
  // Attribute contrasts must influence the experiment, not use club overall.
  const poor = structuredClone(match.home), strong = structuredClone(match.home);
  for (const p of Object.values(poor.players)) p.player.individualAttributes!.cobrancaDePenalti = 1;
  for (const p of Object.values(strong.players)) p.player.individualAttributes!.cobrancaDePenalti = 99;
  const aggregate = (side: typeof poor) => Array.from({ length: 60 }, (_, seed) => resolveShootout(side, match.away, seed)).filter(s => s.winnerId === side.id).length;
  assert.ok(aggregate(strong) > aggregate(poor));
  const keeper = Object.values(match.home.players).find(p => p.slot === 0)!; keeper.status = 'sentOff';
  assert.throws(() => resolveShootout(match.home, match.away, 1), /goleiro/);
});
