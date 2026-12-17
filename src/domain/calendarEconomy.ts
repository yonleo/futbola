
import type { CalendarCareer, CalendarActor } from './calendarTypes';
import type { Club } from './types';
import { playerSalary, playerValue } from './management';
import { leagueStandings } from './competitions';
import { calendarCompetitions, calendarFinancialPlayers } from './calendar';

export interface CalendarLedgerEntry {
  id: string;
  date: string;
  sequence: number;
  clubId: string;
  type: 'transfer' | 'ticket' | 'wages' | 'prize' | 'reputation' | 'capacity';
  amount: number;
  fixtureId?: string;
  competitionId?: string;
  previous?: number;
  next?: number;
  managerId?: string;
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
  for (const club of clubs) {
    const base = calendarFinancialPlayers(c);
    calendarEntry(c, {
      id: `wages:${month}:${club.id}`,
      clubId: club.id,
      type: 'wages',
      amount: -calendarMoney(club.players.reduce((s, p) => calendarMoney(s + playerSalary(base.get(p.id)!)), 0))
    });
  }
}

export function calendarMatchEconomy(c: CalendarCareer, fixtureIds: string[], previousResults: CalendarCareer['results']): void {
  const economy = c.management.economy;
  for (const id of fixtureIds) {
    const f = c.fixtures.find(x => x.id === id)!, r = c.results[id], comp = calendarCompetitions(c).find(x => x.id === f.competitionId)!;
    const table = comp.format === 'cup' ? [] : leagueStandings(comp, c.fixtures, previousResults), row = table.find(x => x.clubId === f.homeId), rank = table.findIndex(x => x.clubId === f.homeId), s = economy.clubs[f.homeId];
    const campaign = row?.played ? row.points / (row.played * 3) : .5, position = row?.played ? (table.length - 1 - rank) / Math.max(1, table.length - 1) : .5;
    const occupancy = Math.min(1, .35 + .035 * s.reputation + .2 * (campaign + position) / 2);
    calendarEntry(c, {
      id: `ticket:${id}`,
      type: 'ticket',
      clubId: f.homeId,
      fixtureId: id,
      competitionId: comp.id,
      amount: calendarMoney(Math.floor(s.stadiumCapacity * occupancy) * 30)
    });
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
    if (comp.format === 'cup')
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
    if (comp.format === 'cup') {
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
        const amount = comp.prizeByPosition?.[index] ?? (comp.prizeByPosition ? undefined : Math.round((comp.clubIds.length - index) * 100000 * (1 + c.management.economy.clubs[row.clubId].reputation) / comp.tier));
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

export function setCalendarCapacityState(c: CalendarCareer, actor: CalendarActor, capacity: number): void {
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
