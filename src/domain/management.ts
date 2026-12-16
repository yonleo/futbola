import { isModernCareer, requireManager, type ManagerActor } from './architecture';
import { appendLedger, ledgerCash, safeMoney, type Economy } from './economy';
import { autoLineup } from './game';
import { playerOverall } from './attributes';
import type { Club, Player } from './types';
import type { DetailedCareer } from './detailedTypes';

export interface Transfer { id?: string; managerId?: string; round: number; playerId: string; from: string; to: string; amount: number }
export interface Management {
  economy?: Economy;
  startedRound: number;
  watchlist: string[];
  transfers: Transfer[];
  ratingTotals: Record<string, { sum: number; appearances: number }>;
}
export interface MarketPlayer { player: Player; club: Club; value: number; salary: number; status: 'Titular' | 'Reserva'; watched: boolean }
export interface TransferPreview { playerInterest: boolean; clubInterest: boolean; askingPrice: number; cash: number; wageBill: number; wageLimit: number; salary: number; reason: string | null }
// Economia de teste, não valores da fonte. Unidades monetárias inteiras (R$).
export function playerValue(player: Player): number {
  return Math.round(player.overall ** 3 * Math.max(.45, (45 - player.age) / 20) / 1000) * 10000;
}
export const playerSalary = (player: Player): number => Math.max(1000, Math.round(playerValue(player) / 2000) * 100);
// Ownership replay uses the frozen source, independently of attribute development.
function baseClubs(career: DetailedCareer, round = career.round): Club[] {
  const clubs = career.origin.clubs.map(club => ({ ...club, players: [...club.players] }));
  for (const transfer of career.management?.transfers ?? []) {
    if (transfer.round > round) continue;
    const from = clubs.find(club => club.id === transfer.from)!;
    const to = clubs.find(club => club.id === transfer.to)!;
    const index = from.players.findIndex(player => player.id === transfer.playerId);
    if (index < 0 || !to) throw new Error('Histórico de transferências inconsistente.');
    const [player] = from.players.splice(index, 1);
    to.players.push({ ...player, clubId: to.id });
  }
  if (isModernCareer(career)) for (const club of clubs) {
    const state = career.management.economy.clubs[club.id];
    club.reputation = state.reputation; club.capacity = state.stadiumCapacity;
  }
  return clubs;
}
export function currentClubs(career: DetailedCareer, round = career.round): Club[] {
  const clubs = baseClubs(career, round);
  if (career.simulationModel !== 'attributes-1' || !career.attributeDevelopment) return clubs;
  return clubs.map(club => ({ ...club, players: club.players.map(player => {
    const state = career.attributeDevelopment!.players[player.id];
    if (!state) throw new Error('Estado de atributos incompleto.');
    const projected = { ...player, individualAttributes: { ...state.attributes } };
    return { ...projected, overall: playerOverall(projected) };
  }) }));
}
// Financial eligibility remains anchored to the source ratings, so development cannot
// retroactively invalidate a signed transfer or silently change the economy model.
function financialCareer(career: DetailedCareer): DetailedCareer {
  return career.attributeDevelopment ? { ...career, attributeDevelopment: undefined } : career;
}
export function ratingTotals(career: DetailedCareer): Management['ratingTotals'] {
  const totals: Management['ratingTotals'] = {};
  for (const result of Object.values(career.results)) for (const [id, rating] of Object.entries(result.ratings)) {
    const record = totals[id] ??= { sum: 0, appearances: 0 };
    record.sum = Math.round((record.sum + rating) * 10) / 10; record.appearances++;
  }
  return totals;
}
export function upgradeManagement(career: DetailedCareer): DetailedCareer {
  if (career.schemaVersion === 3) return career;
  return { ...structuredClone(career), schemaVersion: 3, management: { startedRound: career.round, watchlist: [], transfers: [], ratingTotals: ratingTotals(career) } };
}
export function marketPlayers(career: DetailedCareer): MarketPlayer[] {
  const base = baseClubs(career);
  return currentClubs(career).flatMap(club => {
    const financialClub = base.find(item => item.id === club.id)!;
    const lineup = autoLineup(financialClub);
    return club.players.map(player => {
      const financialPlayer = financialClub.players.find(item => item.id === player.id)!;
      return { player, club, value: playerValue(financialPlayer), salary: playerSalary(financialPlayer), status: lineup.includes(player.id) ? 'Titular' as const : 'Reserva' as const, watched: career.management?.watchlist.includes(player.id) ?? false };
    });
  });
}
export function clubFinance(career: DetailedCareer, clubId: string) {
  const original = career.origin.clubs.find(club => club.id === clubId)!;
  const initialPayroll = original.players.reduce((sum, player) => sum + playerSalary(player), 0);
  const initialCash = original.players.reduce((sum, player) => sum + playerValue(player), 0) * .2;
  const cash = isModernCareer(career) ? ledgerCash(career, clubId) : Math.round(initialCash) + (career.management?.transfers ?? []).reduce((sum, t) => sum + (t.to === clubId ? -t.amount : t.from === clubId ? t.amount : 0), 0);
  const wageBill = baseClubs(career).find(club => club.id === clubId)!.players.reduce((sum, player) => sum + playerSalary(player), 0);
  return { cash, wageBill, wageLimit: Math.round(initialPayroll * 1.3) };
}
export function transferPreview(career: DetailedCareer, playerId: string, actor?: ManagerActor): TransferPreview {
  const manager = requireManager(career, actor);
  career = financialCareer(career);
  const entry = marketPlayers(career).find(row => row.player.id === playerId);
  if (!entry) throw new Error('Jogador não encontrado.');
  const { player, club } = entry, ownId = manager.clubId;
  const own = currentClubs(career).find(club => club.id === ownId)!;
  const finance = clubFinance(career, ownId);
  const ownStrength = own.players.reduce((sum, p) => sum + p.overall, 0) / own.players.length;
  const playerInterest = player.overall <= ownStrength + 12;
  let clubInterest = club.id !== ownId;
  try { autoLineup({ ...club, players: club.players.filter(p => p.id !== playerId) }); } catch { clubInterest = false; }
  const askingPrice = Math.round(entry.value * (entry.status === 'Titular' ? 1.25 : 1.05));
  const humanSeller = isModernCareer(career) && career.humanManagers.some(m => m.clubId === club.id);
  const reason = humanSeller && club.id !== ownId ? 'Transferências entre clubes humanos exigem negociação bilateral ainda não implementada.' : club.id === ownId ? 'O jogador já pertence ao seu clube.' : !playerInterest ? 'O jogador não tem interesse no projeto atual.' : !clubInterest ? 'O clube não pode liberar este jogador sem comprometer o elenco.' : finance.cash < askingPrice ? 'Caixa insuficiente.' : finance.wageBill + entry.salary > finance.wageLimit ? 'Limite de folha excedido.' : null;
  return { ...finance, salary: entry.salary, playerInterest, clubInterest, askingPrice, reason };
}
export function toggleWatchlist(career: DetailedCareer, id: string): DetailedCareer {
  if (!career.management || !career.origin.clubs.some(club => club.players.some(p => p.id === id))) throw new Error('Ative a gestão e selecione um jogador válido.');
  const watchlist = career.management.watchlist.includes(id) ? career.management.watchlist.filter(p => p !== id) : [...career.management.watchlist, id];
  return { ...career, management: { ...career.management, watchlist } };
}
export function finalizeTransfer(career: DetailedCareer, id: string, amount: number, active: boolean, actor?: ManagerActor): DetailedCareer {
  const manager = requireManager(career, actor);
  if (active) throw new Error('Transferências só podem ser finalizadas após o apito final da rodada.');
  if (!career.management || career.schemaVersion !== 3) throw new Error('Ative a gestão antes de negociar.');
  const preview = transferPreview(career, id, actor);
  if (preview.reason) throw new Error(preview.reason);
  if (!Number.isSafeInteger(amount) || amount < preview.askingPrice || amount > preview.cash) throw new Error('Oferta inválida ou acima do caixa disponível.');
  const seller = currentClubs(career).find(club => club.players.some(player => player.id === id))!;
  if (isModernCareer(career)) {
    if (career.humanManagers.some(m => m.clubId === seller.id)) throw new Error('Transferências entre clubes humanos exigem negociação bilateral ainda não implementada.');
    const next = structuredClone(career), index = next.management.transfers.length;
    const transferId = `transfer:${career.round}:${index}:${id}`;
    next.management.transfers.push({ id: transferId, managerId: manager.id, round: career.round, playerId: id, from: seller.id, to: manager.clubId, amount });
    for (const [clubId, value] of [[seller.id, amount], [manager.clubId, -amount]] as const) {
      appendLedger(next.management.economy, { id: `${transferId}:${clubId}`, round: career.round, clubId, type: 'transfer', amount: safeMoney(value), transferIndex: index, managerId: manager.id });
      ledgerCash(next, clubId);
    }
    return next;
  }
  return { ...career, management: { ...career.management, transfers: [...career.management.transfers, { round: career.round, playerId: id, from: seller.id, to: manager.clubId, amount }] } };
}
// Observação é metadado: pode mudar durante a partida sem invalidar o fechamento.
export function simulationFingerprint(career: DetailedCareer): string {
  return JSON.stringify(career.management ? { ...career, management: { ...career.management, watchlist: [] } } : career);
}
