import type { CalendarCareer, CalendarActor } from './calendarTypes';
import type { Player, Club } from './types';
import { playerOverall, getPlayerAttributes } from './attributes';
import { playerSalary } from './management';
import { hash, clamp } from './random';
import { isValidDate, addDays } from './dates';
import { calendarCash, calendarEntry, calendarMoney } from './calendarEconomy';
import { calendarOptions, appendCalendarTransition } from './calendar';
import { createSatisfaction, type SatisfactionState, type SquadRole } from './satisfaction';
export type { SquadRole } from './satisfaction';

export const SQUAD_ROLES: SquadRole[] = ['pillar', 'important', 'rotation', 'prospect', 'surplus'];
export interface PlayerContract {
  ownerClubId: string | null; loanClubId?: string; salaryMonthly: number;
  startSeason: number; endSeason: number; promisedRole: SquadRole; signingBonusPaid: number;
  releaseClause?: number; sellOnClause?: { beneficiaryClubId: string; pct: number };
}
export interface LoanAgreement {
  id: string; playerId: string; ownerClubId: string; loanClubId: string;
  startDate: string; endDate: string; wageSharePct: number; salaryMonthly: number; buyOptionFee?: number;
  promisedRole: SquadRole; purchaseTerms?: MarketTerms;
}
export type DealKind = 'buy' | 'loan' | 'renew' | 'precontract';
export interface MarketTerms {
  fee: number; salaryMonthly: number; signingBonus: number; seasons: number; promisedRole: SquadRole;
  releaseClause?: number; sellOnPct?: number; wageSharePct?: number; buyOptionFee?: number; loanEndDate?: string;
}
export interface SignedMarketDeal {
  id: string; playerId: string; kind: DealKind; fromClubId: string | null; toClubId: string;
  signedDate: string; signedSequence: number; effectiveDate: string; terms: MarketTerms;
  status: 'pending' | 'completed' | 'failed'; reason?: string; optionLoanId?: string; releaseByClause?: boolean;
}
export interface OwnershipEvent {
  id: string; playerId: string; date: string; sequence: number;
  contract: PlayerContract; reason: 'initial' | 'transfer' | 'renew' | 'loan' | 'return' | 'expiry' | 'youth';
}
export interface Negotiation {
  id: string; playerId: string; kind: DealKind; buyerClubId: string; sellerClubId: string | null;
  buyerManagerId?: string; sellerManagerId?: string;
  terms: MarketTerms; createdDate: string; responseDate: string; round: number;
  stage: 'club' | 'player' | 'counter' | 'human_seller' | 'ready' | 'auction' | 'signed' | 'rejected';
  reason: string; improved: boolean; warningDeadline?: string; auctionDate?: string; auctionCanImprove?: boolean;
}
export interface MarketNotice { id: string; clubId: string; date: string; label: string; negotiationId?: string; managerId?: string }
export interface MarketState {
  model: 'market-contracts-1'; registry: Record<string, Player>; contracts: Record<string, PlayerContract>;
  loans: Record<string, LoanAgreement>; satisfaction: Record<string, SatisfactionState>;
  listings: Record<string, 'sale' | 'loan'>; negotiations: Negotiation[]; pendingTransfers: SignedMarketDeal[];
  signedDeals: SignedMarketDeal[]; ownershipEvents: OwnershipEvent[]; notices: MarketNotice[];
  replacementNeeds: Record<string, Player['position'][]>; retiredIds: string[];
}
export function marketState(c: CalendarCareer): MarketState {
  if ((c.origin.rulesVersion !== 'market-contracts-1' && c.origin.rulesVersion !== 'manager-career-1' && c.origin.rulesVersion !== 'staff-injuries-1' && c.origin.rulesVersion !== 'global-competitions-1' && c.origin.rulesVersion !== 'ux-stadium-setpieces-1') || !c.market) throw new Error('Mercado contratual não está ativo.');
  return c.market;
}
export function marketActor(c: CalendarCareer, actor: CalendarActor): void {
  marketState(c);
  if (typeof actor?.clubId !== 'string' || !c.humanManagers.some(m => m.clubId !== null && m.id === actor.managerId && m.clubId === actor.clubId)) throw new Error('Treinador não autorizado.');
}
export function initializeMarket(c: CalendarCareer): void {
  c.market = { model: 'market-contracts-1', registry: {}, contracts: {}, loans: {}, satisfaction: {}, listings: {}, negotiations: [], pendingTransfers: [], signedDeals: [], ownershipEvents: [], notices: [], replacementNeeds: {}, retiredIds: [] };
  for (const club of c.origin.clubs) {
    const ranked = [...club.players].sort((a,b) => playerOverall(b)-playerOverall(a) || a.id.localeCompare(b.id));
    for (const p of ranked) {
      const rank = ranked.indexOf(p), role: SquadRole = rank < 3 ? 'pillar' : rank < 11 ? 'important' : p.age <= 21 ? 'prospect' : rank < 20 ? 'rotation' : 'surplus';
      registerMarketPlayer(c, p, club.id, role, c.seasonYear + hash(`${c.origin.seed}:contract:${p.id}`) % 4);
    }
  }
}
export function registerMarketPlayer(c: CalendarCareer, p: Player, ownerClubId: string | null, role: SquadRole = 'prospect', endSeason = c.seasonYear + 2): void {
  const s = marketState(c);
  if (s.registry[p.id]) throw new Error('Atleta contratual duplicado.');
  s.registry[p.id] = structuredClone(p);
  s.contracts[p.id] = { ownerClubId, salaryMonthly: ownerClubId ? playerSalary(p) : 0, startSeason: c.seasonYear, endSeason, promisedRole: role, signingBonusPaid: 0 };
  s.satisfaction[p.id] = createSatisfaction();
  ownership(c,p.id,'youth');
}
export function ownership(c: CalendarCareer, playerId: string, reason: OwnershipEvent['reason']): void {
  const s = marketState(c);
  s.ownershipEvents.push({id:`ownership:${s.ownershipEvents.length}`,playerId,date:c.currentDate,sequence:c.transitions.length,contract:structuredClone(s.contracts[playerId]),reason});
}
export function marketPlayer(c: CalendarCareer, id: string): Player {
  const s = marketState(c), p = s.registry[id];
  if (!p || s.retiredIds.includes(id)) throw new Error('Atleta inexistente ou aposentado.');
  const attributes = c.attributeDevelopment.players[id]?.attributes ?? getPlayerAttributes(p);
  return {...p, individualAttributes:{...attributes}, overall:playerOverall({...p,individualAttributes:attributes})};
}
export function playingClub(contract: PlayerContract): string | null { return contract.loanClubId ?? contract.ownerClubId; }
export function marketRoster(c: CalendarCareer, clubId: string): Player[] {
  const s = marketState(c);
  return Object.keys(s.registry).filter(id => !s.retiredIds.includes(id) && playingClub(s.contracts[id]) === clubId).map(id => ({...marketPlayer(c,id),clubId}));
}
export function marketProjectedClubs(c: CalendarCareer, clubs: Club[], cutoff?: {date:string;sequence?:number}): Club[] {
  const s = marketState(c);
  if (!cutoff) return clubs.map(club => ({...club,players:marketRoster(c,club.id)}));
  const contracts: Record<string,PlayerContract> = {};
  for (const e of s.ownershipEvents) if(e.date < cutoff.date || e.date === cutoff.date && e.sequence <= (cutoff.sequence ?? Number.MAX_SAFE_INTEGER)) contracts[e.playerId]=e.contract;
  return clubs.map(club => ({...club,players:Object.entries(contracts).filter(([,contract])=>playingClub(contract)===club.id).map(([id])=>({...marketPlayer(c,id),clubId:club.id}))}));
}
export function contractWages(c: CalendarCareer, clubId: string): number {
  const s=marketState(c); let sum=0;
  for(const [id,ct] of Object.entries(s.contracts)) {
    if(s.retiredIds.includes(id) || ct.ownerClubId===null) continue;
    const loan=s.loans[id], share=loan ? Math.round(ct.salaryMonthly*loan.wageSharePct/100) : 0;
    if(ct.ownerClubId===clubId) sum=calendarMoney(sum+ct.salaryMonthly-share);
    if(loan?.loanClubId===clubId) sum=calendarMoney(sum+share+Math.max(0,loan.salaryMonthly-ct.salaryMonthly));
  }
  return sum;
}
export function contractWageLimit(c: CalendarCareer, clubId: string): number {
  const original=c.origin.clubs.find(x=>x.id===clubId); if(!original)throw new Error('Clube inexistente.');
  return Math.round(original.players.reduce((sum,p)=>sum+playerSalary(p),0)*1.3);
}
export function marketValue(c: CalendarCareer, id: string): number {
  const p=marketPlayer(c,id), ct=marketState(c).contracts[id], star=c.living?.stars[id]?.level ?? 'none';
  if(ct.ownerClubId===null)return 0;
  const remaining=clamp(ct.endSeason-c.seasonYear+(12-Number(c.currentDate.slice(5,7)))/12,.1,4);
  const age=clamp((43-p.age)/20,.35,1.3), potential=1+clamp(p.potential,0,10)*.015;
  const perf=c.management.ratingTotals[id], form=perf?.appearances ? clamp(1+(perf.sum/perf.appearances-6.5)*.045,.92,1.12):1;
  const clubRep=c.living?.clubs[ct.ownerClubId]?.reputation.value ?? 40;
  const league=c.origin.competitions.find(x=>x.format!=='cup'&&x.clubIds.includes(ct.ownerClubId!));
  const exposure=1+clubRep/1000+(league? .04/league.tier:0);
  const stage=marketState(c).satisfaction[id].stage, conflict=stage==='transfer_requested'?.75:stage==='dissatisfied'?.9:1;
  return calendarMoney(Math.max(1000,Math.round((playerOverall(p)**3*age/1000)*10000*potential*form*exposure*(.65+.15*remaining)*(star==='red'?1.3:star==='yellow'?1.12:1)*conflict/1000)*1000));
}
export function validateMarketTerms(c: CalendarCareer, t: MarketTerms, kind: DealKind): void {
  for(const n of [t.fee,t.salaryMonthly,t.signingBonus,t.releaseClause??0,t.buyOptionFee??0]) if(!Number.isSafeInteger(n)||n<0)throw new Error('Termos monetários inválidos.');
  if(t.salaryMonthly<1000 || !Number.isInteger(t.seasons)||t.seasons<1||t.seasons>5 || !SQUAD_ROLES.includes(t.promisedRole)) throw new Error('Salário, duração ou papel inválido.');
  for(const n of [t.sellOnPct??0,t.wageSharePct??100])if(!Number.isFinite(n)||n<0||n>100)throw new Error('Percentual inválido.');
  if(t.sellOnPct!==undefined && kind==='renew')throw new Error('Renovação não cria beneficiário de venda futura.');
  if(kind==='loan' && (!t.loanEndDate || !isValidDate(t.loanEndDate) || t.loanEndDate<=c.currentDate || t.loanEndDate>`${c.seasonYear+1}-12-31`))throw new Error('Prazo de empréstimo inválido.');
  if((kind==='renew'||kind==='precontract')&&t.fee!==0)throw new Error('Renovação/pré-contrato não tem taxa de compra.');
}
export function validatePlayerTerms(c:CalendarCareer,playerId:string,t:MarketTerms,kind:DealKind):void {
  validateMarketTerms(c,t,kind);
  const ct=marketState(c).contracts[playerId];
  if(!ct)throw new Error('Contrato inexistente.');
  if(kind==='loan'&&(t.loanEndDate!>`${ct.endSeason}-12-31`||t.salaryMonthly<ct.salaryMonthly))throw new Error('Empréstimo excede o contrato proprietário ou reduz salário vigente.');
}
export function releaseCoverage(c:CalendarCareer,playerId:string,exceptDealId?:string):boolean {
  const s=marketState(c),ct=s.contracts[playerId];if(!ct.ownerClubId)return true;
  const outgoing=new Set(s.pendingTransfers.filter(d=>d.id!==exceptDealId&&d.fromClubId===ct.ownerClubId&&d.kind!=='renew'&&d.kind!=='precontract').map(d=>d.playerId));
  const remaining=marketRoster(c,ct.ownerClubId).filter(p=>p.id!==playerId&&!outgoing.has(p.id));
  const keepers=remaining.filter(p=>p.position==='GK').length, lines=remaining.length-keepers;
  const enough=remaining.length>=18&&keepers>=2&&(s.registry[playerId].position==='GK'||remaining.filter(p=>p.position===s.registry[playerId].position).length>=2);
  const stress=calendarCash(c,ct.ownerClubId)<contractWages(c,ct.ownerClubId)*2;
  const replacement=s.pendingTransfers.some(d=>d.toClubId===ct.ownerClubId&&d.playerId!==playerId);
  return enough||(stress&&replacement&&remaining.length>=12&&keepers>=2&&lines>=10);
}
export function nextMarketWindow(c: CalendarCareer, notBefore=c.currentDate): string {
  const windows=calendarOptions(c).transferWindows;
  for(const year of [c.seasonYear,c.seasonYear+1,c.seasonYear+2]) {
    const candidates=windows.map(w=>({start:`${year}${w.start.slice(4)}`,end:`${year}${w.end.slice(4)}`})).sort((a,b)=>a.start.localeCompare(b.start));
    for(const w of candidates)if(w.end>=notBefore)return w.start<=notBefore?notBefore:w.start;
  }
  throw new Error('Não há janela de chegada configurada.');
}
export function precontractEligible(c: CalendarCareer, id: string): boolean {
  const ct=marketState(c).contracts[id];
  return ct.ownerClubId!==null && !ct.loanClubId && ct.endSeason===Number(c.currentDate.slice(0,4)) && c.currentDate>=`${ct.endSeason}-07-01`;
}
export function marketReservedCash(c: CalendarCareer, clubId: string, exceptId?: string): number {
  return marketState(c).pendingTransfers.filter(d=>d.toClubId===clubId&&d.id!==exceptId).reduce((sum,d)=>calendarMoney(sum+d.terms.fee+d.terms.signingBonus),0);
}
export function marketNotice(c: CalendarCareer, clubId: string, label: string, negotiationId?: string): void {
  if(!c.humanManagers.some(m=>m.clubId===clubId))return;
  const s=marketState(c);s.notices.push({id:`market:${s.notices.length}`,clubId,date:c.currentDate,label,...(negotiationId?{negotiationId}:{}),...(c.professional?{managerId:c.humanManagers.find(m=>m.clubId===clubId)!.id}:{})});
}
function projectedSalary(c:CalendarCareer,clubId:string,t:MarketTerms,kind:DealKind,playerId:string):number {
  const ct=marketState(c).contracts[playerId];
  const existingShare=marketState(c).loans[playerId];
  const existingCost=ct.ownerClubId===clubId ? ct.salaryMonthly-(existingShare?Math.round(ct.salaryMonthly*existingShare.wageSharePct/100):0) : existingShare?.loanClubId===clubId ? Math.round(ct.salaryMonthly*existingShare.wageSharePct/100)+Math.max(0,existingShare.salaryMonthly-ct.salaryMonthly) : 0;
  return contractWages(c,clubId)-existingCost+(kind==='loan'?Math.round(ct.salaryMonthly*(t.wageSharePct??100)/100)+Math.max(0,t.salaryMonthly-ct.salaryMonthly):t.salaryMonthly);
}
export function affordableDeal(c: CalendarCareer, d: Pick<SignedMarketDeal,'id'|'toClubId'|'playerId'|'terms'|'kind'>): boolean {
  const reserved=marketState(c).pendingTransfers.filter(x=>x.toClubId===d.toClubId&&x.id!==d.id);
  const extraWages=reserved.reduce((sum,x)=>sum+(x.kind==='loan'?Math.round(marketState(c).contracts[x.playerId].salaryMonthly*(x.terms.wageSharePct??100)/100)+Math.max(0,x.terms.salaryMonthly-marketState(c).contracts[x.playerId].salaryMonthly):x.terms.salaryMonthly),0);
  return calendarCash(c,d.toClubId)-marketReservedCash(c,d.toClubId,d.id)>=d.terms.fee+d.terms.signingBonus && projectedSalary(c,d.toClubId,d.terms,d.kind,d.playerId)+extraWages<=contractWageLimit(c,d.toClubId);
}
export function signMarketDeal(c: CalendarCareer, n: Negotiation, recorded?: SignedMarketDeal): void {
  const s=marketState(c), ct=s.contracts[n.playerId];validatePlayerTerms(c,n.playerId,n.terms,n.kind);
  const releaseByClause=n.kind==='buy'&&ct.releaseClause!==undefined&&n.terms.fee>=ct.releaseClause;
  if(ct.ownerClubId&&n.kind!=='renew'&&n.kind!=='precontract'&&!n.id.startsWith('option:')&&!releaseByClause&&!c.humanManagers.some(m=>m.clubId===ct.ownerClubId)&&!releaseCoverage(c,n.playerId))throw new Error('Elenco sem cobertura para assinar saída.');
  if(s.pendingTransfers.some(x=>x.playerId===n.playerId))throw new Error('Atleta já tem acordo futuro.');
  const earliest=n.kind==='precontract'?`${ct.endSeason+1}-01-01`:c.currentDate;
  const d:SignedMarketDeal={id:`deal:${s.signedDeals.length}`,playerId:n.playerId,kind:n.kind,fromClubId:ct.ownerClubId,toClubId:n.buyerClubId,signedDate:c.currentDate,signedSequence:c.transitions.length,effectiveDate:n.kind==='renew'?c.currentDate:nextMarketWindow(c,earliest),terms:structuredClone(n.terms),status:'pending',...(releaseByClause?{releaseByClause:true}:{}),...(n.id.startsWith('option:')?{optionLoanId:s.loans[n.playerId]?.id}:{})};
  if(recorded) {
    if(recorded.id!==d.id||recorded.playerId!==d.playerId||recorded.kind!==d.kind||recorded.fromClubId!==d.fromClubId||recorded.toClubId!==d.toClubId||recorded.signedDate!==d.signedDate||recorded.signedSequence!==d.signedSequence||recorded.effectiveDate!==d.effectiveDate||JSON.stringify(Object.entries(recorded.terms).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)))!==JSON.stringify(Object.entries(n.terms).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b))))throw new Error('Termos assinados não correspondem à negociação.');
    d.terms=structuredClone(recorded.terms);
  }
  if(!affordableDeal(c,d))throw new Error('Caixa comprometido ou limite de folha excedido.');
  s.signedDeals.push(d);s.pendingTransfers.push(structuredClone(d));n.stage='signed';n.reason=d.effectiveDate>c.currentDate?`Acordo assinado para ${d.effectiveDate}.`:'Contrato assinado.';
  marketNotice(c,n.buyerClubId,n.reason,n.id);if(n.sellerClubId)marketNotice(c,n.sellerClubId,n.reason,n.id);
  settlePendingDeals(c);
}
function entry(c:CalendarCareer,d:SignedMarketDeal,suffix:string,clubId:string,amount:number):void {
  calendarEntry(c,{id:`${d.id}:${suffix}`,type:'transfer',contractId:d.id,clubId,amount:calendarMoney(amount)});
}
export function settlePendingDeals(c: CalendarCareer): void {
  const s=marketState(c);
  for(const d of [...s.pendingTransfers]) {
    if(d.effectiveDate>c.currentDate)continue;
    const ct=s.contracts[d.playerId], originValid=d.kind==='precontract'?ct.ownerClubId===null:ct.ownerClubId===d.fromClubId;
    if(!originValid||s.retiredIds.includes(d.playerId)||!affordableDeal(c,d)||(ct.loanClubId&&!d.optionLoanId)||(d.kind==='loan'&&(d.terms.loanEndDate!<=c.currentDate||d.terms.loanEndDate!>`${ct.endSeason}-12-31`||d.terms.salaryMonthly<ct.salaryMonthly))||(d.fromClubId&&d.kind!=='renew'&&d.kind!=='precontract'&&!d.optionLoanId&&!d.releaseByClause&&!c.humanManagers.some(m=>m.clubId===d.fromClubId)&&!releaseCoverage(c,d.playerId,d.id))) {
      d.status='failed';d.reason='Condições materiais de chegada não foram atendidas.';
    } else {
      if(d.fromClubId && d.terms.fee) {
        entry(c,d,'fee-in',d.fromClubId,d.terms.fee);entry(c,d,'fee-out',d.toClubId,-d.terms.fee);
        if(d.kind!=='loan'&&ct.sellOnClause) {
          const share=Math.floor(d.terms.fee*ct.sellOnClause.pct/100);
          entry(c,d,'sell-on-out',d.fromClubId,-share);entry(c,d,'sell-on-in',ct.sellOnClause.beneficiaryClubId,share);
        }
      }
      if(d.terms.signingBonus)entry(c,d,'signing-bonus',d.toClubId,-d.terms.signingBonus);
      if(d.kind==='loan') {
        s.loans[d.playerId]={id:d.id,playerId:d.playerId,ownerClubId:ct.ownerClubId!,loanClubId:d.toClubId,startDate:c.currentDate,endDate:d.terms.loanEndDate!,salaryMonthly:d.terms.salaryMonthly,wageSharePct:d.terms.wageSharePct??100,promisedRole:d.terms.promisedRole,...(d.terms.buyOptionFee!==undefined?{buyOptionFee:d.terms.buyOptionFee,purchaseTerms:{fee:d.terms.buyOptionFee,salaryMonthly:d.terms.salaryMonthly,signingBonus:0,seasons:d.terms.seasons,promisedRole:d.terms.promisedRole,...(d.terms.sellOnPct!==undefined?{sellOnPct:d.terms.sellOnPct}:{}),...(d.terms.releaseClause!==undefined?{releaseClause:d.terms.releaseClause}:{})}}:{})};
        ct.loanClubId=d.toClubId;
      } else {
        if(d.optionLoanId) delete s.loans[d.playerId];
        s.contracts[d.playerId]={ownerClubId:d.toClubId,salaryMonthly:d.terms.salaryMonthly,startSeason:c.seasonYear,endSeason:d.kind==='renew'?Math.max(ct.endSeason,c.seasonYear+d.terms.seasons-1):c.seasonYear+d.terms.seasons-1,promisedRole:d.terms.promisedRole,signingBonusPaid:d.terms.signingBonus,...(d.terms.releaseClause!==undefined?{releaseClause:d.terms.releaseClause}:{}),...(d.kind==='renew'&&ct.sellOnClause?{sellOnClause:structuredClone(ct.sellOnClause)}:d.terms.sellOnPct&&d.fromClubId?{sellOnClause:{beneficiaryClubId:d.fromClubId,pct:d.terms.sellOnPct}}:{})};
      }
      s.satisfaction[d.playerId]=createSatisfaction();delete s.listings[d.playerId];
      const needs=s.replacementNeeds[d.toClubId];
      const needIndex=needs?.indexOf(s.registry[d.playerId].position) ?? -1;
      if(needs&&needIndex>=0) needs.splice(needIndex,1);
      ownership(c,d.playerId,d.kind==='loan'?'loan':d.kind==='renew'?'renew':'transfer');
      if(d.fromClubId&&d.fromClubId!==d.toClubId) (s.replacementNeeds[d.fromClubId]??=[]).push(s.registry[d.playerId].position);
      d.status='completed';
    }
    const saved=s.signedDeals.find(x=>x.id===d.id)!;Object.assign(saved,structuredClone(d));
    marketNotice(c,d.toClubId,d.status==='completed'?'Chegada efetivada.':d.reason!,undefined);
    s.pendingTransfers=s.pendingTransfers.filter(x=>x.id!==d.id);
  }
}
export function processContractDates(c: CalendarCareer): void {
  const s=marketState(c);
  for(const [id,loan] of Object.entries(s.loans))if(c.currentDate>loan.endDate) {
    delete s.contracts[id].loanClubId;delete s.loans[id];ownership(c,id,'return');s.satisfaction[id]=createSatisfaction();
    marketNotice(c,loan.ownerClubId,'Atleta retornou do empréstimo.');marketNotice(c,loan.loanClubId,'Empréstimo encerrado.');
  }
  for(const [id,ct] of Object.entries(s.contracts))if(ct.ownerClubId!==null && c.currentDate>`${ct.endSeason}-12-31`) {
    const owner=ct.ownerClubId;delete s.loans[id];s.contracts[id]={...ct,ownerClubId:null,salaryMonthly:0};delete s.contracts[id].loanClubId;
    ownership(c,id,'expiry');marketNotice(c,owner,'Contrato expirou: atleta livre.');
  }
  settlePendingDeals(c);
}
export function processContractGap(c:CalendarCareer,targetDate:string):void {
  const s=marketState(c);
  while(c.currentDate<targetDate) {
    const dates=new Set<string>([targetDate]);
    for(const d of s.pendingTransfers)dates.add(d.effectiveDate);
    for(const loan of Object.values(s.loans))dates.add(addDays(loan.endDate,1));
    for(const ct of Object.values(s.contracts))if(ct.ownerClubId!==null&&ct.endSeason<3000)dates.add(`${ct.endSeason+1}-01-01`);
    const date=[...dates].filter(date=>date>c.currentDate&&date<=targetDate).sort()[0];
    if(!date)break;
    c.currentDate=date;c.seasonYear=Number(date.slice(0,4));processContractDates(c);
  }
}
export function setMarketListing(c: CalendarCareer, actor: CalendarActor, playerId: string, listing: 'sale'|'loan'|null): CalendarCareer {
  marketActor(c,actor);const ct=marketState(c).contracts[playerId];
  if(!ct||ct.ownerClubId!==actor.clubId||ct.loanClubId)throw new Error('Atleta não disponível para listagem.');
  const next=structuredClone(c);if(listing)next.market!.listings[playerId]=listing;else delete next.market!.listings[playerId];
  return appendCalendarTransition(next,{type:'marketListing',actor,playerId,listing});
}
export function exerciseLoanOption(c: CalendarCareer, actor: CalendarActor, playerId: string): CalendarCareer {
  marketActor(c,actor);const s=marketState(c),loan=s.loans[playerId];
  if(!loan||loan.loanClubId!==actor.clubId||loan.buyOptionFee===undefined||c.currentDate>loan.endDate)throw new Error('Opção de compra indisponível.');
  const next=structuredClone(c),ct=next.market!.contracts[playerId];
  // Player accepted this optional permanent package when the loan was signed; salary and role remain frozen.
  const terms:MarketTerms=structuredClone(loan.purchaseTerms ?? {fee:loan.buyOptionFee,salaryMonthly:ct.salaryMonthly,signingBonus:0,seasons:Math.max(1,ct.endSeason-next.seasonYear+1),promisedRole:loan.promisedRole});
  const n:Negotiation={id:`option:${loan.id}`,playerId,kind:'buy',buyerClubId:actor.clubId,sellerClubId:ct.ownerClubId,terms,createdDate:c.currentDate,responseDate:c.currentDate,round:0,stage:'ready',reason:'Opção contratual exercida.',improved:false};
  signMarketDeal(next,n);
  return appendCalendarTransition(next,{type:'marketOption',actor,playerId});
}
