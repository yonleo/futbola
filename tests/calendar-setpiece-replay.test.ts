import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { calendarDataset } from './helpers/calendarDataset';
import { createCalendarCareer, setCalendarSetPieceTakers, startCalendarMatchday, commitCalendarMatchday, acknowledgeCalendarEvent, acknowledgeCalendarMedicalPause, calendarPauseReason, advanceDay, finishCalendarMatchday } from '../src/domain/calendar';
import type { CalendarCareer, CalendarMatchday } from '../src/domain/calendarTypes';
import { acknowledgeProfessional, respondJobOffer } from '../src/domain/managerCareer';
import { respondMarket } from '../src/domain/negotiation';
import { decodeCalendarSave, encodeCalendarSave } from '../src/domain/calendarSave';
import { decideRound } from '../src/domain/roundSimulator';

function initial(rules:CalendarCareer['origin']['rulesVersion']) {
  const d=calendarDataset(6); d.clubs=d.clubs.slice(0,2);
  d.source.selectedClubCount=2;d.source.selectedPlayerCount=32;
  d.competitions=[{...d.competitions[0],clubIds:d.clubs.map(c=>c.id),promotionSlots:0,relegationSlots:0,doubleRound:false,schedule:{dates:['2027-01-02']}}];
  return createCalendarCareer(d,d.clubs[0].id,4,'Sintético',{seasonStartDate:'2027-01-01',seasonEndDate:'2027-01-05',preseasonEndDate:'2027-01-01'},rules);
}
const actor=(c:CalendarCareer)=>({managerId:c.humanManagers[0].id,clubId:c.humanManagers[0].clubId!});
function clear(c:CalendarCareer):CalendarCareer {
  for(let i=0;i<50;i++) {
    const r=calendarPauseReason(c);if(r?.type!=='decision')return c;
    if(r.decisionKind==='notice')c=acknowledgeProfessional(c,r.managerId??actor(c).managerId,r.eventId!);
    else if(r.decisionKind==='employment')c=respondJobOffer(c,r.managerId??actor(c).managerId,r.eventId!,false);
    else if(r.decisionKind==='market')c=respondMarket(c,actor(c),r.eventId!.slice('negotiation:'.length),'reject');
    else c=acknowledgeCalendarEvent(c,actor(c),r.eventId!);
  }
  throw new Error('Unbounded decisions');
}
function finish(r:CalendarMatchday):CalendarMatchday {
  for(let i=0;i<40;i++){r=finishCalendarMatchday(r);if(r.status==='finished')return r;r=acknowledgeCalendarMedicalPause(r);}
  throw new Error('Unbounded medical pauses');
}
const digest=(c:CalendarCareer)=>createHash('sha256').update(JSON.stringify(c)).digest('hex');

test('ux set-piece calendar: explicit new mark inherits all global layers; historical marks stay unchanged',()=>{
  const c=initial('ux-stadium-setpieces-1');assert.ok(c.living&&c.market&&c.professional&&c.staff&&c.medical&&c.international&&c.global);
  assert.deepEqual(c.stadiumProjects,[]);assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
  for(const rules of [undefined,'living-club-1','market-contracts-1','manager-career-1','staff-injuries-1','global-competitions-1'] as const){
    const old=initial(rules),before=digest(old);
    assert.equal(old.stadiumProjects,undefined);
    assert.throws(()=>setCalendarSetPieceTakers(old,actor(old),{penalty:null}));
    assert.equal(digest(old),before);assert.deepEqual(decodeCalendarSave(encodeCalendarSave(old)),old);
  }
});

test('ux set-piece calendar: authorized preferences accept bench, reject foreign IDs and replay tampering',()=>{
  const c=initial('ux-stadium-setpieces-1'),a=actor(c),p=c.origin.clubs[0].players[1].id,before=structuredClone(c);
  const next=setCalendarSetPieceTakers(c,a,{penalty:p,freeKick:null,corner:p});
  assert.deepEqual(c,before);assert.equal(next.managerStates[a.managerId].setPieceTakers?.penalty,p);
  assert.deepEqual(decodeCalendarSave(encodeCalendarSave(next)),next);
  assert.throws(()=>setCalendarSetPieceTakers(c,{...a,clubId:c.origin.clubs[1].id},{penalty:p}));
  assert.throws(()=>setCalendarSetPieceTakers(c,a,{penalty:c.origin.clubs[1].players[0].id}));
  assert.throws(()=>setCalendarSetPieceTakers(c,a,{penalty:'missing'}));
  const bad=structuredClone(next);bad.managerStates[a.managerId].setPieceTakers!.penalty=c.origin.clubs[0].players[2].id;
  assert.throws(()=>decodeCalendarSave(JSON.stringify(bad)));
  const badActor=structuredClone(next);const t=badActor.transitions.at(-1)!;if(t.type==='setPieceTakers')t.actor.clubId=c.origin.clubs[1].id;
  assert.throws(()=>decodeCalendarSave(JSON.stringify(badActor)));
});

test('ux set-piece calendar: live preference command persists after atomic match commit and full replay',()=>{
  let c=initial('ux-stadium-setpieces-1');c=clear(advanceDay(clear(c)));const a=actor(c);
  let round=startCalendarMatchday(c);const match=round.matches.find(m=>[m.state.home.id,m.state.away.id].includes(a.clubId))!;
  const team=match.state.home.id===a.clubId?match.state.home:match.state.away;
  const p=Object.values(team.players).find(p=>p.status==='playing'&&p.player.position!=='GK')!;
  const rng=match.state.rngState;
  round={...decideRound(round,{...a,fixtureId:match.fixtureId,command:{type:'tactics',tactics:team.tactics,setPieceTakers:{penalty:p.player.id,freeKick:p.player.id,corner:p.player.id}}}),date:c.currentDate};
  assert.equal(round.matches.find(m=>m.fixtureId===match.fixtureId)!.state.rngState,rng);
  c=commitCalendarMatchday(c,finish(round));
  assert.equal(c.managerStates[a.managerId].setPieceTakers?.penalty,p.player.id);
  assert.deepEqual(decodeCalendarSave(encodeCalendarSave(c)),c);
  const bad=structuredClone(c);const t=bad.transitions.find(t=>t.type==='matchday');
  if(t?.type==='matchday'&&t.decisions[0].command.type==='tactics')t.decisions[0].command.setPieceTakers={penalty:'foreign'};
  assert.throws(()=>decodeCalendarSave(JSON.stringify(bad)));
});
