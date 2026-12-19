import type { CalendarCareer } from './calendarTypes';
import type { Club, Competition, Player } from './types';
import type { CalendarFixture, CalendarResult, CompetitionState } from './competitionTypes';
import type { DetailedMatch, LivePlayer, MatchMedicalContext } from './detailedTypes';
import { calendarCurrentClubs } from './calendar';
import { advanceCompetitions, buildCompetitionPlan, countryConfederation, leagueStandings, resolveShootout } from './competitions';
import { daysBetween, isInternationalWindow } from './dates';
import { startDetailedMatch, stepMinute } from './matchEngine';
import { applyInjury, injuryStatus } from './injuries';
import { calculateOverall, getPlayerAttributes } from './attributes';
import { hash } from './random';

export interface NationalTeam { id: string; country: string; name: string; region: string; playerIds: string[] }
export interface NationalCallUp { teamId: string; playerIds: string[]; from: string; until: string }
export interface NationalPlayerStats {
  teamId: string; appearances: number; minutes: number; goals: number; assists: number;
  ratingSum: number; averageRating: number; yellowCards: number; redCards: number;
}
export interface NationalTeamsState {
  model: 'global-competitions-1'; year: number; teams: NationalTeam[];
  callUps: NationalCallUp[]; competitions: Competition[]; fixtures: CalendarFixture[];
  states: CompetitionState[]; results: Record<string, CalendarResult>; stats: Record<string, NationalPlayerStats>;
  history: { year: number; champions: { competitionId: string; name: string; championId: string }[]; matches: number }[];
  processedDates: string[]; finalsPlanned: boolean;
  /** Explicit terminal cancellation, never a fabricated score or champion. */
  cancellations: { competitionId: string; date: string; reason: string; fixtureIds: string[] }[];
  discipline: Record<string, Record<string, { yellowCycle: number; suspendedGames: number }>>;
}
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const windows = [['03-20', '03-31'], ['06-01', '06-15'], ['09-01', '09-14'], ['10-01', '10-14'], ['11-08', '11-21']] as const;
function windowAt(date: string): { from: string; until: string } | undefined {
  if (!isInternationalWindow(date)) return;
  const year = date.slice(0, 4), md = date.slice(5), w = windows.find(([from, until]) => md >= from && md <= until);
  return w ? { from: `${year}-${w[0]}`, until: `${year}-${w[1]}` } : undefined;
}
/** Active real identities, including free agents; never materializes a player. */
function activePlayers(c: CalendarCareer): Player[] {
  const players = new Map(calendarCurrentClubs(c).flatMap(club => club.players).map(p => [p.id, p]));
  if (c.market) for (const p of Object.values(c.market.registry)) {
    if (c.market.retiredIds.includes(p.id) || !c.players[p.id] || players.has(p.id)) continue;
    const attributes = c.attributeDevelopment.players[p.id]?.attributes ?? getPlayerAttributes(p), contract = c.market.contracts[p.id];
    players.set(p.id, { ...p, clubId: contract?.loanClubId ?? contract?.ownerClubId ?? p.clubId,
      individualAttributes: { ...attributes }, overall: calculateOverall(attributes, p.position), starStatus: c.living?.stars[p.id]?.level ?? 'none' });
  }
  return [...players.values()].filter(p => !!c.players[p.id]).sort((a, b) => compare(a.id, b.id));
}
function ranked(c: CalendarCareer, players: Player[]): Player[] {
  const score = (p: Player) => {
    const recent = c.management.ratingTotals[p.id], level = c.living?.stars[p.id]?.level ?? p.starStatus ?? 'none';
    return p.overall + (recent?.appearances ? (recent.sum / recent.appearances - 6) * 2 : 0) + (level === 'red' ? 3 : level === 'yellow' ? 1.5 : 0);
  };
  return [...players].sort((a, b) => score(b) - score(a) || compare(a.id, b.id));
}
function viable(players: Player[], minimum = 18, goalkeepers = 2): boolean {
  return players.length >= minimum && players.filter(p => p.position === 'GK').length >= goalkeepers && players.filter(p => p.position !== 'GK').length >= 10;
}
function selectRoster(c: CalendarCareer, pool: Player[], date: string, minimum = 18, goalkeepers = 2): string[] {
  const status = (p: Player) => injuryStatus(c.medical?.players[p.id] ?? { history: [] }, date);
  const candidates = ranked(c, pool.filter(p => status(p) === 'fit'));
  // Doubtful only when a viable roster cannot otherwise be fielded. Out never eligible.
  for (const p of ranked(c, pool.filter(p => status(p) === 'doubtful'))) {
    if (viable(candidates, minimum, goalkeepers)) break;
    if (p.position !== 'GK' || candidates.filter(x => x.position === 'GK').length < goalkeepers) candidates.push(p);
  }
  if (!viable(candidates, minimum, goalkeepers)) return [];
  const keepers = candidates.filter(p => p.position === 'GK'), field = candidates.filter(p => p.position !== 'GK');
  // Small actual pools retain 18..22; ordinary squads use23..25/2GK or26/3GK.
  const keeperCount = candidates.length >= 26 && keepers.length >= 3 ? 3 : 2;
  const size = Math.min(keeperCount === 3 ? 26 : 25, field.length + keeperCount);
  return [...keepers.slice(0, keeperCount), ...field.slice(0, size - keeperCount)].map(p => p.id);
}
function deriveTeams(c: CalendarCareer): NationalTeam[] {
  const countries = new Map<string, Player[]>();
  for (const p of activePlayers(c)) {
    if (!countryConfederation(p.country)) continue;
    const list = countries.get(p.country) ?? []; list.push(p); countries.set(p.country, list);
  }
  return [...countries].filter(([, players]) => viable(players)).sort(([a], [b]) => compare(a, b)).map(([country, players]) => ({
    id: `nt:${country}`, country, name: country, region: countryConfederation(country)!, playerIds: selectRoster(c, players, c.currentDate),
  }));
}
function datesFit(c: CalendarCareer, dates: string[]): boolean {
  return dates.every(date => date >= c.seasonStartDate && date <= c.seasonEndDate && date >= c.currentDate);
}
function competition(c: CalendarCareer, id: string, name: string, ids: string[], dates: string[], kind: 'qualifier' | 'friendly' | 'continental' | 'world'): Competition {
  const finals = kind === 'continental' || kind === 'world';
  return { id: `nt:${c.seasonYear}:${id}`, name, season: c.seasonYear, tier: 1, selection: 'Seleções disponíveis no mundo carregado; formato adaptado',
    promotionSlots: 0, relegationSlots: 0, clubIds: ids, scope: 'national-team', doubleRound: kind === 'friendly' && ids.length === 2,
    format: finals ? 'group-knockout' : 'league', schedule: { dates },
    ...(finals ? { groups: { size: 4, advancePerGroup: 2, doubleRound: false }, cup: { legs: 1 } } : {}),
    prestige: { kind: kind === 'world' ? 'superworld' : kind === 'continental' ? 'champions' : 'secondaryContinental',
      value: kind === 'world' ? 1000 : kind === 'continental' ? 850 : kind === 'qualifier' ? 450 : 180, reach: kind === 'world' ? 'world' : 'continental' } };
}
function appendCompetition(c: CalendarCareer, comp: Competition): void {
  const s = c.international!, plan = buildCompetitionPlan([comp], s.year, c.seasonStartDate, c.seasonEndDate, c.origin.seed, { global: true });
  s.competitions.push(comp); s.fixtures.push(...plan.fixtures); s.states.push(...Object.values(plan.states)); s.discipline[comp.id] = {};
  s.fixtures.sort((a, b) => compare(a.date, b.date) || compare(a.id, b.id));
}
function pools<T>(list: T[]): T[][] {
  const result: T[][] = [];
  for (let n = 0; n < list.length; n += 4) result.push(list.slice(n, n + 4));
  if (result.length > 1 && result.at(-1)!.length === 1) result.at(-1)!.unshift(result.at(-2)!.pop()!);
  return result;
}
/** Explicit activation only; older careers are never migrated by daily advancement. */
export function initializeNationalTeams(c: CalendarCareer): void {
  if (c.international || (c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1')) return;
  c.international = { model: 'global-competitions-1', year: c.seasonYear, teams: deriveTeams(c), callUps: [], competitions: [], fixtures: [],
    states: [], results: {}, stats: {}, history: [], processedDates: [], finalsPlanned: false, cancellations: [], discipline: {} };
  const year = c.seasonYear, s = c.international, byRegion = new Map<string, NationalTeam[]>();
  for (const team of s.teams) { const list = byRegion.get(team.region) ?? []; list.push(team); byRegion.set(team.region, list); }
  for (const [region, teams] of [...byRegion].sort(([a], [b]) => compare(a, b))) for (const [index, group] of pools(teams).entries()) {
    if (group.length < 2) continue;
    const qualifier = teams.length >= 4;
    const dates = (group.length === 2 ? qualifier ? ['03-22'] : ['03-22', '03-27'] : ['03-21', '03-25', '03-29']).map(md => `${year}-${md}`);
    if (datesFit(c, dates)) appendCompetition(c, competition(c, `${qualifier ? 'qualifier' : 'friendly-march'}:${region}:${index}`, `${qualifier ? 'Eliminatórias' : 'Amistosos'} ${region} — grupo ${index + 1}`, group.map(t => t.id), dates, qualifier ? 'qualifier' : 'friendly'));
  }
  for (const [month, days] of [['09', ['04', '08', '12']], ['10', ['03', '07', '11']], ['11', ['10', '14', '18']]] as const) {
    const ordered = [...s.teams].sort((a, b) => hash(`${year}:${month}:${a.id}`) - hash(`${year}:${month}:${b.id}`) || compare(a.id, b.id));
    for (const [i, pair] of pools(ordered).flatMap(group => group.length === 4 ? [group.slice(0, 2), group.slice(2)] : [group]).entries()) {
      if (pair.length < 2) continue;
      const dates = days.slice(0, pair.length === 2 ? 2 : 3).map(day => `${year}-${month}-${day}`);
      if (datesFit(c, dates)) appendCompetition(c, competition(c, `friendly:${month}:${i}`, `Amistosos de ${month} — ${i + 1}`, pair.map(t => t.id), dates, 'friendly'));
    }
  }
}
function qualificationOrder(c: CalendarCareer, teams: NationalTeam[]): NationalTeam[] {
  const s = c.international!, points = new Map<string, number>(), positions = new Map<string, number>();
  for (const comp of s.competitions.filter(comp => comp.id.includes(':qualifier:'))) for (const [i, row] of leagueStandings(comp, s.fixtures, s.results).entries()) {
    positions.set(row.clubId, i); points.set(row.clubId, row.played ? row.points / row.played : 0);
  }
  const players = new Map(activePlayers(c).map(p => [p.id, p]));
  const strength = (t: NationalTeam) => t.playerIds.slice(0, 18).reduce((sum, id) => sum + (players.get(id)?.overall ?? 0), 0);
  return [...teams].sort((a, b) => (positions.get(a.id) ?? 99) - (positions.get(b.id) ?? 99)
    || (points.get(b.id) ?? 0) - (points.get(a.id) ?? 0) || strength(b) - strength(a) || compare(a.id, b.id));
}
function planJune(c: CalendarCareer): void {
  const s = c.international!; if (s.finalsPlanned || c.currentDate < `${s.year}-06-01`) return;
  s.finalsPlanned = true;
  const chosen = new Set<string>();
  const finals = (id: string, name: string, teams: NationalTeam[], world: boolean) => {
    if (teams.length < 4) return;
    const size = teams.length >= 8 ? 8 : 4, entrants = qualificationOrder(c, teams).slice(0, size);
    const dates = (size === 8 ? ['01', '04', '07', '10', '13'] : ['01', '04', '07', '10']).map(day => `${s.year}-06-${day}`);
    if (!datesFit(c, dates)) return;
    appendCompetition(c, competition(c, id, name, entrants.map(t => t.id), dates, world ? 'world' : 'continental')); entrants.forEach(t => chosen.add(t.id));
  };
  if (s.year % 4 === 2) finals('world', 'Copa do Mundo — formato adaptado', s.teams, true);
  else if (s.year % 4 === 0) {
    finals('euro', 'Eurocopa — formato adaptado', s.teams.filter(t => t.region === 'UEFA'), false);
    finals('copa-america', 'Copa América — formato adaptado', s.teams.filter(t => t.region === 'CONMEBOL' || t.region === 'CONCACAF'), false);
  }
  for (const [i, pair] of pools(s.teams.filter(t => !chosen.has(t.id))).flatMap(p => p.length === 4 ? [p.slice(0, 2), p.slice(2)] : [p]).entries()) {
    if (pair.length < 2) continue;
    const dates = (pair.length === 2 ? ['03', '09'] : ['03', '07', '11']).map(day => `${s.year}-06-${day}`);
    if (datesFit(c, dates)) appendCompetition(c, competition(c, `friendly:june:${i}`, `Amistosos de junho — ${i + 1}`, pair.map(t => t.id), dates, 'friendly'));
  }
}
function makeCallUps(c: CalendarCareer): void {
  const s = c.international!, w = windowAt(c.currentDate); if (!w) return;
  const players = activePlayers(c), participants = new Set(s.fixtures.filter(f => f.date >= w.from && f.date <= w.until).flatMap(f => [f.homeId, f.awayId]));
  for (const team of s.teams) {
    if (!participants.has(team.id) || s.callUps.some(call => call.teamId === team.id && call.from === w.from)) continue;
    const ids = selectRoster(c, players.filter(p => p.country === team.country), c.currentDate);
    if (ids.length) s.callUps.push({ teamId: team.id, playerIds: ids, ...w });
  }
}
export function onInternationalDuty(c: CalendarCareer, id: string, date = c.currentDate): boolean {
  return c.international?.callUps.some(call => call.from <= date && date <= call.until && call.playerIds.includes(id)) ?? false;
}
/** Projection only: country identities never own a player or a human manager. */
export function nationalTeamClubs(c: CalendarCareer): Club[] {
  if (!c.international) return [];
  const players = new Map(activePlayers(c).map(p => [p.id, p]));
  return c.international.teams.map(team => {
    const call = c.international!.callUps.find(call => call.teamId === team.id && call.from <= c.currentDate && call.until >= c.currentDate);
    const roster = (call?.playerIds ?? team.playerIds).flatMap(id => players.has(id) ? [{ ...players.get(id)! }] : []);
    return { id: team.id, name: team.name, country: team.country, state: '', sourceLevel: 1,
      reputation: roster.reduce((sum, p) => sum + p.overall, 0) / Math.max(1, roster.length), stadium: 'Campo neutro', capacity: 0, players: roster };
  });
}
function medicalContext(c: CalendarCareer, f: CalendarFixture, clubs: Club[]): MatchMedicalContext | undefined {
  if (!c.medical) return;
  return { rules: 'staff-injuries-1', date: c.currentDate, fixtureId: f.id,
    clubs: Object.fromEntries(clubs.map(club => [club.id, { prevention: 0, recovery: 0, loadControl: 0 }])),
    players: Object.fromEntries(clubs.flatMap(club => club.players.map(p => { const r = c.medical!.players[p.id]; return [p.id, {
      restDays: r?.lastMatchDate ? Math.max(0, daysBetween(r.lastMatchDate, c.currentDate)) : 7,
      recentInjuries: r?.history.filter(i => i.occurredDate <= c.currentDate && daysBetween(i.occurredDate, c.currentDate) <= 90).length ?? 0,
      sacrifice: injuryStatus(r ?? { history: [] }, c.currentDate) === 'doubtful',
    }]; }))) };
}
/** Real actions feed annual awards; club identity and league quorum remain domestic. */
export function collectNationalTeamPerformance(c: CalendarCareer, match: DetailedMatch, comp: Competition): void {
  if (!c.living) return;
  const prestige = comp.prestige?.value ?? 0;
  for (const team of [match.home, match.away]) for (const live of Object.values(team.players)) {
    if (!live.actions.minutes) continue;
    const p = live.player, a = live.actions;
    const row = c.living.performances[p.id] ??= { playerId: p.id, clubId: p.clubId, position: p.position, name: p.name,
      appearances: 0, leagueAppearances: 0, leagueMatches: 0, averageRating: 0, goals: 0, assists: 0, cleanSheets: 0,
      saves: 0, tackles: 0, interceptions: 0, keyPasses: 0, mvps: 0, prestigeWeightedRating: 0, titleContribution: 0, ratingSum: 0, weightedSum: 0, prestigeSum: 0 };
    row.clubId = p.clubId; row.appearances++; row.internationalAppearances = (row.internationalAppearances ?? 0) + 1; row.ratingSum += live.rating; row.averageRating = row.ratingSum / row.appearances;
    row.goals += a.goals; row.assists += a.assists; row.saves += a.saves; row.tackles += a.tackles; row.interceptions += a.interceptions; row.keyPasses += a.keyPasses;
    row.cleanSheets += a.minutes >= 60 && a.goalsConceded === 0 ? 1 : 0; row.mvps += match.result.mvp?.playerId === p.id ? 1 : 0;
    row.weightedSum += live.rating * (.4 + .6 * prestige / 1000); row.prestigeSum++; row.prestigeWeightedRating = row.weightedSum / row.prestigeSum;
    const participation = c.living.titleAppearances[p.id] ??= {}, key = JSON.stringify([comp.id, team.id]); participation[key] = (participation[key] ?? 0) + 1;
  }
}
function recordPlayer(c: CalendarCareer, comp: Competition, teamId: string, live: LivePlayer): void {
  const s = c.international!, p = c.players[live.player.id], a = live.actions;
  p.energy = live.energy; // Goals/cards remain in the separate international ledger.
  if (c.medical) {
    const r = c.medical.players[live.player.id] ?? { history: [] };
    c.medical.players[live.player.id] = live.medical?.injury ? applyInjury(r, { ...live.medical.injury, clubId: live.player.clubId }) : r;
    if (a.minutes) c.medical.players[live.player.id].lastMatchDate = c.currentDate;
  }
  if (!a.minutes) return;
  const row = s.stats[live.player.id] ??= { teamId, appearances: 0, minutes: 0, goals: 0, assists: 0, ratingSum: 0, averageRating: 0, yellowCards: 0, redCards: 0 };
  row.appearances++; row.minutes += a.minutes; row.goals += a.goals; row.assists += a.assists; row.ratingSum += live.rating;
  row.averageRating = row.ratingSum / row.appearances; row.yellowCards += a.yellowCards; row.redCards += a.redCards;
  const d = s.discipline[comp.id][live.player.id] ??= { yellowCycle: 0, suspendedGames: 0 };
  d.yellowCycle += a.yellowCards; d.suspendedGames += a.redCards + Math.floor(d.yellowCycle / 3); d.yellowCycle %= 3;
}
function cancelCompetition(c: CalendarCareer, comp: Competition): void {
  const s = c.international!, pending = s.fixtures.filter(f => f.competitionId === comp.id && !s.results[f.id]);
  s.cancellations.push({ competitionId: comp.id, date: c.currentDate, reason: 'Seleção sem onze atletas reais elegíveis; competição encerrada sem campeão.', fixtureIds: pending.map(f => f.id) });
  s.fixtures = s.fixtures.filter(f => f.competitionId !== comp.id || !!s.results[f.id]);
  const state = s.states.find(state => state.competitionId === comp.id)!; state.completed = true; delete state.championId;
}
function simulate(c: CalendarCareer, f: CalendarFixture): void {
  const s = c.international!, comp = s.competitions.find(comp => comp.id === f.competitionId)!;
  if (s.cancellations.some(row => row.competitionId === comp.id)) return;
  const active = activePlayers(c), w = windowAt(c.currentDate)!;
  for (const teamId of [f.homeId, f.awayId]) {
    const team = s.teams.find(team => team.id === teamId)!;
    const eligible = active.filter(p => p.country === team.country && !s.discipline[comp.id][p.id]?.suspendedGames);
    let call = s.callUps.find(call => call.teamId === teamId && call.from === w.from);
    // Replacements are actual country players, assessed fit first on each matchday.
    const ids = selectRoster(c, eligible, c.currentDate, 11, 1);
    if (!call && ids.length) { call = { teamId, playerIds: ids, ...w }; s.callUps.push(call); }
    else if (call) call.playerIds = ids;
  }
  const clubs = nationalTeamClubs(c).filter(club => club.id === f.homeId || club.id === f.awayId).map(club => {
    const call = s.callUps.find(call => call.teamId === club.id && call.from === w.from);
    return { ...club, players: call ? club.players.filter(p => call.playerIds.includes(p.id)) : [] };
  });
  const home = clubs.find(club => club.id === f.homeId)!, away = clubs.find(club => club.id === f.awayId)!;
  if ([home, away].some(club => !viable(club.players, 11, 1))) {
    // No invented score/players or perpetual pending match: an unplayable adapted
    // tournament ends explicitly without a champion; played results stay audited.
    cancelCompetition(c, comp); return;
  }
  let match = startDetailedMatch(home, away, { seed: hash(`${c.origin.seed}:national:${f.id}`), simulationModel: 'attributes-1', competitionId: comp.id,
    homeAI: true, awayAI: true, neutral: true, tacticalRules: 'manager-career-1',
    initialEnergy: Object.fromEntries([...home.players, ...away.players].map(p => [p.id, c.players[p.id].energy])), ...(c.medical ? { medicalContext: medicalContext(c, f, [home, away]) } : {}) });
  while (match.status !== 'finished') match = stepMinute(match);
  // Match staff lookup uses national IDs; medical ownership always stays real.
  for (const team of [match.home, match.away]) for (const live of Object.values(team.players)) if (live.medical?.injury) {
    live.medical.injury.clubId = live.player.clubId;
    for (const event of match.result.events) if (event.injury?.id === live.medical.injury.id) event.injury.clubId = live.player.clubId;
  }
  s.results[f.id] = structuredClone(match.result);
  if (f.tieId && !f.stage.startsWith('group')) {
    const tie = s.states.flatMap(state => state.ties).find(tie => tie.id === f.tieId)!;
    if (tie.fixtureIds.every(id => s.results[id])) {
      const diff = tie.fixtureIds.reduce((sum, id) => { const fixture = s.fixtures.find(item => item.id === id)!;
        return sum + (fixture.homeId === f.homeId ? 1 : -1) * (s.results[id].homeGoals - s.results[id].awayGoals); }, 0);
      if (!diff) s.results[f.id].shootout = resolveShootout(match.home, match.away, hash(`${c.origin.seed}:national-penalties:${f.tieId}`));
    }
  }
  for (const team of [match.home, match.away]) {
    const country = s.teams.find(t => t.id === team.id)!.country;
    for (const p of active.filter(p => p.country === country)) { const d = s.discipline[comp.id][p.id]; if (d?.suspendedGames) d.suspendedGames--; }
    for (const live of Object.values(team.players)) recordPlayer(c, comp, team.id, live);
  }
  collectNationalTeamPerformance(c, match, comp);
}
/** Mutates only the caller's cloned career. No state => no fields, RNG or work. */
export function advanceNationalTeams(c: CalendarCareer): void {
  const s = c.international; if (!s || s.year !== c.seasonYear || !isInternationalWindow(c.currentDate) || s.processedDates.includes(c.currentDate)) return;
  planJune(c); makeCallUps(c);
  for (const f of [...s.fixtures].filter(f => f.date === c.currentDate && !s.results[f.id]).sort((a, b) => compare(a.id, b.id))) simulate(c, f);
  if (s.competitions.length) {
    const before = new Set(s.states.filter(state => state.completed).map(state => state.competitionId));
    const plan = advanceCompetitions({ fixtures: s.fixtures, states: Object.fromEntries(s.states.map(state => [state.competitionId, state])) }, s.competitions, s.results,
      s.year, c.seasonStartDate, c.seasonEndDate, c.origin.seed, { global: true });
    s.fixtures = plan.fixtures; s.states = Object.values(plan.states);
    for (const state of s.states.filter(state => state.completed && !before.has(state.competitionId))) {
      const comp = s.competitions.find(comp => comp.id === state.competitionId)!;
      if (!c.living || comp.format !== 'group-knockout') continue;
      for (const row of Object.values(c.living.performances)) {
        const games = c.living.titleAppearances[row.playerId]?.[JSON.stringify([comp.id, state.championId])] ?? 0;
        const total = s.fixtures.filter(f => f.competitionId === comp.id && [f.homeId, f.awayId].includes(state.championId!)).length;
        if (games) row.titleContribution += (comp.prestige?.value ?? 0) / 1000 * games / Math.max(1, total) * row.averageRating / 10;
      }
    }
  }
  if (isInternationalWindow(c.currentDate)) s.processedDates.push(c.currentDate);
}
export function internationalStarCompetitions(c: CalendarCareer): { prestige: number; reach: 'continental' | 'world' }[] {
  const s = c.international; if (!s) return [];
  return s.competitions.filter(comp => s.fixtures.some(f => f.competitionId === comp.id && !!s.results[f.id])).map(comp => ({
    prestige: comp.prestige?.value ?? 0, reach: comp.prestige?.reach === 'world' ? 'world' : 'continental',
  }));
}
/** Called after ordinary season reset; no minute snapshots cross seasons. */
export function resetNationalTeamsSeason(c: CalendarCareer): void {
  const old = c.international; if (!old || old.year === c.seasonYear) return;
  if (old.fixtures.some(f => !old.results[f.id])) throw new Error('Partidas internacionais pendentes antes da virada.');
  const history = [...old.history, { year: old.year, matches: Object.keys(old.results).length,
    champions: old.states.filter(state => state.championId && !state.competitionId.includes(':friendly:') && !state.competitionId.includes(':friendly-march:')).map(state => ({
      competitionId: state.competitionId, name: old.competitions.find(comp => comp.id === state.competitionId)!.name, championId: state.championId!,
    })) }];
  delete c.international; initializeNationalTeams(c);
  const refreshed = (c as CalendarCareer).international;
  if (refreshed) refreshed.history = history;
}
