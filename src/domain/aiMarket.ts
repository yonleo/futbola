import type { CalendarCareer } from './calendarTypes';
import type { Player, Position } from './types';
import type { DealKind, MarketState, MarketTerms, SquadRole } from './contracts';
import {
  affordableDeal, contractWageLimit, contractWages, marketPlayer, marketReservedCash,
  marketRoster, marketState, marketValue, precontractEligible,
} from './contracts';
import { playerOverall } from './attributes';
import { calendarOptions } from './calendar';
import { calendarCash } from './calendarEconomy';
import { hash } from './random';
import { styleAffinity } from './managers';
import { injuryStatus } from './injuries';
import { createAINegotiation } from './negotiation';

const POSITIONS: readonly Position[] = ['GK', 'CB', 'FB', 'MF', 'FW'];
const SOFT_CAP: Record<Position, number> = { GK: 3, CB: 6, FB: 6, MF: 8, FW: 6 };
const MINIMUM: Record<Position, number> = { GK: 2, CB: 3, FB: 3, MF: 4, FW: 3 };
const DEPTH: Record<Position, number> = { GK: 2, CB: 4, FB: 4, MF: 6, FW: 4 };
const STARTERS: Record<Position, number> = { GK: 1, CB: 2, FB: 2, MF: 3, FW: 3 };
const active = (stage: MarketState['negotiations'][number]['stage']) => stage !== 'signed' && stage !== 'rejected';
const money = (value: number) => Math.max(0, Math.round(value));
const countPositions = (players: readonly Player[]) => {
  const counts: Record<Position, number> = { GK: 0, CB: 0, FB: 0, MF: 0, FW: 0 };
  for (const p of players) counts[p.position]++;
  return counts;
};

interface Budget { cash: number; spend: number; wageRoom: number; wageLimit: number; reputation: number }
interface Proposal { playerId: string; kind: DealKind; terms: MarketTerms; score: number; tie: number }

function budget(c: CalendarCareer, clubId: string): Budget {
  const s = marketState(c), wages = contractWages(c, clubId), wageLimit = contractWageLimit(c, clubId);
  const pending = s.pendingTransfers.filter(d => d.toClubId === clubId && d.status === 'pending');
  const pendingIds = new Set(pending.map(d => d.playerId));
  const open = s.negotiations.filter(n => n.buyerClubId === clubId && active(n.stage) && !pendingIds.has(n.playerId));
  const commitments = [...pending, ...open];
  let committedWages = 0;
  for (const d of commitments) {
    const ct = s.contracts[d.playerId];
    const salary = d.kind === 'loan'
      ? money(ct.salaryMonthly * (d.terms.wageSharePct ?? 100) / 100) + Math.max(0, d.terms.salaryMonthly - ct.salaryMonthly)
      : d.terms.salaryMonthly;
    committedWages += Math.max(0, salary - (d.kind === 'renew' && ct.ownerClubId === clubId ? ct.salaryMonthly : 0));
  }
  const cash = Math.max(0, calendarCash(c, clubId) - marketReservedCash(c, clubId)
    - open.reduce((sum, n) => sum + n.terms.fee + n.terms.signingBonus, 0));
  const reputation = c.living?.clubs[clubId]?.reputation.value
    ?? Math.min(100, (c.management.economy.clubs[clubId]?.reputation ?? 4) * 10);
  // Retain operating cash rather than treating every positive ledger balance as a transfer budget.
  const available = Math.max(0, cash - (wages + committedWages) * (reputation < 45 ? 3 : 2));
  return { cash: available, spend: money(available * (reputation < 45 ? .2 : .35)),
    wageRoom: Math.max(0, wageLimit - wages - committedWages), wageLimit, reputation };
}

function occupiedPlayers(s: MarketState): Set<string> {
  return new Set([
    ...s.pendingTransfers.filter(d => d.status === 'pending').map(d => d.playerId),
    ...s.negotiations.filter(n => active(n.stage)).map(n => n.playerId),
  ]);
}

function renewal(c: CalendarCareer, clubId: string, roster: Player[], b: Budget, blocked: Set<string>): Proposal | undefined {
  const s = marketState(c), ranked = [...roster].sort((a, z) => playerOverall(z) - playerOverall(a) || a.id.localeCompare(z.id));
  const important = new Set(ranked.slice(0, 11).map(p => p.id));
  const candidates = ranked.filter(p => {
    const ct = s.contracts[p.id], stage = s.satisfaction[p.id].stage;
    return ct.ownerClubId === clubId && !ct.loanClubId && ct.endSeason <= c.seasonYear
      && !blocked.has(p.id) && stage !== 'dissatisfied' && stage !== 'transfer_requested'
      && (ct.promisedRole === 'pillar' || ct.promisedRole === 'important' || important.has(p.id));
  });
  for (const p of candidates) {
    const ct = s.contracts[p.id], salaryMonthly = Math.max(1000, money(ct.salaryMonthly * 1.1));
    const signingBonus = money(salaryMonthly * .5);
    if (salaryMonthly - ct.salaryMonthly > b.wageRoom || signingBonus > b.cash) continue;
    return { playerId: p.id, kind: 'renew', score: 0, tie: 0, terms: {
      fee: 0, salaryMonthly, signingBonus, seasons: p.age >= 31 ? 2 : 3,
      promisedRole: ct.promisedRole,
      ...(ct.releaseClause !== undefined ? { releaseClause: Math.max(ct.releaseClause, salaryMonthly * 12) } : {}),
    } };
  }
  return undefined;
}

function acquisition(
  c: CalendarCareer, clubId: string, roster: Player[], pool: Player[], b: Budget,
  blocked: Set<string>, unavailable: Set<string>, windowOpen: boolean,
): Proposal | undefined {
  const s = marketState(c);
  const committedIds = new Set([
    ...s.pendingTransfers.filter(d => d.toClubId === clubId && d.kind !== 'renew' && d.status === 'pending').map(d => d.playerId),
    ...s.negotiations.filter(n => n.buyerClubId === clubId && n.kind !== 'renew' && active(n.stage)).map(n => n.playerId),
  ]);
  const committed = [...committedIds].filter(id => !roster.some(p => p.id === id)).map(id => marketPlayer(c, id));
  const projected = [...roster, ...committed];
  if (projected.length >= 28) return undefined;
  const total = countPositions(projected);
  const usable = [...roster.filter(p => !unavailable.has(p.id)), ...committed];
  const coverage = countPositions(usable);
  const replacement = new Set(s.replacementNeeds[clubId] ?? []);
  const philosophy = c.living?.clubs[clubId]?.board.philosophy ?? 'balanced';
  const elite = b.reputation >= 83;
  const improvement = philosophy === 'ambitious' ? 2 : philosophy === 'patient' ? 4 : 3;
  const quality = Object.fromEntries(POSITIONS.map(pos => [pos, roster.filter(p => p.position === pos && !unavailable.has(p.id))
    .map(playerOverall).sort((a, z) => z - a)])) as Record<Position, number[]>;
  const priority = (pos: Position) => {
    if (pos === 'GK' && coverage.GK < 2) return 100 + (2 - coverage.GK) * 10;
    if (replacement.has(pos) && coverage[pos] < DEPTH[pos]) return 90;
    if (coverage[pos] < MINIMUM[pos]) return 70 + (MINIMUM[pos] - coverage[pos]) * 5;
    if (usable.length < 18 && coverage[pos] < DEPTH[pos]) return 45;
    return 0;
  };
  // Rank first, then inspect at most 96 players' monetary packages per club/date.
  // No retries or negotiations within negotiations; all ties use the match-independent hash.
  const candidates = pool.filter(p => {
    const ct = s.contracts[p.id];
    if (ct.ownerClubId === clubId || ct.loanClubId || s.loans[p.id] || blocked.has(p.id)
      || unavailable.has(p.id) || total[p.position] >= SOFT_CAP[p.position]) return false;
    if (!windowOpen && !precontractEligible(c, p.id)) return false;
    const required = priority(p.position), strengths = quality[p.position];
    const xi = strengths[Math.min(strengths.length, STARTERS[p.position]) - 1] ?? 0;
    return required > 0 || (elite && playerOverall(p) >= xi + improvement);
  }).map(p => {
    const coach = c.professional?.profiles[c.professional.clubManagers[clubId]];
    const score = priority(p.position) * 100 + playerOverall(p) * (elite ? 4 : 1)
      + (coach ? (styleAffinity(p,coach.preferredStyle)-50)*.5 : 0)
      + (!c.professional && !elite && p.age <= 23 ? 12 + p.potential : 0)
      + (!elite && s.contracts[p.id].ownerClubId === null ? 25 : 0)
      + (!elite && s.listings[p.id] === 'loan' ? 15 : 0);
    return { p, score, tie: hash(`${c.origin.seed}:ai-market:${c.currentDate}:${clubId}:${p.id}`) };
  }).sort((a, z) => z.score - a.score || a.tie - z.tie || a.p.id.localeCompare(z.p.id)).slice(0, 96);
  let best: Proposal | undefined;
  for (const candidate of candidates) {
    const p = candidate.p, ct = s.contracts[p.id], strengths = quality[p.position];
    const xi = strengths[Math.min(strengths.length, STARTERS[p.position]) - 1] ?? 0;
    const overall = playerOverall(p), need = priority(p.position);
    // Depth signings must still be plausible backups, not merely the cheapest available body.
    if (strengths.length && overall < Math.max(1, xi - (need >= 70 ? 18 : 10))) continue;
    const promisedRole: SquadRole = overall >= (strengths[0] ?? 0) + 2 ? 'pillar'
      : overall >= xi && coverage[p.position] <= DEPTH[p.position] ? 'important'
      : p.age <= 21 ? 'prospect' : 'rotation';
    const squadReference = roster.length ? roster.reduce((sum, x) => sum + playerOverall(x), 0) / roster.length : 50;
    const baseline = ct.salaryMonthly || Math.max(1000, money(b.wageLimit / 24 * Math.max(.4, overall / Math.max(1, xi || squadReference)) ** 2));
    const salaryMonthly = Math.max(1000, money(baseline * 1.1));
    const value = marketValue(c, p.id);
    const kinds: DealKind[] = [];
    if (windowOpen) {
      if (ct.ownerClubId !== null && (s.listings[p.id] === 'loan' || ct.promisedRole === 'surplus'
        || (p.age <= 23 && (ct.promisedRole === 'prospect' || ct.promisedRole === 'rotation')))) kinds.push('loan');
      kinds.push('buy');
    }
    if (ct.ownerClubId !== null && precontractEligible(c, p.id)) kinds.push('precontract');
    for (const kind of kinds) {
      // Loan-only listings do not imply consent to a permanent sale.
      if (kind === 'buy' && s.listings[p.id] === 'loan') continue;
      const fee = kind === 'buy' ? money(value * (s.listings[p.id] === 'sale' ? 1 : 1.15))
        : kind === 'loan' ? money(value * .08) : 0;
      const signingBonus = kind === 'loan' ? 0 : money(salaryMonthly * (ct.ownerClubId === null || kind === 'precontract' ? 1 : .5));
      const wageSharePct = b.reputation < 45 ? 50 : 75;
      const wage = kind === 'loan'
        ? money(ct.salaryMonthly * wageSharePct / 100) + Math.max(0, salaryMonthly - ct.salaryMonthly)
        : salaryMonthly;
      if (fee + signingBonus > b.spend || wage > b.wageRoom) continue;
      const costly = fee + signingBonus > b.spend * .5 || wage > b.wageLimit * .08;
      const protectedPlayers = roster.filter(x => x.position === p.position && !unavailable.has(x.id)
        && (s.contracts[x.id].promisedRole === 'pillar' || (c.living?.stars[x.id]?.level ?? 'none') !== 'none'));
      if (costly && protectedPlayers.length >= STARTERS[p.position]
        && overall < Math.min(...protectedPlayers.map(playerOverall)) + 5) continue;
      if (!need && costly && (promisedRole === 'rotation' || promisedRole === 'prospect')) continue;
      const loanEndDate = `${Math.min(c.seasonYear, ct.endSeason)}-12-31`;
      if (kind === 'loan' && loanEndDate <= c.currentDate) continue;
      const terms: MarketTerms = { fee, salaryMonthly, signingBonus, seasons: p.age >= 31 ? 2 : 3, promisedRole,
        ...(kind === 'loan' ? { wageSharePct, loanEndDate } : {}) };
      const expense = (fee + signingBonus + wage * 6) / Math.max(1, b.spend + b.wageLimit * 6);
      const score = candidate.score - expense * (elite ? 25 : 80)
        + (!elite && (kind === 'loan' || kind === 'precontract' || ct.ownerClubId === null) ? 18 : 0)
        - (need > 0 && kind === 'precontract' && windowOpen ? 35 : 0);
      if (!best || score > best.score || (score === best.score && candidate.tie < best.tie)) {
        best = { playerId: p.id, kind, terms, score, tie: candidate.tie };
      }
    }
  }
  return best;
}

/** Deterministic daily hook. Mutates only the supplied career clone through the shared proposal API. */
export function planAIMarket(c: CalendarCareer, options?: { longTermUnavailableIds?: readonly string[] }): void {
  if ((c.origin.rulesVersion !== 'market-contracts-1' && c.origin.rulesVersion !== 'manager-career-1' && c.origin.rulesVersion !== 'staff-injuries-1' && c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1') || !c.market) return;
  const s = marketState(c), human = new Set(c.humanManagers.map(m => m.clubId));
  const civilDay = Math.floor(Date.parse(`${c.currentDate}T00:00:00Z`) / 86_400_000);
  const clubs = c.origin.clubs.filter(club => !human.has(club.id)
    && ((civilDay % 7) + 7) % 7 === hash(`${c.origin.seed}:ai-market-week:${club.id}`) % 7
    && !s.negotiations.some(n => n.buyerClubId === club.id && n.createdDate === c.currentDate))
    .sort((a, z) => a.id.localeCompare(z.id));
  if (!clubs.length) return;
  const windowOpen = calendarOptions(c).transferWindows.some(w => w.start <= c.currentDate && c.currentDate <= w.end);
  const unavailable = new Set(options?.longTermUnavailableIds ?? []), blocked = occupiedPlayers(s);
  if(c.medical)for(const [id,r] of Object.entries(c.medical.players))if(injuryStatus(r,c.currentDate)!=='fit')blocked.add(id);
  const retired = new Set(s.retiredIds);
  const pool = Object.keys(s.registry).filter(id => !retired.has(id)).sort().map(id => marketPlayer(c, id));
  for (const club of clubs) {
    const roster = marketRoster(c, club.id), b = budget(c, club.id);
    const proposal = renewal(c, club.id, roster, b, blocked)
      ?? acquisition(c, club.id, roster, pool, b, blocked, unavailable, windowOpen);
    if (!proposal || !affordableDeal(c, {
      id: `ai-plan:${c.currentDate}:${club.id}`, toClubId: club.id,
      playerId: proposal.playerId, kind: proposal.kind, terms: proposal.terms,
    })) continue;
    createAINegotiation(c, club.id, proposal.playerId, proposal.kind, proposal.terms);
    blocked.add(proposal.playerId);
  }
}
