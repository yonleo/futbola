import { z } from 'zod';
import { decodeSave } from './classicSave';
import { competitionSchedule, validateCompetitions, isModernCareer } from './architecture';
import { applyCapacity, applyRoundEconomy, createEconomy } from './economy';
import { currentClubs, finalizeTransfer } from './management';
import { validateLineup, createSchedule, autoLineup } from './game';
import { validateTactics } from './tactics';
import type { Career } from './types';
import type { ModernCareer } from './detailedTypes';
const id = z.string().min(1).max(200);
const safeInteger = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
export const competitionSchema = z.object({ id, name: z.string().min(1).max(100), season: z.number().int().min(1900).max(3000), selection: z.string().max(500), doubleRound: z.boolean(), tier: z.number().int().min(1).max(100), promotionSlots: z.number().int().nonnegative(), relegationSlots: z.number().int().nonnegative(), clubIds: z.array(id).min(2).max(32) }).strict();
export const humanManagerSchema = z.object({ id: id.refine(value => !['__proto__', 'prototype', 'constructor'].includes(value)), name: z.string().min(1).max(200).refine(s=>!!s.trim()), clubId:id }).strict();
const state = z.object({ reputation: z.number().min(0).max(10), stadiumCapacity: z.number().int().min(0).max(300000) }).strict();
export const economySchema = z.object({ model: z.literal('round-ledger-1'), initialClubs: z.record(id,state), clubs:z.record(id,state), ledger:z.array(z.object({ id: z.string().min(1).max(512), round:z.number().int().min(1).max(63), clubId:id, type:z.enum(['transfer','ticket','wages','prize','reputation','capacity']), amount:safeInteger,
  fixtureId:id.optional(), competitionId:id.optional(), transferIndex:z.number().int().nonnegative().optional(), managerId:id.optional(), previous:z.number().optional(), next:z.number().optional() }).strict()).max(100000) }).strict();
export const datasetSourceSchema = z.object({ name:z.string().min(1), version:z.string().min(1), importedAt:z.string().min(1), selectedClubCount:z.number().int().nonnegative(), selectedPlayerCount:z.number().int().nonnegative(), sha256:z.string().regex(/^[a-f0-9]{64}$/).optional(), license:z.string().min(1).optional() }).strict();
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)]));
  return value;
}
const equal = (a: unknown,b: unknown) => JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function fail(): never { throw new Error('Contratos ou auditoria da arquitetura multi-club-1 inconsistentes.'); }
// Reuse the frozen classic club/player/source validator without pretending the
// multi-competition schedule is one historical league or rewriting persisted IDs.
export function decodeModernOrigin(raw: unknown): Career {
  const envelope = z.object({ competitions:z.array(competitionSchema).min(1).max(32), humanManagers:z.array(humanManagerSchema).min(1).max(4), fixtures:z.array(z.object({ id, competitionId:id, round:z.number().int().min(1).max(62), homeId:id, awayId:id, result:z.null() }).strict()).max(31744), clubs:z.array(z.unknown()).min(2).max(1024), round:z.literal(1), schemaVersion:z.literal(1),engineVersion:z.literal('mvp-1'),seed:z.unknown(),source:z.unknown(),competition:z.unknown(),managedClubId:id,lineup:z.array(id).length(11),mentality:z.unknown() }).strict().parse(raw);
  const source = raw as Career;
  const clubIds = envelope.clubs.map(c=>(c as {id:string}).id);
  if (new Set(clubIds).size !== clubIds.length) fail();
  validateCompetitions(envelope.competitions,clubIds);
  if (!equal(competitionSchedule(envelope.competitions),envelope.fixtures)) fail();
  let header: Career | undefined;
  const validated = new Map<string,Career['clubs'][number]>();
  // Every club must be participating, so no unvalidated extra roster can enter saves.
  for (const competition of envelope.competitions) {
    const clubs = competition.clubIds.map(id=>envelope.clubs.find(c=>(c as {id:string}).id===id)!);
    const own = clubs.find(c=>(c as {id:string}).id===source.managedClubId) ?? clubs[0];
    const parsed = decodeSave(JSON.stringify({ schemaVersion:source.schemaVersion,engineVersion:source.engineVersion,seed:source.seed,source:source.source,mentality:source.mentality,round:source.round, clubs, managedClubId:(own as {id:string}).id, lineup:autoLineup(own as Career['clubs'][number]), competition,
      fixtures:createSchedule(competition.clubIds,competition.doubleRound) }));
    header ??= parsed;
    for (const club of parsed.clubs) validated.set(club.id,club);
  }
  if (validated.size!==clubIds.length || new Set([...validated.values()].flatMap(c=>c.players.map(p=>p.id))).size!==[...validated.values()].reduce((s,c)=>s+c.players.length,0)) fail();
  const clubs = clubIds.map(id=>validated.get(id)!);
  const own=clubs.find(c=>c.id===source.managedClubId); if(!own || validateLineup(own,source.lineup)) fail();
  if (!header) fail();
  return { schemaVersion:1,engineVersion:'mvp-1',seed:header.seed,source:header.source,competition:z.object({ id,name:z.string().max(100),season:z.number().int().min(1900).max(3000),selection:z.string().max(500),doubleRound:z.boolean() }).parse(source.competition),managedClubId:source.managedClubId,clubs,lineup:[...source.lineup],mentality:header.mentality,round:1,
    fixtures:envelope.fixtures,competitions:envelope.competitions,humanManagers:envelope.humanManagers };
}
export function validateModernCareer(career: ModernCareer): void {
  if (!isModernCareer(career) || career.schemaVersion!==3 || career.simulationModel!=='attributes-1' || !career.management?.economy || career.management.startedRound!==1 || career.origin.round!==1) fail();
  validateCompetitions(career.competitions,career.origin.clubs.map(c=>c.id));
  if (!equal(career.competitions,career.origin.competitions) || !equal(career.humanManagers,career.origin.humanManagers)) fail();
  const managers=career.humanManagers;
  if (!managers.length || managers.length>4 || new Set(managers.map(m=>m.id)).size!==managers.length || new Set(managers.map(m=>m.clubId)).size!==managers.length || Object.keys(career.managerStates).length!==managers.length) fail();
  const clubs=currentClubs(career);
  for (const manager of managers) {
    const club=clubs.find(c=>c.id===manager.clubId),state=career.managerStates[manager.id];
    if (!club || !state || validateLineup(club,state.lineup)) fail(); validateTactics(state.tactics);
  }
  const economy=career.management.economy, initial=createEconomy(career.origin.clubs);
  if (!equal(economy.initialClubs,initial.initialClubs) || new Set(economy.ledger.map(e=>e.id)).size!==economy.ledger.length) fail();
  let replay:ModernCareer={...structuredClone(career),attributeDevelopment:undefined,round:1,management:{...structuredClone(career.management),transfers:[],economy:initial}};
  let cursor=0,transferIndex=0;
  while (cursor<economy.ledger.length) {
    const entry=economy.ledger[cursor],start=replay.management.economy.ledger.length;
    if(entry.round!==replay.round || entry.round>career.round) fail();
    if(entry.type==='capacity') {
      if(entry.next===undefined || !entry.managerId) fail();
      replay=applyCapacity(replay,{managerId:entry.managerId,clubId:entry.clubId},entry.next);
    } else if(entry.type==='transfer') {
      const transfer=career.management.transfers[transferIndex]; if(!transfer || transfer.round!==replay.round || !transfer.managerId) fail();
      const result=finalizeTransfer(replay,transfer.playerId,transfer.amount,false,{managerId:transfer.managerId,clubId:transfer.to});
      if(!isModernCareer(result) || !equal(result.management.transfers.at(-1),transfer)) fail(); replay=result;transferIndex++;
    } else {
      if(replay.round>=career.round) fail();
      replay=applyRoundEconomy(replay,replay.round,currentClubs(replay));replay.round++;
    }
    const generated=replay.management.economy.ledger.slice(start);
    if(!generated.length || !equal(generated,economy.ledger.slice(cursor,cursor+generated.length))) fail();
    cursor+=generated.length;
  }
  if(replay.round!==career.round || transferIndex!==career.management.transfers.length || !equal(replay.management.economy.clubs,economy.clubs)) fail();
}
