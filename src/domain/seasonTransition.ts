import type { CalendarActor, CalendarCareer, CalendarOptions } from './calendarTypes';
import type { Club, Competition, Player, Position } from './types';
import type { AnnualPlayerRecord, SeasonHistoryEntry, SeasonState } from './seasonTypes';
import { appendCalendarTransition, calendarBaseClubs, calendarCompetitions, calendarCurrentClubs, calendarOptions } from './calendar';
import { buildCompetitionPlan, leagueStandings } from './competitions';
import { calculateOverall, generatePlayerAttributes, getPlayerAttributes } from './attributes';
import { autoLineup } from './game';
import { hash, random } from './random';
import { isValidDate } from './dates';

export type { SeasonHistoryEntry, AnnualPlayerRecord, SeasonState } from './seasonTypes';
export const seasonHistory = (c: CalendarCareer): SeasonHistoryEntry[] => c.seasonState?.history ?? [];
export const pendingYouthIntake = (c: CalendarCareer, clubId: string): Player[] =>
  (c.seasonState?.youth ?? []).filter(y => y.clubId === clubId && y.status === 'pending').map(y => structuredClone(y.player));

// Provisional monotonic policy. Outfield retirement starts at 34; keepers at 37.
// A player never survives their 43rd / 45th birthday, respectively.
export function retirementProbability(age: number, position: Position): number {
  const start = position === 'GK' ? 37 : 34, maximum = position === 'GK' ? 45 : 43;
  if (age < start) return 0;
  if (age >= maximum) return 1;
  return Math.min(.9, .025 * (age - start + 1) ** 1.5);
}

// Civil-anniversary policy: February 29 becomes February 28 in a non-leap year.
// Unspecified league/cup weekdays are rebuilt by buildCompetitionPlan, not shifted.
export function shiftSeasonDate(date: string, year: number): string {
  if (!isValidDate(date)) throw new Error('Data de origem inválida.');
  const shifted = `${year}${date.slice(4)}`;
  if (isValidDate(shifted)) return shifted;
  if (date.endsWith('-02-29')) return `${year}-02-28`;
  throw new Error('Não foi possível deslocar a data da temporada.');
}
function nextOptions(options: Required<CalendarOptions>, year: number): Required<CalendarOptions> {
  const shift = (date: string) => shiftSeasonDate(date, year);
  return {
    seasonYear: year,
    seasonStartDate: shift(options.seasonStartDate),
    seasonEndDate: shift(options.seasonEndDate),
    preseasonEndDate: shift(options.preseasonEndDate),
    transferWindows: options.transferWindows.map(w => ({ start: shift(w.start), end: shift(w.end) })),
    events: options.events.map(e => ({ ...e, date: shift(e.date) }))
  };
}
function pyramidKey(c: Competition, clubs: Club[]): string {
  const countries = new Set(c.clubIds.map(id => clubs.find(club => club.id === id)?.country));
  if (countries.size !== 1 || countries.has(undefined) || c.country && !countries.has(c.country))
    throw new Error(`Pirâmide ambígua em ${c.name}: informe país único e participantes compatíveis.`);
  return JSON.stringify([c.country ?? [...countries][0], c.pyramidId ?? c.id.split(':').slice(0, -1).join(':')]);
}
function nextCompetitions(c: CalendarCareer, year: number): Competition[] {
  const competitions = structuredClone(calendarCompetitions(c));
  const groups = new Map<string, Competition[]>();
  for (const comp of competitions.filter(comp => comp.format !== 'cup')) {
    const key = pyramidKey(comp, calendarBaseClubs(c));
    groups.set(key, [...(groups.get(key) ?? []), comp]);
  }
  for (const group of groups.values()) {
    if (group.length === 1) continue; // An isolated division has no destination; keep membership.
    group.sort((a, b) => a.tier - b.tier);
    if (new Set(group.map(x => x.tier)).size !== group.length)
      throw new Error('Pirâmide ambígua: ligas no mesmo tier exigem pyramidId distintos.');
    const moved = new Map(group.map(comp => [comp.id, [...comp.clubIds]]));
    if (group[0].promotionSlots || group.at(-1)!.relegationSlots)
      throw new Error('Pirâmide incompleta: vagas externas sem divisão de destino. Ajuste promotionSlots/relegationSlots.');
    for (let i = 0; i < group.length - 1; i++) {
      const upper = group[i], lower = group[i + 1], count = upper.relegationSlots;
      if (lower.tier !== upper.tier + 1 || count !== lower.promotionSlots || !Number.isSafeInteger(count) || count < 0 || count + upper.promotionSlots > upper.clubIds.length || count + lower.relegationSlots > lower.clubIds.length)
        throw new Error(`Vagas incompatíveis entre ${upper.name} e ${lower.name}: confira tiers consecutivos e vagas recíprocas.`);
      if (!count) continue;
      const down = leagueStandings(upper, c.fixtures, c.results).slice(-count).map(x => x.clubId);
      const up = leagueStandings(lower, c.fixtures, c.results).slice(0, count).map(x => x.clubId);
      moved.set(upper.id, moved.get(upper.id)!.filter(id => !down.includes(id)).concat(up));
      moved.set(lower.id, moved.get(lower.id)!.filter(id => !up.includes(id)).concat(down));
    }
    for (const comp of group) comp.clubIds = moved.get(comp.id)!;
  }
  for (const comp of competitions) {
    comp.season = year;
    if (comp.schedule?.dates) comp.schedule.dates = comp.schedule.dates.map(date => shiftSeasonDate(date, year));
    if (comp.schedule?.startDate) comp.schedule.startDate = shiftSeasonDate(comp.schedule.startDate, year);
  }
  return competitions;
}
function compactHistory(c: CalendarCareer): SeasonHistoryEntry {
  const records = new Map<string, AnnualPlayerRecord & { ratingSum: number }>();
  const dates = [...new Set(c.fixtures.filter(f => c.results[f.id]).map(f => f.date))].sort();
  const matchTransitions = c.transitions.map((t, i) => ({ t, i })).filter(({ t }) => t.type === 'matchday');
  const currentMatchTransitions = matchTransitions.slice(-dates.length);
  const ownership = new Map(dates.map((date, index) => [date, calendarCurrentClubs(c, { date, sequence: currentMatchTransitions[index]?.i }).flatMap(club => club.players.map(p => [p.id, p] as const))]));
  for (const f of c.fixtures) {
    const result = c.results[f.id];
    const players = new Map(ownership.get(f.date));
    for (const [id, rating] of Object.entries(result.ratings)) {
      const player = players.get(id);
      if (!player) throw new Error('Jogador histórico sem vínculo na data da partida.');
      const key = JSON.stringify([id, player.clubId]);
      const row = records.get(key) ?? { seasonYear: c.seasonYear, playerId: id, clubId: player.clubId, name: player.name, appearances: 0, goals: 0, assists: 0, averageRating: 0, ratingSum: 0 };
      row.appearances++;
      row.ratingSum += rating;
      row.goals += result.events.filter(e => e.type === 'goal' && e.playerId === id).length;
      row.assists += result.events.filter(e => e.type === 'goal' && e.assistId === id).length;
      records.set(key, row);
    }
  }
  const annualPlayers = [...records.values()].map(({ ratingSum, ...row }) => ({ ...row, averageRating: Math.round(ratingSum / row.appearances * 100) / 100 }))
    .sort((a, b) => a.clubId < b.clubId ? -1 : a.clubId > b.clubId ? 1 : a.playerId < b.playerId ? -1 : 1);
  // Annual club records remain split, but a transfer must not split an athlete's
  // season ranking. Weight the rating by appearances, not by number of clubs.
  const totals = new Map<string, AnnualPlayerRecord & { ratingSum: number }>();
  for (const record of records.values()) {
    const total = totals.get(record.playerId);
    if (!total) totals.set(record.playerId, { ...record });
    else {
      total.appearances += record.appearances;
      total.goals += record.goals;
      total.assists += record.assists;
      total.ratingSum += record.ratingSum;
      total.clubId = record.clubId;
    }
  }
  const rankedPlayers = [...totals.values()].map(({ ratingSum, ...row }) => ({ ...row, averageRating: Math.round(ratingSum / row.appearances * 100) / 100 }));
  const leaders = (key: 'goals' | 'assists' | 'averageRating') => [...rankedPlayers].sort((a, b) => b[key] - a[key] || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0)).slice(0, 10);
  return {
    year: c.seasonYear,
    competitions: calendarCompetitions(c).map(comp => {
      const state = c.competitionStates.find(s => s.competitionId === comp.id)!;
      if (!state.championId) throw new Error('Competição concluída sem campeão.');
      if (comp.format !== 'cup') return { competitionId: comp.id, name: comp.name, format: 'league' as const, championId: state.championId, table: leagueStandings(comp, c.fixtures, c.results) };
      const final = state.ties.find(t => t.stage === state.stage && t.fixtureIds.length);
      return { competitionId: comp.id, name: comp.name, format: 'cup' as const, championId: state.championId, runnerUpId: final ? (final.homeId === state.championId ? final.awayId : final.homeId) : undefined };
    }),
    matches: c.fixtures.map(f => {
      const r = c.results[f.id];
      return { ...f, homeGoals: r.homeGoals, awayGoals: r.awayGoals, ...(r.shootout ? { shootout: { homeGoals: r.shootout.homeGoals, awayGoals: r.shootout.awayGoals, winnerId: r.shootout.winnerId } } : {}) };
    }),
    annualPlayers,
    leaders: { goals: leaders('goals'), assists: leaders('assists'), averageRating: leaders('averageRating') }
  };
}
function newgen(c: CalendarCareer, club: Club, index: number, position: Position): Player {
  const namespace = club.id.includes(':') ? club.id.split(':')[0] : 'local';
  // Hash disambiguates historical/non-package IDs whose sanitized slugs coincide.
  const slug = `${club.id.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 90)}-${hash(club.id).toString(36)}`;
  const id = `${namespace}:newgen:s${c.seasonYear}:${slug}:${index}`;
  if (id.length > 200) throw new Error('Namespace de atleta gerado excede 200 caracteres; encurte os IDs de origem.');
  const rng = random(hash(`${c.origin.seed}:${id}`)), level = Math.max(20, Math.min(75, Math.round(30 + club.reputation * 3 + rng() * 10)));
  const p: Player = { id, clubId: club.id, name: `Atleta gerado ${c.seasonYear}-${hash(club.id).toString(36)}-${index}`, position, side: rng() < .25 ? 'L' : 'R', age: 16 + Math.floor(rng() * 3), country: club.country, potential: 3 + Math.floor(rng() * 8), sourceStarter: false, traits: [], overall: level, attributes: { passing: level, finishing: level, defending: level, goalkeeping: position === 'GK' ? level : 10, stamina: level } };
  p.individualAttributes = generatePlayerAttributes(p, c.origin.seed);
  p.overall = calculateOverall(p.individualAttributes, p.position);
  return p;
}
const freshRecord = () => ({ energy: 100, goals: 0, assists: 0, yellowCards: 0, redCards: 0, suspendedGames: 0, yellowCycle: 0 });

export function advanceToNextSeason(c: CalendarCareer): CalendarCareer {
  if (!c.competitionStates.length || !c.competitionStates.every(s => s.completed) || c.fixtures.some(f => !c.results[f.id]))
    throw new Error('Conclua todas as competições antes de virar a temporada.');
  if (c.seasonState?.youth.some(y => y.status === 'pending')) throw new Error('Promova ou dispense os jovens pendentes antes da próxima temporada.');
  if (c.seasonYear >= 3000) throw new Error('Ano máximo do calendário atingido.');
  const next = structuredClone(c), year = c.seasonYear + 1;
  const competitions = nextCompetitions(c, year), options = nextOptions(calendarOptions(c), year);
  const history = compactHistory(c);
  const state: SeasonState = next.seasonState ?? { model: 'season-transition-1', baseClubs: [], competitions: [], options, history: [], retired: [], youth: [], financialPlayers: {} };
  state.history.push(history);
  state.competitions = competitions;
  state.options = options;
  next.seasonState = state;
  next.seasonYear = year;
  next.seasonStartDate = next.currentDate = options.seasonStartDate;
  next.seasonEndDate = options.seasonEndDate;
  state.baseClubs = calendarCurrentClubs(c).map(club => ({ ...club, players: club.players.flatMap(player => {
    const aged = { ...player, age: player.age + 1 };
    const rng = random(hash(`${c.origin.seed}:retire:${year}:${player.id}`));
    if (rng() < retirementProbability(aged.age, aged.position)) {
      state.retired.push({ year, clubId: club.id, player: aged });
      return [];
    }
    return [aged];
  }) }));
  for (const club of state.baseClubs) {
    const human = c.humanManagers.some(m => m.clubId === club.id);
    let keeperNeed = Math.max(0, 2 - club.players.filter(p => p.position === 'GK').length);
    const lineNeed = Math.max(0, 10 - club.players.filter(p => p.position !== 'GK').length);
    const intake = Math.max(3, 18 - club.players.length, keeperNeed + lineNeed);
    for (let i = 1; i <= intake; i++) {
      const position: Position = keeperNeed-- > 0 ? 'GK' : (['CB', 'FB', 'MF', 'FW'] as const)[(i - 1) % 4];
      const player = newgen(next, club, i, position);
      if (Object.hasOwn(c.players, player.id) || state.financialPlayers[player.id]) throw new Error('Colisão de identidade de jovem gerado.');
      const emergency = human && (position === 'GK' ? !club.players.some(p => p.position === 'GK') : club.players.filter(p => p.position !== 'GK').length < 10);
      const status = human ? emergency ? 'emergency' : 'pending' : 'ai';
      state.youth.push({ year, clubId: club.id, player: structuredClone(player), status });
      state.financialPlayers[player.id] = structuredClone(player);
      next.attributeDevelopment.players[player.id] = { attributes: { ...getPlayerAttributes(player) }, lastDelta: {}, overallDelta: 0 };
      if (!human || emergency) club.players.push(player);
    }
    autoLineup(club); // Explicit safety policy; no invalid roster can reach any consumer.
  }
  next.players = Object.fromEntries(state.baseClubs.flatMap(club => club.players.map(p => [p.id, freshRecord()])));
  next.disciplineByCompetition = Object.fromEntries(competitions.map(comp => [comp.id, Object.fromEntries(Object.keys(next.players).map(id => [id, { suspendedGames: 0, yellowCycle: 0 }]))]));
  // Only reset displayed deltas, never apply another development phase.
  const active = new Set(Object.keys(next.players).concat(state.youth.filter(y => y.status === 'pending').map(y => y.player.id)));
  next.attributeDevelopment.players = Object.fromEntries(Object.entries(next.attributeDevelopment.players).filter(([id]) => active.has(id)).map(([id, record]) => [id, { ...record, lastDelta: {}, overallDelta: 0 }]));
  for (const manager of next.humanManagers) next.managerStates[manager.id].lineup = autoLineup(state.baseClubs.find(club => club.id === manager.clubId)!);
  const plan = buildCompetitionPlan(competitions, year, next.seasonStartDate, next.seasonEndDate, c.origin.seed);
  next.fixtures = plan.fixtures;
  next.competitionStates = Object.values(plan.states);
  next.results = {};
  next.management.ratingTotals = {};
  next.management.watchlist = next.management.watchlist.filter(id => Object.hasOwn(next.players, id));
  next.acknowledgedEvents = [];
  return appendCalendarTransition(next, { type: 'nextSeason' });
}
function decideYouth(c: CalendarCareer, playerId: string, actor: CalendarActor, promote: boolean): CalendarCareer {
  if (!c.humanManagers.some(m => m.id === actor?.managerId && m.clubId === actor.clubId)) throw new Error('Treinador não autorizado.');
  const next = structuredClone(c), youth = next.seasonState?.youth.find(y => y.player.id === playerId && y.clubId === actor.clubId && y.status === 'pending');
  if (!youth || !next.seasonState) throw new Error('Jovem não está pendente neste clube.');
  youth.status = promote ? 'promoted' : 'released';
  if (promote) {
    const club = next.seasonState.baseClubs.find(club => club.id === actor.clubId)!;
    club.players.push(structuredClone(youth.player));
    next.players[playerId] = freshRecord();
    for (const discipline of Object.values(next.disciplineByCompetition)) discipline[playerId] = { suspendedGames: 0, yellowCycle: 0 };
  } else delete next.attributeDevelopment.players[playerId];
  return appendCalendarTransition(next, { type: promote ? 'promoteYouth' : 'releaseYouth', actor, playerId });
}
export function promoteYouthPlayer(c: CalendarCareer, playerId: string, actor: CalendarActor): CalendarCareer { return decideYouth(c, playerId, actor, true); }
export function releaseYouthPlayer(c: CalendarCareer, playerId: string, actor: CalendarActor): CalendarCareer { return decideYouth(c, playerId, actor, false); }
