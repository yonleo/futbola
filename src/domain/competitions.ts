import type { Club, Competition, Confederation, Standing } from './types';
import type { DetailedResult, LiveTeam } from './detailedTypes';
import type { CalendarFixture, CalendarResult, CompetitionPlan, CupTie, PenaltyShootout } from './competitionTypes';
import { createSchedule } from './game';
import { addDays, competitionDates, isInternationalWindow, validateSeasonWindow } from './dates';
import { clamp, hash, randomStep } from './random';
import { getEffectivePlayerAttributes } from './energy';

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function isPhased(c: Competition): boolean { return c.format === 'group-knockout' || c.format === 'league-phase-knockout'; }
function groupRounds(c: Competition): number { return c.format === 'league-phase-knockout' ? 8 : 3 * ((c.groups?.doubleRound ?? (c.scope !== 'national-team')) ? 2 : 1); }
function knockoutEntrants(c: Competition): number { return c.format === 'league-phase-knockout' ? 16 : c.clubIds.length / 4 * (c.groups?.advancePerGroup ?? 2); }
function phases(c: Competition): number { return Math.ceil(Math.log2(isPhased(c) ? knockoutEntrants(c) : c.clubIds.length)); }
function legs(c: Competition, stage: number): number { return stage === phases(c) ? c.cup?.finalLegs ?? c.cup?.legs ?? 1 : c.cup?.legs ?? 1; }
function dateCount(c: Competition): number {
  return (isPhased(c) ? groupRounds(c) + (c.format === 'league-phase-knockout' ? 2 : 0) : 0) + (c.format === 'cup' || isPhased(c) ? Array.from({ length: phases(c) }, (_, i) => legs(c, i + 1)).reduce((a, b) => a + b, 0)
    : (c.clubIds.length + c.clubIds.length % 2 - 1) * (c.doubleRound ? 2 : 1));
}
function stageOffset(c: Competition, stage: number): number { return (isPhased(c) ? groupRounds(c) + (c.format === 'league-phase-knockout' ? 2 : 0) : 0) + Array.from({ length: stage - 1 }, (_, i) => legs(c, i + 1)).reduce((a, b) => a + b, 0); }
function validateCompetitions(competitions: Competition[]): void {
  if (!competitions.length || competitions.length > 160 || new Set(competitions.map(c => c.id)).size !== competitions.length) throw new Error('Competições inválidas.');
  const membership = new Map<string, Competition[]>();
  for (const c of competitions) {
    if (!c.id || ['__proto__', 'constructor', 'prototype'].includes(c.id) || c.clubIds.length < 2 || c.clubIds.length > 64 || new Set(c.clubIds).size !== c.clubIds.length) throw new Error('Participantes inválidos.');
    if (!['club', 'national-team'].includes(c.scope ?? 'club') || !['league', 'cup', 'group-knockout', 'league-phase-knockout'].includes(c.format ?? 'league')) throw new Error('Formato ou seleções ainda não implementado para jogar.');
    if ((c.format === 'cup' || isPhased(c)) && (!c.cup || ![1, 2].includes(c.cup.legs) || (c.cup.finalLegs !== undefined && ![1, 2].includes(c.cup.finalLegs)) || c.promotionSlots || c.relegationSlots)) throw new Error('Regulamento de copa inválido.');
    if (c.format !== 'cup' && !isPhased(c) && c.cup) throw new Error('Regras de copa exigem formato cup.');
    if (c.format === 'group-knockout' && (c.clubIds.length % 4 || (c.groups && (c.groups.size !== 4 || ![1, 2].includes(c.groups.advancePerGroup ?? 2))))) throw new Error('Grupos exigem quatro participantes e uma ou duas vagas.');
    if (c.format === 'league-phase-knockout' && (c.clubIds.length !== 36 || (c.leaguePhase && c.leaguePhase.matchesPerClub !== 8))) throw new Error('Fase de liga exige 36 participantes e oito adversários.');
    if (c.format !== 'group-knockout' && c.groups || c.format !== 'league-phase-knockout' && c.leaguePhase) throw new Error('Metadados de fase incompatíveis.');
    for (const id of c.clubIds) membership.set(id, [...(membership.get(id) ?? []), c]);
  }
  for (const entries of membership.values()) if (entries.length > 1 && (entries.some(c => !c.format) && !entries.some(c => c.generated) || entries.filter(c => c.scope !== 'national-team' && (c.format ?? 'league') === 'league').length > 1)) throw new Error('Participação compartilhada exige calendário explícito e ligas disjuntas.');
}
/** Reserves every possible cup participant for every future stage date. */
export interface CompetitionPlanningOptions { global?: boolean }
function validateDates(competitions: Competition[], year: number, start: string, end: string, options: CompetitionPlanningOptions = {}): Map<string, string[]> {
  validateSeasonWindow(start, end);
  const dates = new Map<string, string[]>(), occupied = new Set<string>();
  const ordered = [...competitions].sort((a,b) => options.global ? Number(Boolean(a.generated)) - Number(Boolean(b.generated)) || compare(a.id,b.id) : compare(a.id,b.id));
  for (const c of ordered) {
    const count = dateCount(c);
    let list: string[];
    if (options.global && (c.generated || isPhased(c)) && !c.schedule?.dates) {
      let first = c.schedule?.startDate ?? `${year}-02-01`;
      if (first < start) first = start;
      first = addDays(first, (3 - new Date(`${first}T00:00:00Z`).getUTCDay() + 7) % 7);
      list = Array.from({length:count},(_,i) => addDays(first, i * (c.schedule?.intervalDays ?? 7)));
    } else list = competitionDates(c, year, start, end, count);
    const schedule = c.format === 'cup' || isPhased(c) ? undefined : createSchedule(c.clubIds, c.doubleRound);
    const actual: string[] = [];
    for (let i=0;i<list.length;i++) {
      const participants = schedule ? schedule.filter(f => f.round === i+1).flatMap(f => [f.homeId,f.awayId]) : c.clubIds;
      let date = list[i];
      const flexible = options.global && !c.schedule?.dates;
      if (flexible && i && date <= actual[i-1]) date = addDays(actual[i-1],1);
      const conflict = () => participants.some(club => occupied.has(JSON.stringify([club,date]))) || (Boolean(options.global) && c.scope !== 'national-team' && isInternationalWindow(date));
      if (flexible) while (date <= end && conflict()) date = addDays(date,1);
      if (date < start || date > end) throw new Error('Data da competição fora da temporada.');
      if (conflict()) throw new Error(`Calendário sobreposto ou janela internacional: ${c.id} na data ${date}.`);
      actual.push(date);
      for (const club of participants) occupied.add(JSON.stringify([club,date]));
    }
    dates.set(c.id, actual);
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
export function buildCompetitionPlan(competitions: Competition[], seasonYear: number, startDate: string, endDate: string, seed: number, options: CompetitionPlanningOptions = {}): CompetitionPlan {
  validateCompetitions(competitions);
  const dates = validateDates(competitions, seasonYear, startDate, endDate, options);
  const plan: CompetitionPlan = { fixtures: [], states: {} };
  for (const c of [...competitions].sort((a, b) => compare(a.id, b.id))) {
    plan.states[c.id] = { competitionId: c.id, stage: 1, completed: false, ties: [] };
    if (isPhased(c)) {
      buildPhasedCompetition(plan, c, dates.get(c.id)!, seasonYear, seed);
    } else if (c.format === 'cup') {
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
export function advanceCompetitions(plan: CompetitionPlan, competitions: Competition[], results: Record<string, DetailedResult>, seasonYear: number, startDate: string, endDate: string, seed: number, options: CompetitionPlanningOptions = {}): CompetitionPlan {
  validateCompetitions(competitions);
  const dates = validateDates(competitions, seasonYear, startDate, endDate, options);
  const next = structuredClone(plan);
  void seed; // The initial draw is fixed; later stages never redraw.
  for (const c of competitions) {
    const state = next.states[c.id];
    if (!state || state.competitionId !== c.id) throw new Error('Estado da competição ausente.');
    if (state.completed) continue;
    if (isPhased(c)) {
      const existing = new Set(next.fixtures.map(f=>f.id));
      const phaseDates = state.reservedDates ?? dates.get(c.id)!;
      advancePhasedCompetition(next, c, results, phaseDates, seasonYear);
      if(options.global){
        const added=next.fixtures.filter(f=>f.competitionId===c.id&&!existing.has(f.id));
        let after=next.fixtures.filter(f=>f.competitionId===c.id&&results[f.id]).map(f=>f.date).sort().at(-1);
        for(const round of [...new Set(added.map(f=>f.round))].sort((a,b)=>a-b)){
          const fixtures=added.filter(f=>f.round===round);
          let date=fixtures[0].date;
          if(after&&date<=after)date=addDays(after,1);
          const conflict=()=> (c.scope!=='national-team'&&isInternationalWindow(date)) || next.fixtures.some(f=>!added.includes(f)&&f.date===date&&[f.homeId,f.awayId].some(id=>c.clubIds.includes(id))) || competitions.some(other=>other.id!==c.id&&other.clubIds.some(id=>c.clubIds.includes(id))&&(next.states[other.id]?.reservedDates??dates.get(other.id)??[]).includes(date));
          while(date<=endDate&&conflict())date=addDays(date,1);
          if(date>endDate)throw new Error('Nova fase fora da temporada após adiamento.');
          for(const f of fixtures)f.date=date;
          if(state.reservedDates)state.reservedDates[round-1]=date;
          after=date;
        }
      }
      continue;
    }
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
function shuffled(ids: readonly string[], seed: number): string[] {
  const result = [...ids]; let rng = seed;
  for (let i = result.length - 1; i > 0; i--) {
    const step = randomStep(rng); rng = step.state;
    const j = Math.floor(step.value * (i + 1)); [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Four seeded pots; every club faces two opponents from each pot, four at home. */
function leaguePhaseRounds(pots: string[][]): { homeId: string; awayId: string }[][] {
  const ids = Array.from({length: 9}, (_, i) => pots.map(pot => pot[i])).flat();
  // Fixed verified factorization of the circulant +/-1..4 graph on 36 indices.
  // Only pot permutations depend on the seed: no unbounded matching search on the UI thread.
  const rounds = [
    [[0,2],[24,25],[4,8],[32,33],[20,21],[28,29],[12,16],[1,5],[9,13],[18,19],[30,31],[22,23],[34,35],[6,10],[26,27],[15,17],[11,14],[3,7]],
    [[0,4],[8,12],[24,26],[28,32],[13,16],[33,1],[25,29],[9,11],[21,22],[14,17],[30,34],[2,5],[7,10],[15,18],[19,20],[23,27],[3,6],[31,35]],
    [[0,3],[24,27],[32,35],[20,22],[28,30],[29,33],[5,8],[1,4],[25,26],[9,12],[17,18],[21,23],[10,13],[14,16],[2,6],[7,11],[15,19],[31,34]],
    [[0,1],[4,7],[5,9],[17,20],[10,12],[14,18],[30,32],[22,24],[34,2],[6,8],[26,28],[15,16],[19,21],[27,29],[11,13],[35,3],[23,25],[31,33]],
    [[16,17],[8,9],[4,5],[32,34],[28,31],[12,13],[29,30],[33,0],[25,27],[21,24],[10,11],[14,15],[18,20],[2,3],[6,7],[19,22],[35,1],[23,26]],
    [[16,18],[8,11],[4,6],[32,0],[20,24],[12,15],[13,14],[29,31],[5,7],[33,34],[1,3],[25,28],[9,10],[17,21],[22,26],[19,23],[27,30],[35,2]],
    [[16,19],[8,10],[24,28],[20,23],[12,14],[13,17],[29,32],[5,6],[33,35],[1,2],[21,25],[18,22],[34,0],[26,30],[7,9],[27,31],[11,15],[3,4]],
    [[16,20],[13,15],[17,19],[10,14],[18,21],[30,33],[22,25],[34,1],[2,4],[6,9],[26,29],[7,8],[27,28],[11,12],[35,0],[23,24],[3,5],[31,32]],
  ];
  return rounds.map(matches=>matches.map(([home,away])=>({homeId:ids[home],awayId:ids[away]})));
}
function buildPhasedCompetition(plan: CompetitionPlan, c: Competition, dates: string[], year: number, seed: number): void {
  const state = plan.states[c.id];
  state.reservedDates = [...dates];
  const entrants = shuffled(c.clubIds, hash(`${seed}:${year}:${c.id}:groups`));
  if (c.format === 'league-phase-knockout') {
    // Input order is the qualification strength order; only positions within a pot are shuffled.
    const pots = Array.from({length:4}, (_, i) => shuffled(c.clubIds.slice(i*9,i*9+9), hash(`${seed}:${year}:${c.id}:pot:${i}`)));
    state.phase = 'league-phase'; state.leaguePhase = {pots};
    for (const [round, matches] of leaguePhaseRounds(pots).entries()) for (const f of matches) {
      plan.fixtures.push({...f,id:`s${year}/${c.id}/lp${round+1}:${f.homeId}:${f.awayId}`,competitionId:c.id,date:dates[round],round:round+1,stage:'league-phase'});
    }
  } else {
    state.phase = 'groups'; state.groups = [];
    for (let i=0;i<entrants.length;i+=4) {
      const group = {id:String.fromCharCode(65+i/4),clubIds:entrants.slice(i,i+4)};
      state.groups.push(group);
      for (const f of createSchedule(group.clubIds,c.groups?.doubleRound ?? c.scope !== 'national-team')) {
        plan.fixtures.push({...f,id:`s${year}/${c.id}/group${group.id}-r${f.round}:${f.homeId}:${f.awayId}`,competitionId:c.id,date:dates[f.round-1],stage:'group',group:group.id});
      }
    }
  }
}
export function competitionGroupStandings(c: Competition, plan: CompetitionPlan, results: Record<string,DetailedResult>): {id:string;standings:Standing[]}[] {
  return (plan.states[c.id]?.groups ?? []).map(group => ({id:group.id,standings:leagueStandings({...c,clubIds:group.clubIds},plan.fixtures.filter(f=>f.group===group.id && f.stage==='group'),results)}));
}
export function leaguePhaseQualification(c: Competition, fixtures: readonly CalendarFixture[], results: Record<string,DetailedResult>): {standings:Standing[];direct:string[];playoffs:string[];eliminated:string[]} {
  const standings=leagueStandings(c,fixtures.filter(f=>f.stage==='league-phase'),results), ids=standings.map(r=>r.clubId);
  return {standings,direct:ids.slice(0,8),playoffs:ids.slice(8,24),eliminated:ids.slice(24)};
}
function resolveTies(plan: CompetitionPlan, ties: CupTie[], results: Record<string,DetailedResult>): string[] | undefined {
  if(ties.some(t=>t.fixtureIds.some(id=>!results[id])))return;
  return ties.map(tie=>{
    if(!tie.fixtureIds.length)return tie.winnerId!;
    let difference=0;
    for(const id of tie.fixtureIds){const f=plan.fixtures.find(f=>f.id===id);if(!f||f.tieId!==tie.id)throw new Error('Confronto inconsistente.');const r=results[id];score(r);difference+=(f.homeId===tie.homeId?1:-1)*(r.homeGoals-r.awayGoals);}
    if(difference)tie.winnerId=difference>0?tie.homeId:tie.awayId;
    else {const id=tie.fixtureIds.at(-1)!,f=plan.fixtures.find(f=>f.id===id)!,pens=(results[id] as CalendarResult).shootout;
      if(!pens)throw new Error('Empate agregado exige disputa de pênaltis na última partida.');
      if(![pens.homeGoals,pens.awayGoals].every(n=>Number.isSafeInteger(n)&&n>=0)||pens.homeGoals===pens.awayGoals||pens.winnerId!==(pens.homeGoals>pens.awayGoals?f.homeId:f.awayId))throw new Error('Vencedor dos pênaltis inconsistente.');
      tie.winnerId=pens.winnerId;
    }
    return tie.winnerId;
  });
}
function advancePhasedCompetition(plan: CompetitionPlan,c: Competition,results:Record<string,DetailedResult>,dates:string[],year:number):void {
  const state=plan.states[c.id];
  if(state.phase==='groups'||state.phase==='league-phase'){
    const first=plan.fixtures.filter(f=>f.competitionId===c.id&&(f.stage==='group'||f.stage==='league-phase'));
    if(!first.every(f=>results[f.id]))return;
    if(state.phase==='league-phase'){
      const q=leaguePhaseQualification(c,first,results);state.directQualifiers=q.direct;state.playoffQualifiers=q.playoffs;state.phase='playoffs';state.stage=0;
      for(let i=0;i<8;i++){
        const homeId=q.playoffs[15-i],awayId=q.playoffs[i],tie:CupTie={id:`s${year}/${c.id}/playoff${i+1}`,competitionId:c.id,stage:0,homeId,awayId,fixtureIds:[]};
        for(let leg=1;leg<=2;leg++){const home=leg===1?homeId:awayId,away=leg===1?awayId:homeId,id=`${tie.id}-l${leg}:${home}:${away}`;tie.fixtureIds.push(id);plan.fixtures.push({id,competitionId:c.id,date:dates[7+leg],round:8+leg,stage:'playoffs',homeId:home,awayId:away,tieId:tie.id,leg});}
        state.ties.push(tie);
      }
    }else{
      const tables=competitionGroupStandings(c,plan,results), count=c.groups?.advancePerGroup??2;
      // Pair winners against runners-up of adjacent groups, with deterministic byes when needed.
      const entrants:string[]=[];
      for(let i=0;i<tables.length;i+=2){const a=tables[i].standings,b=tables[i+1]?.standings;
        if(b){entrants.push(a[0].clubId,b[count===2?1:0].clubId);if(count===2)entrants.push(b[0].clubId,a[1].clubId);}
        else entrants.push(...a.slice(0,count).map(r=>r.clubId));}
      if(entrants.length===1){state.completed=true;state.championId=entrants[0];return;}
      state.phase='knockout';cupStage(plan,c,entrants,1,dates,year);
    }
    return;
  }
  const ties=state.ties.filter(t=>t.stage===state.stage), winners=resolveTies(plan,ties,results);
  if(!winners)return;
  if(state.phase==='playoffs'){
    const entrants=state.directQualifiers!.flatMap((id,i)=>[id,winners[7-i]]);state.phase='knockout';cupStage(plan,c,entrants,1,dates,year);
  }else if(winners.length===1){state.completed=true;state.championId=winners[0];}
  else cupStage(plan,c,winners,state.stage+1,dates,year);
}

const CONFEDERATIONS: Record<Confederation,string> = {
  CONMEBOL:'ARG BOL BRA CHI COL ECU PAR PER URU VEN',
  UEFA:'ALB AND ARM AUT AZE BEL BIH BLR BUL CRO CYP CZE DEN ENG ESP EST FIN FRA FRO GEO GER GIB GRE HUN IRL ISL ISR ITA KVX KAZ LIE LTU LUX LVA MDA MKD MLT MNE NED NIR NOR POL POR ROU RUS SCO SMR SRB SUI SVK SVN SWE TUR UKR WAL',
  AFC:'AUS CHN HKG IDN IND IRN IRQ JOR JPN KOR KSA KUW LBN MAS MYA OMA PHI PRK QAT SGP SYR THA TJK UAE UZB VIE',
  CAF:'ALG ANG CGO CIV CMR COD EGY ETH GHA GUI LBY MAR MLI MOZ NGA RSA SDN SEN TAN TUN UGA ZAM ZIM',
  CONCACAF:'BLZ CAN CRC CUB DOM GUA HAI HON JAM MEX NCA PAN SLV TRI USA',OFC:'FIJ NCL NZL PNG SOL TAH VAN',
};
export function countryConfederation(country:string):Confederation|undefined {
  return (Object.keys(CONFEDERATIONS) as Confederation[]).find(region=>CONFEDERATIONS[region].split(' ').includes(country));
}
export function buildContinentalCompetitions(baseCompetitions:Competition[],clubs:Club[],year:number,seed:number,previous?:{competitions:Competition[];fixtures:CalendarFixture[];results:Record<string,DetailedResult>;champions?:Record<string,string>}):Competition[]{
  const generated:Competition[]=[], available=new Map(clubs.map(c=>[c.id,c]));
  const strength=(a:Club,b:Club)=>b.reputation-a.reputation||compare(a.id,b.id);
  const size=(n:number)=>[32,24,16,8,4].find(v=>v<=n)??0;
  function add(id:string,name:string,ids:string[],prestige:number,kind:NonNullable<Competition['prestige']>['kind'],metadata:Partial<Competition>={}){
    if(ids.length<2)return;
    generated.push({id:`global:${id}`,name,season:year,tier:1,selection:'Formato adaptado aos clubes e países carregados; não regulamento oficial',promotionSlots:0,relegationSlots:0,clubIds:ids,doubleRound:false,scope:'club',format:'group-knockout',groups:{size:4,advancePerGroup:2,doubleRound:true},cup:{legs:2,finalLegs:1},generated:'continental-1',prestige:{kind,value:prestige,reach:'continental'},...metadata});
  }
  for(const region of Object.keys(CONFEDERATIONS) as Confederation[]){
    if(region==='OFC')continue;
    const regional=clubs.filter(c=>countryConfederation(c.country)===region).sort(strength);
    if(regional.length<4)continue;
    const priority:string[]=[];
    if(previous){
      for(const comp of previous.competitions.filter(c=>c.generated==='continental-1'||c.format==='cup')){const winner=previous.champions?.[comp.id];if(winner&&regional.some(c=>c.id===winner))priority.push(winner);}
      const tables=previous.competitions.filter(c=>(c.format??'league')==='league'&&c.scope!=='national-team').map(c=>({comp:c,table:leagueStandings(c,previous.fixtures,previous.results)})).sort((a,b)=>a.comp.tier-b.comp.tier||compare(a.comp.id,b.comp.id));
      for(let rank=0;rank<64;rank++)for(const {table}of tables){const row=table[rank];if(row?.played&&regional.some(c=>c.id===row.clubId))priority.push(row.clubId);}
    }
    const ranked=[...new Set([...priority,...regional.map(c=>c.id)])];
    const firstSize=region==='UEFA'&&ranked.length>=36?36:size(ranked.length),primary=ranked.slice(0,firstSize),rest=ranked.slice(firstSize),secondSize=size(rest.length);
    const uefa=region==='UEFA',south=region==='CONMEBOL';
    add(`${region.toLowerCase()}:primary`,uefa?'Champions League':south?'Libertadores':`${region} — campeonato continental`,primary,uefa?920:850,uefa?'champions':'libertadores',{region,continental:'primary',...(firstSize===36?{format:'league-phase-knockout',groups:undefined,leaguePhase:{matchesPerClub:8}}:{})});
    if((uefa||south)&&secondSize)add(`${region.toLowerCase()}:secondary`,uefa?'Europa League':'Sul-Americana',rest.slice(0,secondSize),uefa?760:720,'secondaryContinental',{region,continental:'secondary'});
  }
  if(previous){
    const champions=[...new Set(previous.competitions.filter(c=>c.generated==='continental-1').flatMap(c=>{const id=previous.champions?.[c.id];return id&&available.has(id)?[id]:[];}))].sort((a,b)=>strength(available.get(a)!,available.get(b)!));
    if(champions.length>=2){
      const cup={format:'cup' as const,groups:undefined,cup:{legs:1 as const},prestige:{kind:'intercontinental' as const,value:950,reach:'world' as const}};
      add('intercontinental','Copa Intercontinental',champions.slice(0,8),950,'intercontinental',{...cup,generated:'intercontinental-1'});
      if((year-2029)%4===0)add('superworld','Supermundial',champions.slice(0,32),1000,'superworld',{...cup,generated:'superworld-1',prestige:{kind:'superworld',value:1000,reach:'world'}});
    }
  }
  if(baseCompetitions.length+generated.length>160)throw new Error('Competições geradas excedem o limite de 160.');
  void seed; // Ties in qualification are stable IDs; seeded draws occur in the plan.
  return generated;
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
    const preferred = players.findIndex(p => p.id === team.setPieceTakers?.penalty);
    if (preferred > 0) players.unshift(players.splice(preferred, 1)[0]);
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
