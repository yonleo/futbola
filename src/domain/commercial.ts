import type { CalendarCareer, CalendarActor, CalendarMatchday } from './calendarTypes';
import { appendCalendarTransition, calendarCompetitions, calendarCurrentClubs } from './calendar';
import { calendarCash, calendarEntry } from './calendarEconomy';
import { competitionPrestige, getCompetitionReach, updateReputation, closeReputationSeason, type ReputationState } from './reputation';
import { createBoard, updateBoard, changeFanApproval, type BoardState } from './board';
import { initializePlayerStars, evaluateAnnualStars, starOffFieldMultiplier, type PlayerStarState, type AnnualPerformance, type AnnualAwards } from './stars';
import { leagueStandings } from './competitions';
import { seasonPromotedClubIds } from './seasonTransition';
import { internationalStarCompetitions } from './nationalTeams';

export type CommercialKind = 'master' | 'supplier' | 'tv';
export type CommercialProfile = 'conservative' | 'balanced' | 'aggressive';
export type MembershipPlan = 'popular' | 'balanced' | 'premium';
export interface CommercialOffer {
  id: string; kind: CommercialKind; profile: CommercialProfile; startYear: number; endYear: number;
  fixedAnnual: number; bonusTitle: number; bonusTop4: number; bonusPromotion: number; failurePenalty: number;
  targetPosition: number;
  signedDate: string;
  signedSequence: number;
  completedAtSigning: string[];
  rights?: 'collective' | 'individual';
}
export interface CommercialState {
  contracts: CommercialOffer[]; ticketPrice: number; membership: MembershipPlan;
  boycott: boolean;
}
export interface LivingClubState {
  model: 'living-club-1';
  clubs: Record<string, { reputation: ReputationState; board: BoardState; commercial: CommercialState }>;
  stars: Record<string, PlayerStarState>;
  awards: { year: number; awards: AnnualAwards }[];
  performances: Record<string, AnnualPerformance & { ratingSum: number; weightedSum: number; prestigeSum: number }>;
  settledYears: number[];
  titleAppearances: Record<string, Record<string, number>>;
}
const money = (n: number) => {
  const value = Math.round(n);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Valor comercial inválido.');
  return value;
};
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
function authorized(c: CalendarCareer, actor: CalendarActor) {
  if (!c.living || typeof actor?.clubId !== 'string' || !c.humanManagers.some(m => m.clubId !== null && m.id === actor.managerId && m.clubId === actor.clubId)) throw new Error('Gestão comercial não autorizada.');
}
export function recommendedTicket(c: CalendarCareer, clubId: string): number {
  const club = c.origin.clubs.find(x => x.id === clubId);
  if (!club) throw new Error('Clube inexistente.');
  const reputation = c.living?.clubs[clubId].reputation.value ?? club.reputation * 10;
  const division = calendarCompetitions(c).find(x => (x.format ?? 'league') === 'league' && x.clubIds.includes(clubId))?.tier ?? 1;
  return Math.max(5, Math.round((12 + reputation * .6) / Math.sqrt(division)));
}
export function ticketReaction(price: number, recommended: number, fanApproval: number): { occupancyMultiplier: number; approvalDelta: number; boycott: boolean } {
  if (!Number.isSafeInteger(price) || price < 0 || !Number.isFinite(recommended) || recommended <= 0) throw new Error('Ingresso inválido.');
  const ratio = price / recommended;
  const excess = Math.max(0, ratio - 1);
  return { occupancyMultiplier: clamp((ratio <= 1 ? 1 + (1 - ratio) * .18 : Math.exp(-1.25 * excess)) * (fanApproval < 30 ? .75 : 1), 0, 1.18), approvalDelta: ratio <= 1 ? 1 + (1 - ratio) : -Math.min(12, excess * 4), boycott: ratio >= 2 || fanApproval < 20 };
}
function appeal(c: CalendarCareer, clubId: string): number {
  const club = calendarCurrentClubs(c).find(x => x.id === clubId)!;
  const stars = club.players.reduce((sum, p) => sum + starOffFieldMultiplier(c.living!.stars[p.id]?.level ?? 'none') - 1, 0);
  return 1 + Math.min(.25, stars);
}
export function commercialOffers(c: CalendarCareer, clubId: string, kind: CommercialKind): CommercialOffer[] {
  if (!c.living || !c.living.clubs[clubId] || c.living.settledYears.includes(c.seasonYear) || !['master','supplier','tv'].includes(kind)) return [];
  const state = c.living.clubs[clubId];
  if (state.commercial.contracts.some(x => x.kind === kind && x.startYear <= c.seasonYear && x.endYear >= c.seasonYear)) return [];
  const club = calendarCurrentClubs(c).find(x => x.id === clubId)!;
  const rep = state.reputation.value;
  const division = calendarCompetitions(c).find(x => (x.format ?? 'league') === 'league' && x.clubIds.includes(clubId))?.tier ?? 1;
  const base = (50000 + club.capacity * 18) * (.2 + (rep / 35) ** 2) / Math.sqrt(division) * appeal(c, clubId) * ({ master: 1, supplier: .45, tv: 1.6 }[kind]);
  return (['conservative','balanced','aggressive'] as const).map((profile, i) => ({
    id: `${c.seasonYear}:${clubId}:${kind}:${profile}`, kind, profile, startYear: c.seasonYear, endYear: c.seasonYear + i,
    targetPosition: state.board.targetPosition,
    signedDate: c.currentDate, signedSequence: c.transitions.length,
    completedAtSigning: c.competitionStates.filter(x=>x.completed).map(x=>x.competitionId),
    ...(kind === 'tv' ? { rights: calendarCompetitions(c).find(x=>(x.format??'league')==='league'&&x.clubIds.includes(clubId))?.tvRights ?? 'collective' as const } : {}),
    fixedAnnual: money(base * [1.15,.85,.55][i]), bonusTitle: money(base * [.08,.4,1.1][i]), bonusTop4: money(base * [.03,.2,.6][i]), bonusPromotion: money(base * [.05,.3,.85][i]), failurePenalty: money(base * [0,.08,.28][i])
  }));
}
function activateContract(c: CalendarCareer, clubId: string, offer: CommercialOffer) {
  c.living!.clubs[clubId].commercial.contracts.push(structuredClone(offer));
  payContract(c, clubId, offer);
}
function payContract(c: CalendarCareer, clubId: string, offer: CommercialOffer) {
  const id = `commercial:fixed:${c.seasonYear}:${offer.id}`;
  if (c.management.economy.ledger.some(e => e.id === id)) return;
  calendarEntry(c, {id, clubId, type:'commercial', amount:offer.fixedAnnual, contractId:offer.id});
}
export function signCommercialOffer(c: CalendarCareer, actor: CalendarActor, kind: CommercialKind, profile: CommercialProfile): CalendarCareer {
  authorized(c, actor);
  const offer = commercialOffers(c, actor.clubId, kind).find(x => x.profile === profile);
  if (!offer) throw new Error('Oferta indisponível ou contrato vigente.');
  const next = structuredClone(c);
  activateContract(next, actor.clubId, offer);
  return appendCalendarTransition(next, {type:'commercial', actor, kind, profile});
}
export function setTicketPrice(c: CalendarCareer, actor: CalendarActor, price: number): CalendarCareer {
  authorized(c, actor); ticketReaction(price, recommendedTicket(c,actor.clubId),50);
  const next = structuredClone(c); next.living!.clubs[actor.clubId].commercial.ticketPrice = price;
  return appendCalendarTransition(next,{type:'ticketPrice',actor,price});
}
export function setMembershipPlan(c: CalendarCareer, actor: CalendarActor, plan: MembershipPlan): CalendarCareer {
  authorized(c,actor);
  if (!['popular','balanced','premium'].includes(plan)) throw new Error('Plano inválido.');
  const next = structuredClone(c); next.living!.clubs[actor.clubId].commercial.membership = plan;
  return appendCalendarTransition(next,{type:'membership',actor,plan});
}
export function initializeLivingClub(c: CalendarCareer): LivingClubState {
  const clubs = c.origin.clubs;
  const living: LivingClubState = {model:'living-club-1',clubs:{},stars:initializePlayerStars(clubs.flatMap(x=>x.players)),awards:[],performances:{},settledYears:[],titleAppearances:{}};
  c.living = living;
  for (const club of clubs) {
    const league = calendarCompetitions(c).find(x=>(x.format??'league')==='league'&&x.clubIds.includes(club.id));
    living.clubs[club.id] = {reputation:{value:clamp(club.reputation*10,0,100),drySeasons:0},board:createBoard(club.reputation*10,club.players.reduce((s,p)=>s+p.overall,0)/club.players.length,league?.tier??1,league?.clubIds.length??clubs.length,club.reputation>=6.5?'ambitious':club.reputation<4.5?'patient':'balanced'),commercial:{contracts:[],ticketPrice:0,membership:'balanced',boycott:false}};
    living.clubs[club.id].commercial.ticketPrice = recommendedTicket(c,club.id);
  }
  renewCommercial(c);
  return living;
}
/** Initial AI assignment is provisional until the manager roster is fixed.
 * addCalendarManager is legal only before any sporting/management operation. */
export function prepareHumanCommercial(c: CalendarCareer, clubId: string): void {
  if (!c.living) return;
  if (c.transitions.some(t=>t.type!=='addManager') || Object.keys(c.results).length) throw new Error('Contratos iniciais já consolidados.');
  const state=c.living.clubs[clubId];
  const provisional=new Set(state.commercial.contracts.map(x=>x.id));
  state.commercial.contracts=[];
  c.management.economy.ledger=c.management.economy.ledger.filter(e=>!e.contractId || !provisional.has(e.contractId));
}
export function renewCommercial(c: CalendarCareer): void {
  if (!c.living) return;
  for (const [clubId,state] of Object.entries(c.living.clubs)) {
    for (const kind of ['master','supplier','tv'] as const) {
      const current = state.commercial.contracts.find(x=>x.kind===kind&&x.startYear<=c.seasonYear&&x.endYear>=c.seasonYear);
      if (current) { payContract(c,clubId,current); continue; }
      if (c.humanManagers.some(m=>m.clubId===clubId)) continue;
      const offers = commercialOffers(c,clubId,kind);
      const profile = calendarCash(c,clubId)<0 ? 'conservative' : state.reputation.value>=65 && state.board.philosophy==='ambitious' ? 'aggressive':'balanced';
      activateContract(c,clubId,offers.find(x=>x.profile===profile)!);
    }
  }
}
export function livingMonthIncome(c: CalendarCareer): void {
  if (!c.living) return;
  for (const club of calendarCurrentClubs(c)) {
    const s = c.living.clubs[club.id], factor = {popular:1.15,balanced:1,premium:.85}[s.commercial.membership];
    const fee = {popular:15,balanced:25,premium:40}[s.commercial.membership];
    const members = Math.floor(club.capacity*(.03+s.reputation.value/1000)*factor*(.5+s.board.fanApproval/100)*appeal(c,club.id));
    calendarEntry(c,{id:`membership:${c.currentDate.slice(0,7)}:${club.id}`,clubId:club.id,type:'membership',amount:money(members*fee)});
  }
}
/** Called with verified live actions, never fabricated from compact old histories. */
export function collectLivingPerformance(c: CalendarCareer, round: CalendarMatchday): void {
  if (!c.living) return;
  const living=c.living;
  const reps=Object.fromEntries(Object.entries(living.clubs).map(([id,s])=>[id,s.reputation]));
  for(const match of round.matches) {
    const f=c.fixtures.find(x=>x.id===match.fixtureId)!, comp=calendarCompetitions(c).find(x=>x.id===f.competitionId)!, prestige=competitionPrestige(comp,reps);
    for(const team of [match.state.home,match.state.away]) {
      // Denominator follows actual ownership, including bench/suspended athletes and transfers.
      for (const p of calendarCurrentClubs(c).find(x=>x.id===team.id)!.players) {
        const row=living.performances[p.id]??={playerId:p.id,clubId:team.id,position:p.position,name:p.name,appearances:0,leagueAppearances:0,leagueMatches:0,averageRating:0,goals:0,assists:0,cleanSheets:0,saves:0,tackles:0,interceptions:0,keyPasses:0,mvps:0,prestigeWeightedRating:0,titleContribution:0,ratingSum:0,weightedSum:0,prestigeSum:0};
        if((comp.format??'league')==='league') row.leagueMatches++;
      }
      for(const p of Object.values(team.players)) {
      if(!p.actions.minutes) continue;
      const a=p.actions;
      const participation=living.titleAppearances[p.player.id]??={};
      const titleKey=JSON.stringify([comp.id,team.id]);
      participation[titleKey]=(participation[titleKey]??0)+1;
      const row=living.performances[p.player.id];
      row.clubId=team.id; row.appearances++; row.ratingSum+=p.rating; row.averageRating=row.ratingSum/row.appearances;
      if((comp.format??'league')==='league') row.leagueAppearances++;
      row.goals+=a.goals; row.assists+=a.assists; row.saves+=a.saves; row.tackles+=a.tackles; row.interceptions+=a.interceptions; row.keyPasses+=a.keyPasses;
      row.cleanSheets+=a.minutes>=60&&a.goalsConceded===0?1:0; row.mvps+=match.state.result.mvp?.playerId===p.player.id?1:0;
      row.weightedSum+=p.rating*(.4+.6*prestige/1000); row.prestigeSum++; row.prestigeWeightedRating=row.weightedSum/row.prestigeSum;
      }
    }
  }
}
export function livingMatchReputation(c: CalendarCareer, fixtureId:string): void {
  if(!c.living)return;
  const f=c.fixtures.find(x=>x.id===fixtureId)!,r=c.results[fixtureId],comp=calendarCompetitions(c).find(x=>x.id===f.competitionId)!;
  const reps=Object.fromEntries(Object.entries(c.living.clubs).map(([id,s])=>[id,{...s.reputation}]));
  const prestige=competitionPrestige(comp,reps);
  for(const clubId of [f.homeId,f.awayId]) {
    const state=c.living.clubs[clubId],diff=(r.homeGoals-r.awayGoals)*(clubId===f.homeId?1:-1), previous=state.reputation.value;
    state.reputation=updateReputation(state.reputation,{competition:comp,prestige,opponentReputation:reps[clubId===f.homeId?f.awayId:f.homeId].value,result:Math.sign(diff) as -1|0|1});
    calendarEntry(c,{id:`living-reputation:${fixtureId}:${clubId}`,clubId,type:'reputation',amount:0,fixtureId,competitionId:comp.id,previous,next:state.reputation.value});
    const league=calendarCompetitions(c).find(x=>(x.format??'league')==='league'&&x.clubIds.includes(clubId));
    if(league?.id===comp.id) {const table=leagueStandings(league,c.fixtures,c.results),index=table.findIndex(x=>x.clubId===clubId),row=table[index];state.board=updateBoard(state.board,{position:index+1,clubCount:table.length,pointsRate:row.played?row.points/(row.played*3):.5});}
    else if(comp.format==='cup'||comp.format==='group-knockout'||comp.format==='league-phase-knockout') {
      const delta=Math.sign(diff)*(1+prestige/1000);
      state.board=changeFanApproval({...state.board,boardApproval:clamp(state.board.boardApproval+delta,0,100)},delta);
    }
  }
}
export function settleLivingSeason(c: CalendarCareer): void {
  if(!c.living||c.living.settledYears.includes(c.seasonYear))return;
  const promotions=seasonPromotedClubIds(c);
  const living=c.living,competitions=calendarCompetitions(c),reps=Object.fromEntries(Object.entries(living.clubs).map(([id,s])=>[id,{...s.reputation}]));
  for(const [clubId,s] of Object.entries(living.clubs)) {
    const league=competitions.find(x=>(x.format??'league')==='league'&&x.clubIds.includes(clubId)),table=league?leagueStandings(league,c.fixtures,c.results):[],position=table.findIndex(x=>x.clubId===clubId)+1;
    const won=competitions.filter(comp=>c.competitionStates.find(x=>x.competitionId===comp.id)?.championId===clubId);
    const intercontinental=won.some(x=>x.prestige?.kind==='intercontinental');
    const counted=won.filter(x=>!intercontinental||!['derby','challenger'].includes(x.prestige?.kind??''));
    for(const comp of counted) s.reputation=updateReputation(s.reputation,{competition:comp,prestige:competitionPrestige(comp,reps),opponentReputation:s.reputation.value,result:1,champion:true});
    const expressive=counted.some(x=>competitionPrestige(x,reps)>=380)||(!!league&&competitionPrestige(league,reps)>=380&&position>0&&position<=Math.min(4,Math.ceil(table.length*.25)));
    s.reputation=closeReputationSeason(s.reputation,{expressive});
    if (position>0) { const row=table[position-1]; s.board=updateBoard(s.board,{position,clubCount:table.length,pointsRate:row.played?row.points/(row.played*3):.5,seasonEnd:true}); }
    for(const contract of s.commercial.contracts.filter(x=>x.startYear<=c.seasonYear&&x.endYear>=c.seasonYear)) {
      const eligible=(competitionId:string)=>contract.startYear!==c.seasonYear || !contract.completedAtSigning.includes(competitionId);
      const title=counted.some(x=>eligible(x.id)), leagueEligible=!!league&&eligible(league.id);
      const top4=leagueEligible&&position>0&&position<=Math.min(4,table.length),promoted=leagueEligible&&promotions.has(clubId),failed=leagueEligible&&position>0&&position>contract.targetPosition;
      const amount=(title?contract.bonusTitle:0)+(top4?contract.bonusTop4:0)+(promoted?contract.bonusPromotion:0)-(failed?contract.failurePenalty:0);
      calendarEntry(c,{id:`commercial:performance:${c.seasonYear}:${contract.id}`,clubId,type:'commercial',amount,contractId:contract.id});
    }
    for(const row of Object.values(living.performances)) {
      row.titleContribution += counted.reduce((sum,comp)=>{
        const games=living.titleAppearances[row.playerId]?.[JSON.stringify([comp.id,clubId])]??0;
        const teamGames=c.fixtures.filter(f=>f.competitionId===comp.id&&[f.homeId,f.awayId].includes(clubId)).length;
        return sum + (games ? competitionPrestige(comp,reps)/1000*(games/Math.max(1,teamGames))*(row.averageRating/10+row.mvps/Math.max(1,row.appearances)) : 0);
      },0);
    }
  }
  const result=evaluateAnnualStars(calendarCurrentClubs(c).flatMap(x=>x.players),living.stars,Object.values(living.performances),[...competitions.map(comp=>({prestige:competitionPrestige(comp,reps),reach:getCompetitionReach(comp)})),...internationalStarCompetitions(c)]);
  living.stars=result.stars; living.awards.push({year:c.seasonYear,awards:result.awards});living.settledYears.push(c.seasonYear);
}
export function prepareLivingSeason(c: CalendarCareer): void {
  if(!c.living)return;
  c.living.performances={};
  c.living.titleAppearances={};
  for(const club of calendarCurrentClubs(c)) {
    const s=c.living.clubs[club.id],league=calendarCompetitions(c).find(x=>(x.format??'league')==='league'&&x.clubIds.includes(club.id));
    const board=createBoard(s.reputation.value,club.players.reduce((sum,p)=>sum+p.overall,0)/club.players.length,league?.tier??1,league?.clubIds.length??2,s.board.philosophy);
    s.board=changeFanApproval({...board,boardApproval:s.board.boardApproval,fanApproval:s.board.fanApproval},0);
    for(const p of club.players) c.living.stars[p.id]??={level:'none',belowSeasons:0,redDeclineSeasons:0};
  }
  renewCommercial(c);
}
