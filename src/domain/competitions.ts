import type { Competition, Standing } from './types';
import type { DetailedResult, LiveTeam } from './detailedTypes';
import type { CalendarFixture, CalendarResult, CompetitionPlan, CupTie, PenaltyShootout } from './competitionTypes';
import { createSchedule } from './game';
import { competitionDates, validateSeasonWindow } from './dates';
import { clamp, hash, randomStep } from './random';
import { getEffectivePlayerAttributes } from './energy';

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function phases(c: Competition): number { return Math.ceil(Math.log2(c.clubIds.length)); }
function legs(c: Competition, stage: number): number { return stage === phases(c) ? c.cup?.finalLegs ?? c.cup?.legs ?? 1 : c.cup?.legs ?? 1; }
function dateCount(c: Competition): number {
  return c.format === 'cup' ? Array.from({ length: phases(c) }, (_, i) => legs(c, i + 1)).reduce((a, b) => a + b, 0)
    : (c.clubIds.length + c.clubIds.length % 2 - 1) * (c.doubleRound ? 2 : 1);
}
function stageOffset(c: Competition, stage: number): number { return Array.from({ length: stage - 1 }, (_, i) => legs(c, i + 1)).reduce((a, b) => a + b, 0); }
function validateCompetitions(competitions: Competition[]): void {
  if (!competitions.length || competitions.length > 32 || new Set(competitions.map(c => c.id)).size !== competitions.length) throw new Error('Competições inválidas.');
  const membership = new Map<string, Competition[]>();
  for (const c of competitions) {
    if (!c.id || ['__proto__', 'constructor', 'prototype'].includes(c.id) || c.clubIds.length < 2 || c.clubIds.length > 32 || new Set(c.clubIds).size !== c.clubIds.length) throw new Error('Participantes inválidos.');
    if ((c.scope ?? 'club') !== 'club' || !['league', 'cup'].includes(c.format ?? 'league')) throw new Error('Formato ou seleções ainda não implementado para jogar.');
    if (c.format === 'cup' && (!c.cup || ![1, 2].includes(c.cup.legs) || (c.cup.finalLegs !== undefined && ![1, 2].includes(c.cup.finalLegs)) || c.promotionSlots || c.relegationSlots)) throw new Error('Regulamento de copa inválido.');
    if (c.format !== 'cup' && c.cup) throw new Error('Regras de copa exigem formato cup.');
    for (const id of c.clubIds) membership.set(id, [...(membership.get(id) ?? []), c]);
  }
  for (const entries of membership.values()) if (entries.length > 1 && (entries.some(c => !c.format) || entries.filter(c => c.format === 'league').length > 1)) throw new Error('Participação compartilhada exige calendário explícito e ligas disjuntas.');
}
/** Reserves every possible cup participant for every future stage date. */
function validateDates(competitions: Competition[], year: number, start: string, end: string): Map<string, string[]> {
  validateSeasonWindow(start, end);
  const dates = new Map<string, string[]>(), occupied = new Set<string>();
  for (const c of [...competitions].sort((a, b) => compare(a.id, b.id))) {
    const list = competitionDates(c, year, start, end, dateCount(c));
    dates.set(c.id, list);
    const reservations = c.format === 'cup' ? list.flatMap(date => c.clubIds.map(club => ({ date, club })))
      : createSchedule(c.clubIds, c.doubleRound).flatMap(f => [f.homeId, f.awayId].map(club => ({ date: list[f.round - 1], club })));
    for (const item of reservations) {
      const key = JSON.stringify([item.club, item.date]);
      if (occupied.has(key)) throw new Error(`Calendário sobreposto: clube ${item.club} na data ${item.date}.`);
      occupied.add(key);
    }
  }
  return dates;
}
function cupStage(plan: CompetitionPlan, c: Competition, entrants: string[], stage: number, dates: string[], year: number): void {
  const state = plan.states[c.id];
  const offset = stageOffset(c, stage);
  // Initial byes are distinct automatic advances, not matches against fake clubs.
  const size = 2 ** Math.ceil(Math.log2(entrants.length));
  const byeCount = size - entrants.length;
  let index = 0;
  for (let n = 0; n < byeCount; n++) {
    const id = `s${year}/${c.id}/cup${stage}-t${++index}`;
    state.ties.push({ id, competitionId: c.id, stage, homeId: entrants[n], awayId: entrants[n], fixtureIds: [], winnerId: entrants[n] });
  }
  for (let n = byeCount; n < entrants.length; n += 2) {
    const homeId = entrants[n], awayId = entrants[n + 1];
    const tie: CupTie = { id: `s${year}/${c.id}/cup${stage}-t${++index}`, competitionId: c.id, stage, homeId, awayId, fixtureIds: [] };
    for (let leg = 1; leg <= legs(c, stage); leg++) {
      const home = leg === 1 ? homeId : awayId, away = leg === 1 ? awayId : homeId;
      const id = `s${year}/${c.id}/cup${stage}-t${index}-l${leg}:${home}:${away}`;
      tie.fixtureIds.push(id);
      plan.fixtures.push({ id, competitionId: c.id, date: dates[offset + leg - 1], round: offset + leg, stage: `cup-${stage}`, homeId: home, awayId: away, tieId: tie.id, leg });
    }
    state.ties.push(tie);
  }
  state.stage = stage;
}
export function buildCompetitionPlan(competitions: Competition[], seasonYear: number, startDate: string, endDate: string, seed: number): CompetitionPlan {
  validateCompetitions(competitions);
  const dates = validateDates(competitions, seasonYear, startDate, endDate);
  const plan: CompetitionPlan = { fixtures: [], states: {} };
  for (const c of [...competitions].sort((a, b) => compare(a.id, b.id))) {
    plan.states[c.id] = { competitionId: c.id, stage: 1, completed: false, ties: [] };
    if (c.format === 'cup') {
      const entrants = [...c.clubIds].sort(compare);
      let rng = hash(JSON.stringify(['calendar-1', seed >>> 0, seasonYear, c.id, 'draw']));
      for (let i = entrants.length - 1; i > 0; i--) {
        const step = randomStep(rng); rng = step.state;
        const j = Math.floor(step.value * (i + 1)); [entrants[i], entrants[j]] = [entrants[j], entrants[i]];
      }
      cupStage(plan, c, entrants, 1, dates.get(c.id)!, seasonYear);
    } else for (const f of createSchedule(c.clubIds, c.doubleRound)) {
      plan.fixtures.push({ id: `s${seasonYear}/${c.id}/r${String(f.round).padStart(2, '0')}:${f.homeId}:${f.awayId}`, competitionId: c.id, date: dates.get(c.id)![f.round - 1], round: f.round, stage: 'league', homeId: f.homeId, awayId: f.awayId });
    }
  }
  plan.fixtures.sort(fixtureOrder);
  return plan;
}
function fixtureOrder(a: CalendarFixture, b: CalendarFixture): number { return compare(a.date, b.date) || compare(a.id, b.id); }
function score(result: DetailedResult): void {
  if (![result.homeGoals, result.awayGoals].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Placar inválido.');
}
export function advanceCompetitions(plan: CompetitionPlan, competitions: Competition[], results: Record<string, DetailedResult>, seasonYear: number, startDate: string, endDate: string, seed: number): CompetitionPlan {
  validateCompetitions(competitions);
  const dates = validateDates(competitions, seasonYear, startDate, endDate);
  const next = structuredClone(plan);
  void seed; // The initial draw is fixed; later stages never redraw.
  for (const c of competitions) {
    const state = next.states[c.id];
    if (!state || state.competitionId !== c.id) throw new Error('Estado da competição ausente.');
    if (state.completed) continue;
    if (c.format !== 'cup') {
      const fixtures = next.fixtures.filter(f => f.competitionId === c.id);
      for (const f of fixtures) if (results[f.id]) score(results[f.id]);
      if (fixtures.length && fixtures.every(f => results[f.id])) {
        state.completed = true;
        state.championId = leagueStandings(c, fixtures, results)[0].clubId;
      }
      continue;
    }
    const ties = state.ties.filter(t => t.stage === state.stage);
    if (!ties.length) throw new Error('Fase da copa ausente.');
    if (ties.some(t => t.fixtureIds.some(id => !results[id]))) continue;
    for (const tie of ties) {
      if (!tie.fixtureIds.length) continue;
      let homeGoals = 0, awayGoals = 0;
      for (const id of tie.fixtureIds) {
        const f = next.fixtures.find(item => item.id === id);
        if (!f || f.tieId !== tie.id || ![tie.homeId, tie.awayId].includes(f.homeId) || ![tie.homeId, tie.awayId].includes(f.awayId) || f.homeId === f.awayId) throw new Error('Confronto da copa inconsistente.');
        const r = results[id]; score(r);
        homeGoals += f.homeId === tie.homeId ? r.homeGoals : r.awayGoals;
        awayGoals += f.homeId === tie.homeId ? r.awayGoals : r.homeGoals;
      }
      if (homeGoals !== awayGoals) tie.winnerId = homeGoals > awayGoals ? tie.homeId : tie.awayId;
      else {
        const lastId = tie.fixtureIds.at(-1)!;
        const penalties = (results[lastId] as CalendarResult).shootout;
        if (!penalties) throw new Error('Empate agregado exige disputa de pênaltis na última partida.');
        const last = next.fixtures.find(f => f.id === lastId)!;
        if (![penalties.homeGoals, penalties.awayGoals].every(n => Number.isSafeInteger(n) && n >= 0) || penalties.homeGoals === penalties.awayGoals || penalties.winnerId !== (penalties.homeGoals > penalties.awayGoals ? last.homeId : last.awayId)) throw new Error('Vencedor dos pênaltis inconsistente.');
        tie.winnerId = penalties.winnerId;
      }
    }
    const winners = ties.map(t => t.winnerId!);
    if (winners.some(id => !id)) throw new Error('Confronto sem vencedor.');
    if (winners.length === 1) { state.completed = true; state.championId = winners[0]; }
    else cupStage(next, c, winners, state.stage + 1, dates.get(c.id)!, seasonYear);
  }
  next.fixtures.sort(fixtureOrder);
  return next;
}
export function leagueStandings(competition: Competition, fixtures: readonly CalendarFixture[], results: Record<string, DetailedResult>): Standing[] {
  const table = new Map(competition.clubIds.map(clubId => [clubId, { clubId, name: clubId, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, form: [] } as Standing]));
  for (const f of [...fixtures].filter(f => f.competitionId === competition.id).sort(fixtureOrder)) {
    const r = results[f.id]; if (!r) continue; score(r);
    const home = table.get(f.homeId), away = table.get(f.awayId);
    if (!home || !away || home === away) throw new Error('Participante da tabela inválido.');
    home.played++; away.played++;
    home.goalsFor += r.homeGoals; home.goalsAgainst += r.awayGoals;
    away.goalsFor += r.awayGoals; away.goalsAgainst += r.homeGoals;
    if (r.homeGoals === r.awayGoals) { home.draws++; away.draws++; home.points++; away.points++; home.form.push('E'); away.form.push('E'); }
    else { const winner = r.homeGoals > r.awayGoals ? home : away, loser = winner === home ? away : home; winner.wins++; winner.points += 3; loser.losses++; winner.form.push('V'); loser.form.push('D'); }
  }
  const criteria = competition.tieBreakers ?? ['points', 'wins', 'goalDifference', 'goalsFor', 'clubId'];
  return [...table.values()].sort((a, b) => {
    for (const criterion of criteria) {
      const delta = criterion === 'clubId' ? compare(a.clubId, b.clubId) : criterion === 'goalDifference' ? (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) : b[criterion] - a[criterion];
      if (delta) return delta;
    }
    return compare(a.clubId, b.clubId);
  });
}
export function resolveShootout(home: LiveTeam, away: LiveTeam, seed: number): PenaltyShootout {
  if (home.id === away.id) throw new Error('Pênaltis exigem dois clubes distintos.');
  const prepare = (team: LiveTeam) => {
    const eligible = Object.values(team.players).filter(p => p.status === 'playing');
    if (!eligible.length || new Set(eligible.map(p => p.player.id)).size !== eligible.length) throw new Error('Jogadores elegíveis inválidos para pênaltis.');
    const keeper = eligible.find(p => p.slot === 0);
    if (!keeper) throw new Error('Pênaltis exigem goleiro em campo.');
    const players = eligible.map(p => ({ id: p.player.id, attrs: getEffectivePlayerAttributes(p.player, p.energy) }));
    players.sort((a, b) => b.attrs.cobrancaDePenalti - a.attrs.cobrancaDePenalti || compare(a.id, b.id));
    return { team, players, keeper: players.find(p => p.id === keeper.player.id)! };
  };
  const sides = [prepare(home), prepare(away)];
  const count = Math.min(...sides.map(s => s.players.length));
  // Reduce to equate, retaining each actual keeper. No bench or sent-off player enters.
  for (const side of sides) if (side.players.length > count) {
    const keep = side.players.slice(0, count);
    if (!keep.includes(side.keeper)) keep[count - 1] = side.keeper;
    side.players = keep;
  }
  let rng = hash(JSON.stringify(['calendar-1', 'shootout', seed >>> 0, home.id, away.id]));
  const first = randomStep(rng); rng = first.state;
  const order = first.value < .5 ? [0, 1] : [1, 0];
  const scores = [0, 0], taken = [0, 0];
  const result: PenaltyShootout = { homeGoals: 0, awayGoals: 0, winnerId: '', kicks: [] };
  for (let pair = 0; ; pair++) {
    for (const index of order) {
      const side = sides[index], other = sides[1 - index];
      const player = side.players[taken[index] % count];
      const keeping = .7 * other.keeper.attrs.defesaDePenalti + .3 * other.keeper.attrs.reflexo;
      const probability = clamp(.76 * Math.exp((player.attrs.cobrancaDePenalti - keeping) / 170), .005, .96);
      const roll = randomStep(rng); rng = roll.state;
      const scored = roll.value < probability;
      taken[index]++; if (scored) scores[index]++;
      result.kicks.push({ clubId: side.team.id, playerId: player.id, keeperId: other.keeper.id, scored });
      if (pair < 5 && (scores[0] > scores[1] + Math.max(0, 5 - taken[1]) || scores[1] > scores[0] + Math.max(0, 5 - taken[0]))) {
        result.homeGoals = scores[0]; result.awayGoals = scores[1]; result.winnerId = scores[0] > scores[1] ? home.id : away.id; return result;
      }
    }
    if (pair >= 4 && scores[0] !== scores[1]) {
      result.homeGoals = scores[0]; result.awayGoals = scores[1]; result.winnerId = scores[0] > scores[1] ? home.id : away.id; return result;
    }
    if (pair > 10000) throw new Error('Disputa de pênaltis excedeu o limite de segurança.');
  }
}
