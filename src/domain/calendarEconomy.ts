
import type { CalendarCareer, CalendarActor } from './calendarTypes';
import type { Club } from './types';
import { playerSalary, playerValue } from './management';
import { leagueStandings } from './competitions';
import { calendarCompetitions, calendarFinancialPlayers, calendarCurrentClubs, appendCalendarTransition } from './calendar';
import { ticketReaction, recommendedTicket, livingMonthIncome, livingMatchReputation } from './commercial';
import { starOffFieldMultiplier } from './stars';
import { contractWages, marketReservedCash } from './contracts';
import { addDays } from './dates';
import { professionalPayroll } from './managerCareer';
import { staffWages } from './staff';
import { changeFanApproval } from './board';

export interface CalendarLedgerEntry {
  id: string;
  date: string;
  sequence: number;
  clubId: string;
  type: 'transfer' | 'ticket' | 'wages' | 'prize' | 'reputation' | 'capacity' | 'commercial' | 'membership' | 'stadium';
  projectId?: string;
  contractId?: string;
  amount: number;
  fixtureId?: string;
  competitionId?: string;
  previous?: number;
  next?: number;
  managerId?: string;
  wageBreakdown?: { players: number; staff: number };
}

export interface CalendarEconomy {
  model: 'calendar-ledger-1';
  initialClubs: Record<string, {
    reputation: number;
    stadiumCapacity: number;
  }>;
  clubs: Record<string, {
    reputation: number;
    stadiumCapacity: number;
  }>;
  ledger: CalendarLedgerEntry[];
}

export function calendarMoney(n: number): number {
  if (!Number.isSafeInteger(n))
    throw new Error('Valor monetário inválido.');
  return n;
}

export function createCalendarEconomy(clubs: Club[]): CalendarEconomy {
  const initialClubs = Object.fromEntries(clubs.map(c => [c.id, {
    reputation: c.reputation,
    stadiumCapacity: c.capacity
  }]));
  return {
    model: 'calendar-ledger-1',
    initialClubs,
    clubs: structuredClone(initialClubs),
    ledger: []
  };
}

export function calendarCash(c: CalendarCareer, clubId: string): number {
  const club = c.origin.clubs.find(x => x.id === clubId);
  if (!club)
    throw new Error('Clube inexistente.');
  return c.management.economy.ledger.filter(e => e.clubId === clubId).reduce((s, e) => calendarMoney(s + e.amount), calendarMoney(Math.round(club.players.reduce((s, p) => calendarMoney(s + playerValue(p)), 0) * .2)));
}

export function calendarEntry(c: CalendarCareer, e: Omit<CalendarLedgerEntry, 'date' | 'sequence'>): void {
  calendarMoney(e.amount);
  const ledger = c.management.economy.ledger;
  if (ledger.some(x => x.id === e.id))
    throw new Error('Lançamento duplicado.');
  ledger.push({
    ...e,
    date: c.currentDate,
    sequence: c.transitions.length
  });
}
// Called once for the departing month's last civil date, even with no matches.

export function closeCalendarMonth(c: CalendarCareer, clubs: Club[]): void {
  const month = c.currentDate.slice(0, 7);
  livingMonthIncome(c);
  if(c.professional) professionalPayroll(c);
  for (const club of clubs) {
    const base = calendarFinancialPlayers(c);
    const players = c.market ? contractWages(c,club.id) : club.players.reduce((s,p)=>calendarMoney(s+playerSalary(base.get(p.id)!)),0);
    const staff = c.staff ? staffWages(c,club.id) : 0;
    calendarEntry(c, {
      id: `wages:${month}:${club.id}`,
      clubId: club.id,
      type: 'wages',
      amount: -calendarMoney(players + staff),
      ...(c.staff ? {wageBreakdown:{players,staff}} : {})
    });
  }
}

export function calendarMatchEconomy(c: CalendarCareer, fixtureIds: string[], previousResults: CalendarCareer['results']): void {
  const economy = c.management.economy;
  for (const id of fixtureIds) {
    const f = c.fixtures.find(x => x.id === id)!, r = c.results[id], comp = calendarCompetitions(c).find(x => x.id === f.competitionId)!;
    const table = (comp.format ?? 'league') !== 'league' ? [] : leagueStandings(comp, c.fixtures, previousResults), row = table.find(x => x.clubId === f.homeId), rank = table.findIndex(x => x.clubId === f.homeId), s = economy.clubs[f.homeId];
    const campaign = row?.played ? row.points / (row.played * 3) : .5, position = row?.played ? (table.length - 1 - rank) / Math.max(1, table.length - 1) : .5;
    let occupancy = Math.min(1, .35 + .035 * s.reputation + .2 * (campaign + position) / 2);
    let price = 30;
    if (c.living) {
      const live = c.living.clubs[f.homeId];
      price = live.commercial.ticketPrice;
      const reaction = ticketReaction(price, recommendedTicket(c, f.homeId), live.board.fanApproval);
      const players = c.living.stars;
      const starAppeal = 1 + Math.min(.25, calendarCurrentClubs(c).find(x => x.id === f.homeId)!.players.reduce((sum,p) => sum + starOffFieldMultiplier(players[p.id]?.level ?? 'none') - 1, 0));
      occupancy = Math.min(1, (.35 + .0035 * live.reputation.value + .2 * (campaign + position) / 2) * reaction.occupancyMultiplier * starAppeal);
      live.board = changeFanApproval(live.board, reaction.approvalDelta);
      live.commercial.boycott = reaction.boycott;
    }
    calendarEntry(c, {
      id: `ticket:${id}`,
      type: 'ticket',
      clubId: f.homeId,
      fixtureId: id,
      competitionId: comp.id,
      amount: calendarMoney(Math.floor(s.stadiumCapacity * occupancy) * price)
    });
    if (c.living) { livingMatchReputation(c, id); continue; }
    for (const clubId of [f.homeId, f.awayId]) {
      const previous = economy.clubs[clubId].reputation, diff = clubId === f.homeId ? r.homeGoals - r.awayGoals : r.awayGoals - r.homeGoals, next = Math.max(0, Math.min(10, previous + Math.sign(diff) * .01));
      calendarEntry(c, {
        id: `reputation:${id}:${clubId}`,
        type: 'reputation',
        clubId,
        fixtureId: id,
        competitionId: comp.id,
        amount: 0,
        previous,
        next
      });
      economy.clubs[clubId].reputation = next;
    }
  }
}

export function calendarCompetitionPrizes(c: CalendarCareer): void {
  const qualified = (id: string) => c.seasonState ? `s${c.seasonYear}:${id}` : id;
  for (const state of c.competitionStates) {
    const comp = calendarCompetitions(c).find(x => x.id === state.competitionId)!;
    if (comp.format === 'cup' || comp.format === 'group-knockout' || comp.format === 'league-phase-knockout')
      for (const tie of state.ties) {
        if (tie.winnerId && tie.fixtureIds.length && comp.cup?.advancePrize && !c.management.economy.ledger.some(e => e.id === qualified(`advance:${tie.id}`)))
          calendarEntry(c, {
            id: qualified(`advance:${tie.id}`),
            clubId: tie.winnerId,
            type: 'prize',
            competitionId: comp.id,
            amount: calendarMoney(comp.cup.advancePrize)
          });
      }
    if (!state.completed)
      continue;
    if (comp.format === 'cup' || comp.format === 'group-knockout' || comp.format === 'league-phase-knockout') {
      if (state.championId && comp.cup?.titlePrize && !c.management.economy.ledger.some(e => e.id === qualified(`title:${comp.id}`)))
        calendarEntry(c, {
          id: qualified(`title:${comp.id}`),
          clubId: state.championId,
          type: 'prize',
          competitionId: comp.id,
          amount: calendarMoney(comp.cup.titlePrize)
        });
    }
    else
      leagueStandings(comp, c.fixtures, c.results).forEach((row, index) => {
        const amount = comp.prizeByPosition?.[index] ?? (comp.prizeByPosition ? undefined : Math.round((comp.clubIds.length - index) * 100000 * (1 + (c.living ? c.living.clubs[row.clubId].reputation.value / 10 : c.management.economy.clubs[row.clubId].reputation)) / comp.tier));
        if (amount !== undefined && !c.management.economy.ledger.some(e => e.id === qualified(`prize:${comp.id}:${row.clubId}`)))
          calendarEntry(c, {
            id: qualified(`prize:${comp.id}:${row.clubId}`),
            clubId: row.clubId,
            type: 'prize',
            competitionId: comp.id,
            amount: calendarMoney(amount)
          });
      });
  }
}

export type StadiumExpansionSize = 'small' | 'medium' | 'large';

export interface StadiumProject {
  id: string;
  clubId: string;
  managerId: string;
  seatsAdded: number;
  startDate: string;
  completionDate: string;
  cost: number;
  targetCapacity: number;
  status: 'active' | 'completed';
  completedDate?: string;
}

export interface StadiumExpansionOption {
  size: StadiumExpansionSize;
  seatsAdded: number;
  days: number;
  cost: number;
  targetCapacity: number;
  allowed: boolean;
  reason?: string;
}

/** A capacity imported above the normal ceiling is preserved, never expanded. */
export function stadiumCapacityLimit(c: CalendarCareer, clubId: string): number {
  const source = c.origin.clubs.find(club => club.id === clubId);
  if (!source || !c.management.economy.clubs[clubId]) throw new Error('Clube inexistente.');
  if (source.capacity > 80000) return source.capacity;
  const reputation = c.living?.clubs[clubId]?.reputation.value ?? c.management.economy.clubs[clubId].reputation * 10;
  return reputation < 35 ? 32000 : reputation < 55 ? 50000 : reputation < 75 ? 68000 : 80000;
}

function stadiumMonthlyPayroll(c: CalendarCareer, clubId: string): number {
  const players = c.market ? contractWages(c, clubId) : calendarCurrentClubs(c).find(club => club.id === clubId)!.players.reduce((sum, player) => calendarMoney(sum + playerSalary(calendarFinancialPlayers(c).get(player.id)!)), 0);
  const staff = c.staff ? staffWages(c, clubId) : 0;
  const managerId = c.professional?.clubManagers[clubId];
  const managerWages = managerId ? c.professional!.profiles[managerId].salaryMonthly : 0;
  return calendarMoney(players + staff + managerWages);
}

export function stadiumExpansionOptions(c: CalendarCareer, clubId: string): StadiumExpansionOption[] {
  const limit = stadiumCapacityLimit(c, clubId), current = c.management.economy.clubs[clubId].stadiumCapacity;
  const source = c.origin.clubs.find(club => club.id === clubId)!;
  const active = c.stadiumProjects?.some(project => project.clubId === clubId && project.status === 'active');
  const enabled = c.origin.rulesVersion === 'ux-stadium-setpieces-1';
  const reserved = enabled && c.market ? marketReservedCash(c, clubId) : 0;
  const payroll = enabled ? stadiumMonthlyPayroll(c, clubId) : 0;
  const cash = calendarCash(c, clubId);
  const seatPrice = calendarMoney(Math.round(350 + current / 80000 * 650));
  return ([['small', 2500, 90], ['medium', 5000, 150], ['large', 10000, 240]] as const).map(([size, seats, days]) => {
    const seatsAdded = Math.max(0, Math.min(seats, limit - current));
    const targetCapacity = calendarMoney(current + seatsAdded);
    const gross = calendarMoney(seatsAdded * seatPrice);
    const cost = calendarMoney(size === 'large' ? Math.round(gross * .95) : gross);
    const reason = !enabled ? 'Obras de estádio não estão ativas nesta carreira.'
      : source.capacity > 80000 ? 'Capacidade de origem preservada; ampliação indisponível acima de 80.000 lugares.'
      : active ? 'Já existe uma obra ativa neste clube.'
      : seatsAdded < 1000 ? 'Teto de capacidade atingido; são necessários pelo menos 1.000 novos lugares.'
      : calendarMoney(cash - reserved) < calendarMoney(cost + payroll) ? 'Caixa insuficiente para a obra, compromissos e uma folha mensal.'
      : undefined;
    return { size, seatsAdded, days, cost, targetCapacity, allowed: reason === undefined, ...(reason ? { reason } : {}) };
  });
}

export function startStadiumExpansion(c: CalendarCareer, actor: CalendarActor, size: StadiumExpansionSize): CalendarCareer {
  if (c.origin.rulesVersion !== 'ux-stadium-setpieces-1') throw new Error('Obras de estádio não estão ativas nesta carreira.');
  if (!actor || !c.humanManagers.some(manager => manager.clubId !== null && manager.id === actor.managerId && manager.clubId === actor.clubId)) throw new Error('Treinador não autorizado.');
  const option = stadiumExpansionOptions(c, actor.clubId).find(option => option.size === size);
  if (!option) throw new Error('Porte de ampliação inválido.');
  if (!option.allowed) throw new Error(option.reason);
  const next = structuredClone(c);
  const project: StadiumProject = {
    id: `stadium:${c.transitions.length}:${actor.clubId}:${actor.managerId}`,
    clubId: actor.clubId, managerId: actor.managerId, seatsAdded: option.seatsAdded,
    startDate: c.currentDate, completionDate: addDays(c.currentDate, option.days),
    cost: option.cost, targetCapacity: option.targetCapacity, status: 'active'
  };
  (next.stadiumProjects ??= []).push(project);
  calendarEntry(next, { id: `stadium-start:${project.id}`, type: 'stadium', projectId: project.id, clubId: project.clubId, managerId: project.managerId, amount: -project.cost });
  return appendCalendarTransition(next, { type: 'startStadiumExpansion', actor, size });
}

/** Mutating calendar subreducer: only contracted targets, no RNG or repricing. */
export function completeStadiumProjects(c: CalendarCareer): void {
  if (c.origin.rulesVersion !== 'ux-stadium-setpieces-1') return;
  for (const project of c.stadiumProjects ?? []) {
    if (project.status !== 'active' || project.completionDate > c.currentDate) continue;
    const state = c.management.economy.clubs[project.clubId];
    calendarEntry(c, { id: `stadium-complete:${project.id}`, type: 'capacity', projectId: project.id, clubId: project.clubId, managerId: project.managerId, amount: 0, previous: state.stadiumCapacity, next: project.targetCapacity });
    state.stadiumCapacity = project.targetCapacity;
    project.status = 'completed';
    project.completedDate = project.completionDate;
  }
}

export function setCalendarCapacityState(c: CalendarCareer, actor: CalendarActor, capacity: number): void {
  if (c.origin.rulesVersion === 'ux-stadium-setpieces-1') throw new Error('Use uma obra de ampliação para alterar a capacidade.');
  if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > 300000)
    throw new Error('Capacidade inválida.');
  const state = c.management.economy.clubs[actor.clubId], previous = state.stadiumCapacity;
  if (previous === capacity)
    throw new Error('Capacidade não mudou.');
  calendarEntry(c, {
    id: `capacity:${c.transitions.length}:${actor.clubId}`,
    type: 'capacity',
    clubId: actor.clubId,
    managerId: actor.managerId,
    amount: 0,
    previous,
    next: capacity
  });
  state.stadiumCapacity = capacity;
}
