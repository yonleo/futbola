import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCareer } from '../src/domain/game';
import { decodeSave, encodeSave } from '../src/domain/save';
import { encodeDetailedSave, decodeDetailedSave } from '../src/domain/detailedSave';
import { careerView } from '../src/domain/careerView';
import { addHumanManager, createModernCareer, startRound, finishRound, commitRound, decideRound, detailedStandings, isModernCareer, setManagerLineup, setManagerTrainingFocus, updateStadiumCapacity, migrateCareer } from '../src/domain/roundSimulator';
import { currentClubs, simulationFingerprint, transferPreview, finalizeTransfer, marketPlayers, clubFinance, upgradeManagement } from '../src/domain/management';
import type { Dataset, Competition } from '../src/domain/types';
import type { ModernCareer } from '../src/domain/detailedTypes';
const baseline:Dataset=JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json',import.meta.url),'utf8'));
function dataset(): Dataset {
  const clubs=structuredClone(baseline.clubs.slice(0,4));
  const competition=(id:string,clubIds:string[]):Competition=>({...baseline.competition,id,name:id,tier:1,promotionSlots:0,relegationSlots:0,doubleRound:false,clubIds});
  return {...baseline,clubs,competitions:[competition('first',clubs.slice(0,2).map(c=>c.id)),competition('second',clubs.slice(2).map(c=>c.id))]};
}
function initial(){const data=dataset();return createModernCareer(data,data.clubs[0].id,12345,'Pessoa 1');}
const actor=(career:ModernCareer,index=0)=>({managerId:career.humanManagers[index].id,clubId:career.humanManagers[index].clubId});
const play=(career:ModernCareer)=>{const next=commitRound(career,finishRound(startRound(career)));assert(isModernCareer(next));return next;};
const roundtrip=(career:ModernCareer)=>assert.deepEqual(decodeDetailedSave(encodeDetailedSave(career)),career);
function tamper(career:ModernCareer,mutate:(c:ModernCareer)=>void){const next=structuredClone(career);mutate(next);assert.throws(()=>decodeDetailedSave(JSON.stringify(next)));}
test('new architecture defaults, disjoint two leagues and one-to-four human clubs',()=>{
  let career=initial();
  assert.equal(career.schemaVersion,3);assert.equal(career.simulationModel,'attributes-1');assert.equal(career.management.economy.model,'round-ledger-1');
  assert.equal(career.origin.fixtures.length,2);assert.equal(new Set(career.origin.fixtures.map(f=>f.id)).size,2);
  roundtrip(career);
  for(let i=1;i<4;i++)career=addHumanManager(career,{id:`human-${i}`,name:`Pessoa ${i+1}`,clubId:career.origin.clubs[i].id});
  assert.throws(()=>addHumanManager(career,{id:'fifth',name:'Pessoa 5',clubId:'none'}));
  const round=startRound(career);for(const match of round.matches){assert.equal(match.state.home.ai,false);assert.equal(match.state.away.ai,false);}
  const own=career.humanManagers[2],fixture=round.matches.find(m=>[m.state.home.id,m.state.away.id].includes(own.clubId))!;
  assert.throws(()=>decideRound(round,{fixtureId:fixture.fixtureId,command:{type:'tactics',tactics:career.tactics}}));
  assert.throws(()=>decideRound(round,{fixtureId:fixture.fixtureId,...actor(career),command:{type:'tactics',tactics:career.tactics}}));
  assert.doesNotThrow(()=>decideRound(round,{fixtureId:fixture.fixtureId,managerId:own.id,clubId:own.clubId,command:{type:'tactics',tactics:career.tactics}}));
  assert.equal(careerView(career,own.id).managedClubId,own.clubId);
  assert.equal(detailedStandings(career,'second').length,2);
  roundtrip(career);roundtrip(play(career));
});
test('commands require explicit actor, independent focus, AI only non-human, fingerprint includes all decisions',()=>{
  let career=addHumanManager(initial(),{id:'human-2',name:'Pessoa 2',clubId:baseline.clubs[1].id});
  const round=startRound(career);assert(round.matches.some(m=>m.state.home.ai||m.state.away.ai));
  assert.throws(()=>transferPreview(career,career.origin.clubs[2].players[1].id));
  const changed=setManagerTrainingFocus(career,actor(career,1),'balanced');assert(isModernCareer(changed));
  assert.throws(()=>setManagerLineup(career,{managerId:'human-2',clubId:career.humanManagers[0].clubId},career.managerStates['manager-1'].lineup));
  const altered=structuredClone(career);altered.managerStates['human-2'].tactics.mentality='attacking';
  assert.notEqual(simulationFingerprint(career),simulationFingerprint(altered));
  assert.throws(()=>commitRound(altered,finishRound(round)));
  career=setManagerLineup(career,actor(career),career.managerStates['manager-1'].lineup) as ModernCareer;roundtrip(career);
});
test('home ticket, proportional wages, competition prize, bounded reputation, capacity baseline and exact replay',()=>{
  const original=initial(),capacity=1000;
  let career=updateStadiumCapacity(original,actor(original),capacity);
  assert.equal(currentClubs(career)[0].capacity,capacity);assert.notEqual(career.management.economy.initialClubs[actor(career).clubId].stadiumCapacity,capacity);
  assert.equal(original.management.economy.ledger.length,0);roundtrip(career);
  const before=clubFinance(career,actor(career).clubId).cash;
  career=play(career);roundtrip(career);
  const ledger=career.management.economy.ledger;
  assert.equal(ledger.filter(e=>e.type==='ticket').length,2);assert.equal(ledger.filter(e=>e.type==='wages').length,4);assert.equal(ledger.filter(e=>e.type==='prize').length,4);
  const own=ledger.filter(e=>e.clubId===actor(career).clubId);
  assert.equal(clubFinance(career,actor(career).clubId).cash,before+own.reduce((s,e)=>s+e.amount,0));
  assert(ledger.filter(e=>e.type==='reputation').every(e=>Math.abs(e.next!-e.previous!)<=.0100001));
  for(const entry of ledger.filter(e=>e.type==='ticket'))assert(entry.amount>=0);
  tamper(career,c=>c.management.economy.ledger.find(e=>e.type==='ticket')!.amount++);
  tamper(career,c=>c.management.economy.ledger.push({...c.management.economy.ledger[0]}));
  tamper(career,c=>c.management.economy.clubs[actor(c).clubId].stadiumCapacity++);
  tamper(career,c=>c.management.economy.initialClubs[actor(c).clubId].reputation++);
  tamper(career,c=>c.management.economy.ledger.find(e=>e.type==='prize')!.round++);
  tamper(career,c=>{delete (c as Partial<ModernCareer>).architectureVersion;});
  tamper(career,c=>c.management.economy.ledger.find(e=>e.type==='wages')!.amount=Number.MAX_SAFE_INTEGER+1);
});
test('overlapping participants refused and competition/manager tampering rejected',()=>{
  const data=dataset();data.competitions![1].clubIds[0]=data.clubs[0].id;
  assert.throws(()=>createModernCareer(data,data.clubs[0].id,1),/sobreposto/);
  const career=initial();
  tamper(career,c=>c.competitions[0].clubIds.reverse());
  tamper(career,c=>c.humanManagers.push({...c.humanManagers[0]}));
  tamper(career,c=>c.origin.fixtures[0].competitionId='missing');
  assert.throws(()=>decodeSave(JSON.stringify(career.origin)));
});
test('legacy classic and management v3 stay legacy without retroactive ledger or re-ID',()=>{
  const old=createCareer({...baseline,clubs:baseline.clubs.slice(0,4)},baseline.clubs[0].id,123);
  assert.deepEqual(decodeSave(encodeSave(old)),old);
  const management=upgradeManagement(migrateCareer(old));
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(management)),management);
  assert.equal(management.management!.economy,undefined);assert.equal(management.architectureVersion,undefined);
});
test('transfer ledger replay is chronological across capacity actions and round finances',()=>{
  let career=initial();
  const entry=marketPlayers(career).find(e=>e.club.id!==actor(career).clubId && transferPreview(career,e.player.id,actor(career)).reason===null);
  assert(entry,'synthetic league needs an affordable reserve');
  const preview=transferPreview(career,entry.player.id,actor(career));
  const next=finalizeTransfer(career,entry.player.id,preview.askingPrice,false,actor(career));assert(isModernCareer(next));career=next;
  career=updateStadiumCapacity(career,actor(career),12345);roundtrip(career);
  career=play(career);roundtrip(career);
  tamper(career,c=>c.management.transfers[0].amount++);
  tamper(career,c=>c.management.economy.ledger.find(e=>e.type==='transfer')!.amount++);
});

test('bye clubs pay wages each active round; each competition prizes only its own last round',()=>{
  const data=dataset();data.clubs=structuredClone(baseline.clubs.slice(0,5));
  data.competitions![1].clubIds=data.clubs.slice(2).map(c=>c.id);
  let career=createModernCareer(data,data.clubs[0].id,4);
  const byes=new Set(data.competitions![1].clubIds);
  for(const f of career.origin.fixtures.filter(f=>f.round===1&&f.competitionId==='second')){byes.delete(f.homeId);byes.delete(f.awayId);}
  assert.equal(byes.size,1);
  career=play(career);roundtrip(career);
  assert.equal(career.management.economy.ledger.filter(e=>e.type==='wages'&&e.round===1).length,5);
  assert(career.management.economy.ledger.some(e=>e.type==='wages'&&byes.has(e.clubId)));
  assert.equal(career.management.economy.ledger.filter(e=>e.type==='prize'&&e.competitionId==='first').length,2);
  assert.equal(career.management.economy.ledger.filter(e=>e.type==='prize'&&e.competitionId==='second').length,0);
  career=play(career);roundtrip(career);
  assert.equal(career.management.economy.ledger.filter(e=>e.type==='wages'&&e.round===2).length,3);
  career=play(career);roundtrip(career);
  assert.equal(career.management.economy.ledger.filter(e=>e.type==='prize'&&e.competitionId==='first').length,2);
  assert.equal(career.management.economy.ledger.filter(e=>e.type==='prize'&&e.competitionId==='second').length,3);
});
test('signed transfer validates against its historical funds, not cash reduced by later wages',()=>{
  const data=dataset();data.competitions=[{...data.competitions![0],clubIds:data.clubs.map(c=>c.id),doubleRound:true}];
  let career=createModernCareer(data,data.clubs[0].id,54321);
  const entry=marketPlayers(career).find(e=>e.club.id!==actor(career).clubId&&transferPreview(career,e.player.id,actor(career)).reason===null);assert(entry);
  const initialCash=clubFinance(career,actor(career).clubId).cash;
  const bought=finalizeTransfer(career,entry.player.id,initialCash,false,actor(career));assert(isModernCareer(bought));career=bought;
  assert.equal(clubFinance(career,actor(career).clubId).cash,0);
  career=updateStadiumCapacity(career,actor(career),0);career=play(career);
  assert(clubFinance(career,actor(career).clubId).cash<0);
  roundtrip(career);
  tamper(career,c=>c.management.economy.ledger.reverse());
});

test('reserved human manager IDs are refused without losing serialized state',()=>{
  const career=initial();
  for(const id of ['__proto__','prototype','constructor']) {
    assert.throws(()=>addHumanManager(career,{id,name:'Pessoa 2',clubId:career.origin.clubs[1].id}));
    tamper(career,c=>{c.humanManagers[0].id=id;c.origin.humanManagers![0].id=id;});
  }
  roundtrip(career);
});
test('long valid namespaces preserve derived ledger IDs and save after play',()=>{
  const prefix='a'.repeat(48),clubs=structuredClone(baseline.clubs.slice(0,2));
  for(const [index,club] of clubs.entries()) {
    club.id=`${prefix}:${index}`;
    for(const [p,player] of club.players.entries()){player.id=`${club.id}:p${p}`;player.clubId=club.id;}
  }
  const data:Dataset={...baseline,clubs,competitions:[{...baseline.competition,id:`${prefix}:league`,name:'Long IDs',tier:1,promotionSlots:0,relegationSlots:0,doubleRound:false,clubIds:clubs.map(c=>c.id)}]};
  let career=createModernCareer(data,clubs[0].id,88);roundtrip(career);
  career=play(career);
  assert(career.management.economy.ledger.some(entry=>entry.id.length>200));
  roundtrip(career);
});
test('competition participant ordering is authoritative independent of merged club array order',()=>{
  const data=dataset();data.competitions![0].clubIds.reverse();
  const career=createModernCareer(data,data.clubs[0].id,88);roundtrip(career);roundtrip(play(career));
});
