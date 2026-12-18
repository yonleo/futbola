import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompetitionPlan,advanceCompetitions,leaguePhaseQualification} from '../src/domain/competitions';
import type {Competition} from '../src/domain/types';
import type {CalendarResult} from '../src/domain/competitionTypes';

function competition(count:number,league=false):Competition {
 return {id:'formats:test',name:'Synthetic',season:2027,tier:1,selection:'test',clubIds:Array.from({length:count},(_,i)=>`c${String(i).padStart(2,'0')}`),doubleRound:false,promotionSlots:0,relegationSlots:0,scope:'club',format:league?'league-phase-knockout':'group-knockout',...(league?{leaguePhase:{matchesPerClub:8 as const}}:{groups:{size:4 as const,advancePerGroup:2 as const,doubleRound:true}}),cup:{legs:2,finalLegs:1}};
}
function result(homeGoals=1,awayGoals=0):CalendarResult {
 const stats={possession:50,possessionUnits:0,shots:1,onTarget:1,offTarget:0,bigChances:0,xg:.1,corners:0,fouls:0,yellowCards:0,redCards:0,saves:0,passesAttempted:0,passesCompleted:0,passAccuracy:0};
 return {homeGoals,awayGoals,homeStats:stats,awayStats:{...stats},seed:1,events:[],ratings:{},mvp:null,momentumByMinute:[]};
}
test('historical implicit league accepts generated continental but never a second domestic league',()=>{
 const continental={...competition(4),id:'formats:continental',generated:'continental-1' as const};
 const league:Competition={...competition(4),id:'formats:league',format:undefined,groups:undefined,cup:undefined};
 assert.ok(buildCompetitionPlan([league,continental],2027,'2027-01-01','2027-12-31',17,{global:true}).fixtures.length);
 assert.throws(()=>buildCompetitionPlan([league,{...league,id:'formats:second',format:'league'},continental],2027,'2027-01-01','2027-12-31',17,{global:true}),/ligas disjuntas/);
 assert.throws(()=>buildCompetitionPlan([league,{...continental,generated:undefined}],2027,'2027-01-01','2027-12-31',17),/calendário explícito/);
});
test('league phase seed5 and 99 additional draws are bounded and preserve pot quotas',()=>{
 const c=competition(36,true);
 for(let seed=0;seed<100;seed++){
  const plan=buildCompetitionPlan([c],2027,'2027-01-01','2027-12-31',seed,{global:true});
  for(const id of c.clubIds){const own=plan.fixtures.filter(f=>f.homeId===id||f.awayId===id);assert.equal(own.length,8);assert.equal(new Set(own.map(f=>f.homeId===id?f.awayId:f.homeId)).size,8);assert.equal(own.filter(f=>f.homeId===id).length,4);for(const pot of plan.states[c.id].leaguePhase!.pots)assert.equal(own.filter(f=>pot.includes(f.homeId===id?f.awayId:f.homeId)).length,2);}
 }
});
test('postponed final group fixture pushes knockout after actual completion and occupied dates',()=>{
 const c=competition(24),results:Record<string,CalendarResult>={};
 const plan=buildCompetitionPlan([c],2027,'2027-01-01','2027-12-31',17,{global:true});
 const last=plan.fixtures.at(-1)!;last.date=plan.states[c.id].reservedDates![6];
 for(const f of plan.fixtures)results[f.id]=result();
 const next=advanceCompetitions(plan,[c],results,2027,'2027-01-01','2027-12-31',17,{global:true});
 const knockout=next.fixtures.filter(f=>f.stage==='cup-1');assert.ok(knockout.every(f=>f.date>last.date));
 assert.equal(next.fixtures.find(f=>f.id===last.id)!.date,last.date);
 const occupied=new Set<string>();for(const f of next.fixtures)for(const id of[f.homeId,f.awayId]){const k=`${f.date}:${id}`;assert.ok(!occupied.has(k));occupied.add(k);}
});
for(const [count,league]of [[4,false],[24,false],[36,true]] as const)test(`full ${count}-team phased bracket completes without duplicate fixtures or clubs per date`,()=>{
 const c=competition(count,league),results:Record<string,CalendarResult>={};
 let plan=buildCompetitionPlan([c],2027,'2027-01-01','2027-12-31',17,{global:true});
 if(league){for(const id of c.clubIds){const own=plan.fixtures.filter(f=>f.homeId===id||f.awayId===id);assert.equal(own.length,8);for(const pot of plan.states[c.id].leaguePhase!.pots)assert.equal(own.filter(f=>pot.includes(f.homeId===id?f.awayId:f.homeId)).length,2);}}
 for(let guard=0;guard<12&&!plan.states[c.id].completed;guard++){
  const pending=plan.fixtures.filter(f=>!results[f.id]);assert.ok(pending.length);
  for(const f of pending){const r=result();if(f.tieId&&f.leg===2){r.shootout={homeGoals:5,awayGoals:4,winnerId:f.homeId,kicks:[]};}results[f.id]=r;}
  plan=advanceCompetitions(plan,[c],results,2027,'2027-01-01','2027-12-31',17,{global:true});
 }
 assert.equal(plan.states[c.id].completed,true);assert.ok(c.clubIds.includes(plan.states[c.id].championId!));
 assert.equal(new Set(plan.fixtures.map(f=>f.id)).size,plan.fixtures.length);
 const occupied=new Set<string>();for(const f of plan.fixtures)for(const id of[f.homeId,f.awayId]){const k=`${f.date}:${id}`;assert.ok(!occupied.has(k),k);occupied.add(k);}
 if(league){const q=leaguePhaseQualification(c,plan.fixtures,results);assert.ok(q.standings.every(r=>r.played===8));assert.equal(plan.states[c.id].directQualifiers!.length,8);assert.equal(plan.states[c.id].playoffQualifiers!.length,16);assert.equal(plan.fixtures.filter(f=>f.stage==='playoffs').length,16);}
});
