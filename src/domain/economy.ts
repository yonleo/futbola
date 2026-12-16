import { playerSalary, playerValue } from './management';
import type { DetailedCareer, ModernCareer } from './detailedTypes';
import type { Club } from './types';

// Provisional round-ledger-1 coefficients, versioned independently of old saves.
export const ECONOMY_RULES = Object.freeze({ ticketPrice: 30, baseOccupancy: .35, reputationOccupancy: .035, campaignOccupancy: .2, annualWageMonths: 12, prizePerReputation: 100000, reputationStep: .01, minimumCapacity: 0, maximumCapacity: 300000 });
export interface ClubEconomy { reputation: number; stadiumCapacity: number }
export interface LedgerEntry {
  id: string; round: number; clubId: string; type: 'transfer' | 'ticket' | 'wages' | 'prize' | 'reputation' | 'capacity';
  amount: number; fixtureId?: string; competitionId?: string; transferIndex?: number; managerId?: string;
  previous?: number; next?: number;
}
export interface Economy {
  model: 'round-ledger-1'; initialClubs: Record<string, ClubEconomy>; clubs: Record<string, ClubEconomy>; ledger: LedgerEntry[];
}
export function safeMoney(amount: number): number { if (!Number.isSafeInteger(amount)) throw new Error('Valor monetário fora do intervalo seguro.'); return amount; }
export function initialCash(club: Club): number { return safeMoney(Math.round(club.players.reduce((sum, p) => safeMoney(sum + playerValue(p)), 0) * .2)); }
export function createEconomy(clubs: Club[]): Economy {
  const initialClubs = Object.fromEntries(clubs.map(c => [c.id, { reputation: c.reputation, stadiumCapacity: c.capacity }]));
  return { model: 'round-ledger-1', initialClubs, clubs: structuredClone(initialClubs), ledger: [] };
}
export function ledgerCash(career: ModernCareer, clubId: string): number {
  const club = career.origin.clubs.find(c => c.id === clubId); if (!club) throw new Error('Clube inexistente.');
  return career.management.economy.ledger.filter(e => e.clubId === clubId).reduce((sum, e) => safeMoney(sum + e.amount), initialCash(club));
}
export function appendLedger(economy: Economy, entry: LedgerEntry): void {
  safeMoney(entry.amount);
  if (economy.ledger.some(e => e.id === entry.id)) throw new Error('Lançamento financeiro duplicado.');
  economy.ledger.push(entry);
}
function standingsAt(career: ModernCareer, competitionId: string, through: number) {
  const competition = career.competitions.find(c => c.id === competitionId)!;
  const rows = new Map(competition.clubIds.map(id => [id, { id, points: 0, played: 0, wins: 0, gd: 0, gf: 0 }]));
  for (const fixture of career.origin.fixtures.filter(f => f.competitionId === competitionId && f.round <= through)) {
    const result = career.results[fixture.id]; if (!result) continue;
    const home = rows.get(fixture.homeId)!, away = rows.get(fixture.awayId)!;
    home.played++; away.played++; home.gf += result.homeGoals; away.gf += result.awayGoals;
    home.gd += result.homeGoals - result.awayGoals; away.gd += result.awayGoals - result.homeGoals;
    if (result.homeGoals === result.awayGoals) { home.points++; away.points++; }
    else { const winner = result.homeGoals > result.awayGoals ? home : away; winner.points += 3; winner.wins++; }
  }
  return [...rows.values()].sort((a,b) => b.points-a.points || b.wins-a.wins || b.gd-a.gd || b.gf-a.gf || a.id.localeCompare(b.id));
}
// Financial replay calls this same pure reducer with the historical ownership and
// dynamic state at each round, never the final balance or final roster.
export function applyRoundEconomy(career: ModernCareer, round: number, clubs: Club[]): ModernCareer {
  const next = structuredClone(career), economy = next.management.economy;
  const fixtures = career.origin.fixtures.filter(f => f.round === round);
  // Ownership changes with transfers, signed wage values do not change with training.
  const financialPlayers = new Map(career.origin.clubs.flatMap(c => c.players.map(p => [p.id, p] as const)));
  for (const fixture of fixtures) {
    const result = career.results[fixture.id]; if (!result) throw new Error('Resultado ausente para fechar finanças.');
    const competition = career.competitions.find(c => c.id === fixture.competitionId)!;
    const tableBefore = standingsAt(career, competition.id, round - 1);
    const homeRow = tableBefore.find(r => r.id === fixture.homeId)!;
    const state = economy.clubs[fixture.homeId];
    const campaign = homeRow.played ? homeRow.points / (homeRow.played * 3) : .5;
    const rank = tableBefore.findIndex(r => r.id === fixture.homeId);
    const tableFactor = homeRow.played ? (tableBefore.length - 1 - rank) / Math.max(1, tableBefore.length - 1) : .5;
    const occupancy = Math.min(1, ECONOMY_RULES.baseOccupancy + state.reputation * ECONOMY_RULES.reputationOccupancy + (campaign + tableFactor) / 2 * ECONOMY_RULES.campaignOccupancy);
    const amount = safeMoney(Math.floor(state.stadiumCapacity * occupancy) * ECONOMY_RULES.ticketPrice);
    appendLedger(economy, { id: `ticket:${fixture.id}`, type: 'ticket', round, clubId: fixture.homeId, amount, fixtureId: fixture.id, competitionId: competition.id });
    for (const clubId of [fixture.homeId, fixture.awayId]) {
      const previous = economy.clubs[clubId].reputation;
      const goals = clubId === fixture.homeId ? result.homeGoals - result.awayGoals : result.awayGoals - result.homeGoals;
      const change = goals === 0 ? 0 : Math.sign(goals) * ECONOMY_RULES.reputationStep;
      const reputation = Math.max(0, Math.min(10, previous + change));
      appendLedger(economy, { id: `reputation:${fixture.id}:${clubId}`, type: 'reputation', round, clubId, amount: 0, previous, next: reputation, fixtureId: fixture.id, competitionId: competition.id });
      economy.clubs[clubId].reputation = reputation;
    }
  }
  const paid = new Set<string>();
  for (const competition of career.competitions) {
    const seasonRounds = Math.max(...career.origin.fixtures.filter(f => f.competitionId === competition.id).map(f => f.round));
    if (round > seasonRounds) continue;
    for (const clubId of competition.clubIds) {
      if (paid.has(clubId)) throw new Error('Clube em duas competições ativas: folha duplicada recusada.');
      paid.add(clubId);
      const club = clubs.find(c => c.id === clubId)!;
      const wages = safeMoney(-Math.round(club.players.reduce((sum,p) => safeMoney(sum + playerSalary(financialPlayers.get(p.id)!)), 0) * ECONOMY_RULES.annualWageMonths / seasonRounds));
      appendLedger(economy, { id: `wages:${round}:${clubId}`, type: 'wages', round, clubId, amount: wages, competitionId: competition.id });
    }
  }
  for (const competition of career.competitions) {
    const last = Math.max(...career.origin.fixtures.filter(f => f.competitionId === competition.id).map(f => f.round));
    if (last !== round) continue;
    const table = standingsAt(career, competition.id, round);
    table.forEach((row, rank) => appendLedger(economy, { id: `prize:${competition.id}:${row.id}`, type: 'prize', round, clubId: row.id, competitionId: competition.id,
      amount: safeMoney(Math.round((table.length-rank) * ECONOMY_RULES.prizePerReputation * (1 + economy.clubs[row.id].reputation) / competition.tier)) }));
  }
  for (const club of clubs) ledgerCash(next, club.id);
  return next;
}
// Capacity is an explicit management action, not silently copied from the dataset.
export function applyCapacity(career: ModernCareer, actor: { managerId: string; clubId: string }, capacity: number): ModernCareer {
  if (!career.humanManagers.some(m => m.id === actor.managerId && m.clubId === actor.clubId)) throw new Error('Treinador não autorizado.');
  if (!Number.isSafeInteger(capacity) || capacity < ECONOMY_RULES.minimumCapacity || capacity > ECONOMY_RULES.maximumCapacity) throw new Error('Capacidade inválida.');
  const next = structuredClone(career), economy = next.management.economy;
  const previous = economy.clubs[actor.clubId].stadiumCapacity;
  if (capacity === previous) throw new Error('Capacidade não mudou.');
  appendLedger(economy, { id: `capacity:${career.round}:${actor.clubId}:${economy.ledger.filter(e=>e.type==='capacity').length}`, type:'capacity', round:career.round, clubId:actor.clubId, managerId:actor.managerId, amount:0, previous, next:capacity });
  economy.clubs[actor.clubId].stadiumCapacity = capacity;
  return next;
}
export const updateStadiumCapacity = applyCapacity;
