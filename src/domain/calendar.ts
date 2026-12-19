
import type { CalendarCareer, CalendarOptions, CalendarActor, CalendarMatchday, CalendarPauseReason, CalendarTransition, CalendarEvent } from './calendarTypes';
import type { Dataset, ModernDataset, Club, Player } from './types';
import type { MatchCommand } from './detailedTypes';
import { autoLineup, validateLineup } from './game';
import { DEFAULT_TACTICS, validateTactics, validateGridTactics, hasGridTactics } from './tactics';
import { autoLineupForFormation } from './formations';
import { initializeProfessional, addProfessionalHuman, professionalMatch, professionalDay, professionalPause } from './managerCareer';
import { employedManagers } from './calendarTypes';
import { ATTRIBUTE_NAMES, calculateOverall, getPlayerAttributes } from './attributes';
import { developPlayer, TRAINING_FOCI, type TrainingFocus } from './development';
import { recoverPlayerEnergy } from './energy';
import { hash, random } from './random';
import { initializeStaff, staffFor, staffAttribute, staffDaily } from './staff';
import { injuryStatus, advanceMedicalRecord, rollInjury, applyInjury, authorizeSacrifice } from './injuries';
import { initializeMarket, marketProjectedClubs, contractWages, marketValue } from './contracts';
import { processMarketDay, recordMarketMinutes } from './negotiation';
import { planAIMarket } from './aiMarket';
import { mentoringAllowed } from './satisfaction';
import { initializeLivingClub, collectLivingPerformance, settleLivingSeason, prepareHumanCommercial } from './commercial';
import { mentorshipMultiplier, starOffFieldMultiplier } from './stars';
import { addDays, daysBetween, isValidDate, validateSeasonWindow } from './dates';
import { buildCompetitionPlan, advanceCompetitions, resolveShootout, buildContinentalCompetitions } from './competitions';
import { initializeNationalTeams, advanceNationalTeams, onInternationalDuty } from './nationalTeams';
import { startDetailedMatch } from './matchEngine';
import { decideRound, finishRound, stepMinute, resumeRound } from './roundSimulator';
import { playerSalary, playerValue } from './management';
import { createCalendarEconomy, calendarCash, calendarEntry, calendarMoney, closeCalendarMonth, calendarMatchEconomy, calendarCompetitionPrizes, setCalendarCapacityState, completeStadiumProjects } from './calendarEconomy';

export type { CalendarCareer, CalendarOptions, CalendarActor, CalendarMatchday, CalendarPauseReason } from './calendarTypes';

export const isCalendarCareer = (value: unknown): value is CalendarCareer => !!value && typeof value === 'object' && 'architectureVersion' in value && value.architectureVersion === 'calendar-1';
const precise = (n: number) => Math.round(n * 1e6) / 1e6;
function manager(c: CalendarCareer, actor: CalendarActor) {
  const m = employedManagers(c).find(m => m.id === actor?.managerId && m.clubId === actor.clubId);
  if (!m)
    throw new Error('Treinador não autorizado.');
  return m;
}
export function appendCalendarTransition(c: CalendarCareer, t: CalendarTransition): CalendarCareer {
  let seasonStart = c.transitions.length - 1;
  while (seasonStart >= 0 && c.transitions[seasonStart].type !== 'nextSeason') seasonStart--;
  if (c.transitions.length - seasonStart - 1 >= 20000)
    throw new Error('Limite de transições atingido.');
  if (c.market) {
    const deals = c.market.signedDeals.filter(d=>d.signedSequence===c.transitions.length);
    if (deals.length) t = {...t,marketDeals:structuredClone(deals)};
  }
  c.transitions.push(structuredClone(t));
  return c;
}
function assertNoDecision(c: CalendarCareer) {
  if (calendarPauseReason(c)?.type === 'decision')
    throw new Error('Confirme o evento pendente antes de continuar.');
}

export function createCalendarCareer(dataset: Dataset | ModernDataset, clubId: string, seed: number, name = 'Treinador solo', options: CalendarOptions = {
}, rulesVersion?: CalendarCareer['origin']['rulesVersion']): CalendarCareer {
  if (rulesVersion !== undefined && rulesVersion !== 'living-club-1' && rulesVersion !== 'market-contracts-1' && rulesVersion !== 'manager-career-1' && rulesVersion !== 'staff-injuries-1' && rulesVersion !== 'global-competitions-1' && rulesVersion !== 'ux-stadium-setpieces-1') throw new Error('Regras da carreira inválidas.');
  const competitions = structuredClone(dataset.competitions ?? (dataset.schemaVersion === 1 ? [{
    ...dataset.competition,
    tier: 1,
    promotionSlots: 0,
    relegationSlots: 0,
    clubIds: dataset.clubs.map(c => c.id)
  }] : []));
  const year = options.seasonYear ?? competitions[0]?.season ?? 2027, start = options.seasonStartDate ?? `${year}-01-01`, end = options.seasonEndDate ?? `${year}-12-31`;
  validateSeasonWindow(start, end);
  if (!Number.isInteger(year) || year < 1900 || year > 3000 || start.slice(0, 4) !== String(year) || end.slice(0, 4) !== String(year))
    throw new Error('Ano da temporada inválido.');
  const preseasonEndDate = options.preseasonEndDate ?? (start > `${year}-01-13` ? start : `${year}-01-13`);
  const transferWindows = structuredClone(options.transferWindows ?? [{
    start: `${year}-01-01`,
    end: `${year}-01-31`
  }, {
    start: `${year}-07-01`,
    end: `${year}-07-31`
  }]);
  for (const w of transferWindows)
    if (!isValidDate(w.start) || !isValidDate(w.end) || w.start > w.end || w.start.slice(0, 4) !== String(year) || w.end.slice(0, 4) !== String(year))
      throw new Error('Janela de transferências inválida.');
  if (!isValidDate(preseasonEndDate) || preseasonEndDate < start || preseasonEndDate > end)
    throw new Error('Pré-temporada inválida.');
  const events = structuredClone(options.events ?? []);
  if (new Set(events.map(e => e.id)).size !== events.length || events.some(e => !e.id || e.id.length > 200 || ['__proto__', 'prototype', 'constructor'].includes(e.id) || !e.label || e.label.length > 500 || !isValidDate(e.date) || e.date < start || e.date > end || typeof e.requiresDecision !== 'boolean'))
    throw new Error('Eventos inválidos.');
  if (!name.trim() || name.length > 200 || !Number.isFinite(seed))
    throw new Error('Treinador ou semente inválidos.');
  const clubs = structuredClone(dataset.clubs), club = clubs.find(c => c.id === clubId);
  if (!club || !competitions.some(c => c.clubIds.includes(clubId)))
    throw new Error('Clube não participante.');
  const ids = clubs.flatMap(c => c.players.map(p => p.id));
  const entityIds = [...clubs.map(c => c.id), ...ids, ...competitions.map(c => c.id)];
  if (entityIds.some(id => typeof id !== 'string' || !id.length || id.length > 200 || ['__proto__', 'prototype', 'constructor'].includes(id)))
    throw new Error('IDs de entidades devem ter de 1 a 200 caracteres seguros.');
  // Reserve the largest supported phase/tie prefix, including future cup rounds.
  for (const competition of competitions) {
    const longest = [...competition.clubIds].sort((a, b) => b.length - a.length);
    const prefix = competition.format === 'cup' ? 'cup5-t16-l2:' : 'r62:';
    if (`s${year}/${competition.id}/${prefix}${longest[0]}:${longest[1]}`.length > 512)
      throw new Error('IDs derivados de partidas excedem 512 caracteres.');
  }
  if (new Set(clubs.map(c => c.id)).size !== clubs.length || new Set(ids).size !== ids.length || clubs.some(c => c.players.some(p => p.clubId !== c.id)))
    throw new Error('Identidades inconsistentes.');
  for (const c of clubs)
    autoLineup(c);
  const humanManagers = [{
    id: 'manager-1',
    name: name.trim(),
    clubId
  }], normalized: Required<CalendarOptions> = {
    seasonYear: year,
    seasonStartDate: start,
    seasonEndDate: end,
    preseasonEndDate,
    transferWindows,
    events
  };
  const global = rulesVersion === 'global-competitions-1' || rulesVersion === 'ux-stadium-setpieces-1';
  const generated = global ? buildContinentalCompetitions(competitions, clubs, year, seed >>> 0) : [];
  const activeCompetitions = [...competitions, ...generated];
  const plan = buildCompetitionPlan(activeCompetitions, year, start, end, seed >>> 0, global ? {global:true} : undefined), players = Object.fromEntries(ids.map(id => [id, {
    energy: 100,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    suspendedGames: 0,
    yellowCycle: 0
  }]));
  const career: CalendarCareer = {
    schemaVersion: 4,
    architectureVersion: 'calendar-1',
    engineVersion: 'detailed-1',
    simulationModel: 'attributes-1',
    origin: {
      clubs,
      source: structuredClone(dataset.source),
      competitions,
      seed: seed >>> 0,
      humanManagers: structuredClone(humanManagers),
      options: normalized,
      ...(rulesVersion ? { rulesVersion } : {})
    },
    seasonYear: year,
    currentDate: start,
    seasonStartDate: start,
    seasonEndDate: end,
    fixtures: plan.fixtures,
    competitionStates: Object.values(plan.states),
    results: {
    },
    players,
    disciplineByCompetition: Object.fromEntries(activeCompetitions.map(c => [c.id, Object.fromEntries((global ? clubs.filter(club=>c.clubIds.includes(club.id)).flatMap(club=>club.players.map(p=>p.id)) : ids).map(id => [id, {
      suspendedGames: 0,
      yellowCycle: 0
    }]))])),
    humanManagers,
    managerStates: {
      'manager-1': {
        lineup: autoLineup(club),
        tactics: {
          ...DEFAULT_TACTICS
        },
        trainingFocus: 'balanced'
      }
    },
    attributeDevelopment: {
      model: 'attributes-1',
      focus: 'balanced',
      players: Object.fromEntries(clubs.flatMap(c => c.players.map(p => [p.id, {
        attributes: {
          ...getPlayerAttributes(p)
        },
        lastDelta: {
        },
        overallDelta: 0
      }])))
    },
    management: {
      economy: createCalendarEconomy(clubs),
      watchlist: [],
      transfers: [],
      ratingTotals: {
      }
    },
    acknowledgedEvents: [],
    transitions: []
  };
  if (rulesVersion) initializeLivingClub(career);
  if (rulesVersion === 'market-contracts-1' || rulesVersion === 'manager-career-1' || rulesVersion === 'staff-injuries-1' || global) initializeMarket(career);
  if (rulesVersion === 'manager-career-1' || rulesVersion === 'staff-injuries-1' || global) initializeProfessional(career);
  if (rulesVersion === 'staff-injuries-1' || global) { initializeStaff(career); career.medical={model:'staff-injuries-1',players:Object.fromEntries(ids.map(id=>[id,{history:[]}]))}; }
  if (global) { career.global={model:'global-competitions-1',competitions:generated,postponements:[]}; initializeNationalTeams(career); }
  if (rulesVersion === 'ux-stadium-setpieces-1') career.stadiumProjects = [];
  return career;
}

export const calendarBaseClubs = (c: CalendarCareer) => c.seasonState?.baseClubs ?? c.origin.clubs;
export const calendarCompetitions = (c: CalendarCareer) => c.seasonState?.competitions ?? (c.global ? [...c.origin.competitions,...c.global.competitions] : c.origin.competitions);
export const calendarOptions = (c: CalendarCareer) => c.seasonState?.options ?? c.origin.options;
export const calendarFinancialPlayers = (c: CalendarCareer): Map<string, Player> => new Map([
  ...c.origin.clubs.flatMap(x => x.players.map(p => [p.id, p] as const)),
  ...Object.entries(c.seasonState?.financialPlayers ?? {})
]);

export function calendarCurrentClubs(c: CalendarCareer, cutoff?: {
  date: string;
  sequence?: number;
}): Club[] {
  if (cutoff && cutoff.date < c.seasonStartDate)
    throw new Error('Consulte o histórico compacto para temporadas anteriores.');
  let clubs = calendarBaseClubs(c).map(x => ({
    ...x,
    players: [...x.players]
  }));
  if (c.market) clubs = marketProjectedClubs(c, clubs, cutoff);
  for (const t of c.market ? [] : c.management.transfers) {
    if (t.date < c.seasonStartDate) continue;
    if (cutoff && (t.date > cutoff.date || t.date === cutoff.date && t.sequence > (cutoff.sequence ?? Number.MAX_SAFE_INTEGER)))
      continue;
    const from = clubs.find(x => x.id === t.from)!, to = clubs.find(x => x.id === t.to)!, index = from.players.findIndex(p => p.id === t.playerId);
    if (index < 0 || !to)
      throw new Error('Propriedade inconsistente.');
    const [p] = from.players.splice(index, 1);
    to.players.push({
      ...p,
      clubId: to.id
    });
  }
  return clubs.map(club => ({
    ...club,
    reputation: c.living ? c.living.clubs[club.id].reputation.value / 10 : c.management.economy.clubs[club.id].reputation,
    capacity: c.management.economy.clubs[club.id].stadiumCapacity,
    players: club.players.map(p => {
      const attributes = c.attributeDevelopment.players[p.id].attributes;
      return {
        ...p,
        individualAttributes: {
          ...attributes
        },
        overall: calculateOverall(attributes, p.position),
        ...(c.living ? { starStatus: c.living.stars[p.id]?.level ?? 'none' } : {})
      };
    })
  }));
}

export function calendarNextFixture(c: CalendarCareer, clubId = c.humanManagers[0].clubId) {
  return c.fixtures.filter(f => clubId !== null && !c.results[f.id] && [f.homeId, f.awayId].includes(clubId)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
}

export function calendarSeasonCompleted(c: CalendarCareer): boolean {
  return c.competitionStates.every(s=>s.completed) && (!c.international || c.international.states.every(s=>s.completed));
}
export function calendarPauseReason(c: CalendarCareer): CalendarPauseReason | null {
  const careerDecision = c.professional ? professionalPause(c) : null;
  if (careerDecision) return careerDecision;
  if (c.professional) {
    for (const n of c.market?.negotiations ?? []) {
      const clubId = n.stage === 'human_seller' ? n.sellerClubId : n.stage === 'counter' || n.stage === 'auction' && n.auctionCanImprove && !n.improved && !!n.warningDeadline && c.currentDate < n.warningDeadline ? n.buyerClubId : null;
      const ownerId = n.stage === 'human_seller' ? n.sellerManagerId : n.buyerManagerId;
      const human = c.humanManagers.find(m=>m.clubId !== null && m.clubId === clubId && m.id === ownerId);
      if (human) return {type:'decision',date:c.currentDate,label:'Negociação aguardando decisão.',eventId:`negotiation:${n.id}`,managerId:human.id,decisionKind:'market'};
    }
  }
  const notice = c.market?.notices.find(n => n.date <= c.currentDate && c.humanManagers.some(m => m.clubId === n.clubId && (!c.professional || n.managerId === m.id)) && !c.acknowledgedEvents.includes(n.id));
  if (notice) return {type:'decision',date:c.currentDate,label:notice.label,eventId:notice.id,...(c.professional ? {managerId:c.humanManagers.find(m=>m.clubId===notice.clubId)!.id,decisionKind:undefined} : {})};
  const postponed=c.global?.postponements.find(p=>p.from<=c.currentDate&&!c.acknowledgedEvents.includes(p.id)&&c.humanManagers.some(m=>m.clubId!==null&&p.clubIds.includes(m.clubId)));
  if(postponed)return {type:'decision',date:c.currentDate,label:postponed.reason,eventId:postponed.id};
  const event = calendarOptions(c).events.find(e => e.date <= c.currentDate && e.requiresDecision && !c.acknowledgedEvents.includes(e.id));
  if (event)
    return {
      type: 'decision',
      date: c.currentDate,
      label: event.label,
      eventId: event.id
    };
  if (c.fixtures.some(f => f.date === c.currentDate && !c.results[f.id] && c.humanManagers.some(m => m.clubId !== null && [f.homeId, f.awayId].includes(m.clubId))))
    return {
      type: 'matchday',
      date: c.currentDate,
      label: 'Partidas do dia'
    };
  if (c.currentDate === c.seasonEndDate && !c.competitionStates.every(s => s.completed) && !c.fixtures.some(f => f.date === c.currentDate && !c.results[f.id]))
    throw new Error('Temporada incompleta no limite da agenda.');
  if (calendarSeasonCompleted(c))
    return {
      type: 'finished',
      date: c.currentDate,
      label: 'Temporada encerrada'
    };
  return null;
}

export function calendarFingerprint(c: CalendarCareer): string {
  return JSON.stringify({
    ...c,
    management: {
      ...c.management,
      watchlist: []
    }
  });
}

export function startCalendarMatchday(c: CalendarCareer): CalendarMatchday {
  assertNoDecision(c);
  const fixtures = c.fixtures.filter(f => f.date === c.currentDate && !c.results[f.id]);
  if (!fixtures.length)
    throw new Error('Não há partidas pendentes nesta data.');
  const seen = new Set<string>(), clubs = calendarCurrentClubs(c);
  return {
    stateVersion: 2,
    engineVersion: 'detailed-1',
    date: c.currentDate,
    round: daysBetween(c.seasonStartDate, c.currentDate) + 1,
    minute: 0,
    status: 'playing',
    managedClubId: c.humanManagers[0].clubId ?? '',
    humanManagers: employedManagers(c),
    careerFingerprint: calendarFingerprint(c),
    matches: fixtures.map(f => {
      for (const id of [f.homeId, f.awayId]) {
        if (seen.has(id))
          throw new Error('Clube com partidas simultâneas.');
        seen.add(id);
      }
      const eligible = (id: string) => {
        const club = clubs.find(x => x.id === id)!;
        return {
          ...club,
          players: club.players.filter(p => (c.disciplineByCompetition[f.competitionId][p.id]?.suspendedGames ?? 0) === 0 && medicallyAvailable(c,p.id,id,f.id))
        };
      }, home = eligible(f.homeId), away = eligible(f.awayId);
      const homeManager = c.humanManagers.find(m => m.clubId === home.id), awayManager = c.humanManagers.find(m => m.clubId === away.id);
      const profile = (clubId:string) => c.professional?.profiles[c.professional.clubManagers[clubId]];
      const tactics = (clubId:string,m:typeof homeManager) => m ? c.managerStates[m.id].tactics : c.professional ? validateGridTactics({...DEFAULT_TACTICS,gridFormation:profile(clubId)!.preferredFormation,style:profile(clubId)!.preferredStyle,mentality:profile(clubId)!.preferredMentality}) : DEFAULT_TACTICS;
      const lineup = (club: Club, m: typeof homeManager) => {
        const picked = m ? c.managerStates[m.id].lineup : [];
        return picked.length === 11 && !validateLineup(club, picked) ? picked : c.professional ? autoLineupForFormation(club.players,tactics(club.id,m).anchors ?? tactics(club.id,m).gridFormation!,[],Object.fromEntries(Object.entries(c.players).map(([id,p])=>[id,p.energy]))) : autoLineup(club);
      };
      return {
        fixtureId: f.id,
        state: startDetailedMatch(home, away, {
          simulationModel: 'attributes-1',
          seed: hash(`${c.origin.seed}:${f.id}`),
          competitionId: f.competitionId,
          initialEnergy: Object.fromEntries(Object.entries(c.players).map(([id, p]) => [id, p.energy])),
          homeAI: !homeManager,
          awayAI: !awayManager,
          homeLineup: lineup(home, homeManager),
          awayLineup: lineup(away, awayManager),
          homeTactics: tactics(home.id,homeManager),
          awayTactics: tactics(away.id,awayManager),
          ...(c.medical ? {medicalContext:calendarMedicalContext(c,f.id)} : {}),
          ...(c.origin.rulesVersion === 'ux-stadium-setpieces-1' ? {setPieceContext:{rules:'ux-stadium-setpieces-1' as const,home:homeManager ? c.managerStates[homeManager.id].setPieceTakers : undefined,away:awayManager ? c.managerStates[awayManager.id].setPieceTakers : undefined}} : {}),
          ...(c.professional ? {tacticalRules:'manager-career-1' as const,homeManagerProfile:profile(home.id),awayManagerProfile:profile(away.id)} : {})
        })
      };
    })
  };
}
function development(c: CalendarCareer, player: Player, minutes: number, rating: number, daily: boolean, teammates: Player[]) {
  const m = c.humanManagers.find(m => m.clubId === player.clubId), focus = m ? c.managerStates[m.id].trainingFocus : 'balanced', seed = hash(`${c.origin.seed}:calendar-development:${c.currentDate}:${player.id}`), context = {
    seed,
    minutes,
    rating,
    focus,
    ...(c.staff ? {staffTraining:{tacticalBonus:staffFor(c,player.clubId,'assistant_manager') ? staffAttribute(c,player.clubId,'assistant_manager','treinoTatico')/99*.12 : 0,physicalBonus:staffFor(c,player.clubId,'fitness_coach') ? staffAttribute(c,player.clubId,'fitness_coach','condicionamento')/99*.12 : 0}} : {})
  }, base = getPlayerAttributes(player), full = getPlayerAttributes(developPlayer(player, context).player), zero = getPlayerAttributes(developPlayer(player, {
    ...context,
    minutes: 0,
    rating: 6
  }).player), attributes = {
    ...base
  }, lastDelta: Partial<typeof base> = {
  };
  const mentor = c.living ? mentorshipMultiplier(player, teammates.map(p => ({player:p,level:c.living!.stars[p.id]?.level ?? 'none',eligible:c.market ? mentoringAllowed(c.market.satisfaction[p.id]) : true}))) : 1;
  for (const key of ATTRIBUTE_NAMES) {
    const delta = daily ? (zero[key] - base[key]) / 7 : full[key] - zero[key];
    attributes[key] = precise(Math.max(1, Math.min(99, base[key] + delta * (delta > 0 ? mentor : 1))));
    if (attributes[key] !== base[key])
      lastDelta[key] = precise(attributes[key] - base[key]);
  }
  c.attributeDevelopment.players[player.id] = {
    attributes,
    lastDelta,
    overallDelta: calculateOverall(attributes, player.position) - calculateOverall(base, player.position)
  };
}
function decisionsFrom(round: CalendarMatchday): Extract<CalendarTransition, {
  type: 'matchday';
}>['decisions'] {
  const decisions: Extract<CalendarTransition, {
    type: 'matchday';
  }>['decisions'] = [];
  for (const match of round.matches)
    for (const d of match.state.decisions) {
      const clubId = match.state[d.side].id, m = round.humanManagers?.find(m => m.clubId === clubId);
      if (m)
        decisions.push({
          fixtureId: match.fixtureId,
          minute: d.minute,
          command: d.command,
          managerId: m.id,
          clubId
        });
    }
  return decisions.sort((a, b) => a.minute - b.minute);
}

export function replayCalendarMatchday(c: CalendarCareer, decisions: Extract<CalendarTransition, {
  type: 'matchday';
}>['decisions']): CalendarMatchday {
  let round = startCalendarMatchday(c);
  let previous = -1;
  for (const d of decisions) {
    if (!Number.isInteger(d.minute) || d.minute < previous || d.minute < 0 || d.minute > 97)
      throw new Error('Cronologia de decisões inválida.');
    previous = d.minute;
    while (round.minute < d.minute && round.status !== 'finished')
      round = {
        ...stepMinute(resumeRound(round)),
        date: c.currentDate
      };
    if (round.minute !== d.minute)
      throw new Error('Decisão após apito final.');
    round = {
      ...decideRound(round, d),
      date: c.currentDate
    };
  }
  return {
    ...finishRound(round),
    date: c.currentDate
  };
}

export function commitCalendarMatchday(c: CalendarCareer, round: CalendarMatchday): CalendarCareer {
  if (round.status !== 'finished' || round.date !== c.currentDate || round.careerFingerprint !== calendarFingerprint(c))
    throw new Error('Data incompleta, repetida ou carreira alterada.');
  const decisions = decisionsFrom(round), verified = replayCalendarMatchday(c, decisions);
  if (JSON.stringify(verified.matches) !== JSON.stringify(round.matches))
    throw new Error('Partidas não correspondem à simulação e decisões.');
  const next = structuredClone(c), clubs = calendarCurrentClubs(c);
  for (const match of verified.matches) {
    const f = c.fixtures.find(f => f.id === match.fixtureId)!, r = structuredClone(match.state.result);
    next.results[f.id] = r;
    const comp = calendarCompetitions(c).find(x => x.id === f.competitionId)!;
    if (f.tieId && (comp.format === 'cup' || comp.format === 'group-knockout' || comp.format === 'league-phase-knockout')) {
      const tie = c.competitionStates.flatMap(s => s.ties).find(t => t.id === f.tieId)!;
      const others = tie.fixtureIds.filter(id => id !== f.id);
      if (others.every(id => next.results[id])) {
        let difference = r.homeGoals - r.awayGoals;
        for (const id of others) {
          const of = c.fixtures.find(x => x.id === id)!, or = next.results[id];
          difference += (of.homeId === f.homeId ? 1 : -1) * (or.homeGoals - or.awayGoals);
        }
        if (difference === 0)
          next.results[f.id].shootout = resolveShootout(match.state.home, match.state.away, hash(`${c.origin.seed}:shootout:${tie.id}`));
      }
    }
    for (const team of [match.state.home, match.state.away]) {
      for (const p of clubs.find(x => x.id === team.id)!.players) {
        const d = next.disciplineByCompetition[f.competitionId][p.id] ??= {suspendedGames:0,yellowCycle:0};
        if (d.suspendedGames > 0)
          d.suspendedGames--;
      }
      for (const live of Object.values(team.players)) {
        const p = next.players[live.player.id], a = live.actions, d = next.disciplineByCompetition[f.competitionId][live.player.id] ??= {suspendedGames:0,yellowCycle:0};
        p.energy = live.energy;
        if(next.medical){const record=next.medical.players[live.player.id]??{history:[]};next.medical.players[live.player.id]=live.medical?.injury?applyInjury(record,live.medical.injury):record;if(a.minutes>0)next.medical.players[live.player.id].lastMatchDate=next.currentDate;}
        p.goals += a.goals;
        p.assists += a.assists;
        p.yellowCards += a.yellowCards;
        p.redCards += a.redCards;
        d.yellowCycle += a.yellowCards;
        d.suspendedGames += a.redCards + Math.floor(d.yellowCycle / 3);
        d.yellowCycle %= 3;
        development(next, live.player, a.minutes, live.rating, false, clubs.find(x=>x.id===team.id)!.players);
      }
      const m = next.humanManagers.find(m => m.clubId === team.id);
      if (m) {
        next.managerStates[m.id].tactics = structuredClone(team.tactics);
        if (c.origin.rulesVersion === 'ux-stadium-setpieces-1' && team.setPieceTakers !== undefined) next.managerStates[m.id].setPieceTakers = structuredClone(team.setPieceTakers);
      }
    }
  }
  const plan = advanceCompetitions({
    fixtures: next.fixtures,
    states: Object.fromEntries(next.competitionStates.map(s => [s.competitionId, s]))
  }, calendarCompetitions(next), next.results, next.seasonYear, next.seasonStartDate, next.seasonEndDate, next.origin.seed, next.global ? {global:true} : undefined);
  next.fixtures = plan.fixtures;
  next.competitionStates = Object.values(plan.states);
  if (next.fixtures.some(f => !next.results[f.id] && f.date <= next.currentDate))
    throw new Error('Nova fase precisa de data posterior.');
  if (next.market) recordMarketMinutes(next, verified, c);
  collectLivingPerformance(next, verified);
  calendarMatchEconomy(next, verified.matches.map(m => m.fixtureId), c.results);
  calendarCompetitionPrizes(next);
  if (calendarSeasonCompleted(next)) settleLivingSeason(next);
  if (calendarSeasonCompleted(next) && !next.management.economy.ledger.some(e => e.id === `wages:${next.currentDate.slice(0, 7)}:${next.origin.clubs[0].id}`))
    closeCalendarMonth(next, calendarCurrentClubs(next));
  const totals: CalendarCareer['management']['ratingTotals'] = {
  };
  for (const r of Object.values(next.results))
    for (const [id, rating] of Object.entries(r.ratings)) {
      const t = totals[id] ??= {
        sum: 0,
        appearances: 0
      };
      t.sum = Math.round((t.sum + rating) * 10) / 10;
      t.appearances++;
    }
  next.management.ratingTotals = totals;
  if(next.medical)for(const match of verified.matches)for(const team of [match.state.home,match.state.away])for(const p of clubs.find(x=>x.id===team.id)!.players){const r=next.medical.players[p.id];if(r?.sacrifice?.fixtureId===match.fixtureId)delete r.sacrifice;}
  if(next.professional) professionalMatch(next,c,verified);
  return appendCalendarTransition(next, {
    type: 'matchday',
    decisions
  });
}

// Resolves the current civil date without pretending a completed season advanced
// one more day. Its ordinary matchday transition is replayed independently.
export function resolveCalendarAIDate(c: CalendarCareer): CalendarCareer {
  if (calendarPauseReason(c) || !c.fixtures.some(f => f.date === c.currentDate && !c.results[f.id]))
    return c;
  return commitCalendarMatchday(c, {
    ...finishRound(startCalendarMatchday(c)),
    date: c.currentDate
  });
}

export function advanceDay(c: CalendarCareer, recordedDeals?: import('./contracts').SignedMarketDeal[]): CalendarCareer {
  assertNoDecision(c);
  if (calendarSeasonCompleted(c))
    throw new Error('Temporada encerrada.');
  const resolved = resolveCalendarAIDate(c);
  if (calendarSeasonCompleted(resolved))
    throw new Error('Conclua a data final da IA antes de avançar; a temporada terminou.');
  if (resolved.fixtures.some(f => f.date === resolved.currentDate && !resolved.results[f.id]))
    throw new Error('Jogue as partidas humanas desta data antes de avançar.');
  if (resolved.currentDate >= resolved.seasonEndDate)
    throw new Error('Temporada incompleta no limite da agenda.');
  const next = structuredClone(resolved);
  const tomorrow = addDays(next.currentDate, 1);
  if (tomorrow === next.seasonEndDate && next.competitionStates.some(s => !s.completed) && !next.fixtures.some(f => !next.results[f.id] && f.date === tomorrow))
    throw new Error('Temporada incompleta no limite da agenda.');
  if (tomorrow.slice(0, 7) !== next.currentDate.slice(0, 7) && !next.management.economy.ledger.some(e => e.id === `wages:${next.currentDate.slice(0, 7)}:${next.origin.clubs[0].id}`))
    closeCalendarMonth(next, calendarCurrentClubs(next));
  for (const club of calendarCurrentClubs(next))
    for (const p of club.players) {
      const record=next.medical?.players[p.id]??{history:[]};
      if(next.medical)next.medical.players[p.id]=advanceMedicalRecord(record,tomorrow);
      const bonus=next.staff&&staffFor(next,club.id,'fitness_coach')?staffAttribute(next,club.id,'fitness_coach','recuperacaoFisica')/99*.15:0;
      next.players[p.id].energy = recoverPlayerEnergy(p, next.players[p.id].energy, 1,bonus);
      const nationalDuty=onInternationalDuty(next,p.id,tomorrow);
      if(!nationalDuty && (!next.medical || injuryStatus(next.medical.players[p.id],tomorrow)!=='out'))development(next, p, 0, 6, true, club.players);
      if(!nationalDuty && next.medical && injuryStatus(next.medical.players[p.id],tomorrow)==='fit'){const rng=random(hash(`${next.origin.seed}:medical-training:${tomorrow}:${p.id}`));const injury=rollInjury(p.id,club.id,tomorrow,medicalRiskContext(next,p,club.id,'training',tomorrow),rng,`training:${tomorrow}:${p.id}`);if(injury)next.medical.players[p.id]=applyInjury(next.medical.players[p.id]??{history:[]},injury);}
    }
  next.currentDate = tomorrow;
  completeStadiumProjects(next);
  if(next.international)advanceNationalTeams(next);
  if(next.global)postponeUnavailableInternationalFixtures(next);
  if(calendarSeasonCompleted(next) && next.living && !next.living.settledYears.includes(next.seasonYear))settleLivingSeason(next);
  if(next.staff)staffDaily(next);
  if (next.professional) professionalDay(next);
  if (next.market) { processMarketDay(next,recordedDeals); planAIMarket(next,next.medical?{longTermUnavailableIds:Object.entries(next.medical.players).filter(([,r])=>r.active&&daysBetween(r.active.occurredDate,r.active.returnDate)>=60&&injuryStatus(r,next.currentDate)!=='fit').map(([id])=>id)}:undefined); }
  if(next.medical)reconcileMedicalPermissions(next);
  return appendCalendarTransition(next, {
    type: 'advanceDay'
  });
}

export function advanceUntilNextPause(c: CalendarCareer): CalendarCareer {
  let next = c;
  while (!calendarPauseReason(next)) {
    next = resolveCalendarAIDate(next);
    if (!calendarPauseReason(next))
      next = advanceDay(next);
  }
  return next;
}

export function setCalendarLineup(c: CalendarCareer, actor: CalendarActor, lineup: string[]): CalendarCareer {
  const m = manager(c, actor), club = calendarCurrentClubs(c).find(x => x.id === m.clubId)!, error = validateLineup(club, lineup);
  if (error)
    throw new Error(error);
  const fixture=calendarNextFixture(c,m.clubId);
  if(c.medical&&lineup.some(id=>!medicallyAvailable(c,id,m.clubId,fixture?.id)))throw new Error('Atleta afastado ou em transição sem autorização de sacrifício.');
  const next = structuredClone(c);
  next.managerStates[m.id].lineup = [...lineup];
  return appendCalendarTransition(next, {
    type: 'lineup',
    actor,
    lineup
  });
}

export function setCalendarTactics(c: CalendarCareer, actor: CalendarActor, tactics: CalendarCareer['managerStates'][string]['tactics']): CalendarCareer {
  if(!c.professional && hasGridTactics(tactics))throw new Error('Grade tática exige regras manager-career-1.');
  const m = manager(c, actor), valid = c.professional ? validateGridTactics(tactics) : validateTactics(tactics), next = structuredClone(c);
  next.managerStates[m.id].tactics = valid;
  return appendCalendarTransition(next, {
    type: 'tactics',
    actor,
    tactics: valid
  });
}

export function setCalendarSetPieceTakers(c: CalendarCareer, actor: CalendarActor, takers: import('./detailedTypes').SetPieceTakers): CalendarCareer {
  const m = manager(c, actor);
  if (c.origin.rulesVersion !== 'ux-stadium-setpieces-1' || !takers || typeof takers !== 'object' || Array.isArray(takers)) throw new Error('Escolha de cobradores não está ativa.');
  const ids = new Set(calendarCurrentClubs(c).find(club => club.id === m.clubId)!.players.map(p => p.id));
  const valid: import('./detailedTypes').SetPieceTakers = {};
  for (const [key, value] of Object.entries(takers)) {
    if (!['penalty','freeKick','corner'].includes(key) || (value !== null && (typeof value !== 'string' || !ids.has(value)))) throw new Error('Cobrador deve pertencer ao elenco do clube.');
    valid[key as keyof typeof valid] = value;
  }
  const next = structuredClone(c);
  next.managerStates[m.id].setPieceTakers = valid;
  return appendCalendarTransition(next, {type:'setPieceTakers',actor,takers:valid});
}

export function setCalendarFocus(c: CalendarCareer, actor: CalendarActor, focus: TrainingFocus): CalendarCareer {
  const m = manager(c, actor);
  if (!Object.hasOwn(TRAINING_FOCI, focus))
    throw new Error('Foco inválido.');
  const next = structuredClone(c);
  next.managerStates[m.id].trainingFocus = focus;
  return appendCalendarTransition(next, {
    type: 'focus',
    actor,
    focus
  });
}

export function acknowledgeCalendarEvent(c: CalendarCareer, actor: CalendarActor, eventId: string): CalendarCareer {
  manager(c, actor);
  const reason = calendarPauseReason(c);
  if (reason?.type !== 'decision' || reason.eventId !== eventId || reason.decisionKind === 'employment' || reason.decisionKind === 'notice' || reason.decisionKind === 'market')
    throw new Error('Evento não está pendente.');
  const next = structuredClone(c);
  const notice = c.market?.notices.find(n => n.id === eventId);
  if (notice && (notice.clubId !== actor.clubId || c.professional && notice.managerId !== actor.managerId)) throw new Error('Evento privado de outro treinador.');
  const postponed=c.global?.postponements.find(p=>p.id===eventId);
  if(postponed&&!postponed.clubIds.includes(actor.clubId))throw new Error('Adiamento de outro clube.');
  next.acknowledgedEvents.push(eventId);
  return appendCalendarTransition(next, {
    type: 'ack',
    actor,
    eventId
  });
}

export function calendarClubFinance(c: CalendarCareer, clubId: string) {
  const original = c.origin.clubs.find(x => x.id === clubId)!;
  const base = calendarFinancialPlayers(c);
  return {
    cash: calendarCash(c, clubId),
    wageBill: c.market ? contractWages(c, clubId) : calendarCurrentClubs(c).find(x => x.id === clubId)!.players.reduce((s, p) => s + playerSalary(base.get(p.id)!), 0),
    wageLimit: Math.round(original.players.reduce((s, p) => s + playerSalary(p), 0) * 1.3)
  };
}

export function calendarMarketPlayers(c: CalendarCareer) {
  const base = calendarFinancialPlayers(c);
  return calendarCurrentClubs(c).flatMap(club => {
    const financial = {
      ...club,
      players: club.players.map(p => ({
        ...base.get(p.id)!,
        clubId: club.id
      }))
    }, lineup = autoLineup(financial);
    return club.players.map(player => ({
      player,
      club,
      value: c.market ? marketValue(c, player.id) : playerValue(base.get(player.id)!),
      salary: c.market ? c.market.contracts[player.id].salaryMonthly : playerSalary(base.get(player.id)!),
      status: lineup.includes(player.id) ? 'Titular' as const : 'Reserva' as const,
      watched: c.management.watchlist.includes(player.id)
    }));
  });
}

export function calendarTransferPreview(c: CalendarCareer, playerId: string, actor: CalendarActor) {
  const m = manager(c, actor), entry = calendarMarketPlayers(c).find(x => x.player.id === playerId);
  if (!entry)
    throw new Error('Jogador inexistente.');
  const own = calendarMarketPlayers(c).filter(x => x.club.id === m.clubId), base = calendarFinancialPlayers(c);
  const starAttraction = c.living ? Math.min(3, own.reduce((sum, p) => sum + (starOffFieldMultiplier(c.living!.stars[p.player.id]?.level ?? 'none') - 1) * 10, 0)) : 0;
  const playerInterest = base.get(playerId)!.overall <= own.reduce((s, p) => s + base.get(p.player.id)!.overall, 0) / own.length + 12 + starAttraction;
  let clubInterest = entry.club.id !== m.clubId;
  try {
    autoLineup({
      ...entry.club,
      players: entry.club.players.filter(p => p.id !== playerId)
    });
  }
  catch {
    clubInterest = false;
  }
  const finance = calendarClubFinance(c, m.clubId), askingPrice = Math.round(entry.value * (entry.status === 'Titular' ? 1.25 : 1.05)), open = calendarOptions(c).transferWindows.some(w => w.start <= c.currentDate && c.currentDate <= w.end), humanSeller = c.humanManagers.some(m => m.clubId === entry.club.id);
  const reason = !open ? 'Janela de transferências fechada.' : entry.club.id === m.clubId ? 'O jogador já pertence ao seu clube.' : humanSeller ? 'Negociação bilateral não implementada.' : !playerInterest ? 'O jogador não tem interesse.' : !clubInterest ? 'O vendedor não pode liberar o jogador.' : finance.cash < askingPrice ? 'Caixa insuficiente.' : finance.wageBill + entry.salary > finance.wageLimit ? 'Limite de folha excedido.' : null;
  return {
    ...finance,
    askingPrice,
    salary: entry.salary,
    playerInterest,
    clubInterest,
    reason
  };
}

export function finalizeCalendarTransfer(c: CalendarCareer, playerId: string, amount: number, active: boolean, actor: CalendarActor): CalendarCareer {
  const m = manager(c, actor);
  if (c.market) throw new Error('Use as negociações contratuais para esta carreira.');
  if (active)
    throw new Error('Partida ativa.');
  const preview = calendarTransferPreview(c, playerId, actor);
  if (preview.reason)
    throw new Error(preview.reason);
  if (!Number.isSafeInteger(amount) || amount < preview.askingPrice || amount > preview.cash)
    throw new Error('Oferta inválida.');
  const seller = calendarMarketPlayers(c).find(x => x.player.id === playerId)!.club.id, next = structuredClone(c), id = `transfer:${c.currentDate}:${c.transitions.length}:${playerId}`;
  next.management.transfers.push({
    id,
    date: c.currentDate,
    sequence: c.transitions.length,
    managerId: m.id,
    playerId,
    from: seller,
    to: m.clubId,
    amount
  });
  for (const [clubId, value] of [[seller, amount], [m.clubId, -amount]] as const)
    calendarEntry(next, {
      id: `${id}:${clubId}`,
      type: 'transfer',
      clubId,
      managerId: m.id,
      amount: calendarMoney(value)
    });
  return appendCalendarTransition(next, {
    type: 'transfer',
    actor,
    playerId,
    amount
  });
}

export function toggleCalendarWatchlist(c: CalendarCareer, id: string): CalendarCareer {
  if (!Object.hasOwn(c.players, id))
    throw new Error('Jogador inexistente.');
  const next = structuredClone(c);
  next.management.watchlist = next.management.watchlist.includes(id) ? next.management.watchlist.filter(x => x !== id) : [...next.management.watchlist, id];
  return next;
}

export function updateCalendarCapacity(c: CalendarCareer, actor: CalendarActor, capacity: number): CalendarCareer {
  manager(c, actor);
  if (c.origin.rulesVersion === 'ux-stadium-setpieces-1') throw new Error('Amplie o estádio por uma obra com custo e prazo.');
  const next = structuredClone(c);
  setCalendarCapacityState(next, actor, capacity);
  return appendCalendarTransition(next, {
    type: 'capacity',
    actor,
    capacity
  });
}

export function addCalendarManager(c: CalendarCareer, person: import('./types').HumanManager): CalendarCareer {
  if (c.transitions.some(t => t.type !== 'addManager') || c.currentDate !== c.seasonStartDate || Object.keys(c.results).length)
    throw new Error('Defina os treinadores antes da primeira operação.');
  if (c.humanManagers.length >= 4 || !person.id.trim() || person.id.length > 200 || ['__proto__', 'prototype', 'constructor'].includes(person.id) || !person.name.trim() || person.name.length > 200 || c.humanManagers.some(m => m.id === person.id || m.clubId === person.clubId))
    throw new Error('Treinadores inválidos.');
  const club = c.origin.clubs.find(x => x.id === person.clubId);
  if (!club || !c.origin.competitions.some(x => x.clubIds.includes(club.id)))
    throw new Error('Clube não participante.');
  const next = structuredClone(c);
  next.humanManagers.push(structuredClone(person));
  prepareHumanCommercial(next, person.clubId);
  next.managerStates[person.id] = {
    lineup: autoLineup(club),
    tactics: {
      ...DEFAULT_TACTICS
    },
    trainingFocus: 'balanced'
  };
  if(next.professional) addProfessionalHuman(next,person);
  return appendCalendarTransition(next, {
    type: 'addManager',
    manager: person
  });
}

export function calendarEvents(c: CalendarCareer): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const date of [...new Set(c.fixtures.map(f => f.date))])
    events.push({
      id: `matchday:${date}`,
      date,
      type: 'matchday',
      label: 'Partidas do dia',
      requiresDecision: false,
      fixtureIds: c.fixtures.filter(f => f.date === date).map(f => f.id)
    });
  events.push({
    id: 'preseason:start',
    date: c.seasonStartDate,
    type: 'preseason',
    label: 'Início da pré-temporada',
    requiresDecision: false
  }, {
    id: 'preseason:end',
    date: calendarOptions(c).preseasonEndDate,
    type: 'preseason',
    label: 'Fim da pré-temporada',
    requiresDecision: false
  });
  for (const [i, w] of calendarOptions(c).transferWindows.entries())
    for (const [date, label] of [[w.start, 'Abertura da janela'], [w.end, 'Fechamento da janela']])
      if (date >= c.seasonStartDate && date <= c.seasonEndDate)
        events.push({
          id: `window:${i}:${date}`,
          date,
          type: 'transfer-window',
          label,
          requiresDecision: false
        });
  for (let date = c.seasonStartDate; date <= c.seasonEndDate; date = addDays(date, 1))
    if (addDays(date, 1).slice(0, 7) !== date.slice(0, 7))
      events.push({
        id: `payroll:${date.slice(0, 7)}`,
        date,
        type: 'payroll',
        label: 'Fechamento da folha mensal',
        requiresDecision: false
      });
  for (const e of calendarOptions(c).events)
    events.push({
      ...e,
      type: 'decision'
    });
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function medicallyAvailable(c: CalendarCareer, playerId: string, clubId: string, fixtureId?: string): boolean {
  if(c.international && onInternationalDuty(c,playerId))return false;
  if(!c.medical)return true;
  const r=c.medical.players[playerId]??{history:[]}, status=injuryStatus(r,c.currentDate);
  if(status==='fit')return true;
  if(status==='out')return false;
  const human=c.humanManagers.find(m=>m.clubId===clubId);
  return !!fixtureId && r?.sacrifice?.fixtureId===fixtureId && r.sacrifice.clubId===clubId && (!human || r.sacrifice.managerId===human.id);
}
function medicalRiskContext(c: CalendarCareer,p: Player,clubId:string,cause:'contact'|'effort'|'training',exposureDate=c.currentDate) {
  const record=c.medical?.players[p.id],m=c.humanManagers.find(m=>m.clubId===clubId),t=m?c.managerStates[m.id].tactics:undefined;
  const attr=(role: 'head_doctor'|'fitness_coach',key:string)=>c.staff&&staffFor(c,clubId,role)?staffAttribute(c,clubId,role,key):0;
  return {energy:c.players[p.id]?.energy??100,age:p.age,restDays:record?.lastMatchDate?Math.max(0,daysBetween(record.lastMatchDate,exposureDate)):7,intensity:t?.style==='highPress'?1.5:1,prevention:attr('head_doctor','prevencao'),recovery:attr('head_doctor','recuperacao'),loadControl:attr('fitness_coach','controleCarga'),sacrifice:!!record?.sacrifice,recentInjuries:record?.history.filter(i=>daysBetween(i.occurredDate,exposureDate)<=90).length??0,cause};
}
function calendarMedicalContext(c:CalendarCareer,fixtureId:string): import('./detailedTypes').MatchMedicalContext {
  const clubs=calendarCurrentClubs(c);
  return {rules:'staff-injuries-1',date:c.currentDate,fixtureId,players:Object.fromEntries(clubs.flatMap(club=>club.players.map(p=>{const r=medicalRiskContext(c,p,club.id,'effort');return[p.id,{restDays:r.restDays,recentInjuries:r.recentInjuries,sacrifice:injuryStatus(c.medical?.players[p.id]??{history:[]},c.currentDate)==='doubtful'&&medicallyAvailable(c,p.id,club.id,fixtureId)}]}))),clubs:Object.fromEntries(clubs.map(club=>{const r=medicalRiskContext(c,club.players[0],club.id,'effort');return[club.id,{prevention:r.prevention,recovery:r.recovery,loadControl:r.loadControl}]}))};
}
export function reconcileMedicalPermissions(c:CalendarCareer):void {
  if(!c.medical)return;
  const owners=new Map(calendarCurrentClubs(c).flatMap(club=>club.players.map(p=>[p.id,club.id] as const)));
  for(const [id,r] of Object.entries(c.medical.players))if(r.sacrifice){const m=c.humanManagers.find(m=>m.id===r.sacrifice!.managerId);if(owners.get(id)!==r.sacrifice.clubId||m?.clubId!==r.sacrifice.clubId||c.results[r.sacrifice.fixtureId]||injuryStatus(r,c.currentDate)==='fit')delete r.sacrifice;}
}
export function setCalendarSacrifice(c:CalendarCareer,actor:CalendarActor,playerId:string,fixtureId:string,enabled:boolean):CalendarCareer {
  const m=manager(c,actor),club=calendarCurrentClubs(c).find(x=>x.id===m.clubId)!;
  if(!c.medical||typeof enabled!=='boolean'||!club.players.some(p=>p.id===playerId)||calendarNextFixture(c,m.clubId)?.id!==fixtureId)throw new Error('Autorização médica exige atleta do clube e próxima partida válida.');
  const next=structuredClone(c),record=next.medical!.players[playerId]??{history:[]};
  if(enabled)next.medical!.players[playerId]=authorizeSacrifice(record,c.currentDate,m.id,m.clubId,fixtureId);else {delete record.sacrifice;next.medical!.players[playerId]=record;}
  return appendCalendarTransition(next,{type:'sacrifice',actor,playerId,fixtureId,enabled});
}

/** Only international absences trigger this exceptional postponement policy. */
export function postponeUnavailableInternationalFixtures(c:CalendarCareer):void {
  if(!c.global||!c.international)return;
  const clubs=calendarCurrentClubs(c);
  for(const fixture of c.fixtures.filter(f=>f.date===c.currentDate&&!c.results[f.id])) {
    const sides=[fixture.homeId,fixture.awayId];
    const unavailable=sides.some(id=>{
      const club=clubs.find(x=>x.id===id)!;
      if(!club.players.some(p=>onInternationalDuty(c,p.id)))return false;
      const available=club.players.filter(p=>!onInternationalDuty(c,p.id)&&injuryStatus(c.medical?.players[p.id]??{history:[]},c.currentDate)!=='out'&&!(c.disciplineByCompetition[fixture.competitionId][p.id]?.suspendedGames??0));
      return available.filter(p=>p.position==='GK').length<1||available.filter(p=>p.position!=='GK').length<10;
    });
    if(!unavailable)continue;
    let target=addDays(c.currentDate,1);
    while(target<=c.seasonEndDate&&(sides.some(id=>c.fixtures.some(f=>f.id!==fixture.id&&f.date===target&&[f.homeId,f.awayId].includes(id)))||sides.some(id=>clubs.find(x=>x.id===id)!.players.some(p=>onInternationalDuty(c,p.id,target)))))target=addDays(target,1);
    if(target>c.seasonEndDate)throw new Error('Não há data livre na temporada para o adiamento internacional.');
    const from=fixture.date;fixture.date=target;
    const reason=`Partida adiada de ${from} para ${target}: desfalques de seleção impedem elenco mínimo de 1 goleiro e 10 jogadores de linha.`;
    c.global.postponements.push({id:`postponed:${fixture.id}:${from}`,fixtureId:fixture.id,from,to:target,reason,clubIds:sides});
  }
  c.fixtures.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}

/** Session-only pause metadata never becomes a save or changes the match RNG. */
export function calendarMedicalPause(round:CalendarMatchday): import('./calendarTypes').CalendarMedicalPause|undefined {
  for(const match of round.matches)for(const team of [match.state.home,match.state.away]){
    const human=round.humanManagers?.find(m=>m.clubId===team.id);if(!human||!match.state.medicalContext)continue;
    for(const p of Object.values(team.players))if(p.medical?.substitutionPending&&p.medical.injury&&!(round.acknowledgedMedical??[]).includes(p.medical.injury.id)){
      const slot=p.medical.injuredSlot;
      const canSubstitute=team.substitutions<5&&slot!==undefined&&team.lineup[slot]===null&&Object.values(team.players).some(r=>r.status==='bench'&&r.energy>0&&!r.medical?.injury&&(r.player.position==='GK')===(p.player.position==='GK'));
      return {fixtureId:match.fixtureId,playerId:p.player.id,clubId:team.id,managerId:human.id,minute:match.state.minute,canSubstitute};
    }
  }
  return undefined;
}
export function stepCalendarMatchday(round:CalendarMatchday):CalendarMatchday {
  const pending=calendarMedicalPause(round);
  if(pending)return {...round,status:'paused',medicalPause:pending};
  const next={...stepMinute(resumeRound(round)),date:round.date,acknowledgedMedical:round.acknowledgedMedical??[]} as CalendarMatchday;
  const medicalPause=next.status==='finished'?undefined:calendarMedicalPause(next);
  return medicalPause?{...next,status:'paused',medicalPause}:{...next,medicalPause:undefined};
}
export function finishCalendarMatchday(round:CalendarMatchday):CalendarMatchday {
  let next=round;
  while(next.status!=='finished'){next=stepCalendarMatchday(next);if(next.medicalPause)return next;}
  return next;
}
export function acknowledgeCalendarMedicalPause(round:CalendarMatchday):CalendarMatchday {
  const pause=round.medicalPause??calendarMedicalPause(round);if(!pause)return round;
  const match=round.matches.find(m=>m.fixtureId===pause.fixtureId)!,team=match.state.home.id===pause.clubId?match.state.home:match.state.away;
  const injury=team.players[pause.playerId].medical?.injury;
  return {...round,medicalPause:undefined,acknowledgedMedical:[...(round.acknowledgedMedical??[]),...(injury?[injury.id]:[])]};
}
