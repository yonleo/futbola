import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeCalendarEvent, addCalendarManager, advanceDay, calendarClubFinance,
  calendarCurrentClubs, calendarPauseReason, commitCalendarMatchday, createCalendarCareer,
  resolveCalendarAIDate, startCalendarMatchday,
} from '../src/domain/calendar';
import { decodeCalendarSave, encodeCalendarSave } from '../src/domain/calendarSave';
import { calendarCash, closeCalendarMonth } from '../src/domain/calendarEconomy';
import {
  contractWages, exerciseLoanOption, marketRoster, marketState, marketValue,
  precontractEligible, processContractDates, processContractGap, signMarketDeal,
  type MarketTerms, type Negotiation,
} from '../src/domain/contracts';
import {
  createAINegotiation, processMarketDay, proposeMarket, respondMarket, sellerAssessment,
} from '../src/domain/negotiation';
import { planAIMarket } from '../src/domain/aiMarket';
import {
  createSatisfaction, mentoringAllowed, recordSatisfaction, refuseFairOffer, renewalAllowed,
} from '../src/domain/satisfaction';
import { mentorshipMultiplier } from '../src/domain/stars';
import {
  advanceToNextSeason, pendingYouthIntake, promoteYouthPlayer, releaseYouthPlayer,
} from '../src/domain/seasonTransition';
import { finishRound } from '../src/domain/roundSimulator';
import { playerSalary } from '../src/domain/management';
import { addDays } from '../src/domain/dates';
import type { CalendarActor, CalendarCareer } from '../src/domain/calendarTypes';
import type { Player, Position } from '../src/domain/types';
import { calendarDataset } from './helpers/calendarDataset';

// Entirely synthetic. Source/player identities are local to this fixture; no real saves/data.
function dataset() {
  const data = calendarDataset(6);
  const extra: Position[] = ['CB', 'FB', 'FB', 'MF', 'MF', 'MF', 'FW', 'FW'];
  for (const club of data.clubs) {
    const source = [...club.players];
    club.players.push(...extra.map((position, index) => ({
      ...structuredClone(source.find(p => p.position === position)!),
      id: `${club.id}:player-${16 + index}`, name: `Atleta sintético adicional ${index}`,
      position, sourceStarter: false,
    })));
  }
  data.source.selectedPlayerCount = data.clubs.reduce((sum, club) => sum + club.players.length, 0);
  for (const competition of data.competitions) {
    // Real calendar/competition engine, two disjoint leagues and a single-leg cup.
    competition.schedule = { startDate: competition.format === 'cup' ? '2027-01-20' : '2027-01-18', intervalDays: 7 };
    if (competition.format === 'cup') competition.cup = { legs: 1, finalLegs: 1, advancePrize: 1000, titlePrize: 5000 };
  }
  return data;
}
function career(seed = 8127, rules: 'market-contracts-1' | 'living-club-1' | undefined = 'market-contracts-1') {
  const data = dataset();
  return createCalendarCareer(data, data.clubs[0].id, seed, 'Gestor sintético', {
    seasonEndDate: '2027-03-31',
  }, rules);
}
const actor = (c: CalendarCareer): CalendarActor => {
  const manager = c.humanManagers[0];
  assert.ok(manager.clubId !== null);
  return { managerId: manager.id, clubId: manager.clubId };
};
function terms(c: CalendarCareer, playerId: string, patch: Partial<MarketTerms> = {}): MarketTerms {
  return {
    fee: marketValue(c, playerId) * 2,
    salaryMonthly: Math.ceil(marketState(c).contracts[playerId].salaryMonthly * 1.2),
    signingBonus: 0, seasons: 3, promisedRole: 'important', ...patch,
  };
}
// Unit scenario helper only: it deliberately bypasses negotiation, never the player contract settlement.
// Careers changed this way must not be encoded; replay tests below exclusively use public reducers.
function ready(c: CalendarCareer, playerId: string, buyerClubId: string, patch: Partial<MarketTerms> = {}, kind: Negotiation['kind'] = 'buy'): Negotiation {
  return {
    id: `scenario:${marketState(c).signedDeals.length}`, playerId, kind, buyerClubId,
    sellerClubId: marketState(c).contracts[playerId].ownerClubId,
    terms: terms(c, playerId, patch), createdDate: c.currentDate, responseDate: c.currentDate,
    round: 0, stage: 'ready', reason: 'Cenário sintético', improved: false,
  };
}
function acknowledge(c: CalendarCareer): CalendarCareer {
  let count = 0;
  while (calendarPauseReason(c)?.type === 'decision') {
    assert.ok(++count < 1000, 'notices must not cause an endless acknowledgment loop');
    const eventId = calendarPauseReason(c)!.eventId!;
    const notice = c.market?.notices.find(n => n.id === eventId);
    const manager = c.humanManagers.find(m => m.clubId === (notice?.clubId ?? actor(c).clubId))!;
    assert.ok(manager.clubId !== null);
    c = acknowledgeCalendarEvent(c, { managerId: manager.id, clubId: manager.clubId }, eventId);
  }
  return c;
}
function step(c: CalendarCareer): CalendarCareer {
  c = acknowledge(c);
  if (calendarPauseReason(c)?.type === 'matchday') {
    return commitCalendarMatchday(c, { ...finishRound(startCalendarMatchday(c)), date: c.currentDate });
  }
  const resolved = resolveCalendarAIDate(c);
  return calendarPauseReason(resolved)?.type === 'finished' ? resolved : advanceDay(resolved);
}
function until(c: CalendarCareer, predicate: (c: CalendarCareer) => boolean, max = 500): CalendarCareer {
  for (let count = 0; count < max; count++) {
    if (predicate(c)) return c;
    assert.notEqual(calendarPauseReason(c)?.type, 'finished', 'season finished before target scenario');
    c = step(c);
  }
  assert.fail('calendar scenario exceeded its bounded number of steps');
}
const positions: Position[] = ['GK', 'CB', 'FB', 'MF', 'FW'];
function positionCounts(players: Player[]) {
  return Object.fromEntries(positions.map(position => [position, players.filter(p => p.position === position).length])) as Record<Position, number>;
}

test('market base contracts, current clubs and monthly wages agree without changing synthetic origin', () => {
  const data = dataset(), original = structuredClone(data);
  const c = createCalendarCareer(data, data.clubs[0].id, 8127, 'Sintético', {}, 'market-contracts-1');
  const state = marketState(c);
  assert.equal(c.origin.rulesVersion, 'market-contracts-1');
  assert.equal(Object.keys(state.registry).length, 144);
  assert.equal(new Set(Object.keys(state.registry)).size, 144);
  for (const club of data.clubs) {
    const wages = club.players.reduce((sum, p) => sum + playerSalary(p), 0);
    assert.equal(contractWages(c, club.id), wages);
    assert.equal(calendarClubFinance(c, club.id).wageBill, wages);
    assert.deepEqual(marketRoster(c, club.id).map(p => p.id).sort(), club.players.map(p => p.id).sort());
    assert.deepEqual(calendarCurrentClubs(c).find(x => x.id === club.id)!.players.map(p => p.id).sort(), club.players.map(p => p.id).sort());
    for (const p of club.players) {
      const contract = state.contracts[p.id];
      assert.equal(contract.ownerClubId, club.id);
      assert.equal(contract.salaryMonthly, playerSalary(p));
      assert.ok(contract.endSeason >= 2027 && contract.endSeason <= 2030);
      assert.equal(contract.signingBonusPaid, 0);
      assert.equal(state.satisfaction[p.id].stage, 'satisfied');
    }
  }
  const initialLedger = structuredClone(c.management.economy.ledger);
  const clone = structuredClone(c);
  closeCalendarMonth(clone, calendarCurrentClubs(clone));
  for (const club of data.clubs) assert.equal(clone.management.economy.ledger.find(e => e.id === `wages:2027-01:${club.id}`)!.amount, -contractWages(c, club.id));
  assert.deepEqual(data, original);
  assert.deepEqual(c.origin.clubs, original.clubs);
  assert.deepEqual(c.management.economy.ledger, initialLedger);
});

test('seller coverage vetoes even a fair fee; a release clause bypasses the seller but not the player', () => {
  let c = career();
  const seller = c.origin.clubs[1].id, p = marketRoster(c, seller).find(p => p.position === 'FB')!;
  // Leave one fullback as an explicit synthetic coverage deficit.
  for (const other of marketRoster(c, seller).filter(x => x.position === 'FB' && x.id !== p.id)) marketState(c).contracts[other.id].ownerClubId = null;
  const offer = ready(c, p.id, actor(c).clubId);
  assert.equal(sellerAssessment(c, offer).accept, false);
  marketState(c).contracts[p.id].releaseClause = 100000;
  c = proposeMarket(c, actor(c), p.id, 'buy', terms(c, p.id, { fee: 100000, salaryMonthly: 1000, promisedRole: 'surplus' }));
  assert.equal(marketState(c).negotiations[0].stage, 'player');
  c.currentDate = marketState(c).negotiations[0].responseDate;
  processMarketDay(c);
  assert.equal(marketState(c).negotiations[0].stage, 'counter');
  assert.equal(marketState(c).contracts[p.id].ownerClubId, seller);
  const counter = structuredClone(marketState(c).negotiations[0].terms);
  c = respondMarket(c, actor(c), 'neg:0', 'accept');
  c.currentDate = marketState(c).negotiations[0].responseDate;
  processMarketDay(c);
  // Accepted clause offers must not be sent back through the seller coverage veto.
  assert.equal(marketState(c).negotiations[0].stage, 'ready');
  c.currentDate = addDays(c.currentDate, 1);
  processMarketDay(c);
  assert.equal(marketState(c).negotiations[0].stage, 'signed');
  assert.equal(marketState(c).contracts[p.id].ownerClubId, actor(c).clubId);
  assert.equal(marketState(c).contracts[p.id].salaryMonthly, counter.salaryMonthly);
});

test('a fair human-seller refusal formalizes existing dissatisfaction, not arbitrary low bids', () => {
  let c = career();
  const human = actor(c), buyer = c.origin.clubs[1].id, p = marketRoster(c, human.clubId)[5];
  for (let i = 0; i < 8; i++) marketState(c).satisfaction[p.id] = recordSatisfaction(marketState(c).satisfaction[p.id], { role: 'pillar', minutes: 0 });
  createAINegotiation(c, buyer, p.id, 'buy', terms(c, p.id, { fee: 1 }));
  c.currentDate = marketState(c).negotiations[0].responseDate;
  processMarketDay(c);
  assert.equal(marketState(c).negotiations[0].stage, 'human_seller');
  c = respondMarket(c, human, 'neg:0', 'reject');
  assert.equal(marketState(c).satisfaction[p.id].blockedFairOffers, 0);
  createAINegotiation(c, buyer, p.id, 'buy', terms(c, p.id));
  c.currentDate = marketState(c).negotiations[1].responseDate;
  processMarketDay(c);
  c = respondMarket(c, human, 'neg:1', 'reject');
  assert.equal(marketState(c).satisfaction[p.id].stage, 'transfer_requested');
  assert.throws(() => proposeMarket(c, human, p.id, 'renew', terms(c, p.id, { fee: 0 })), /insatisfeito/);
});

test('three-club sell-on conserves gross fees, signing bonus and all ledger cash deltas', () => {
  const c = career(), [a, b, d] = c.origin.clubs.map(x => x.id), p = marketRoster(c, a)[16];
  const before = [a, b, d].map(id => calendarCash(c, id));
  signMarketDeal(c, ready(c, p.id, b, { fee: 1000000, signingBonus: 10000, sellOnPct: 20 }));
  assert.deepEqual(marketState(c).contracts[p.id].sellOnClause, { beneficiaryClubId: a, pct: 20 });
  signMarketDeal(c, ready(c, p.id, d, { fee: 1500000, signingBonus: 20000 }));
  const entries = c.management.economy.ledger.filter(e => e.contractId === 'deal:1');
  assert.equal(entries.find(e => e.id.endsWith(':fee-in'))!.amount, 1500000);
  assert.equal(entries.find(e => e.id.endsWith(':fee-out'))!.amount, -1500000);
  assert.equal(entries.find(e => e.id.endsWith(':sell-on-out'))!.amount, -300000);
  assert.equal(entries.find(e => e.id.endsWith(':sell-on-in'))!.amount, 300000);
  assert.equal(entries.reduce((sum, e) => sum + e.amount, 0), -20000);
  assert.deepEqual([a, b, d].map((id, i) => calendarCash(c, id) - before[i]), [1300000, 190000, -1520000]);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, d);
  assert.equal(new Set(c.management.economy.ledger.map(e => e.id)).size, c.management.economy.ledger.length);
});

test('loan preserves ownership, shares exactly one wage and returns only after its final day', () => {
  const c = career(), [owner, borrower] = c.origin.clubs.map(x => x.id), p = marketRoster(c, owner)[16];
  const salary = marketState(c).contracts[p.id].salaryMonthly;
  const initial = [contractWages(c, owner), contractWages(c, borrower)];
  signMarketDeal(c, ready(c, p.id, borrower, { fee: 10000, salaryMonthly: salary, wageSharePct: 35, loanEndDate: '2027-01-10', buyOptionFee: 200000 }, 'loan'));
  assert.equal(marketState(c).contracts[p.id].ownerClubId, owner);
  assert.equal(marketState(c).contracts[p.id].loanClubId, borrower);
  assert.ok(!marketRoster(c, owner).some(x => x.id === p.id));
  assert.ok(marketRoster(c, borrower).some(x => x.id === p.id));
  const share = Math.round(salary * .35);
  assert.deepEqual([contractWages(c, owner), contractWages(c, borrower)], [initial[0] - share, initial[1] + share]);
  closeCalendarMonth(c, calendarCurrentClubs(c));
  assert.equal(c.management.economy.ledger.filter(e => e.type === 'wages').reduce((sum, e) => sum - e.amount, 0), c.origin.clubs.reduce((sum, club) => sum + club.players.reduce((s, player) => s + playerSalary(player), 0), 0));
  c.currentDate = '2027-01-10'; processContractDates(c);
  assert.ok(marketState(c).loans[p.id]);
  c.currentDate = '2027-01-11'; processContractDates(c);
  assert.equal(marketState(c).loans[p.id], undefined);
  assert.equal(marketState(c).contracts[p.id].loanClubId, undefined);
  assert.deepEqual([contractWages(c, owner), contractWages(c, borrower)], initial);
  assert.ok(marketState(c).ownershipEvents.some(e => e.playerId === p.id && e.reason === 'return'));
});

test('loan option is optional, actor-authorized and settles the agreed fee exactly once', () => {
  let c = career();
  const borrower = actor(c), owner = c.origin.clubs[1].id, p = marketRoster(c, owner)[16];
  signMarketDeal(c, ready(c, p.id, borrower.clubId, { fee: 0, wageSharePct: 50, loanEndDate: '2027-01-10', buyOptionFee: 200000 }, 'loan'));
  const before = calendarCash(c, borrower.clubId), wage = marketState(c).loans[p.id].purchaseTerms!.salaryMonthly;
  assert.throws(() => exerciseLoanOption(c, { ...borrower, managerId: 'outsider' }, p.id), /autorizado/);
  c = exerciseLoanOption(c, borrower, p.id);
  assert.equal(calendarCash(c, borrower.clubId), before - 200000);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, borrower.clubId);
  assert.equal(marketState(c).contracts[p.id].salaryMonthly, wage);
  assert.equal(marketState(c).loans[p.id], undefined);
  assert.throws(() => exerciseLoanOption(c, borrower, p.id), /indisponível/);
});

test('outside-window signing reserves future arrival without moving a player or charging early', () => {
  const c = career(), [buyer, seller] = c.origin.clubs.map(x => x.id), p = marketRoster(c, seller)[16];
  c.currentDate = '2027-02-01';
  const before = calendarCash(c, buyer);
  signMarketDeal(c, ready(c, p.id, buyer, { fee: 200000, signingBonus: 10000 }));
  assert.equal(marketState(c).pendingTransfers[0].effectiveDate, '2027-07-01');
  assert.equal(marketState(c).contracts[p.id].ownerClubId, seller);
  assert.equal(calendarCash(c, buyer), before);
  c.currentDate = '2027-06-30'; processContractDates(c);
  assert.equal(marketState(c).pendingTransfers.length, 1);
  c.currentDate = '2027-07-01'; processContractDates(c);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, buyer);
  assert.equal(calendarCash(c, buyer), before - 210000);
  assert.equal(marketState(c).signedDeals[0].status, 'completed');
});

test('future loan option keeps the active loan and its frozen permanent package until arrival', () => {
  let c = career();
  const borrower = actor(c), owner = c.origin.clubs[1].id, p = marketRoster(c, owner)[23];
  const packageTerms = terms(c, p.id, { fee: 10000, salaryMonthly: 145000, seasons: 4, promisedRole: 'important', releaseClause: 3000000, wageSharePct: 40, loanEndDate: '2027-12-31', buyOptionFee: 250000 });
  signMarketDeal(c, ready(c, p.id, borrower.clubId, packageTerms, 'loan'));
  const frozen = structuredClone(marketState(c).loans[p.id].purchaseTerms!);
  c.currentDate = '2027-02-01';
  const before = calendarCash(c, borrower.clubId), wageBefore = contractWages(c, borrower.clubId);
  c = exerciseLoanOption(c, borrower, p.id);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, owner);
  assert.equal(marketState(c).contracts[p.id].loanClubId, borrower.clubId);
  assert.ok(marketState(c).loans[p.id]);
  assert.equal(contractWages(c, borrower.clubId), wageBefore);
  assert.equal(calendarCash(c, borrower.clubId), before);
  assert.deepEqual(marketState(c).pendingTransfers[0].terms, frozen);
  assert.equal(marketState(c).pendingTransfers[0].effectiveDate, '2027-07-01');
  c.currentDate = '2027-07-01'; processContractDates(c);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, borrower.clubId);
  assert.equal(marketState(c).loans[p.id], undefined);
  assert.equal(marketState(c).contracts[p.id].salaryMonthly, frozen.salaryMonthly);
  assert.equal(marketState(c).contracts[p.id].releaseClause, frozen.releaseClause);
  assert.equal(marketState(c).contracts[p.id].endSeason, 2030);
  assert.equal(calendarCash(c, borrower.clubId), before - frozen.fee);
});

test('future transfer freezes signed terms and posts its ledger only at the arrival sequence', () => {
  const c = career(), [buyer, seller] = c.origin.clubs.map(x => x.id), p = marketRoster(c, seller)[23];
  c.currentDate = '2027-02-01';
  const before = calendarCash(c, buyer), offer = ready(c, p.id, buyer, { fee: 350000, signingBonus: 25000, salaryMonthly: 140000 });
  signMarketDeal(c, offer);
  const signed = structuredClone(marketState(c).signedDeals[0]);
  offer.terms.fee = 999999; offer.terms.salaryMonthly = 1000;
  assert.deepEqual(marketState(c).signedDeals[0], signed);
  assert.deepEqual(marketState(c).pendingTransfers[0], signed);
  assert.equal(calendarCash(c, buyer), before);
  // Synthetic sequence separation isolates settlement bookkeeping; this unit clone is never saved.
  c.transitions.push({ type: 'advanceDay' });
  c.currentDate = '2027-07-01'; processContractDates(c);
  const ledger = c.management.economy.ledger.filter(entry => entry.contractId === signed.id);
  assert.equal(ledger.length, 3);
  assert.ok(ledger.every(entry => entry.date === '2027-07-01' && entry.sequence === 1));
  assert.equal(marketState(c).signedDeals[0].signedDate, '2027-02-01');
  assert.equal(marketState(c).signedDeals[0].signedSequence, 0);
  assert.deepEqual(marketState(c).signedDeals[0].terms, signed.terms);
  assert.equal(marketState(c).contracts[p.id].salaryMonthly, signed.terms.salaryMonthly);
  assert.equal(calendarCash(c, buyer), before - signed.terms.fee - signed.terms.signingBonus);
});

test('precontract requires the last six months and arrives only after original contract expiry', () => {
  const c = career(), [buyer, seller] = c.origin.clubs.map(x => x.id), p = marketRoster(c, seller)[16];
  marketState(c).contracts[p.id].endSeason = 2027;
  c.currentDate = '2027-06-30';
  assert.equal(precontractEligible(c, p.id), false);
  assert.throws(() => proposeMarket(c, actor(c), p.id, 'precontract', terms(c, p.id, { fee: 0 })), /seis meses/);
  c.currentDate = '2027-07-01';
  assert.equal(precontractEligible(c, p.id), true);
  signMarketDeal(c, ready(c, p.id, buyer, { fee: 0, signingBonus: 10000 }, 'precontract'));
  assert.equal(marketState(c).pendingTransfers[0].effectiveDate, '2028-01-01');
  c.currentDate = '2027-12-31'; processContractDates(c);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, seller);
  c.seasonYear = 2028; c.currentDate = '2028-01-01'; processContractDates(c);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, buyer);
  assert.equal(marketState(c).signedDeals[0].status, 'completed');
  const events = marketState(c).ownershipEvents.filter(e => e.playerId === p.id);
  assert.deepEqual(events.slice(-2).map(e => e.reason), ['expiry', 'transfer']);
});

test('contract gap processes July arrival, loan return and January precontract in chronological order without payroll', () => {
  const c = career(), [buyer, seller] = c.origin.clubs.map(x => x.id);
  const loanPlayer = marketRoster(c, seller)[23], prePlayer = marketRoster(c, seller)[22];
  marketState(c).contracts[loanPlayer.id].endSeason = 2027;
  marketState(c).contracts[prePlayer.id].endSeason = 2027;
  c.currentDate = '2027-02-01';
  signMarketDeal(c, ready(c, loanPlayer.id, buyer, { fee: 10000, loanEndDate: '2027-08-31', wageSharePct: 50 }, 'loan'));
  // Direct ready helper isolates future settlement; public precontract eligibility is tested separately.
  signMarketDeal(c, ready(c, prePlayer.id, buyer, { fee: 0 }, 'precontract'));
  c.currentDate = '2027-03-01';
  const wagesBefore = c.management.economy.ledger.filter(entry => entry.type === 'wages');
  processContractGap(c, '2028-01-01');
  assert.equal(c.currentDate, '2028-01-01');
  assert.equal(marketState(c).signedDeals[0].status, 'completed', 'the July loan must arrive before its August end, not fail in January');
  assert.equal(marketState(c).signedDeals[1].status, 'completed');
  assert.equal(marketState(c).contracts[prePlayer.id].ownerClubId, buyer);
  assert.deepEqual(marketState(c).ownershipEvents.filter(e => e.playerId === loanPlayer.id && e.reason !== 'youth').map(e => [e.date, e.reason]), [
    ['2027-07-01', 'loan'], ['2027-09-01', 'return'], ['2028-01-01', 'expiry'],
  ]);
  assert.ok(c.management.economy.ledger.filter(entry => entry.contractId === 'deal:0').every(entry => entry.date === '2027-07-01'));
  assert.deepEqual(c.management.economy.ledger.filter(entry => entry.type === 'wages'), wagesBefore);
});

test('actual early season transition settles a future July loan before its return and replays the gap', { timeout: 120000 }, () => {
  let c = career();
  c = until(c, state => state.currentDate >= '2027-02-01');
  const human = actor(c), seller = c.origin.clubs[1].id, p = marketRoster(c, seller)[23];
  c = proposeMarket(c, human, p.id, 'loan', terms(c, p.id, { fee: Math.ceil(marketValue(c, p.id) * .2), loanEndDate: '2027-08-31', wageSharePct: 50 }));
  const id = marketState(c).negotiations.at(-1)!.id;
  c = until(c, state => ['counter', 'signed', 'rejected'].includes(marketState(state).negotiations.find(n => n.id === id)!.stage));
  while (marketState(c).negotiations.find(n => n.id === id)!.stage === 'counter') {
    c = respondMarket(c, human, id, 'accept');
    c = until(c, state => ['counter', 'signed', 'rejected'].includes(marketState(state).negotiations.find(n => n.id === id)!.stage));
  }
  assert.equal(marketState(c).negotiations.find(n => n.id === id)!.stage, 'signed');
  const pending = marketState(c).pendingTransfers.find(deal => deal.playerId === p.id)!;
  assert.equal(pending.effectiveDate, '2027-07-01');
  const dealId = pending.id;
  c = until(c, state => calendarPauseReason(state)?.type === 'finished');
  assert.ok(c.currentDate < '2027-04-01');
  const wages = structuredClone(c.management.economy.ledger.filter(entry => entry.type === 'wages'));
  c = advanceToNextSeason(c);
  assert.equal(marketState(c).signedDeals.find(deal => deal.id === dealId)!.status, 'completed');
  const events = marketState(c).ownershipEvents.filter(event => event.playerId === p.id);
  assert.ok(events.some(event => event.reason === 'loan' && event.date === '2027-07-01'));
  assert.ok(events.some(event => event.reason === 'return' && event.date === '2027-09-01'));
  const feeEntries = c.management.economy.ledger.filter(entry => entry.contractId === dealId);
  assert.equal(feeEntries.length, 2);
  assert.ok(feeEntries.every(entry => entry.date === '2027-07-01'));
  assert.deepEqual(c.management.economy.ledger.filter(entry => entry.type === 'wages'), wages);
  assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)), c);
});

function auction(humanLoses: boolean) {
  const c = career(), [human, ai, seller] = c.origin.clubs.map(x => x.id), p = marketRoster(c, seller)[16];
  const low = terms(c, p.id, { salaryMonthly: 130000 });
  const high = { ...low, salaryMonthly: 150000 };
  // Explicit ready pool isolates arbitration from independently tested club/player delays.
  const humanOffer = ready(c, p.id, human, humanLoses ? low : high);
  humanOffer.id = 'scenario:human'; humanOffer.auctionDate = '2027-01-02';
  const aiOffer = ready(c, p.id, ai, humanLoses ? high : low);
  aiOffer.id = 'scenario:ai'; aiOffer.auctionDate = '2027-01-02';
  marketState(c).negotiations.push(humanOffer, aiOffer);
  c.currentDate = '2027-01-02';
  return { c, p, humanOffer, aiOffer };
}

test('only a losing human receives a one-day auction warning and may improve once before its deadline', () => {
  let { c, p } = auction(true);
  processMarketDay(c);
  assert.equal(marketState(c).signedDeals.length, 0);
  assert.ok(marketState(c).negotiations.every(n => n.stage === 'auction' && n.warningDeadline === '2027-01-03'));
  const warning = marketState(c).notices.filter(n => n.label.includes('um dia'));
  assert.equal(warning.length, 1);
  assert.equal(warning[0].clubId, actor(c).clubId);
  c = respondMarket(c, actor(c), 'scenario:human', 'counter', terms(c, p.id, { salaryMonthly: 170000 }));
  assert.throws(() => respondMarket(c, actor(c), 'scenario:human', 'counter', terms(c, p.id, { salaryMonthly: 180000 })), /encerrado/);
  c.currentDate = '2027-01-03';
  assert.throws(() => respondMarket(c, actor(c), 'scenario:human', 'counter', terms(c, p.id, { salaryMonthly: 190000 })), /encerrado/);
  processMarketDay(c);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, actor(c).clubId);
  assert.equal(marketState(c).signedDeals.length, 1);
  assert.equal(marketState(c).negotiations.find(n => n.id === 'scenario:ai')!.stage, 'rejected');
});

test('an already-leading human cannot use the losing-human auction improvement privilege', () => {
  let c = career();
  c = addCalendarManager(c, { id: 'manager-2', name: 'Outro gestor sintético', clubId: c.origin.clubs[1].id });
  const p = marketRoster(c, c.origin.clubs[2].id)[23];
  const leading = ready(c, p.id, actor(c).clubId, { salaryMonthly: 160000 });
  leading.id = 'scenario:leading'; leading.auctionDate = '2027-01-02';
  const manager = c.humanManagers[1];
  assert.ok(manager.clubId !== null);
  const losing = ready(c, p.id, manager.clubId, { salaryMonthly: 140000 });
  losing.id = 'scenario:losing'; losing.auctionDate = '2027-01-02';
  marketState(c).negotiations.push(leading, losing);
  c.currentDate = '2027-01-02'; processMarketDay(c);
  assert.equal(marketState(c).negotiations[0].auctionCanImprove, false);
  assert.equal(marketState(c).negotiations[1].auctionCanImprove, true);
  assert.throws(() => respondMarket(c, actor(c), leading.id, 'counter', terms(c, p.id, { salaryMonthly: 180000 })), /encerrado/);
});

test('a losing AI does not delay a human winner with an auction warning', () => {
  const { c, p } = auction(false);
  processMarketDay(c);
  assert.equal(marketState(c).signedDeals.length, 1);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, actor(c).clubId);
  assert.equal(marketState(c).notices.some(n => n.label.includes('um dia')), false);
});

test('satisfaction eligibility is optional; only a formal request removes the mentor benefit', () => {
  let unhappy = createSatisfaction();
  const young = { id: 'synthetic:young', age: 20, position: 'MF' as const };
  const mentor = { id: 'synthetic:mentor', age: 30, position: 'MF' as const };
  assert.equal(mentorshipMultiplier(young, [{ player: mentor, level: 'red' }]), 1.15);
  assert.equal(mentorshipMultiplier(young, [{ player: mentor, level: 'red', eligible: false }]), 1);
  for (let i = 0; i < 8; i++) unhappy = recordSatisfaction(unhappy, { role: 'pillar', minutes: 0 });
  assert.equal(unhappy.stage, 'dissatisfied');
  assert.equal(renewalAllowed(unhappy), false);
  assert.equal(mentorshipMultiplier(young, [{ player: mentor, level: 'red', eligible: mentoringAllowed(unhappy) }]), 1.15);
  const unavailable = recordSatisfaction(unhappy, { role: 'pillar', minutes: 0, available: false });
  assert.deepEqual(unavailable, unhappy);
  const formal = refuseFairOffer(unhappy);
  assert.equal(mentorshipMultiplier(young, [{ player: mentor, level: 'red', eligible: mentoringAllowed(formal) }]), 1);
});

test('AI daily planning is deterministic, weekly, positional, and never negotiates for a human', () => {
  const c = career(), ai = c.origin.clubs[1].id;
  // Missing fullbacks create a real roster need; mark freed players so they are usable candidates.
  for (const p of marketRoster(c, ai).filter(p => p.position === 'FB')) {
    marketState(c).contracts[p.id].ownerClubId = null;
    marketState(c).contracts[p.id].salaryMonthly = 0;
  }
  const before = structuredClone(c);
  for (let i = 0; i < 7; i++) {
    c.currentDate = addDays('2027-01-01', i);
    planAIMarket(c, { longTermUnavailableIds: [] });
    const count = marketState(c).negotiations.length;
    planAIMarket(c);
    assert.equal(marketState(c).negotiations.length, count, 'same date must not duplicate proposals');
  }
  for (let i = 0; i < 7; i++) { before.currentDate = addDays('2027-01-01', i); planAIMarket(before); }
  assert.deepEqual(c, before);
  const aiOffers = marketState(c).negotiations.filter(n => n.buyerClubId === ai);
  assert.ok(aiOffers.length > 0);
  const acquisition = aiOffers.find(n => n.kind !== 'renew');
  // Renewals have priority; run another weekly tick if the first one was needed for an expiry.
  if (!acquisition) {
    for (const p of marketRoster(c, ai)) marketState(c).contracts[p.id].endSeason = 2030;
    for (let i = 7; i < 14; i++) { c.currentDate = addDays('2027-01-01', i); planAIMarket(c); }
  }
  const signing = marketState(c).negotiations.find(n => n.buyerClubId === ai && n.kind !== 'renew');
  assert.ok(signing, 'AI must propose cover for the missing fullback position');
  assert.equal(marketState(c).registry[signing.playerId].position, 'FB');
  assert.ok(marketState(c).negotiations.every(n => n.buyerClubId !== actor(c).clubId));
  assert.throws(() => createAINegotiation(c, actor(c).clubId, signing.playerId, 'buy', signing.terms), /humano/);
});

for (const rules of [undefined, 'living-club-1'] as const) {
  test(`older ${rules ?? 'unmarked'} v4 roundtrips unchanged without implicit market activation`, () => {
    // Do not use career()'s default rule when testing an intentionally absent marker.
    const data = dataset();
    let c = createCalendarCareer(data, data.clubs[0].id, 8127, 'Compatibilidade', {}, rules);
    c = step(c);
    const original = structuredClone(c), text = encodeCalendarSave(c), loaded = decodeCalendarSave(text);
    assert.deepEqual(loaded, original);
    assert.deepEqual(c, original);
    assert.equal(loaded.origin.rulesVersion, rules);
    assert.equal(loaded.market, undefined);
    assert.equal(encodeCalendarSave(loaded), text);
  });
}

test('new market complete replay includes human proposal, AI daily changes, response and signed-deal tamper rejection', () => {
  let c = career();
  const original = structuredClone(c.origin), human = actor(c);
  const p = marketRoster(c, c.origin.clubs[1].id).find(p => p.position === 'CB')!;
  c = proposeMarket(c, human, p.id, 'buy', terms(c, p.id, { fee: 1, salaryMonthly: 1000, promisedRole: 'surplus' }));
  c = until(c, x => marketState(x).negotiations.find(n => n.id === 'neg:0')!.stage === 'counter');
  assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)), c, 'ongoing negotiation must replay');
  c = respondMarket(c, human, 'neg:0', 'accept');
  c = until(c, x => ['counter', 'signed', 'rejected'].includes(marketState(x).negotiations[0].stage));
  if (marketState(c).negotiations[0].stage === 'counter') {
    c = respondMarket(c, human, 'neg:0', 'accept');
    c = until(c, x => ['signed', 'rejected'].includes(marketState(x).negotiations[0].stage));
  }
  assert.equal(marketState(c).negotiations[0].stage, 'signed', marketState(c).negotiations[0].reason);
  c = until(c, x => x.currentDate >= '2027-01-16');
  assert.ok(marketState(c).negotiations.some(n => n.buyerClubId !== human.clubId));
  assert.ok(c.transitions.some(t => t.type === 'marketOffer'));
  assert.ok(c.transitions.some(t => t.type === 'marketRespond'));
  const text = encodeCalendarSave(c);
  assert.deepEqual(decodeCalendarSave(text), c);
  assert.deepEqual(c.origin, original);
  const changedOwner = JSON.parse(text);
  changedOwner.market.contracts[p.id].ownerClubId = c.origin.clubs[2].id;
  assert.throws(() => decodeCalendarSave(JSON.stringify(changedOwner)));
  const changedNegotiation = JSON.parse(text);
  changedNegotiation.market.negotiations[0].terms.salaryMonthly++;
  assert.throws(() => decodeCalendarSave(JSON.stringify(changedNegotiation)));
  const changedLedger = JSON.parse(text);
  changedLedger.management.economy.ledger.find((entry: { type: string }) => entry.type === 'transfer').amount++;
  assert.throws(() => decodeCalendarSave(JSON.stringify(changedLedger)));
  const changedSignedDeal = JSON.parse(text);
  changedSignedDeal.market.signedDeals[0].terms.signingBonus++;
  assert.throws(() => decodeCalendarSave(JSON.stringify(changedSignedDeal)));
  const changedCommand = JSON.parse(text);
  // A tiny edit to an initial offer may legitimately converge to the same counteroffer.
  // Use an impossible historical wage commitment to test causal reducer validation.
  changedCommand.transitions.find((entry: { type: string }) => entry.type === 'marketOffer').terms.salaryMonthly = Number.MAX_SAFE_INTEGER;
  assert.throws(() => decodeCalendarSave(JSON.stringify(changedCommand)));
});

test('two AI seasons use actual calendar matches, youth decisions and complete replay within save/transition bounds', { timeout: 600000 }, t => {
  let c = career(8127);
  const original = structuredClone(c.origin), initial = new Map(c.origin.clubs.map(club => [club.id, positionCounts(club.players)]));
  const checkAI = (state: CalendarCareer, checkpoint: string) => {
    for (const club of calendarCurrentClubs(state).filter(club => club.id !== actor(state).clubId)) {
      const counts = positionCounts(club.players), baseline = initial.get(club.id)!;
      assert.ok(club.players.length >= 18, `${checkpoint}: ${club.id} has only ${club.players.length} players`);
      assert.ok(counts.GK >= 2, `${checkpoint}: ${club.id} has only ${counts.GK} keepers`);
      assert.ok(club.players.length <= 32, `${checkpoint}: unbounded AI roster (${club.players.length})`);
      for (const position of positions) assert.ok(counts[position] <= baseline[position] + 4, `${checkpoint}: ${club.id} accumulated ${counts[position]} ${position}, initially ${baseline[position]}`);
    }
  };
  for (let season = 0; season < 2; season++) {
    const transitionsBefore = c.transitions.length;
    c = until(c, state => calendarPauseReason(state)?.type === 'finished');
    checkAI(c, `end ${c.seasonYear}`);
    assert.equal(Object.keys(c.results).length, c.fixtures.length);
    assert.ok(c.fixtures.length >= 17, 'six-club fixture must play both leagues and the cup');
    const text = encodeCalendarSave(c), bytes = Buffer.byteLength(text);
    const transitions = c.transitions.length - transitionsBefore;
    t.diagnostic(`season=${c.seasonYear} saveBytes=${bytes} transitions=${transitions} fixtures=${c.fixtures.length}`);
    assert.ok(bytes < 32 * 1024 * 1024);
    assert.ok(transitions < 20000);
    assert.deepEqual(decodeCalendarSave(text), c);
    c = advanceToNextSeason(c);
    for (const [index, youth] of pendingYouthIntake(c, actor(c).clubId).entries()) {
      c = index === 0 ? promoteYouthPlayer(c, youth.id, actor(c)) : releaseYouthPlayer(c, youth.id, actor(c));
    }
    assert.equal(pendingYouthIntake(c, actor(c).clubId).length, 0);
    checkAI(c, `start ${c.seasonYear}`);
  }
  assert.equal(c.seasonState!.history.length, 2);
  assert.ok(c.transitions.some(t => t.type === 'promoteYouth'));
  assert.ok(c.transitions.some(t => t.type === 'releaseYouth'));
  assert.ok(marketState(c).negotiations.some(n => n.buyerClubId !== actor(c).clubId));
  assert.deepEqual(c.origin, original);
  const text = encodeCalendarSave(c);
  assert.ok(Buffer.byteLength(text) < 32 * 1024 * 1024);
  assert.deepEqual(decodeCalendarSave(text), c);
});
