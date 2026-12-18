
import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDataset } from './helpers/calendarDataset';
import { createCalendarCareer, calendarPauseReason, resolveCalendarAIDate, advanceUntilNextPause, startCalendarMatchday, commitCalendarMatchday, advanceDay, calendarNextFixture, setCalendarTactics, acknowledgeCalendarEvent, calendarCurrentClubs, calendarTransferPreview, finalizeCalendarTransfer, updateCalendarCapacity } from '../src/domain/calendar';
import { finishRound, decideRound } from '../src/domain/roundSimulator';
import { decodeCareerSave, encodeCareerSave } from '../src/domain/save';
import { decodeCalendarSave } from '../src/domain/calendarSave';
import { calendarCash } from '../src/domain/calendarEconomy';
import { isModernCareer } from '../src/domain/architecture';
import type { CalendarCareer, CalendarMatchday } from '../src/domain/calendarTypes';
function initial() {
  const data = calendarDataset(6);
  return createCalendarCareer(data, data.clubs[0].id, 12345);
}
const actor = (c: CalendarCareer) => {
  const manager = c.humanManagers[0];
  assert.ok(manager.clubId !== null);
  return { managerId: manager.id, clubId: manager.clubId };
};
function play(c: CalendarCareer) {
  return commitCalendarMatchday(c, {
    ...finishRound(startCalendarMatchday(c)),
    date: c.currentDate
  });
}
function roundtrip(c: CalendarCareer) {
  assert.deepEqual(decodeCareerSave(encodeCareerSave(c)), c);
}
function tamper(c: CalendarCareer, change: (c: CalendarCareer) => void) {
  const bad = structuredClone(c);
  change(bad);
  assert.throws(() => decodeCalendarSave(JSON.stringify(bad)));
}
test('calendar starts separate, advances exact dates and never becomes multi-club-1', () => {
  let c = initial();
  assert.equal(c.schemaVersion, 4);
  assert.equal(c.management.economy.model, 'calendar-ledger-1');
  assert.equal(isModernCareer(c as never), false);
  assert.equal(c.currentDate, '2027-01-01');
  roundtrip(c);
  c = advanceUntilNextPause(c);
  assert.equal(c.currentDate, calendarNextFixture(c)!.date);
  assert.equal(calendarPauseReason(c)?.type, 'matchday');
  assert.throws(() => advanceDay(c));
  const before = structuredClone(c);
  c = play(c);
  assert.equal(c.currentDate, before.currentDate);
  assert(Object.keys(c.results).length);
  assert(Object.keys(before.results).length < Object.keys(c.results).length);
  roundtrip(c);
});
test('date decisions acknowledge once, no implicit three-day recovery or mutation', () => {
  const data = calendarDataset(6);
  let c = createCalendarCareer(data, data.clubs[0].id, 6, 'Pessoa', {
    events: [{
      id: 'choice',
      date: '2027-01-02',
      label: 'Decisão',
      requiresDecision: true
    }]
  });
  c = advanceDay(c);
  assert.equal(c.currentDate, '2027-01-02');
  assert.equal(calendarPauseReason(c)?.type, 'decision');
  assert.throws(() => advanceDay(c));
  assert.throws(() => acknowledgeCalendarEvent(c, {
    managerId: 'other',
    clubId: actor(c).clubId
  }, 'choice'));
  c = acknowledgeCalendarEvent(c, actor(c), 'choice');
  assert.throws(() => acknowledgeCalendarEvent(c, actor(c), 'choice'));
  roundtrip(c);
  tamper(c, x => x.acknowledgedEvents = []);
  tamper(c, x => x.currentDate = '2027-02-30');
});
test('live decisions replay, fingerprint catches state changes and watchlist remains metadata', () => {
  let c = advanceUntilNextPause(initial());
  let session = startCalendarMatchday(c);
  const own = session.matches.find(m => [m.state.home.id, m.state.away.id].includes(actor(c).clubId))!;
  session = {
    ...decideRound(session, {
      ...actor(c),
      fixtureId: own.fixtureId,
      command: {
        type: 'tactics',
        tactics: {
          ...c.managerStates[actor(c).managerId].tactics,
          mentality: 'attacking'
        }
      }
    }),
    date: c.currentDate
  };
  const final = {
    ...finishRound(session),
    date: c.currentDate
  };
  assert.throws(() => commitCalendarMatchday(setCalendarTactics(c, actor(c), {
    ...c.managerStates[actor(c).managerId].tactics,
    style: 'counter'
  }), final));
  c = commitCalendarMatchday(c, final);
  roundtrip(c);
  tamper(c, x => x.players[Object.keys(x.players)[0]].energy--);
  tamper(c, x => x.disciplineByCompetition[x.origin.competitions[0].id][Object.keys(x.players)[0]].suspendedGames++);
  tamper(c, x => {
    const f = Object.keys(x.results)[0];
    x.results[f].homeGoals++;
  });
});
test('full synthetic leagues plus cup finish, unique monthly wages, replay and tamper rejection', () => {
  let c = initial(), count = 0;
  while (calendarPauseReason(c)?.type !== 'finished') {
    c = advanceUntilNextPause(c);
    if (calendarPauseReason(c)?.type === 'matchday') {
      c = play(c);
      count++;
    }
    if (count > 40)
      throw new Error('Loop de temporada.');
  }
  assert(c.competitionStates.every(s => s.completed));
  assert(c.competitionStates.find(s => s.competitionId.endsWith(':cup'))!.championId);
  assert(c.fixtures.every(f => c.results[f.id]));
  const wages = c.management.economy.ledger.filter(e => e.type === 'wages');
  assert(wages.length > 0);
  assert.equal(new Set(wages.map(e => e.id)).size, wages.length);
  assert.equal(wages.filter(e => e.clubId === actor(c).clubId).length, new Set(wages.map(e => e.date.slice(0, 7))).size);
  for (const club of c.origin.clubs)
    assert(Number.isSafeInteger(calendarCash(c, club.id)));
  roundtrip(c);
  tamper(c, x => x.management.economy.ledger[0].amount++);
  tamper(c, x => x.competitionStates.find(s => s.competitionId.endsWith(':cup'))!.championId = 'fake');
  tamper(c, x => x.fixtures[0].date = '2027-12-30');
  tamper(c, x => x.transitions.splice(0, 1));
});
test('ownership has date and sequence, capacity audited, windows enforce transfer time', () => {
  let c = initial();
  c = updateCalendarCapacity(c, actor(c), 2000);
  const candidates = calendarCurrentClubs(c).filter(x => x.id !== actor(c).clubId).flatMap(x => x.players);
  const p = candidates.find(p => !calendarTransferPreview(c, p.id, actor(c)).reason);
  assert(p);
  const preview = calendarTransferPreview(c, p.id, actor(c)), sequence = c.transitions.length;
  c = finalizeCalendarTransfer(c, p.id, preview.askingPrice, false, actor(c));
  assert.equal(calendarCurrentClubs(c).find(x => x.players.some(p2 => p2.id === p.id))!.id, actor(c).clubId);
  assert.notEqual(calendarCurrentClubs(c, {
    date: c.currentDate,
    sequence: sequence - 1
  }).find(x => x.players.some(p2 => p2.id === p.id))!.id, actor(c).clubId);
  roundtrip(c);
  tamper(c, x => x.management.transfers[0].sequence++);
});
test('cup shootout is reproducible and never inflates regulation goals or player totals', () => {
  const data = calendarDataset(6);
  data.clubs = data.clubs.slice(0, 2);
  data.competitions = [{
    ...data.competitions[2],
    clubIds: data.clubs.map(c => c.id),
    cup: {
      legs: 1,
      finalLegs: 1
    }
  }];
  const base = advanceUntilNextPause(createCalendarCareer(data, data.clubs[0].id, 5));
  const first = play(base), second = play(base);
  assert.deepEqual(first, second);
  const [id, r] = Object.entries(first.results)[0];
  assert.equal(r.homeGoals, r.awayGoals);
  assert(r.shootout);
  assert(first.competitionStates[0].championId === r.shootout.winnerId);
  assert.equal(r.events.filter(e => e.type === 'goal').length, r.homeGoals + r.awayGoals);
  assert.equal(Object.values(first.players).reduce((s, p) => s + p.goals, 0), r.homeGoals + r.awayGoals);
  roundtrip(first);
  tamper(first, c => {
    c.results[id].shootout!.winnerId = 'fake';
  });
});
test('short rest consumes real dates and leaves less energy than a free week', () => {
  const data = calendarDataset(6);
  data.clubs = data.clubs.slice(0, 2);
  data.competitions = [{
    ...data.competitions[0],
    clubIds: data.clubs.map(c => c.id),
    doubleRound: true,
    schedule: {
      dates: ['2027-01-14', '2027-01-15']
    }
  }];
  const initial = createCalendarCareer(data, data.clubs[0].id, 321), before = advanceUntilNextPause(initial), played = play(before);
  const low = Object.entries(played.players).sort((a, b) => a[1].energy - b[1].energy)[0][0];
  const short = advanceDay(played);
  assert.equal(short.currentDate, '2027-01-15');
  assert.equal(calendarPauseReason(short)?.type, 'matchday');
  const freeData = structuredClone(data);
  freeData.competitions[0].schedule = {
    dates: ['2027-01-14', '2027-01-21']
  };
  let free = play(advanceUntilNextPause(createCalendarCareer(freeData, freeData.clubs[0].id, 321)));
  while (free.currentDate < '2027-01-21')
    free = advanceDay(free);
  assert(free.players[low].energy > short.players[low].energy);
  assert.equal(free.currentDate, '2027-01-21');
  assert.equal(short.players[low].energy, Math.min(100, played.players[low].energy + (short.players[low].energy - played.players[low].energy)));
  roundtrip(short);
  roundtrip(free);
});
test('eligibility is keyed to next fixture competition and another tournament does not serve a ban', () => {
  let c = advanceUntilNextPause(initial());
  const fixture = c.fixtures.find(f => f.date === c.currentDate && !c.results[f.id] && [f.homeId, f.awayId].includes(actor(c).clubId))!;
  const other = c.origin.competitions.find(x => x.id !== fixture.competitionId && x.clubIds.includes(actor(c).clubId))!;
  const id = c.managerStates[actor(c).managerId].lineup[1];
  const original = structuredClone(c);
  c.disciplineByCompetition[other.id][id].suspendedGames = 2;
  const session = startCalendarMatchday(c), own = session.matches.find(x => [x.state.home.id, x.state.away.id].includes(actor(c).clubId))!, team = own.state.home.id === actor(c).clubId ? own.state.home : own.state.away;
  assert(team.players[id]);
  const next = commitCalendarMatchday(c, {
    ...finishRound(session),
    date: c.currentDate
  });
  assert.equal(next.disciplineByCompetition[other.id][id].suspendedGames, 2);
  const banned = structuredClone(original);
  banned.disciplineByCompetition[fixture.competitionId][id].suspendedGames = 1;
  const excluded = startCalendarMatchday(banned);
  assert(excluded.matches.filter(x => [x.state.home.id, x.state.away.id].includes(actor(c).clubId)).every(x => !x.state.home.players[id] && !x.state.away.players[id]));
});
test('empty month still bills once per club and up to four managers retain explicit authority',async()=>{const {addCalendarManager}=await import('../src/domain/calendar');const data=calendarDataset(6);data.clubs=data.clubs.slice(0,4);data.competitions=[{...data.competitions[0],clubIds:data.clubs.map(c=>c.id),doubleRound:false,schedule:{dates:['2027-02-14','2027-02-21','2027-02-28']}}];let c=createCalendarCareer(data,data.clubs[0].id,42);for(let i=1;i<4;i++)c=addCalendarManager(c,{id:`human-${i}`,name:`Pessoa ${i}`,clubId:data.clubs[i].id});assert.throws(()=>addCalendarManager(c,{id:'fifth',name:'Pessoa',clubId:'other'}));while(c.currentDate<'2027-02-01')c=advanceDay(c);assert.equal(c.management.economy.ledger.filter(e=>e.type==='wages').length,4);assert(Object.keys(c.results).length===0);assert.throws(()=>addCalendarManager(c,{id:'late',name:'Pessoa',clubId:data.clubs[0].id}));roundtrip(c);});
test('direct constructor rejects entity and derived fixture IDs beyond codec limits',()=>{
  const data=calendarDataset(6);
  data.clubs=data.clubs.slice(0,2);
  data.competitions=[{...data.competitions[0],clubIds:data.clubs.map(c=>c.id),doubleRound:false}];
  const oversized=structuredClone(data);
  oversized.clubs[0].players[0].id='p'.repeat(201);
  assert.throws(()=>createCalendarCareer(oversized,oversized.clubs[0].id,42),/200/);
  const long=structuredClone(data);
  long.clubs.forEach((club,index)=>{club.id=String(index).repeat(200);for(const player of club.players)player.clubId=club.id;});
  long.competitions[0].id='c'.repeat(200);
  long.competitions[0].clubIds=long.clubs.map(c=>c.id);
  assert.throws(()=>createCalendarCareer(long,long.clubs[0].id,42),/512/);
  assert.doesNotThrow(()=>createCalendarCareer(data,data.clubs[0].id,42));
});
test('all supported formations including 5-3-2 roundtrip before kickoff and as live commands',()=>{
  let c=initial();
  c=setCalendarTactics(c,actor(c),{...c.managerStates[actor(c).managerId].tactics,formation:'5-3-2'});
  roundtrip(c);
  c=advanceUntilNextPause(c);
  let round=startCalendarMatchday(c);
  const own=round.matches.find(m=>[m.state.home.id,m.state.away.id].includes(actor(c).clubId))!;
  round={...decideRound(round,{...actor(c),fixtureId:own.fixtureId,command:{type:'tactics',tactics:{...c.managerStates[actor(c).managerId].tactics,formation:'5-3-2'}}}),date:c.currentDate};
  c=commitCalendarMatchday(c,{...finishRound(round),date:c.currentDate});
  assert.equal(c.managerStates[actor(c).managerId].tactics.formation,'5-3-2');
  roundtrip(c);
});
test('origin keeps validated individual attributes and event IDs obey the transition codec',async()=>{
  const {getPlayerAttributes}=await import('../src/domain/attributes');
  const data=calendarDataset(6),player=data.clubs[0].players[0];
  Object.assign(player,{individualAttributes:getPlayerAttributes(player)});
  const c=createCalendarCareer(data,data.clubs[0].id,42);
  roundtrip(c);
  assert.deepEqual(c.origin.clubs[0].players[0].individualAttributes,getPlayerAttributes(player));
  const invalid=structuredClone(c);
  invalid.origin.clubs[0].players[0].individualAttributes!.passe=100;
  assert.throws(()=>decodeCalendarSave(JSON.stringify(invalid)));
  for(const id of ['constructor','prototype','__proto__'])assert.throws(()=>createCalendarCareer(data,data.clubs[0].id,42,'Pessoa',{events:[{id,date:'2027-01-01',label:'Decisão',requiresDecision:true}]}),/Eventos/);
});
test('historical Dataset simple IDs survive calendar creation and schema4 replay without re-ID',()=>{
  const synthetic=calendarDataset(6),clubs=structuredClone(synthetic.clubs.slice(0,2));
  clubs.forEach((club,index)=>{club.id=`club-${index}`;club.players.forEach((player,p)=>{player.id=`player-${index}-${p}`;player.clubId=club.id;});});
  const dataset:import('../src/domain/types').Dataset={schemaVersion:1,source:{name:'Synthetic historical dataset',version:'1',sha256:'0'.repeat(64),license:'synthetic'},competition:{id:'league-simple',name:'Historical test league',season:2027,selection:'test',doubleRound:false},clubs};
  let c=createCalendarCareer(dataset,clubs[0].id,42);
  assert.equal(c.origin.competitions[0].id,'league-simple');
  assert.equal(c.origin.clubs[0].players[0].id,'player-0-0');
  roundtrip(c);
  c=play(advanceUntilNextPause(c));
  roundtrip(c);
});

test('advanceDay always adds one date; final AI batch resolves without a phantom day', () => {
  const data = calendarDataset(6);
  data.clubs = data.clubs.slice(0, 4);
  data.competitions = data.competitions.slice(0, 2).map((competition, index) => ({
    ...competition, clubIds: data.clubs.slice(index * 2, index * 2 + 2).map(club => club.id),
    doubleRound: false, schedule: { dates: [index === 0 ? '2027-01-14' : '2027-01-15'] },
  }));
  let c = createCalendarCareer(data, data.clubs[0].id, 42, 'Pessoa', { seasonEndDate: '2027-01-15' });
  c = play(advanceUntilNextPause(c));
  const last = advanceDay(c);
  assert.equal(last.currentDate, '2027-01-15');
  assert.throws(() => advanceDay(last), /data final/);
  const final = resolveCalendarAIDate(last);
  assert.equal(final.currentDate, last.currentDate);
  assert.equal(calendarPauseReason(final)?.type, 'finished');
  assert.deepEqual(advanceUntilNextPause(last), final);
  roundtrip(final);
});
