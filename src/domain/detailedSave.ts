import { competitionSchema, humanManagerSchema, economySchema, datasetSourceSchema, decodeModernOrigin, validateModernCareer } from './modernSave';
import { isModernCareer } from './architecture';
import { currentClubs, finalizeTransfer, ratingTotals } from './management';
import { z } from 'zod';
import { ATTRIBUTE_NAMES } from './attributes';
import { TRAINING_FOCI } from './development';
import { decodeSave } from './classicSave';
import { hash } from './random';
import { validateTactics } from './tactics';
import type { DetailedCareer, DetailedEvent, DetailedResult } from './detailedTypes';
const id = z.string().min(1).max(200);
const count = z.number().int().min(0).max(20000);
const percent = z.number().min(0).max(100);
const simulationModel = z.enum(['events-1', 'legacy', 'attributes-1']);
const delivery = z.enum(['openPlay', 'header', 'penalty', 'directFreeKick', 'crossFreeKick']);
const stat = z.object({ possession: percent, possessionUnits: z.number().min(0).max(100), shots: count, onTarget: count, offTarget: count, blockedShots: count.optional(), offensiveRecoveries: count.optional(), bigChances: count, xg: z.number().min(0).max(200), corners: count, fouls: count, yellowCards: count, redCards: count, saves: count, passesAttempted: count, passesCompleted: count, passAccuracy: percent });
const tacticsSchema = z.object({ mentality: z.enum(['ultraDefensive','defensive','balanced','attacking','ultraAttacking']), style: z.enum(['possession','tikiTaka','counter','buildUp','longBall','highPress','lowBlock']), formation: z.enum(['4-4-2','4-3-3','4-2-3-1','3-5-2','5-3-2']) });
const attributeValues = z.object(Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, z.number().min(1).max(99).refine(value => Math.abs(value * 1e6 - Math.round(value * 1e6)) < 1e-6)])) as Record<typeof ATTRIBUTE_NAMES[number], z.ZodNumber>).strict();
const attributeDeltas = z.object(Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, z.number().min(-98).max(98).refine(value => Math.abs(value * 1e6 - Math.round(value * 1e6)) < 1e-6).optional()])) as Record<typeof ATTRIBUTE_NAMES[number], z.ZodOptional<z.ZodNumber>>).strict();
const attributeDevelopment = z.object({ model: z.literal('attributes-1'), players: z.record(id, z.object({ attributes: attributeValues, lastDelta: attributeDeltas, overallDelta: z.number().int().min(-98).max(98) }).strict()), focus: z.enum(Object.keys(TRAINING_FOCI) as [keyof typeof TRAINING_FOCI, ...(keyof typeof TRAINING_FOCI)[]]) }).strict();
const rating = z.number().min(3).max(10).refine(value => Math.abs(value * 10 - Math.round(value * 10)) < 1e-8);
// Eventos e vínculos não têm teto próprio: comandos entre ticks são ilimitados.
// O limite global de 32 MB controla o arquivo; validateResult confere cada vínculo.
const result = z.object({ simulationModel: simulationModel.optional(), context: z.object({ competitionId: id.optional(), homeStrength: z.number().min(0).max(100), awayStrength: z.number().min(0).max(100) }).strict().optional(), homeGoals: count, awayGoals: count, homeStats: stat, awayStats: stat,
  events: z.array(z.object({ id, minute: z.number().int().min(0).max(97), teamId: id, type: z.enum(['goal','shot','yellow','red','substitution','tactics','corner','foul','tackle','interception','error','recovery','progression','pass','turnover','injury']), playerId: id.optional(), otherPlayerId: id.optional(), assistId: id.optional(), sequenceId: id.optional(), zone: z.enum(['defensive','midfield','attacking']).optional(), phase: z.enum(['recovery','progression','creation','finish','restart']).optional(), outcome: z.enum(['goal','save','offTarget','blocked']).optional(), completed: z.boolean().optional(), description: z.string().max(2000).optional(), attackType: z.enum(['positional','counter','setPiece','rebound']).optional(), delivery: delivery.optional(), quality: z.number().min(0).max(1).optional(), onTarget: z.boolean().optional(), tactics: tacticsSchema.optional(), reason: z.enum(['secondYellow','directRed','decision']).optional() })),
  seed: z.number().int().min(0).max(4294967295), momentumByMinute: z.array(z.object({ minute: z.number().int().min(1).max(97), value: z.number().int().min(-100).max(100), eventIds: z.array(id) })).min(93).max(97),
  ratings: z.record(id, rating), mvp: z.object({ playerId: id, rating }).nullable() });
const schema = z.object({ architectureVersion: z.literal('multi-club-1').optional(), competitions: z.array(competitionSchema).min(1).max(32).optional(), humanManagers: z.array(humanManagerSchema).min(1).max(4).optional(), managerStates: z.record(id,z.object({lineup:z.array(id).length(11),tactics:tacticsSchema,trainingFocus:z.enum(Object.keys(TRAINING_FOCI) as [keyof typeof TRAINING_FOCI,...(keyof typeof TRAINING_FOCI)[]])}).strict()).optional(), datasetSource: datasetSourceSchema.optional(), datasetProvenance: z.array(datasetSourceSchema).optional(), datasetNamespace: id.optional(), attributeDevelopment: attributeDevelopment.optional(), simulationModel: simulationModel.optional(), schemaVersion: z.union([z.literal(2), z.literal(3)]), management: z.object({ economy: economySchema.optional(), startedRound: z.number().int().min(1).max(63), watchlist: z.array(id), transfers: z.array(z.object({ id: id.optional(), managerId: id.optional(), round: z.number().int().min(1).max(63), playerId: id, from: id, to: id, amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }).strict()), ratingTotals: z.record(id, z.object({ sum: z.number().nonnegative(), appearances: z.number().int().nonnegative() })) }).strict().optional(), engineVersion: z.literal('detailed-1'), origin: z.unknown(), round: z.number().int().min(1).max(63),
  results: z.record(id, result), tactics: z.unknown(), lineup: z.array(id).length(11).optional(), restedRound: z.number().int().min(1).max(63).optional(),
  players: z.record(id, z.object({ energy: percent, goals: count, assists: count, yellowCards: count, redCards: count, suspendedGames: count, yellowCycle: z.number().int().min(0).max(2) })) }).strict();
function fail(): never { throw new Error('Save detailed-1 inconsistente.'); }
// Transporte lossless somente para circulação. Eventos decisivos continuam objetos
// JSON comuns; o domínio nunca recebe packedEvents nem estatísticas reconstruídas.
const circulationTypes = ['recovery', 'pass', 'progression', 'turnover'] as const;
const zones = ['defensive', 'midfield', 'attacking'] as const;
const phases = ['recovery', 'progression', 'creation', 'finish', 'restart'] as const;
const dictionaryIndex = z.number().int().min(-1).max(600000);
const packedSchema = z.object({
  ids: z.array(id).max(600000),
  descriptions: z.array(z.string().max(2000)).max(600000),
  rows: z.array(z.tuple([
    z.number().int().min(0).max(599999), id, z.number().int().min(1).max(97),
    dictionaryIndex, z.number().int().min(0).max(3), id,
    z.number().int().min(0).max(2), z.number().int().min(0).max(4),
    dictionaryIndex, z.number().int().min(-1).max(1), dictionaryIndex,
  ], z.object({ otherPlayerId: id.optional(), assistId: id.optional(), outcome: z.enum(['goal','save','offTarget','blocked']).optional(), attackType: z.enum(['positional','counter','setPiece','rebound']).optional(), delivery: delivery.optional(), quality: z.number().min(0).max(1).optional(), onTarget: z.boolean().optional(), tactics: tacticsSchema.optional(), reason: z.enum(['secondYellow','directRed','decision']).optional() }).strict())).max(600000),
}).strict();
const objectValue = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export function unpackEvents(raw: unknown): unknown {
  if (!objectValue(raw) || !objectValue(raw.results)) return raw;
  let expandedBytes = 0, totalEvents = 0;
  const encoder = new TextEncoder();
  for (const value of Object.values(raw.results)) {
    if (!objectValue(value)) continue;
    if (!Object.hasOwn(value, 'packedEvents')) continue;
    if (!['events-1', 'attributes-1'].includes(String(value.simulationModel)) || !Array.isArray(value.events)) fail();
    const parsed = packedSchema.safeParse(value.packedEvents);
    if (!parsed.success) fail();
    const packed = parsed.data;
    if (new Set(packed.ids).size !== packed.ids.length || new Set(packed.descriptions).size !== packed.descriptions.length) fail();
    const length = value.events.length + packed.rows.length;
    totalEvents += length;
    if (totalEvents > 600000) fail();
    const expanded: unknown[] = new Array(length);
    const lookup = (dictionary: string[], index: number) => {
      if (index < 0 || index >= dictionary.length) fail();
      return dictionary[index];
    };
    let previousIndex = -1;
    for (const row of packed.rows) {
      const [index, eventId, minute, team, type, sequenceId, zone, phase, player, completed, description, ...tail] = row;
      if (index <= previousIndex || index >= length || tail.length > 1) fail();
      previousIndex = index;
      const event: DetailedEvent = { ...(tail[0] ?? {}), id: eventId, minute, teamId: lookup(packed.ids, team), type: circulationTypes[type], sequenceId, zone: zones[zone], phase: phases[phase],
        ...(player >= 0 ? { playerId: lookup(packed.ids, player) } : {}),
        ...(completed >= 0 ? { completed: completed === 1 } : {}),
        ...(description >= 0 ? { description: lookup(packed.descriptions, description) } : {}) };
      expandedBytes += encoder.encode(JSON.stringify(event)).length;
      if (expandedBytes > 100 * 1024 * 1024) fail();
      expanded[index] = event;
    }
    let source = 0;
    for (let index = 0; index < length; index++) if (expanded[index] === undefined) {
      expanded[index] = value.events[source++];
      expandedBytes += encoder.encode(JSON.stringify(expanded[index])).length;
      if (expandedBytes > 100 * 1024 * 1024) fail();
    }
    value.events = expanded;
    delete value.packedEvents;
  }
  return raw;
}
export function packEvents(r: DetailedResult) {
  if (r.simulationModel !== 'events-1' && r.simulationModel !== 'attributes-1') return r;
  const ids: string[] = [], descriptions: string[] = [];
  const idIndices = new Map<string, number>(), descriptionIndices = new Map<string, number>();
  const intern = (value: string, values: string[], indices: Map<string, number>) => {
    const found = indices.get(value);
    if (found !== undefined) return found;
    const index = values.length; values.push(value); indices.set(value, index); return index;
  };
  const events: DetailedEvent[] = [], rows: (string | number | Record<string, unknown>)[][] = [];
  r.events.forEach((event, index) => {
    const type = circulationTypes.indexOf(event.type as typeof circulationTypes[number]);
    if (type < 0 || !event.sequenceId || !event.zone || !event.phase) { events.push(event); return; }
    const { id: eventId, minute, teamId, type: _type, sequenceId, zone, phase, playerId, completed, description, ...extra } = event;
    const row: (string | number | Record<string, unknown>)[] = [index, eventId, minute, intern(teamId, ids, idIndices), type, sequenceId, zones.indexOf(zone), phases.indexOf(phase), playerId === undefined ? -1 : intern(playerId, ids, idIndices), completed === undefined ? -1 : Number(completed), description === undefined ? -1 : intern(description, descriptions, descriptionIndices)];
    if (Object.keys(extra).some(key => extra[key as keyof typeof extra] !== undefined)) row.push(extra);
    rows.push(row);
  });
  return rows.length ? { ...r, events, packedEvents: { ids, descriptions, rows } } : r;
}
export function validateResult(r: DetailedResult, homeId: string, awayId: string, roster: Map<string, string>) {
  const end = r.momentumByMinute.length;
  const causal = r.simulationModel === 'events-1' || r.simulationModel === 'attributes-1';
  const sequences = new Map<string, { teamId: string; playerId?: string; minute: number; zone: NonNullable<DetailedResult['events'][number]['zone']>; stopped: boolean; finished: boolean; creatorId?: string; foulPlayerId?: string; outcome?: DetailedResult['events'][number]['outcome']; offensiveRecovery: boolean; previousFoul?: { teamId: string; zone: string }; restart: boolean }>();
  let currentSequence: string | undefined;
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
    const decision = event.type === 'tactics' || event.type === 'substitution';
    const shot = event.type === 'shot' || event.type === 'goal';
    if (!causal) {
      if (['recovery','progression','pass','turnover','injury'].includes(event.type) || event.sequenceId !== undefined || event.zone !== undefined || event.phase !== undefined || event.outcome !== undefined || event.completed !== undefined || event.attackType !== undefined || event.delivery !== undefined) fail();
      continue;
    }
    if ((event.delivery !== undefined && (!shot || r.simulationModel !== 'attributes-1')) || (event.outcome !== undefined && !shot) || (event.attackType !== undefined && !shot) || (event.completed !== undefined && event.type !== 'pass') || (event.assistId !== undefined && event.type !== 'goal')) fail();
    if (decision) {
      if (event.sequenceId !== undefined || event.zone !== undefined || event.phase !== undefined) fail();
      continue; // Decisões em 0′ não têm sequência nem ponto de momentum.
    }
    if (!event.sequenceId || !event.zone || !event.phase || event.minute === 0) fail();
    if (['recovery','progression','pass','injury'].includes(event.type) && !event.playerId) fail();
    const newSequence = event.sequenceId !== currentSequence;
    if (newSequence) {
      if (sequences.has(event.sequenceId) || event.type !== 'recovery') fail();
      const previous = currentSequence ? sequences.get(currentSequence) : undefined;
      currentSequence = event.sequenceId;
      sequences.set(currentSequence, { teamId: event.teamId, playerId: event.playerId, minute: event.minute, zone: event.zone, stopped: false, finished: false, offensiveRecovery: false, restart: event.phase === 'restart', ...(previous?.foulPlayerId ? { previousFoul: { teamId: previous.teamId, zone: previous.zone } } : {}) });
    }
    const sequence = sequences.get(event.sequenceId)!;
    if (sequence.minute !== event.minute) fail();
    switch (event.type) {
      case 'recovery':
        if (!newSequence || (event.phase !== 'recovery' && event.phase !== 'restart')) fail();
        break;
      case 'pass':
        if (event.completed === undefined || (event.phase !== 'progression' && event.phase !== 'creation') || event.teamId !== sequence.teamId || event.zone !== sequence.zone || sequence.stopped || sequence.finished) fail();
        if (event.phase === 'creation') {
          if (!event.completed || event.zone !== 'attacking' || sequence.creatorId) fail();
          sequence.creatorId = event.playerId;
        }
        if (!event.completed) sequence.stopped = true;
        break;
      case 'progression': {
        const zones = ['defensive', 'midfield', 'attacking'];
        if (event.phase !== 'progression' || event.teamId !== sequence.teamId || zones.indexOf(event.zone) <= zones.indexOf(sequence.zone) || sequence.stopped || sequence.finished) fail();
        sequence.zone = event.zone;
        break;
      }
      case 'goal':
      case 'shot':
        if (event.phase !== 'finish' || event.zone !== 'attacking' || sequence.zone !== 'attacking' || event.teamId !== sequence.teamId || sequence.stopped || sequence.finished || event.outcome === undefined || (event.type === 'goal') !== (event.outcome === 'goal') || event.onTarget !== (event.outcome === 'goal' || event.outcome === 'save')) fail();
        if (event.delivery === 'crossFreeKick' && (event.attackType !== 'setPiece' || !sequence.restart || !sequence.creatorId || !sequence.previousFoul || sequence.previousFoul.teamId !== event.teamId || sequence.previousFoul.zone !== 'attacking')) fail();
        if (event.delivery === 'penalty' || event.delivery === 'directFreeKick') {
          if (event.attackType !== 'setPiece' || !sequence.restart || sequence.creatorId || event.assistId) fail();
          if (!sequence.previousFoul || sequence.previousFoul.teamId !== event.teamId || sequence.previousFoul.zone !== 'attacking') fail();
        } else if (event.type === 'goal' && event.assistId !== sequence.creatorId) fail();
        sequence.finished = true;
        sequence.outcome = event.outcome;
        break;
      case 'interception':
      case 'tackle':
        if (event.phase !== 'recovery' || sequence.finished) fail();
        if (event.teamId === sequence.teamId) {
          if (event.type !== 'interception' || event.zone !== 'attacking' || sequence.zone !== 'attacking' || event.playerId !== sequence.playerId || sequence.stopped || sequence.offensiveRecovery) fail();
          sequence.offensiveRecovery = true;
        } else sequence.stopped = true;
        break;
      case 'turnover':
        if (event.phase !== 'progression' || event.teamId !== sequence.teamId || event.zone !== sequence.zone || sequence.finished) fail();
        sequence.stopped = true;
        break;
      case 'foul':
      case 'yellow':
      case 'red':
      case 'injury':
        if (event.phase !== 'progression' || event.zone !== sequence.zone || sequence.finished || (event.type === 'injury' ? event.teamId !== sequence.teamId : event.teamId === sequence.teamId)) fail();
        if (event.type === 'foul') {
          if (sequence.stopped || sequence.foulPlayerId) fail();
          sequence.foulPlayerId = event.playerId;
          sequence.stopped = true;
        } else if (!sequence.foulPlayerId || (event.type !== 'injury' && event.playerId !== sequence.foulPlayerId)) fail();
        break;
      case 'corner':
        if (event.phase !== 'restart' || event.zone !== 'attacking' || event.teamId !== sequence.teamId || !sequence.finished || (sequence.outcome !== 'blocked' && sequence.outcome !== 'save')) fail();
        break;
      case 'error':
        if (event.phase !== 'progression' || sequence.finished) fail();
        break;
    }
  }
  for (const [team, goals, stats, saves] of [[homeId, r.homeGoals, r.homeStats, r.awayStats.onTarget - r.awayGoals], [awayId, r.awayGoals, r.awayStats, r.homeStats.onTarget - r.homeGoals]] as const) {
    const events = r.events.filter(event => event.teamId === team), shots = events.filter(event => event.type === 'shot' || event.type === 'goal');
    if (events.filter(event => event.type === 'goal').length !== goals || shots.length !== stats.shots || stats.onTarget !== shots.filter(event => event.onTarget).length || stats.saves !== saves || stats.bigChances > stats.shots || stats.passesCompleted > stats.passesAttempted) fail();
    if (causal) {
      const passes = events.filter(event => event.type === 'pass');
      const offensiveRecoveries = [...sequences.values()].filter(sequence => sequence.teamId === team && sequence.offensiveRecovery).length;
      if (stats.blockedShots !== shots.filter(event => event.outcome === 'blocked').length || stats.offTarget !== shots.filter(event => event.outcome === 'offTarget').length || stats.onTarget !== shots.filter(event => event.outcome === 'goal' || event.outcome === 'save').length || stats.onTarget + stats.offTarget + stats.blockedShots !== stats.shots || stats.passesAttempted !== passes.length || stats.passesCompleted !== passes.filter(event => event.completed).length || stats.offensiveRecoveries !== offensiveRecoveries) fail();
    } else if (stats.onTarget + stats.offTarget !== stats.shots || (stats.blockedShots !== undefined && stats.blockedShots !== 0) || (stats.offensiveRecoveries !== undefined && stats.offensiveRecoveries !== 0)) fail();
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
  const parsed = schema.safeParse(unpackEvents(raw));
  if (!parsed.success) throw new Error('Formato detailed-1 inválido ou incompatível.');
  const modern = parsed.data.architectureVersion === 'multi-club-1';
  if (!modern && (parsed.data.competitions || parsed.data.humanManagers || parsed.data.managerStates || parsed.data.management?.economy || parsed.data.datasetSource || parsed.data.datasetProvenance || parsed.data.datasetNamespace || parsed.data.management?.transfers.some(t=>t.id || t.managerId))) fail();
  if (modern && (!parsed.data.competitions || !parsed.data.humanManagers || !parsed.data.managerStates || !parsed.data.management?.economy)) fail();
  const origin = modern ? decodeModernOrigin(parsed.data.origin) : decodeSave(JSON.stringify(parsed.data.origin));
  const career: DetailedCareer = { ...parsed.data, origin, tactics: validateTactics(parsed.data.tactics) };
  const roster = new Map(origin.clubs.flatMap(club => club.players.map(player => [player.id, club.id] as const)));
  if (roster.size !== Object.keys(career.players).length || [...roster.keys()].some(id => !career.players[id])) fail();
  if ((career.simulationModel === 'attributes-1') !== !!career.attributeDevelopment) fail();
  if (career.attributeDevelopment && (career.attributeDevelopment.model !== career.simulationModel || roster.size !== Object.keys(career.attributeDevelopment.players).length || [...roster.keys()].some(id => !career.attributeDevelopment!.players[id]))) fail();
  if ((career.schemaVersion === 3) !== !!career.management) fail();
  if (isModernCareer(career)) validateModernCareer(career);
  if (career.management) {
    const m = career.management;
    if (m.startedRound < origin.round || m.startedRound > career.round || new Set(m.watchlist).size !== m.watchlist.length || m.watchlist.some(id => !roster.has(id))) fail();
    if (!isModernCareer(career)) {
    let replay: DetailedCareer = { ...career, attributeDevelopment: undefined, round: m.startedRound, management: { ...m, transfers: [] } };
    let previousRound = m.startedRound;
    for (const t of m.transfers) {
      if (t.round < previousRound || t.round > career.round || t.to !== origin.managedClubId) fail();
      replay = { ...replay, round: t.round };
      if (!currentClubs(replay).find(c => c.id === t.from)?.players.some(p => p.id === t.playerId)) fail();
      replay = finalizeTransfer(replay, t.playerId, t.amount, false);
      previousRound = t.round;
    }
    }
    if (JSON.stringify(ratingTotals(career)) !== JSON.stringify(m.ratingTotals)) fail();
  }
  const current = currentClubs(career);
  const currentRoster = new Map(current.flatMap(club => club.players.map(player => [player.id, club.id] as const)));
  const selected = career.lineup ?? origin.lineup;
  if (!isModernCareer(career) && (new Set(selected).size !== 11 || selected.some(id => currentRoster.get(id) !== origin.managedClubId))) fail();
  const ownPlayers = current.find(club => club.id === origin.managedClubId)!.players;
  if (!isModernCareer(career) && (ownPlayers.find(player => player.id === selected[0])?.position !== 'GK' || selected.slice(1).some(id => ownPlayers.find(player => player.id === id)?.position === 'GK'))) fail();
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
    if (isModernCareer(career) && r.context?.competitionId !== fixture.competitionId) fail();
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
  const transport = { ...career, results: Object.fromEntries(Object.entries(career.results).map(([id, result]) => [id, packEvents(result)])) };
  const text = JSON.stringify(transport); decodeDetailedSave(text); return text;
}
