import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalendarCareer, calendarCurrentClubs } from '../src/domain/calendar';
import { calendarCash, closeCalendarMonth } from '../src/domain/calendarEconomy';
import {
  contractWages, exerciseLoanOption, marketRoster, marketState, marketValue,
  processContractDates, signMarketDeal, type MarketTerms, type Negotiation,
} from '../src/domain/contracts';
import { createAINegotiation, processMarketDay, proposeMarket, respondMarket } from '../src/domain/negotiation';
import { addDays } from '../src/domain/dates';
import type { CalendarCareer } from '../src/domain/calendarTypes';
import type { Position } from '../src/domain/types';
import { calendarDataset } from './helpers/calendarDataset';

// Synthetic unit scenarios only. Date/contract setup below deliberately isolates
// market reducers; these careers are never encoded as replay-valid saves.
function career() {
  const data = calendarDataset(6);
  const extra: Position[] = ['GK', 'CB', 'FB', 'FB', 'MF', 'MF', 'FW', 'FW'];
  for (const club of data.clubs) {
    const source = [...club.players];
    club.players.push(...extra.map((position, index) => ({
      ...structuredClone(source.find(p => p.position === position)!),
      id: `${club.id}:review-extra-${index}`, name: `Atleta sintético ${index}`, position,
    })));
  }
  data.source.selectedPlayerCount = data.clubs.reduce((sum, club) => sum + club.players.length, 0);
  return createCalendarCareer(data, data.clubs[0].id, 8127, 'Gestor sintético', {}, 'market-contracts-1');
}
const actor = (c: CalendarCareer) => {
  const manager = c.humanManagers[0];
  assert.ok(manager.clubId !== null);
  return { managerId: manager.id, clubId: manager.clubId };
};
function terms(c: CalendarCareer, playerId: string, patch: Partial<MarketTerms> = {}): MarketTerms {
  return { fee: marketValue(c, playerId) * 3, salaryMonthly: 140000,
    signingBonus: 0, seasons: 3, promisedRole: 'pillar', ...patch };
}
function days(c: CalendarCareer, count = 15) {
  for (let i = 0; i < count; i++) {
    c.currentDate = addDays(c.currentDate, 1);
    processMarketDay(c);
  }
}
function loan(patch: Partial<MarketTerms> = {}) {
  let c = career();
  const seller = c.origin.clubs[1].id;
  const p = marketRoster(c, seller).find(p => p.position === 'FW')!;
  marketState(c).listings[p.id] = 'loan';
  c = proposeMarket(c, actor(c), p.id, 'loan', terms(c, p.id, {
    fee: 1000000, wageSharePct: 35, loanEndDate: '2027-01-20', ...patch,
  }));
  for (let i = 0; i < 15 && !marketState(c).signedDeals.length; i++) days(c, 1);
  assert.equal(marketState(c).negotiations[0].stage, 'signed');
  assert.equal(marketState(c).signedDeals[0].status, 'completed');
  return { c, p, seller };
}
function ready(c: CalendarCareer, playerId: string, buyerClubId: string, patch: Partial<MarketTerms> = {}): Negotiation {
  return { id: `review:${marketState(c).signedDeals.length}`, playerId, kind: 'buy', buyerClubId,
    sellerClubId: marketState(c).contracts[playerId].ownerClubId,
    terms: terms(c, playerId, patch), createdDate: c.currentDate, responseDate: c.currentDate,
    round: 0, stage: 'ready', reason: 'Cenário sintético', improved: false };
}

test('review: simultaneous accepted AI goalkeeper sales preserve two keepers', () => {
  const c = career(), [, buyer1, seller, buyer2] = c.origin.clubs.map(club => club.id);
  const keepers = marketRoster(c, seller).filter(p => p.position === 'GK');
  assert.equal(keepers.length, 3);
  createAINegotiation(c, buyer1, keepers[0].id, 'buy', terms(c, keepers[0].id));
  createAINegotiation(c, buyer2, keepers[1].id, 'buy', terms(c, keepers[1].id));
  days(c);
  assert.equal(marketState(c).signedDeals.filter(d => d.status === 'completed').length, 1);
  assert.equal(marketRoster(c, seller).filter(p => p.position === 'GK').length, 2);
  assert.ok(marketRoster(c, seller).length >= 18);
  assert.equal(marketState(c).negotiations.filter(n => n.stage === 'rejected').length, 1);
  assert.equal(new Set(c.management.economy.ledger.map(e => e.id)).size, c.management.economy.ledger.length);
});

test('review: loan counteroffers cannot exceed owner expiry or reduce actual salary', () => {
  let c = career();
  const seller = c.origin.clubs[1].id, p = marketRoster(c, seller).find(p => p.position === 'FW')!;
  const state = marketState(c), oldSalary = state.contracts[p.id].salaryMonthly;
  state.contracts[p.id].endSeason = 2027;
  state.listings[p.id] = 'loan';
  c = proposeMarket(c, actor(c), p.id, 'loan', terms(c, p.id, {
    fee: 1, salaryMonthly: oldSalary, loanEndDate: '2027-01-20',
  }));
  for (let i = 0; i < 5 && marketState(c).negotiations[0].stage !== 'counter'; i++) days(c, 1);
  assert.equal(marketState(c).negotiations[0].stage, 'counter');
  const before = structuredClone(c);
  assert.throws(() => respondMarket(c, actor(c), 'neg:0', 'counter', terms(c, p.id, {
    loanEndDate: '2028-07-01',
  })), /contrato proprietário/);
  assert.throws(() => respondMarket(c, actor(c), 'neg:0', 'counter', terms(c, p.id, {
    salaryMonthly: oldSalary - 1, loanEndDate: '2027-01-20',
  })), /salário vigente/);
  assert.deepEqual(c, before);
  assert.equal(marketState(c).signedDeals.length, 0);
});

test('review: agreed loan salary top-up is charged once on top of shared owner salary', () => {
  const { c, p, seller } = loan();
  const borrower = actor(c).clubId, state = marketState(c), ct = state.contracts[p.id];
  const originalOwner = c.origin.clubs.find(club => club.id === seller)!;
  const ownerBase = originalOwner.players.reduce((sum, player) => sum + state.contracts[player.id].salaryMonthly, 0);
  const buyerBase = c.origin.clubs.find(club => club.id === borrower)!.players
    .reduce((sum, player) => sum + state.contracts[player.id].salaryMonthly, 0);
  const shared = Math.round(ct.salaryMonthly * .35), topup = 140000 - ct.salaryMonthly;
  assert.ok(topup > 0);
  assert.equal(state.loans[p.id].salaryMonthly, 140000);
  assert.equal(contractWages(c, seller), ownerBase - shared);
  assert.equal(contractWages(c, borrower), buyerBase + shared + topup);
  closeCalendarMonth(c, calendarCurrentClubs(c));
  assert.equal(c.management.economy.ledger.find(e => e.id === `wages:2027-01:${borrower}`)!.amount, -(buyerBase + shared + topup));
  assert.equal(c.management.economy.ledger.find(e => e.id === `wages:2027-01:${seller}`)!.amount, -(ownerBase - shared));
  c.currentDate = '2027-01-21';
  processContractDates(c);
  assert.equal(contractWages(c, seller), ownerBase);
  assert.equal(contractWages(c, borrower), buyerBase);
});

test('review: loan purchase option preserves sell-on terms through a subsequent resale', () => {
  let { c, p, seller } = loan({ buyOptionFee: 100000, sellOnPct: 25 });
  const borrower = actor(c).clubId, nextBuyer = c.origin.clubs[3].id;
  const signed = structuredClone(marketState(c).signedDeals[0]);
  assert.equal(marketState(c).loans[p.id].purchaseTerms!.sellOnPct, 25);
  c = exerciseLoanOption(c, actor(c), p.id);
  assert.deepEqual(marketState(c).signedDeals[0], signed);
  assert.deepEqual(marketState(c).contracts[p.id].sellOnClause, { beneficiaryClubId: seller, pct: 25 });
  assert.equal(marketState(c).signedDeals[1].terms.sellOnPct, 25);
  assert.equal(marketState(c).loans[p.id], undefined);
  const before = [seller, borrower, nextBuyer].map(id => calendarCash(c, id));
  signMarketDeal(c, ready(c, p.id, nextBuyer, { fee: 400000 }));
  assert.deepEqual([seller, borrower, nextBuyer].map((id, i) => calendarCash(c, id) - before[i]), [100000, 300000, -400000]);
  assert.equal(c.management.economy.ledger.filter(e => e.contractId === 'deal:2' && e.id.endsWith('sell-on-in')).length, 1);
  assert.equal(marketState(c).contracts[p.id].ownerClubId, nextBuyer);
});

test('review: a pending outgoing keeper is reserved before a second future sale signs', () => {
  const c = career(), [, buyer1, seller, buyer2] = c.origin.clubs.map(club => club.id);
  const keepers = marketRoster(c, seller).filter(p => p.position === 'GK');
  for (const p of marketRoster(c, seller)) marketState(c).contracts[p.id].endSeason = 2030;
  c.currentDate = '2027-02-01';
  signMarketDeal(c, ready(c, keepers[0].id, buyer1));
  assert.equal(marketState(c).pendingTransfers.length, 1);
  assert.equal(marketState(c).pendingTransfers[0].effectiveDate, '2027-07-01');
  assert.throws(() => signMarketDeal(c, ready(c, keepers[1].id, buyer2)), /cobertura/);
  assert.equal(marketState(c).signedDeals.length, 1);
  c.currentDate = '2027-07-01';
  processContractDates(c);
  assert.equal(marketState(c).signedDeals[0].status, 'completed');
  assert.equal(marketRoster(c, seller).filter(p => p.position === 'GK').length, 2);
  assert.equal(marketState(c).pendingTransfers.length, 0);
});
