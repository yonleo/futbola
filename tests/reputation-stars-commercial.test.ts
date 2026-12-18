import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PRESTIGE_DEFAULTS, competitionPrestige, reputationTier, updateReputation, closeReputationSeason, aggregateTitlePrestige } from '../src/domain/reputation';
import { initializePlayerStars, evaluateAnnualStars, mentorshipMultiplier, type AnnualPerformance } from '../src/domain/stars';
import { createBoard, updateBoard } from '../src/domain/board';
import { commercialOffers, signCommercialOffer, setTicketPrice, recommendedTicket, ticketReaction, setMembershipPlan } from '../src/domain/commercial';
import { createCalendarCareer, advanceUntilNextPause, calendarPauseReason, startCalendarMatchday, commitCalendarMatchday, addCalendarManager } from '../src/domain/calendar';
import { encodeCalendarSave, decodeCalendarSave } from '../src/domain/calendarSave';
import { finishRound } from '../src/domain/roundSimulator';
import { advanceToNextSeason } from '../src/domain/seasonTransition';
import type { Competition, Dataset, Player } from '../src/domain/types';
import { calendarDataset } from './helpers/calendarDataset';
import { startAttributeMatch, stepAttributeMinute } from '../src/domain/attributeMatchEngine';
const original: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
const comp: Competition = {id:'test:league',name:'Synthetic',season:2027,selection:'test',doubleRound:false,tier:1,promotionSlots:0,relegationSlots:0,clubIds:['a','b','c','d','e'],format:'league'};
const player = (id: string, age=20, position: Player['position']='FW'): Player => ({...structuredClone(original.clubs[0].players[0]),id,age,position});
const performance = (id: string, patch: Partial<AnnualPerformance>={}): AnnualPerformance => ({playerId:id,clubId:'a',position:'FW',appearances:10,leagueAppearances:6,leagueMatches:10,averageRating:7.35,goals:5,assists:2,cleanSheets:0,saves:0,tackles:0,interceptions:0,keyPasses:0,mvps:1,prestigeWeightedRating:7.35,titleContribution:0,...patch});

test('prestige 0..1000, dynamic state top four and stable competition identities',()=>{
  assert.equal(PRESTIGE_DEFAULTS.superworld,1000); assert.equal(PRESTIGE_DEFAULTS.libertadores,750); assert.equal(PRESTIGE_DEFAULTS.stateDivision2,10);
  const state={...comp,prestige:{kind:'state' as const,floor:65,topFourBonus:1}};
  const reputations={a:{value:100},b:{value:80},c:{value:60},d:{value:40},e:{value:0}};
  assert.equal(competitionPrestige(state,reputations),135);
  assert.equal(competitionPrestige({...state,name:'Another name'},reputations),135);
  assert.equal(competitionPrestige({...comp,prestige:{kind:'nationalCup',value:0}},reputations),0);
  assert.equal(competitionPrestige({...state,prestige:{kind:'state',floor:990,topFourBonus:1}},reputations),1000);
  assert.throws(()=>competitionPrestige({...state,prestige:{kind:'state',value:1001}},reputations));
  assert.equal(aggregateTitlePrestige([{kind:'intercontinental',prestige:950},{kind:'derby',prestige:35},{kind:'challenger',prestige:50}]),950);
  assert.deepEqual([0,24,25,44,45,64,65,82,83,100].map(reputationTier),['Local','Local','Emergente','Emergente','Médio','Médio','Grande','Grande','Elite','Elite']);
});
test('domestic ceiling preserves Elite and international achievements may cross 83; contextual upset and gradual drought',()=>{
  const domestic={...comp,prestige:{kind:'nationalLeague' as const}};
  let s={value:82,drySeasons:0}; for(let i=0;i<100;i++)s=updateReputation(s,{competition:domestic,prestige:520,opponentReputation:95,result:1,champion:true});
  assert.equal(s.value,82);
  assert.ok(updateReputation({value:90,drySeasons:0},{competition:domestic,prestige:520,opponentReputation:30,result:1}).value>=90);
  const international={...comp,prestige:{kind:'libertadores' as const}};
  const next=updateReputation({value:82.99,drySeasons:0},{competition:international,prestige:750,opponentReputation:90,result:1,champion:true});assert.ok(next.value>=83);
  const upset=updateReputation({value:30,drySeasons:0},{competition:domestic,prestige:520,opponentReputation:90,result:1});
  const favorite=updateReputation({value:30,drySeasons:0},{competition:domestic,prestige:520,opponentReputation:10,result:1});assert.ok(upset.value>favorite.value);
  let dry={value:90,drySeasons:0};for(let i=0;i<4;i++)dry=closeReputationSeason(dry,{expressive:false});assert.equal(dry.value,90);dry=closeReputationSeason(dry,{expressive:false});assert.ok(dry.value<90&&dry.value>89);
  for(let i=0;i<30;i++)dry=closeReputationSeason(dry,{expressive:false});assert.equal(reputationTier(dry.value),'Grande');
});
test('yellow combines participation, rating and award; loses only after two poor years',()=>{
 const p=player('young',17), initial=initializePlayerStars([p]);
 const evaluate=(row:AnnualPerformance, previous=initial)=>evaluateAnnualStars([p],previous,[row],[{prestige:520,reach:'domestic'}]);
 assert.equal(evaluate(performance(p.id)).stars[p.id].level,'yellow');
 assert.equal(evaluate(performance(p.id,{averageRating:7.34})).stars[p.id].level,'none');
 assert.equal(evaluate(performance(p.id,{leagueAppearances:5})).stars[p.id].level,'none');
 const pool=[p,...[1,2,3].map(i=>player(`rival${i}`))];
 const noAward=evaluateAnnualStars(pool,initializePlayerStars(pool),[performance(p.id,{goals:0,assists:0}),...pool.slice(1).map(x=>performance(x.id,{averageRating:9}))],[{prestige:520,reach:'domestic'}]);
 assert.equal(noAward.stars[p.id].level,'none');
 const yellow=evaluate(performance(p.id)).stars, one=evaluate(performance(p.id,{averageRating:6}),yellow).stars;
 assert.equal(one[p.id].level,'yellow');assert.equal(evaluate(performance(p.id,{averageRating:6}),one).stars[p.id].level,'none');
});
test('world red gate, coexistence, staged decline, source flags and mentoring age/sector',()=>{
 const a=player('a'),b=player('b'),initial=initializePlayerStars([{...a,world_class:true},{...b,star:true}]);assert.equal(initial.a.level,'red');assert.equal(initial.b.level,'yellow');
 const rows=[performance('a',{averageRating:7.4}),performance('b',{averageRating:9,prestigeWeightedRating:9,mvps:10})];
 const domestic=evaluateAnnualStars([a,b],initial,rows,[{prestige:520,reach:'domestic'}]);assert.equal(domestic.awards.worldPlayer,null);assert.equal(domestic.stars.b.level,'yellow');
 const world=evaluateAnnualStars([a,b],initial,rows,[{prestige:750,reach:'continental'}]);assert.equal(world.stars.a.level,'red');assert.equal(world.stars.b.level,'red');
 let states=world.stars;for(let i=0;i<2;i++)states=evaluateAnnualStars([a,b],states,[],[{prestige:520,reach:'domestic'}]).stars;assert.equal(states.a.level,'yellow');assert.equal(states.b.level,'yellow');
 assert.equal(mentorshipMultiplier(a,[{player:player('mentor',24),level:'red'}]),1);
 assert.equal(mentorshipMultiplier(a,[{player:player('mentor',25),level:'yellow'},{player:player('mentor2',26),level:'red'}]),1.15);
 assert.equal(mentorshipMultiplier(player('old',23),[{player:player('mentor',25),level:'red'}]),1);
 assert.equal(mentorshipMultiplier(a,[{player:player('def',25,'CB'),level:'red'}]),1);
});
test('ticket excess produces progressive boycott and board warnings are structured',()=>{
 const fair=ticketReaction(30,30,65),expensive=ticketReaction(60,30,65),extreme=ticketReaction(90,30,65);
 assert.ok(fair.occupancyMultiplier>expensive.occupancyMultiplier&&expensive.occupancyMultiplier>extreme.occupancyMultiplier);assert.ok(expensive.boycott);assert.ok(extreme.approvalDelta<0);assert.ok(ticketReaction(20,30,65).approvalDelta>0);
 const board=createBoard(90,80,1,20);const low=updateBoard({...board,boardApproval:19,fanApproval:30},{position:20,clubCount:20,pointsRate:0});assert.ok(low.warnings.some(w=>w.type==='ultimatum'));assert.ok(low.warnings.some(w=>w.type==='warning'));
});
test('commercial v4 full replay, signed values persist after year transition; old v4 remains untouched',()=>{
 const clubs=structuredClone(original.clubs.slice(0,2)).map(c=>({...c,players:c.players.slice(0,22).map(p=>({...p,age:20}))}));
 const data:Dataset={...original,clubs,competitions:[{...comp,clubIds:clubs.map(c=>c.id),schedule:{dates:['2027-01-02']}}]};
 let c=createCalendarCareer(data,clubs[0].id,923,'Test',undefined,'living-club-1');
 const actor={managerId:'manager-1',clubId:clubs[0].id};
 const offers=commercialOffers(c,actor.clubId,'master');assert.equal(offers.length,3);assert.deepEqual(offers.map(x=>x.endYear-x.startYear+1),[1,2,3]);assert.ok(offers[0].fixedAnnual>offers[2].fixedAnnual);assert.ok(offers[0].bonusTitle<offers[2].bonusTitle);
 c=signCommercialOffer(c,actor,'master','aggressive');const signed=structuredClone(c.living!.clubs[actor.clubId].commercial.contracts[0]);
 c=setTicketPrice(c,actor,recommendedTicket(c,actor.clubId)*3);c=setMembershipPlan(c,actor,'popular');
 assert.throws(()=>signCommercialOffer(c,actor,'master','balanced'));
 c=advanceUntilNextPause(c);assert.equal(calendarPauseReason(c)?.type,'matchday');c=commitCalendarMatchday(c,{...finishRound(startCalendarMatchday(c)),date:c.currentDate});
 assert.equal(c.living!.awards.length,1);assert.equal(c.living!.clubs[actor.clubId].commercial.boycott,true);assert.ok(c.management.economy.ledger.some(x=>x.type==='commercial'));assert.ok(c.management.economy.ledger.some(x=>x.type==='membership'));assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
 assert.equal(commercialOffers(c,actor.clubId,'supplier').length,0);
 c=advanceToNextSeason(c);assert.deepEqual(c.living!.clubs[actor.clubId].commercial.contracts[0],signed);assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
 const tampered=structuredClone(c);tampered.living!.clubs[actor.clubId].commercial.contracts[0].fixedAnnual++;assert.throws(()=>decodeCalendarSave(JSON.stringify(tampered)));
 const old=createCalendarCareer(data,clubs[0].id,923);assert.equal(old.living,undefined);assert.equal(old.origin.rulesVersion,undefined);assert.deepEqual(decodeCalendarSave(encodeCalendarSave(old)),old);
});

test('stars are opt-in match projections: same seeded replay, no direct goal conversion buff, lighter fatigue',()=>{
 const pack=calendarDataset(6),home=pack.clubs[0],away=pack.clubs[1];
 const ordinary=startAttributeMatch(home,away,{seed:123,simulationModel:'attributes-1'});
 const sourceFlags=startAttributeMatch({...home,players:home.players.map(p=>({...p,world_class:true}))},away,{seed:123,simulationModel:'attributes-1'});
 assert.deepEqual(stepAttributeMinute(sourceFlags).result,stepAttributeMinute(ordinary).result);
 const projected={...home,players:home.players.map(p=>({...p,starStatus:'red' as const}))};
 const red=startAttributeMatch(projected,away,{seed:123,simulationModel:'attributes-1'});
 assert.deepEqual(red,startAttributeMatch(projected,away,{seed:123,simulationModel:'attributes-1'}));
 assert.equal(red.rngState,ordinary.rngState);
 const redMinute=stepAttributeMinute(red),normalMinute=stepAttributeMinute(ordinary);
 for(const id of red.home.lineup.filter((id):id is string=>!!id))assert.ok(redMinute.home.players[id].energy>=normalMinute.home.players[id].energy);
});
test('live reputation, humans and IA commercial ledgers survive two divisions plus cup across seasons',()=>{
 const data=calendarDataset(6);
 data.competitions[2].prestige={kind:'libertadores'};
 data.clubs[0].players[2].world_class=true;
 let c=createCalendarCareer(data,data.clubs[0].id,551,'Test',undefined,'living-club-1');
 const actor={managerId:'manager-1',clubId:data.clubs[0].id};
 c=signCommercialOffer(c,actor,'tv','balanced');const contract=structuredClone(c.living!.clubs[actor.clubId].commercial.contracts[0]);
 let guards=0;
 while(calendarPauseReason(c)?.type!=='finished'){
  assert.ok(++guards<100);
  c=advanceUntilNextPause(c);
  if(calendarPauseReason(c)?.type==='matchday')c=commitCalendarMatchday(c,{...finishRound(startCalendarMatchday(c)),date:c.currentDate});
 }
 assert.equal(c.living!.awards.length,1);assert.ok(c.living!.awards[0].awards.worldPlayer);
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
 const values=Object.fromEntries(Object.entries(c.living!.clubs).map(([id,s])=>[id,s.reputation]));
 c=advanceToNextSeason(c);
 assert.deepEqual(Object.fromEntries(Object.entries(c.living!.clubs).map(([id,s])=>[id,s.reputation])),values);
 assert.deepEqual(c.living!.clubs[actor.clubId].commercial.contracts[0],contract);
 assert.ok(c.management.economy.ledger.some(e=>e.type==='commercial'&&e.id.includes('fixed:2028')&&e.clubId===actor.clubId));
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
});

function reviewWorld({cup=false,double=false,tier=1,promotionSlots=0}={}) {
 const data=calendarDataset(6);data.clubs=data.clubs.slice(0,2);data.source.selectedClubCount=2;data.source.selectedPlayerCount=32;
 const ids=data.clubs.map(c=>c.id);
 const league:Competition={...comp,id:'calendar-test:league',clubIds:ids,tier,promotionSlots,doubleRound:double,schedule:{dates:double?['2027-01-02','2027-01-10']:['2027-01-02']}};
 data.competitions=[league];
 if(cup)data.competitions.push({...league,id:'calendar-test:cup',format:'cup',promotionSlots:0,doubleRound:false,schedule:{dates:['2027-01-05']},cup:{legs:1}});
 return data;
}
function playNext(c:ReturnType<typeof createCalendarCareer>){
 c=advanceUntilNextPause(c);
 assert.equal(calendarPauseReason(c)?.type,'matchday');
 return commitCalendarMatchday(c,{...finishRound(startCalendarMatchday(c)),date:c.currentDate});
}
test('review: second human receives three initial choices without provisional AI revenue',()=>{
 const data=reviewWorld();let c=createCalendarCareer(data,data.clubs[0].id,551,'Test',undefined,'living-club-1');
 const clubId=data.clubs[1].id;
 assert.equal(c.living!.clubs[clubId].commercial.contracts.length,3);
 c=addCalendarManager(c,{id:'manager-2',name:'Second',clubId});
 assert.equal(c.living!.clubs[clubId].commercial.contracts.length,0);
 assert.equal(c.management.economy.ledger.filter(x=>x.clubId===clubId&&x.type==='commercial').length,0);
 assert.equal(commercialOffers(c,clubId,'master').length,3);
 c=signCommercialOffer(c,{managerId:'manager-2',clubId},'master','conservative');
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
});
test('review: cup approval responds to its own result, not a repeated league campaign',()=>{
 const data=reviewWorld({cup:true,double:true});let c=createCalendarCareer(data,data.clubs[0].id,1,'Test',undefined,'living-club-1');
 c=playNext(c);
 const before=Object.fromEntries(Object.entries(c.living!.clubs).map(([id,s])=>[id,s.board.boardApproval]));
 c=playNext(c);
 const fixture=c.fixtures.find(x=>x.competitionId==='calendar-test:cup')!,result=c.results[fixture.id];
 assert.ok(!c.living!.settledYears.length);
 for(const id of data.clubs.map(x=>x.id)){
  const diff=(result.homeGoals-result.awayGoals)*(id===fixture.homeId?1:-1);
  assert.equal(Math.sign(c.living!.clubs[id].board.boardApproval-before[id]),Math.sign(diff));
 }
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
});
test('review: isolated division pays no promotion bonus and no club changes tier',()=>{
 const data=reviewWorld({tier:2,promotionSlots:1});let c=createCalendarCareer(data,data.clubs[0].id,551,'Test',undefined,'living-club-1');
 c=addCalendarManager(c,{id:'manager-2',name:'Second',clubId:data.clubs[1].id});
 for(const m of c.humanManagers){
  assert.ok(m.clubId!==null);
  c=signCommercialOffer(c,{managerId:m.id,clubId:m.clubId},'master','aggressive');
 }
 c=playNext(c);
 const winner=c.competitionStates[0].championId!,contract=c.living!.clubs[winner].commercial.contracts[0];
 const amount=c.management.economy.ledger.find(e=>e.id===`commercial:performance:2027:${contract.id}`)!.amount;
 assert.equal(amount,contract.bonusTitle+contract.bonusTop4);
 const next=advanceToNextSeason(c);
 assert.deepEqual(next.seasonState!.competitions[0].clubIds,data.competitions[0].clubIds);
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(next)),next);
});
test('review: post-title signature never pays that title or completed-league targets retroactively',()=>{
 const data=reviewWorld({cup:true});let c=createCalendarCareer(data,data.clubs[0].id,2,'Test',undefined,'living-club-1');
 c=addCalendarManager(c,{id:'manager-2',name:'Second',clubId:data.clubs[1].id});
 c=playNext(c);
 const champion=c.competitionStates.find(s=>s.competitionId==='calendar-test:league')!.championId!,m=c.humanManagers.find(m=>m.clubId===champion)!;
 c=signCommercialOffer(c,{managerId:m.id,clubId:champion},'master','aggressive');
 const contract=c.living!.clubs[champion].commercial.contracts[0];
 assert.deepEqual(contract.completedAtSigning,['calendar-test:league']);assert.equal(contract.signedDate,c.currentDate);
 c=playNext(c);
 const wonCup=c.competitionStates.find(s=>s.competitionId==='calendar-test:cup')!.championId===champion;
 assert.equal(c.management.economy.ledger.find(e=>e.id===`commercial:performance:2027:${contract.id}`)!.amount,wonCup?contract.bonusTitle:0);
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
});
test('review: safe-integer extreme ticket produces no spectators, not an uncommittable match',()=>{
 const data=reviewWorld();let c=createCalendarCareer(data,data.clubs[0].id,551,'Test',undefined,'living-club-1');
 c=addCalendarManager(c,{id:'manager-2',name:'Second',clubId:data.clubs[1].id});
 for(const m of c.humanManagers){
  assert.ok(m.clubId!==null);
  c=setTicketPrice(c,{managerId:m.id,clubId:m.clubId},Number.MAX_SAFE_INTEGER);
 }
 assert.equal(ticketReaction(Number.MAX_SAFE_INTEGER,30,65).occupancyMultiplier,0);
 c=playNext(c);
 assert.equal(c.management.economy.ledger.find(e=>e.type==='ticket')!.amount,0);
 assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
});
