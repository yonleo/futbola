import type { CalendarCareer, CalendarActor, CalendarMatchday } from './calendarTypes';
import type { DealKind, MarketTerms, Negotiation, SignedMarketDeal } from './contracts';
import { marketState, marketActor, marketValue, marketRoster, marketPlayer, marketNotice, precontractEligible, signMarketDeal, affordableDeal, processContractDates, SQUAD_ROLES, validatePlayerTerms, releaseCoverage } from './contracts';
import { appendCalendarTransition } from './calendar';
import { addDays } from './dates';
import { hash } from './random';
import { playerOverall } from './attributes';
import { playerSalary } from './management';
import { recordSatisfaction, refuseFairOffer, renewalAllowed } from './satisfaction';
import { injuryStatus } from './injuries';
const active = (n: Negotiation) => n.stage !== 'signed' && n.stage !== 'rejected';
const delay = (c:CalendarCareer,id:string,round:number) => addDays(c.currentDate,1+hash(`${c.origin.seed}:${id}:${round}:${c.currentDate}`)%3);
export function marketNegotiations(c:CalendarCareer,actor:CalendarActor):Negotiation[] {
  marketActor(c,actor);return marketState(c).negotiations.filter(n=>c.professional ? n.buyerManagerId===actor.managerId&&n.buyerClubId===actor.clubId || n.sellerManagerId===actor.managerId&&n.sellerClubId===actor.clubId : n.buyerClubId===actor.clubId||n.sellerClubId===actor.clubId);
}
function reject(c:CalendarCareer,n:Negotiation,reason:string):void {
  n.stage='rejected';n.reason=reason;marketNotice(c,n.buyerClubId,reason,n.id);if(n.sellerClubId)marketNotice(c,n.sellerClubId,reason,n.id);
}
function create(c:CalendarCareer,buyerClubId:string,playerId:string,kind:DealKind,terms:MarketTerms):void {
  const s=marketState(c),ct=s.contracts[playerId];marketPlayer(c,playerId);validatePlayerTerms(c,playerId,terms,kind);
  if(!c.origin.clubs.some(x=>x.id===buyerClubId)||!ct||ct.loanClubId)throw new Error('Contraparte ou propriedade indisponível.');
  if(kind==='renew' ? ct.ownerClubId!==buyerClubId : ct.ownerClubId===buyerClubId)throw new Error('Tipo de proposta incompatível com propriedade.');
  if(kind==='renew'&&!renewalAllowed(s.satisfaction[playerId]))throw new Error('Atleta insatisfeito não aceita renovação.');
  if(kind==='loan'&&terms.loanEndDate!>`${ct.endSeason}-12-31`)throw new Error('Empréstimo não pode exceder o contrato proprietário.');
  if(kind==='precontract'&&!precontractEligible(c,playerId))throw new Error('Pré-contrato permitido somente nos últimos seis meses.');
  if(ct.ownerClubId===null && (kind==='loan'||terms.fee!==0))throw new Error('Livre não tem taxa nem empréstimo.');
  if(s.pendingTransfers.some(x=>x.playerId===playerId)||s.negotiations.some(n=>active(n)&&n.playerId===playerId&&n.buyerClubId===buyerClubId))throw new Error('Já existe negociação/acordo pendente.');
  const id=`neg:${s.negotiations.length}`,sellerClubId=ct.ownerClubId;
  if(!affordableDeal(c,{id,playerId,toClubId:buyerClubId,kind,terms}))throw new Error('Caixa comprometido ou folha insuficiente.');
  const bypass=kind==='renew'||kind==='precontract'||sellerClubId===null||(kind==='buy'&&ct.releaseClause!==undefined&&terms.fee>=ct.releaseClause);
  s.negotiations.push({id,playerId,kind,buyerClubId,sellerClubId,...(c.professional?{...(c.humanManagers.find(m=>m.clubId===buyerClubId)?{buyerManagerId:c.humanManagers.find(m=>m.clubId===buyerClubId)!.id}:{}),...(c.humanManagers.find(m=>m.clubId===sellerClubId)?{sellerManagerId:c.humanManagers.find(m=>m.clubId===sellerClubId)!.id}:{})}:{}),terms:structuredClone(terms),createdDate:c.currentDate,responseDate:delay(c,id,0),round:0,stage:bypass?'player':'club',reason:'Aguardando resposta.',improved:false});
}
export function proposeMarket(c:CalendarCareer,actor:CalendarActor,playerId:string,kind:DealKind,terms:MarketTerms):CalendarCareer {
  marketActor(c,actor);const next=structuredClone(c);create(next,actor.clubId,playerId,kind,terms);
  return appendCalendarTransition(next,{type:'marketOffer',actor,playerId,kind,terms});
}
export function createAINegotiation(c:CalendarCareer,buyerClubId:string,playerId:string,kind:DealKind,terms:MarketTerms):void {
  if(c.humanManagers.some(m=>m.clubId===buyerClubId))throw new Error('IA não negocia pelo humano.');
  create(c,buyerClubId,playerId,kind,terms);
}
export function sellerAssessment(c:CalendarCareer,n:Negotiation):{accept:boolean;minimum:number;reason:string} {
  const s=marketState(c),ct=s.contracts[n.playerId];
  const releasable=releaseCoverage(c,n.playerId);
  const importance=ct.promisedRole==='pillar'?1.3:ct.promisedRole==='important'?1.15:1;
  const conflict=s.satisfaction[n.playerId].stage;
  const minimum=Math.round(marketValue(c,n.playerId)*(n.kind==='loan'?.08:importance)*(s.listings[n.playerId]? .9:1));
  if(!releasable)return{accept:false,minimum,reason:'Elenco sem cobertura para liberar o atleta.'};
  if(n.kind==='loan'&&(ct.promisedRole==='pillar'||ct.promisedRole==='important')&&!s.listings[n.playerId])return{accept:false,minimum,reason:'Atleta importante não está disponível por empréstimo.'};
  const effective=n.terms.fee*(1+(n.terms.sellOnPct??0)/250);
  return{accept:effective>=minimum||(conflict==='transfer_requested'&&n.terms.fee>=minimum*.9),minimum,reason:'Vendedor exige melhores condições.'};
}
function playerAssessment(c:CalendarCareer,n:Negotiation):{accept:boolean;terms:MarketTerms;reason:string} {
  const s=marketState(c),ct=s.contracts[n.playerId],p=marketPlayer(c,n.playerId),star=c.living?.stars[n.playerId]?.level??'none';
  if(n.kind==='renew'&&!renewalAllowed(s.satisfaction[n.playerId]))return{accept:false,terms:n.terms,reason:'Atleta não aceita renovar durante insatisfação.'};
  const rep=c.living?.clubs[n.buyerClubId]?.reputation.value??40,oldRep=ct.ownerClubId?c.living?.clubs[ct.ownerClubId]?.reputation.value??40:rep;
  const roster=marketRoster(c,n.buyerClubId),avg=roster.reduce((sum,p)=>sum+playerOverall(p),0)/Math.max(1,roster.length);
  const demandedRole=star==='red'?'pillar':star==='yellow'?'important':playerOverall(p)>avg+5?'important':'rotation';
  const roleOk=SQUAD_ROLES.indexOf(n.terms.promisedRole)<=SQUAD_ROLES.indexOf(demandedRole)||(p.age<=21&&n.terms.promisedRole==='prospect'&&star==='none');
  const expected=Math.max(1000,Math.round((ct.salaryMonthly||playerSalary(p))*(rep<oldRep-15?1.3:n.kind==='renew'?1.05:n.kind==='loan'?1:1.1)));
  const bonusWorth=n.terms.signingBonus/(12*n.terms.seasons),salaryOk=n.terms.salaryMonthly+bonusWorth>=expected;
  const repOk=rep>=oldRep-25||n.terms.salaryMonthly>=expected*1.5||ct.ownerClubId===null||s.satisfaction[n.playerId].stage==='transfer_requested';
  const maxDuration=p.age>=33?3:5,durationOk=n.terms.seasons<=maxDuration;
  const clauseOk=n.terms.releaseClause===undefined||n.terms.releaseClause>=n.terms.salaryMonthly*12;
  const counter={...n.terms,salaryMonthly:Math.max(n.terms.salaryMonthly,expected),promisedRole:roleOk?n.terms.promisedRole:demandedRole,seasons:Math.min(n.terms.seasons,maxDuration)};
  return{accept:roleOk&&salaryOk&&repOk&&durationOk&&clauseOk,terms:counter,reason:!repOk?'Reputação e projeto não atraem o atleta.':!clauseOk?'Multa não corresponde ao contrato.':'Atleta pede melhores salário, prazo ou papel.'};
}
function notifyCounter(c:CalendarCareer,n:Negotiation,terms:MarketTerms,reason:string):void {
  if(n.round>=2){reject(c,n,reason);return;}
  n.round++;n.terms=structuredClone(terms);n.stage='counter';n.reason=reason;
  marketNotice(c,n.buyerClubId,reason,n.id);
  if(!c.humanManagers.some(m=>m.clubId===n.buyerClubId)) {
    if(affordableDeal(c,{...n,id:n.id,toClubId:n.buyerClubId})) {n.stage='player';n.responseDate=delay(c,n.id,n.round);}else reject(c,n,'Comprador não pode atender à contraproposta.');
  }
}
export function respondMarket(c:CalendarCareer,actor:CalendarActor,negotiationId:string,response:'accept'|'reject'|'counter',terms?:MarketTerms):CalendarCareer {
  marketActor(c,actor);const next=structuredClone(c),s=marketState(next),n=s.negotiations.find(x=>x.id===negotiationId);
  if(!n||!active(n))throw new Error('Negociação encerrada ou inexistente.');
  const seller=n.stage==='human_seller'&&n.sellerClubId===actor.clubId&&(!c.professional||n.sellerManagerId===actor.managerId),buyer=n.buyerClubId===actor.clubId&&(!c.professional||n.buyerManagerId===actor.managerId);
  if(!seller&&!buyer)throw new Error('Negociação privada de outros clubes.');
  if(response==='reject') {
    if(seller&&n.terms.fee>=marketValue(next,n.playerId))s.satisfaction[n.playerId]=refuseFairOffer(s.satisfaction[n.playerId]);
    reject(next,n,'Proposta recusada formalmente.');
  } else if(seller) {
    if(response==='counter') {
      if(!terms)throw new Error('Informe os termos.');validatePlayerTerms(next,n.playerId,terms,n.kind);
      if(n.terms.fee>=marketValue(next,n.playerId)&&terms.fee>marketValue(next,n.playerId)*2) s.satisfaction[n.playerId]=refuseFairOffer(s.satisfaction[n.playerId]);
      notifyCounter(next,n,terms,'Contraproposta do clube vendedor.');
    } else {n.stage='player';n.responseDate=delay(next,n.id,n.round);n.reason='Clube aceitou; aguardando atleta.';}
  } else if(n.stage==='counter') {
    if(response==='counter') {if(!terms||n.round>=2)throw new Error('Limite de contrapropostas atingido.');validatePlayerTerms(next,n.playerId,terms,n.kind);n.terms=structuredClone(terms);n.round++;}
    const ct=s.contracts[n.playerId];
    n.stage=n.kind==='renew'||n.kind==='precontract'||n.sellerClubId===null||(n.kind==='buy'&&ct.releaseClause!==undefined&&n.terms.fee>=ct.releaseClause)?'player':'club';n.responseDate=delay(next,n.id,n.round);n.reason='Aguardando nova resposta.';
  } else if(n.stage==='auction') {
    if(response!=='counter'||!terms||!n.auctionCanImprove||!n.warningDeadline||next.currentDate>=n.warningDeadline||n.improved)throw new Error('Prazo de melhoria encerrado.');
    validatePlayerTerms(next,n.playerId,terms,n.kind);
    if(packageScore(terms)<=packageScore(n.terms))throw new Error('A proposta não foi melhorada.');
    const candidate={...n,terms};
    const ct=s.contracts[n.playerId], clause=n.kind==='buy'&&ct.releaseClause!==undefined&&terms.fee>=ct.releaseClause;
    if(!playerAssessment(next,candidate).accept || (n.sellerClubId!==null&&n.kind!=='precontract'&&n.kind!=='renew'&&!clause&&!sellerAssessment(next,candidate).accept))throw new Error('Melhoria não atende às condições já aceitas.');
    n.terms=structuredClone(terms);n.improved=true;
  } else throw new Error('Aguarde a etapa de resposta.');
  return appendCalendarTransition(next,{type:'marketRespond',actor,negotiationId,response,...(terms?{terms}:{})});
}
function packageScore(t:MarketTerms):number {return t.salaryMonthly*12+t.signingBonus/Math.max(1,t.seasons)+ (5-SQUAD_ROLES.indexOf(t.promisedRole))*1000+t.fee*.025;}
export function processMarketDay(c:CalendarCareer,recordedDeals?:SignedMarketDeal[]):void {
  const s=marketState(c);processContractDates(c);
  for(const n of s.negotiations) {
    if(!active(n)||n.responseDate>c.currentDate||['counter','human_seller','ready','auction'].includes(n.stage))continue;
    if(s.pendingTransfers.some(d=>d.playerId===n.playerId)||s.contracts[n.playerId].ownerClubId!==n.sellerClubId){reject(c,n,'Atleta não está mais disponível.');continue;}
    if(n.stage==='club') {
      if(c.humanManagers.some(m=>m.clubId===n.sellerClubId)) {if(c.professional)n.sellerManagerId=c.humanManagers.find(m=>m.clubId===n.sellerClubId)!.id;n.stage='human_seller';n.reason='Proposta recebida: decisão do vendedor.';marketNotice(c,n.sellerClubId!,n.reason,n.id);continue;}
      const a=sellerAssessment(c,n);
      if(!a.accept) {
        if(a.reason.includes('cobertura')||a.reason.includes('importante')){reject(c,n,a.reason);continue;}
        notifyCounter(c,n,{...n.terms,fee:Math.max(n.terms.fee,a.minimum)},a.reason);continue;
      }
      n.stage='player';n.responseDate=delay(c,n.id,n.round+1);continue;
    }
    const assessment=playerAssessment(c,n);
    if(!assessment.accept){notifyCounter(c,n,assessment.terms,assessment.reason);continue;}
    n.stage='ready';n.auctionDate=addDays(c.currentDate,1);n.reason='Atleta aceitou; encerramento das propostas em um dia.';
  }
  for(const playerId of [...new Set(s.negotiations.filter(n=>n.stage==='ready'||n.stage==='auction').map(n=>n.playerId))]) {
    const pool=s.negotiations.filter(n=>n.playerId===playerId&&(n.stage==='ready'||n.stage==='auction')).sort((a,b)=>packageScore(b.terms)-packageScore(a.terms)||a.id.localeCompare(b.id));
    const waiting=s.negotiations.some(n=>n.playerId===playerId&&(n.stage==='club'||n.stage==='player')&&n.createdDate<=pool[0].createdDate&&c.currentDate<=addDays(n.createdDate,7));
    if(waiting)continue;
    const deadline=pool.find(n=>n.warningDeadline)?.warningDeadline;
    if(deadline && c.currentDate<deadline)continue;
    if(!deadline && pool.some(n=>(n.auctionDate??c.currentDate)>c.currentDate))continue;
    const [winner,...losers]=pool;
    if(!deadline) {
      const humanLosers=losers.filter(n=>c.humanManagers.some(m=>m.clubId===n.buyerClubId));
      if(humanLosers.length) {
        for(const n of pool){n.stage='auction';n.warningDeadline=addDays(c.currentDate,1);n.auctionCanImprove=humanLosers.includes(n);}
        for(const n of humanLosers)marketNotice(c,n.buyerClubId,'Sua proposta está atrás. Você tem um dia para melhorar.',n.id);
        continue;
      }
    }
    try {signMarketDeal(c,winner,recordedDeals?.find(d=>d.playerId===winner.playerId&&d.toClubId===winner.buyerClubId));for(const n of s.negotiations.filter(n=>n.playerId===playerId&&active(n)))reject(c,n,'Atleta escolheu outra proposta.');}
    catch(e){reject(c,winner,e instanceof Error?e.message:'Assinatura não concluída.');}
  }
}
export function recordMarketMinutes(c:CalendarCareer,round:CalendarMatchday,before:CalendarCareer):void {
  const s=marketState(c);
  for(const match of round.matches) {
    const fixture=before.fixtures.find(f=>f.id===match.fixtureId)!;
    for(const team of [match.state.home,match.state.away])for(const p of marketRoster(before,team.id)) {
      const ct=s.contracts[p.id],live=team.players[p.id],available=(before.disciplineByCompetition[fixture.competitionId][p.id]?.suspendedGames??0)===0&&(!before.medical||injuryStatus(before.medical.players[p.id]??{history:[]},before.currentDate)!=='out');
      s.satisfaction[p.id]=recordSatisfaction(s.satisfaction[p.id],{role:s.loans[p.id]?.promisedRole??ct.promisedRole,minutes:live?.actions.minutes??0,available,...(before.medical?{medicalExcused:!!live?.medical?.injury||injuryStatus(before.medical.players[p.id]??{history:[]},before.currentDate)!=='fit'}:{}),star:c.living?.stars[p.id]?.level,clubReputation:c.living?.clubs[team.id]?.reputation.value,overall:playerOverall(p)});
    }
  }
}
