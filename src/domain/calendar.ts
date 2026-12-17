
import type { CalendarCareer, CalendarOptions, CalendarActor, CalendarMatchday, CalendarPauseReason, CalendarTransition, CalendarEvent } from './calendarTypes';
import type { Dataset, ModernDataset, Club, Player } from './types';
import type { MatchCommand } from './detailedTypes';
import { autoLineup, validateLineup } from './game';
import { DEFAULT_TACTICS, validateTactics } from './tactics';
import { ATTRIBUTE_NAMES, calculateOverall, getPlayerAttributes } from './attributes';
import { developPlayer, TRAINING_FOCI, type TrainingFocus } from './development';
import { recoverPlayerEnergy } from './energy';
import { hash } from './random';
import { addDays, daysBetween, isValidDate, validateSeasonWindow } from './dates';
import { buildCompetitionPlan, advanceCompetitions, resolveShootout } from './competitions';
import { startDetailedMatch } from './matchEngine';
import { decideRound, finishRound, stepMinute, resumeRound } from './roundSimulator';
import { playerSalary, playerValue } from './management';
import { createCalendarEconomy, calendarCash, calendarEntry, calendarMoney, closeCalendarMonth, calendarMatchEconomy, calendarCompetitionPrizes, setCalendarCapacityState } from './calendarEconomy';

export type { CalendarCareer, CalendarOptions, CalendarActor, CalendarMatchday, CalendarPauseReason } from './calendarTypes';

export const isCalendarCareer = (value: unknown): value is CalendarCareer => !!value && typeof value === 'object' && 'architectureVersion' in value && value.architectureVersion === 'calendar-1';
const precise = (n: number) => Math.round(n * 1e6) / 1e6;
function manager(c: CalendarCareer, actor: CalendarActor) {
  const m = c.humanManagers.find(m => m.id === actor?.managerId && m.clubId === actor.clubId);
  if (!m)
    throw new Error('Treinador não autorizado.');
  return m;
}
export function appendCalendarTransition(c: CalendarCareer, t: CalendarTransition): CalendarCareer {
  let seasonStart = c.transitions.length - 1;
  while (seasonStart >= 0 && c.transitions[seasonStart].type !== 'nextSeason') seasonStart--;
  if (c.transitions.length - seasonStart - 1 >= 20000)
    throw new Error('Limite de transições atingido.');
  c.transitions.push(structuredClone(t));
  return c;
}
function assertNoDecision(c: CalendarCareer) {
  if (calendarPauseReason(c)?.type === 'decision')
    throw new Error('Confirme o evento pendente antes de continuar.');
}

export function createCalendarCareer(dataset: Dataset | ModernDataset, clubId: string, seed: number, name = 'Treinador solo', options: CalendarOptions = {
}): CalendarCareer {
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
  const plan = buildCompetitionPlan(competitions, year, start, end, seed >>> 0), players = Object.fromEntries(ids.map(id => [id, {
    energy: 100,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    suspendedGames: 0,
    yellowCycle: 0
  }]));
  return {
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
      options: normalized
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
    disciplineByCompetition: Object.fromEntries(competitions.map(c => [c.id, Object.fromEntries(ids.map(id => [id, {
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
}

export const calendarBaseClubs = (c: CalendarCareer) => c.seasonState?.baseClubs ?? c.origin.clubs;
export const calendarCompetitions = (c: CalendarCareer) => c.seasonState?.competitions ?? c.origin.competitions;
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
  const clubs = calendarBaseClubs(c).map(x => ({
    ...x,
    players: [...x.players]
  }));
  for (const t of c.management.transfers) {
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
    reputation: c.management.economy.clubs[club.id].reputation,
    capacity: c.management.economy.clubs[club.id].stadiumCapacity,
    players: club.players.map(p => {
      const attributes = c.attributeDevelopment.players[p.id].attributes;
      return {
        ...p,
        individualAttributes: {
          ...attributes
        },
        overall: calculateOverall(attributes, p.position)
      };
    })
  }));
}

export function calendarNextFixture(c: CalendarCareer, clubId = c.humanManagers[0].clubId) {
  return c.fixtures.filter(f => !c.results[f.id] && [f.homeId, f.awayId].includes(clubId)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0];
}

export function calendarPauseReason(c: CalendarCareer): CalendarPauseReason | null {
  const event = calendarOptions(c).events.find(e => e.date <= c.currentDate && e.requiresDecision && !c.acknowledgedEvents.includes(e.id));
  if (event)
    return {
      type: 'decision',
      date: c.currentDate,
      label: event.label,
      eventId: event.id
    };
  if (c.fixtures.some(f => f.date === c.currentDate && !c.results[f.id] && c.humanManagers.some(m => [f.homeId, f.awayId].includes(m.clubId))))
    return {
      type: 'matchday',
      date: c.currentDate,
      label: 'Partidas do dia'
    };
  if (c.currentDate === c.seasonEndDate && !c.competitionStates.every(s => s.completed) && !c.fixtures.some(f => f.date === c.currentDate && !c.results[f.id]))
    throw new Error('Temporada incompleta no limite da agenda.');
  if (c.competitionStates.every(s => s.completed))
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
    managedClubId: c.humanManagers[0].clubId,
    humanManagers: structuredClone(c.humanManagers),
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
          players: club.players.filter(p => c.disciplineByCompetition[f.competitionId][p.id].suspendedGames === 0)
        };
      }, home = eligible(f.homeId), away = eligible(f.awayId);
      const homeManager = c.humanManagers.find(m => m.clubId === home.id), awayManager = c.humanManagers.find(m => m.clubId === away.id);
      const lineup = (club: Club, m: typeof homeManager) => {
        const picked = m ? c.managerStates[m.id].lineup : [];
        return picked.length === 11 && !validateLineup(club, picked) ? picked : autoLineup(club);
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
          homeTactics: homeManager ? c.managerStates[homeManager.id].tactics : DEFAULT_TACTICS,
          awayTactics: awayManager ? c.managerStates[awayManager.id].tactics : DEFAULT_TACTICS
        })
      };
    })
  };
}
function development(c: CalendarCareer, player: Player, minutes: number, rating: number, daily: boolean) {
  const m = c.humanManagers.find(m => m.clubId === player.clubId), focus = m ? c.managerStates[m.id].trainingFocus : 'balanced', seed = hash(`${c.origin.seed}:calendar-development:${c.currentDate}:${player.id}`), context = {
    seed,
    minutes,
    rating,
    focus
  }, base = getPlayerAttributes(player), full = getPlayerAttributes(developPlayer(player, context).player), zero = getPlayerAttributes(developPlayer(player, {
    ...context,
    minutes: 0,
    rating: 6
  }).player), attributes = {
    ...base
  }, lastDelta: Partial<typeof base> = {
  };
  for (const key of ATTRIBUTE_NAMES) {
    attributes[key] = precise(Math.max(1, Math.min(99, base[key] + (daily ? (zero[key] - base[key]) / 7 : full[key] - zero[key]))));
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
    if (comp.format === 'cup') {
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
        const d = next.disciplineByCompetition[f.competitionId][p.id];
        if (d.suspendedGames > 0)
          d.suspendedGames--;
      }
      for (const live of Object.values(team.players)) {
        const p = next.players[live.player.id], a = live.actions, d = next.disciplineByCompetition[f.competitionId][live.player.id];
        p.energy = live.energy;
        p.goals += a.goals;
        p.assists += a.assists;
        p.yellowCards += a.yellowCards;
        p.redCards += a.redCards;
        d.yellowCycle += a.yellowCards;
        d.suspendedGames += a.redCards + Math.floor(d.yellowCycle / 3);
        d.yellowCycle %= 3;
        development(next, live.player, a.minutes, live.rating, false);
      }
      const m = next.humanManagers.find(m => m.clubId === team.id);
      if (m)
        next.managerStates[m.id].tactics = structuredClone(team.tactics);
    }
  }
  const plan = advanceCompetitions({
    fixtures: next.fixtures,
    states: Object.fromEntries(next.competitionStates.map(s => [s.competitionId, s]))
  }, calendarCompetitions(next), next.results, next.seasonYear, next.seasonStartDate, next.seasonEndDate, next.origin.seed);
  next.fixtures = plan.fixtures;
  next.competitionStates = Object.values(plan.states);
  if (next.fixtures.some(f => !next.results[f.id] && f.date <= next.currentDate))
    throw new Error('Nova fase precisa de data posterior.');
  calendarMatchEconomy(next, verified.matches.map(m => m.fixtureId), c.results);
  calendarCompetitionPrizes(next);
  if (next.competitionStates.every(s => s.completed) && !next.management.economy.ledger.some(e => e.id === `wages:${next.currentDate.slice(0, 7)}:${next.origin.clubs[0].id}`))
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

export function advanceDay(c: CalendarCareer): CalendarCareer {
  assertNoDecision(c);
  if (c.competitionStates.every(s => s.completed))
    throw new Error('Temporada encerrada.');
  const resolved = resolveCalendarAIDate(c);
  if (resolved.competitionStates.every(s => s.completed))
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
      next.players[p.id].energy = recoverPlayerEnergy(p, next.players[p.id].energy, 1);
      development(next, p, 0, 6, true);
    }
  next.currentDate = tomorrow;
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
  const next = structuredClone(c);
  next.managerStates[m.id].lineup = [...lineup];
  return appendCalendarTransition(next, {
    type: 'lineup',
    actor,
    lineup
  });
}

export function setCalendarTactics(c: CalendarCareer, actor: CalendarActor, tactics: CalendarCareer['managerStates'][string]['tactics']): CalendarCareer {
  const m = manager(c, actor), valid = validateTactics(tactics), next = structuredClone(c);
  next.managerStates[m.id].tactics = valid;
  return appendCalendarTransition(next, {
    type: 'tactics',
    actor,
    tactics: valid
  });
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
  if (reason?.type !== 'decision' || reason.eventId !== eventId)
    throw new Error('Evento não está pendente.');
  const next = structuredClone(c);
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
    wageBill: calendarCurrentClubs(c).find(x => x.id === clubId)!.players.reduce((s, p) => s + playerSalary(base.get(p.id)!), 0),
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
      value: playerValue(base.get(player.id)!),
      salary: playerSalary(base.get(player.id)!),
      status: lineup.includes(player.id) ? 'Titular' as const : 'Reserva' as const,
      watched: c.management.watchlist.includes(player.id)
    }));
  });
}

export function calendarTransferPreview(c: CalendarCareer, playerId: string, actor: CalendarActor) {
  const m = manager(c, actor), entry = calendarMarketPlayers(c).find(x => x.player.id === playerId);
  if (!entry)
    throw new Error('Jogador inexistente.');
  const own = calendarMarketPlayers(c).filter(x => x.club.id === m.clubId), base = calendarFinancialPlayers(c), playerInterest = base.get(playerId)!.overall <= own.reduce((s, p) => s + base.get(p.player.id)!.overall, 0) / own.length + 12;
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
  next.managerStates[person.id] = {
    lineup: autoLineup(club),
    tactics: {
      ...DEFAULT_TACTICS
    },
    trainingFocus: 'balanced'
  };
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
