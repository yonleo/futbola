import { currentClubs, finalizeTransfer, ratingTotals } from './management';
import { z } from 'zod';
import { decodeSave } from './classicSave';
import { hash } from './random';
import { validateTactics } from './tactics';
import type { DetailedCareer, DetailedResult } from './detailedTypes';
const id = z.string().min(1).max(200);
const count = z.number().int().min(0).max(20000);
const percent = z.number().min(0).max(100);
const stat = z.object({ possession: percent, possessionUnits: z.number().min(0).max(100), shots: count, onTarget: count, offTarget: count, bigChances: count, xg: z.number().min(0).max(200), corners: count, fouls: count, yellowCards: count, redCards: count, saves: count, passesAttempted: count, passesCompleted: count, passAccuracy: percent });
const tacticsSchema = z.object({ mentality: z.enum(['ultraDefensive','defensive','balanced','attacking','ultraAttacking']), style: z.enum(['possession','tikiTaka','counter','buildUp','longBall','highPress','lowBlock']), formation: z.enum(['4-4-2','4-3-3','4-2-3-1','3-5-2','5-3-2']) });
const rating = z.number().min(3).max(10).refine(value => Math.abs(value * 10 - Math.round(value * 10)) < 1e-8);
// Eventos e vínculos não têm teto próprio: comandos entre ticks são ilimitados.
// O limite global de 32 MB controla o arquivo; validateResult confere cada vínculo.
const result = z.object({ homeGoals: count, awayGoals: count, homeStats: stat, awayStats: stat,
  events: z.array(z.object({ id, minute: z.number().int().min(0).max(97), teamId: id, type: z.enum(['goal','shot','yellow','red','substitution','tactics','corner','foul','tackle','interception','error']), playerId: id.optional(), otherPlayerId: id.optional(), assistId: id.optional(), quality: z.number().min(0).max(1).optional(), onTarget: z.boolean().optional(), tactics: tacticsSchema.optional(), reason: z.enum(['secondYellow','directRed','decision']).optional() })),
  seed: z.number().int().min(0).max(4294967295), momentumByMinute: z.array(z.object({ minute: z.number().int().min(1).max(97), value: z.number().int().min(-100).max(100), eventIds: z.array(id) })).min(93).max(97),
  ratings: z.record(id, rating), mvp: z.object({ playerId: id, rating }).nullable() });
const schema = z.object({ schemaVersion: z.union([z.literal(2), z.literal(3)]), management: z.object({ startedRound: z.number().int().min(1).max(63), watchlist: z.array(id), transfers: z.array(z.object({ round: z.number().int().min(1).max(63), playerId: id, from: id, to: id, amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) })), ratingTotals: z.record(id, z.object({ sum: z.number().nonnegative(), appearances: z.number().int().nonnegative() })) }).optional(), engineVersion: z.literal('detailed-1'), origin: z.unknown(), round: z.number().int().min(1).max(63),
  results: z.record(id, result), tactics: z.unknown(), lineup: z.array(id).length(11).optional(), restedRound: z.number().int().min(1).max(63).optional(),
  players: z.record(id, z.object({ energy: percent, goals: count, assists: count, yellowCards: count, redCards: count, suspendedGames: count, yellowCycle: z.number().int().min(0).max(2) })) });
function fail(): never { throw new Error('Save detailed-1 inconsistente.'); }
function validateResult(r: DetailedResult, homeId: string, awayId: string, roster: Map<string, string>) {
  const end = r.momentumByMinute.length;
  if (new Set(r.events.map(event => event.id)).size !== r.events.length || r.events.some((event, i) => event.minute > end || (i > 0 && event.minute < r.events[i - 1].minute))) fail();
  for (const event of r.events) {
    if (![homeId, awayId].includes(event.teamId)) fail();
    if (event.playerId && roster.get(event.playerId) !== event.teamId) fail();
    if (event.otherPlayerId && roster.get(event.otherPlayerId) !== event.teamId) fail();
    if (event.assistId && (roster.get(event.assistId) !== event.teamId || event.assistId === event.playerId)) fail();
    if (['shot','goal','yellow','red','foul','tackle','interception','error','substitution'].includes(event.type) && !event.playerId) fail();
    if (event.type === 'substitution' && (!event.otherPlayerId || event.otherPlayerId === event.playerId)) fail();
    if (event.type === 'tactics') validateTactics(event.tactics);
    if (['shot','goal'].includes(event.type) && (event.quality === undefined || event.onTarget === undefined || (event.type === 'goal' && !event.onTarget))) fail();
  }
  for (const [team, goals, stats, saves] of [[homeId, r.homeGoals, r.homeStats, r.awayStats.onTarget - r.awayGoals], [awayId, r.awayGoals, r.awayStats, r.homeStats.onTarget - r.homeGoals]] as const) {
    const events = r.events.filter(event => event.teamId === team), shots = events.filter(event => event.type === 'shot' || event.type === 'goal');
    if (events.filter(event => event.type === 'goal').length !== goals || shots.length !== stats.shots || stats.onTarget !== shots.filter(event => event.onTarget).length || stats.onTarget + stats.offTarget !== stats.shots || stats.saves !== saves || stats.bigChances > stats.shots || stats.passesCompleted > stats.passesAttempted) fail();
    if (Math.abs(shots.reduce((sum, event) => sum + event.quality!, 0) - stats.xg) > .00051) fail();
    for (const [type, value] of [['yellow', stats.yellowCards], ['red', stats.redCards], ['corner', stats.corners], ['foul', stats.fouls]] as const) if (events.filter(event => event.type === type).length !== value) fail();
    if (Math.abs(stats.possessionUnits / end * 100 - stats.possession) > 1e-8 || Math.abs((stats.passesAttempted ? stats.passesCompleted / stats.passesAttempted * 100 : 0) - stats.passAccuracy) > 1e-8) fail();
  }
  if (Math.abs(r.homeStats.possession + r.awayStats.possession - 100) > 1e-8) fail();
  for (const [index, point] of r.momentumByMinute.entries()) {
    if (point.minute !== index + 1) fail();
    const expected = r.events.filter(event => event.minute === point.minute).map(event => event.id);
    if (JSON.stringify(point.eventIds) !== JSON.stringify(expected)) fail();
  }
  if (Object.keys(r.ratings).some(id => ![homeId, awayId].includes(roster.get(id) ?? ''))) fail();
  if (!r.mvp || r.ratings[r.mvp.playerId] !== r.mvp.rating || Object.values(r.ratings).some(value => value > r.mvp!.rating)) fail();
}
export function decodeDetailedSave(text: string): DetailedCareer {
  if (new TextEncoder().encode(text).length > 32 * 1024 * 1024) throw new Error('Save detalhado excede 32 MB.');
  let raw: unknown; try { raw = JSON.parse(text); } catch { throw new Error('Arquivo JSON inválido.'); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Error('Formato detailed-1 inválido ou incompatível.');
  const origin = decodeSave(JSON.stringify(parsed.data.origin));
  const career: DetailedCareer = { ...parsed.data, origin, tactics: validateTactics(parsed.data.tactics) };
  const roster = new Map(origin.clubs.flatMap(club => club.players.map(player => [player.id, club.id] as const)));
  if (roster.size !== Object.keys(career.players).length || [...roster.keys()].some(id => !career.players[id])) fail();
  if ((career.schemaVersion === 3) !== !!career.management) fail();
  if (career.management) {
    const m = career.management;
    if (m.startedRound < origin.round || m.startedRound > career.round || new Set(m.watchlist).size !== m.watchlist.length || m.watchlist.some(id => !roster.has(id))) fail();
    let replay: DetailedCareer = { ...career, round: m.startedRound, management: { ...m, transfers: [] } };
    let previousRound = m.startedRound;
    for (const t of m.transfers) {
      if (t.round < previousRound || t.round > career.round || t.to !== origin.managedClubId) fail();
      replay = { ...replay, round: t.round };
      if (!currentClubs(replay).find(c => c.id === t.from)?.players.some(p => p.id === t.playerId)) fail();
      replay = finalizeTransfer(replay, t.playerId, t.amount, false);
      previousRound = t.round;
    }
    if (JSON.stringify(ratingTotals(career)) !== JSON.stringify(m.ratingTotals)) fail();
  }
  const current = currentClubs(career);
  const currentRoster = new Map(current.flatMap(club => club.players.map(player => [player.id, club.id] as const)));
  const selected = career.lineup ?? origin.lineup;
  if (new Set(selected).size !== 11 || selected.some(id => currentRoster.get(id) !== origin.managedClubId)) fail();
  const ownPlayers = current.find(club => club.id === origin.managedClubId)!.players;
  if (ownPlayers.find(player => player.id === selected[0])?.position !== 'GK' || selected.slice(1).some(id => ownPlayers.find(player => player.id === id)?.position === 'GK')) fail();
  if (career.restedRound !== undefined && career.restedRound > career.round) fail();
  const maximumRound = Math.max(...origin.fixtures.map(fixture => fixture.round));
  if (career.round < origin.round || career.round > maximumRound + 1) fail();
  const expected = origin.fixtures.filter(fixture => fixture.round >= origin.round && fixture.round < career.round);
  if (expected.length !== Object.keys(career.results).length) fail();
  const totals = new Map([...roster.keys()].map(id => [id, { goals: 0, assists: 0, yellowCards: 0, redCards: 0 }]));
  for (const fixture of origin.fixtures) for (const event of fixture.result?.events ?? []) if (event.type === 'goal') totals.get(event.playerId)!.goals++;
  for (const fixture of expected) {
    const r = career.results[fixture.id];
    if (!r || r.seed !== hash(`${origin.seed}:${fixture.id}`)) fail();
    validateResult(r, fixture.homeId, fixture.awayId, new Map(currentClubs(career, fixture.round).flatMap(club => club.players.map(p => [p.id, club.id] as const))));
    for (const event of r.events) {
      if (event.type === 'goal') { totals.get(event.playerId!)!.goals++; if (event.assistId) totals.get(event.assistId)!.assists++; }
      if (event.type === 'yellow') totals.get(event.playerId!)!.yellowCards++;
      if (event.type === 'red') totals.get(event.playerId!)!.redCards++;
    }
  }
  for (const [id, total] of totals) for (const field of ['goals','assists','yellowCards','redCards'] as const) if (career.players[id][field] !== total[field]) fail();
  return career;
}
export function encodeDetailedSave(career: DetailedCareer): string {
  const text = JSON.stringify(career); decodeDetailedSave(text); return text;
}
