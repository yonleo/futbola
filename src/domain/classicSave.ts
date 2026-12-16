import { z } from 'zod';
import { autoLineup, createSchedule, validateLineup } from './game';
import { hash } from './random';
import type { Career } from './types';
const id = z.string().min(1).max(200);
const skill = z.number().int().min(1).max(100);
const player = z.object({ id, clubId: id, name: z.string().min(1).max(200), position: z.enum(['GK', 'CB', 'FB', 'MF', 'FW']), side: z.enum(['L', 'R', 'B']), age: z.number().int().min(16).max(60), country: z.string().regex(/^[A-Z]{3}$/), potential: z.number().int().min(1).max(10), sourceStarter: z.boolean(), traits: z.array(z.string().max(80)).max(8), overall: skill, attributes: z.object({ passing: skill, finishing: skill, defending: skill, goalkeeping: skill, stamina: skill }) });
const club = z.object({ id, name: z.string().min(1).max(200), country: z.string().max(3), state: z.string().max(8), sourceLevel: z.number().int().min(1).max(30), reputation: z.number().min(0).max(10), stadium: z.string().max(200), capacity: z.number().int().min(0).max(300000), crest: z.string().max(150000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).optional(), players: z.array(player).min(11).max(100) });
const stats = z.object({ shots: z.number().int().min(0).max(90), onTarget: z.number().int().min(0).max(90), xg: z.number().min(0).max(90) });
const event = z.object({ minute: z.number().int().min(1).max(90), teamId: id, playerId: id, type: z.enum(['shot', 'goal']), quality: z.number().min(0).max(1) });
const result = z.object({ homeGoals: z.number().int().min(0).max(90), awayGoals: z.number().int().min(0).max(90), homeStats: stats, awayStats: stats, events: z.array(event).max(180), seed: z.number().int().min(0).max(4294967295) });
const schema = z.object({ schemaVersion: z.literal(1), engineVersion: z.literal('mvp-1'), seed: z.number().int().min(0).max(4294967295), source: z.object({ name: z.string().max(100), version: z.string().max(40), sha256: z.string().regex(/^[a-f0-9]{64}$/), license: z.string().max(80) }), competition: z.object({ id, name: z.string().max(100), season: z.number().int().min(1900).max(3000), selection: z.string().max(500), doubleRound: z.boolean() }), managedClubId: id, clubs: z.array(club).min(2).max(32), lineup: z.array(id).length(11), mentality: z.enum(['defensive', 'balanced', 'attacking']), round: z.number().int().min(1).max(63), fixtures: z.array(z.object({ id, round: z.number().int().min(1).max(62), homeId: id, awayId: id, result: result.nullable() })).max(992) });
function fail(): never { throw new Error('Save inconsistente. Carregue um arquivo exportado por esta versão.'); }
export function decodeSave(text: string): Career {
  if (new TextEncoder().encode(text).length > 8 * 1024 * 1024) throw new Error('O save excede 8 MB.');
  let raw: unknown; try { raw = JSON.parse(text); } catch { throw new Error('Arquivo JSON inválido.'); }
  if (raw && typeof raw === 'object' && ['architectureVersion','competitions','humanManagers','managerStates','management'].some(key=>Object.hasOwn(raw,key))) throw new Error('Contrato moderno incompatível com save clássico.');
  if (raw && typeof raw === 'object' && 'fixtures' in raw && Array.isArray(raw.fixtures) && raw.fixtures.some(f => f && typeof f === 'object' && Object.hasOwn(f,'competitionId'))) throw new Error('Partidas com competitionId exigem contrato moderno.');
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Error('Formato de save inválido ou versão incompatível.');
  const c: Career = parsed.data;
  if (new Set(c.clubs.map(t => t.id)).size !== c.clubs.length) fail();
  const ids = c.clubs.flatMap(t => t.players.map(p => p.id));
  if (new Set(ids).size !== ids.length || c.clubs.some(t => t.players.some(p => p.clubId !== t.id))) fail();
  for (const team of c.clubs) { try { autoLineup(team); } catch { fail(); } }
  const own = c.clubs.find(t => t.id === c.managedClubId);
  if (!own || validateLineup(own, c.lineup)) fail();
  const canonical = createSchedule(c.clubs.map(t => t.id), c.competition.doubleRound);
  if (canonical.length !== c.fixtures.length || c.round > Math.max(...canonical.map(f => f.round)) + 1) fail();
  for (let i = 0; i < canonical.length; i++) {
    const expected = canonical[i], f = c.fixtures[i];
    if (expected.id !== f.id || expected.round !== f.round || expected.homeId !== f.homeId || expected.awayId !== f.awayId || Boolean(f.result) !== (f.round < c.round)) fail();
    if (!f.result) continue;
    const r = f.result;
    if (r.seed !== hash(`${c.seed}:${f.id}`)) fail();
    let lastMinute = 0;
    for (const e of r.events) {
      if (e.minute < lastMinute || ![f.homeId, f.awayId].includes(e.teamId)) fail();
      lastMinute = e.minute;
      if (!c.clubs.find(t => t.id === e.teamId)!.players.some(p => p.id === e.playerId && p.position !== 'GK')) fail();
    }
    for (const [teamId, goals, s] of [[f.homeId, r.homeGoals, r.homeStats], [f.awayId, r.awayGoals, r.awayStats]] as const) {
      const events = r.events.filter(e => e.teamId === teamId);
      if (events.length !== s.shots || events.filter(e => e.type === 'goal').length !== goals || goals > s.onTarget || s.onTarget > s.shots) fail();
      if (Math.abs(Math.round(events.reduce((n, e) => n + e.quality, 0) * 100) / 100 - s.xg) > .001) fail();
    }
  }
  return c;
}
export function encodeSave(c: Career): string {
  const text = JSON.stringify(c);
  decodeSave(text);
  return text;
}
