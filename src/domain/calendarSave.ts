
import { z } from 'zod';
import { hireStaff, renewStaff, dismissStaff } from './staff';
import { startStadiumExpansion } from './calendarEconomy';
import { setCalendarSetPieceTakers } from './calendar';
import { applyAssistantSuggestion } from './assistantAdvice';
import { setCalendarSacrifice } from './calendar';
import { proposeMarket, respondMarket } from './negotiation';
import { resignManager, applyManager, respondJobOffer, acknowledgeProfessional } from './managerCareer';
import { GRID_FORMATIONS, GRID_ANCHORS } from './formations';
import { setMarketListing, exerciseLoanOption } from './contracts';
import { ATTRIBUTE_NAMES } from './attributes';
import { dataPackageSchema } from './dataset';
import type { CalendarCareer, CalendarOrigin, CalendarTransition } from './calendarTypes';
import type { Dataset } from './types';
import { createCalendarCareer, advanceDay, replayCalendarMatchday, commitCalendarMatchday, setCalendarLineup, setCalendarTactics, setCalendarFocus, finalizeCalendarTransfer, updateCalendarCapacity, acknowledgeCalendarEvent, addCalendarManager } from './calendar';
import { packEvents, unpackEvents } from './detailedSave';
import { advanceToNextSeason, promoteYouthPlayer, releaseYouthPlayer } from './seasonTransition';
import { decodeSave } from './classicSave';
import { signCommercialOffer, setTicketPrice, setMembershipPlan } from './commercial';
import { createSchedule, autoLineup } from './game';
const id = z.string().min(1).max(200).refine(s => !['__proto__', 'constructor', 'prototype'].includes(s));
const actor = z.object({
  managerId: id,
  clubId: id
}).strict();
const tactics = z.object({
  mentality: z.enum(['ultraDefensive', 'defensive', 'balanced', 'attacking', 'ultraAttacking']),
  style: z.enum(['possession', 'tikiTaka', 'counter', 'buildUp', 'longBall', 'highPress', 'lowBlock']),
  formation: z.enum(['4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '5-3-2']),
  gridFormation: z.string().refine(s => Object.hasOwn(GRID_FORMATIONS,s)).optional(),
  anchors: z.array(z.string().refine(s => GRID_ANCHORS.some(a => a.anchorId === s))).length(11).optional()
}).strict();
const individualAttributes = z.object(Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, z.number().min(1).max(99).refine(value => Math.abs(value * 1e6 - Math.round(value * 1e6)) < 1e-6)]))).strict();
const focus = z.enum(['balanced', 'finishing', 'passing', 'defending', 'physical', 'goalkeeping']);
const setPieceTakers = z.object({penalty:id.nullable().optional(),freeKick:id.nullable().optional(),corner:id.nullable().optional()}).strict();
const command = z.union([z.object({
  type: z.literal('tactics'),
  tactics,
  setPieceTakers: setPieceTakers.optional(),
  moveSlot: z.object({slot:z.number().int().min(0).max(10),anchorId:z.string().refine(s=>GRID_ANCHORS.some(a=>a.anchorId===s))}).strict().optional()
}).strict(), z.object({
  type: z.literal('substitute'),
  outgoingId: id,
  incomingId: id
}).strict()]);
const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const marketTerms = z.object({fee:money,salaryMonthly:money,signingBonus:money,seasons:z.number().int().min(1).max(5),promisedRole:z.enum(['pillar','important','rotation','prospect','surplus']),releaseClause:money.optional(),sellOnPct:z.number().min(0).max(100).optional(),wageSharePct:z.number().min(0).max(100).optional(),buyOptionFee:money.optional(),loanEndDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).strict();
const signedDeal = z.object({id,playerId:id,kind:z.enum(['buy','loan','renew','precontract']),fromClubId:id.nullable(),toClubId:id,signedDate:z.string(),signedSequence:z.number().int().min(0),effectiveDate:z.string(),terms:marketTerms,status:z.enum(['pending','completed','failed']),reason:z.string().optional(),optionLoanId:id.optional(),releaseByClause:z.boolean().optional()}).strict();
const staffTerms=z.object({salaryMonthly:money,contractEndSeason:z.number().int().min(1).max(3005),terminationFee:money,signingBonus:money}).strict();
const transition = z.discriminatedUnion('type', [
  z.object({type:z.literal('setPieceTakers'),actor,takers:setPieceTakers}).strict(),
  z.object({type:z.literal('startStadiumExpansion'),actor,size:z.enum(['small','medium','large'])}).strict(),
  z.object({type:z.literal('staffHire'),actor,staffId:id,terms:staffTerms}).strict(),
  z.object({type:z.literal('staffRenew'),actor,staffId:id,terms:staffTerms}).strict(),
  z.object({type:z.literal('staffDismiss'),actor,staffId:id}).strict(),
  z.object({type:z.literal('sacrifice'),actor,playerId:id,fixtureId:z.string().min(1).max(512),enabled:z.boolean()}).strict(),
  z.object({type:z.literal('assistantSuggestion'),actor,suggestionId:z.string().min(1).max(512)}).strict(),
  z.object({type:z.literal('managerResign'),managerId:id}).strict(),
  z.object({type:z.literal('managerApply'),managerId:id,vacancyId:id}).strict(),
  z.object({type:z.literal('managerOffer'),managerId:id,offerId:id,accept:z.boolean()}).strict(),
  z.object({type:z.literal('managerAck'),managerId:id,noticeId:id}).strict(),
  z.object({type:z.literal('marketOffer'),actor,playerId:id,kind:z.enum(['buy','loan','renew','precontract']),terms:marketTerms}).strict(),
  z.object({type:z.literal('marketRespond'),actor,negotiationId:id,response:z.enum(['accept','reject','counter']),terms:marketTerms.optional()}).strict(),
  z.object({type:z.literal('marketListing'),actor,playerId:id,listing:z.enum(['sale','loan']).nullable()}).strict(),
  z.object({type:z.literal('marketOption'),actor,playerId:id}).strict(),
  z.object({type:z.literal('commercial'),actor,kind:z.enum(['master','supplier','tv']),profile:z.enum(['conservative','balanced','aggressive'])}).strict(),
  z.object({type:z.literal('ticketPrice'),actor,price:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)}).strict(),
  z.object({type:z.literal('membership'),actor,plan:z.enum(['popular','balanced','premium'])}).strict(),
  z.object({ type: z.literal('nextSeason') }).strict(),
  z.object({ type: z.literal('promoteYouth'), actor, playerId: id }).strict(),
  z.object({ type: z.literal('releaseYouth'), actor, playerId: id }).strict(),
  z.object({
    type: z.literal('addManager'),
    manager: z.object({
      id,
      name: z.string().min(1).max(200),
      clubId: id
    }).strict()
  }).strict(),
  z.object({
    type: z.literal('advanceDay')
  }).strict(),
  z.object({
    type: z.literal('matchday'),
    decisions: z.array(z.object({
      fixtureId: z.string().min(1).max(512),
      minute: z.number().int().min(0).max(97),
      command,
      managerId: id,
      clubId: id
    }).strict()) // Commands follow the shared engine; the 32 MiB envelope bounds input.
  }).strict(),
  z.object({
    type: z.literal('lineup'),
    actor,
    lineup: z.array(id).length(11)
  }).strict(),
  z.object({
    type: z.literal('tactics'),
    actor,
    tactics
  }).strict(), z.object({
    type: z.literal('focus'),
    actor,
    focus
  }).strict(),
  z.object({
    type: z.literal('transfer'),
    actor,
    playerId: id,
    amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
  }).strict(),
  z.object({
    type: z.literal('capacity'),
    actor,
    capacity: z.number().int().min(0).max(300000)
  }).strict(),
  z.object({
    type: z.literal('ack'),
    actor,
    eventId: z.string().min(1).max(1024).refine(s => !['__proto__', 'constructor', 'prototype'].includes(s))
  }).strict(),
] );
function canonical(v: unknown): unknown {
  if (Array.isArray(v))
    return v.map(canonical);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).filter(([, v]) => v !== undefined).map(([k, v]) => [k, canonical(v)]));
  return v;
}
const equal = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function fail(): never {
  throw new Error('Save calendar-1 inconsistente ou incompatível.');
}
function validateOrigin(origin: CalendarOrigin): void {
  const source = z.union([
    z.object({ name: z.string().min(1).max(200), version: z.string().min(1).max(100), sha256: z.string().regex(/^[a-f0-9]{64}$/), license: z.string().max(200) }).strict(),
    z.object({ name: z.string().min(1).max(200), version: z.string().min(1).max(100), importedAt: z.string().min(1).max(100), selectedClubCount: z.number().int().nonnegative(), selectedPlayerCount: z.number().int().nonnegative(), sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(), license: z.string().max(200).optional() }).strict()
  ]);
  source.parse(origin?.source);
  z.enum(['living-club-1','market-contracts-1','manager-career-1','staff-injuries-1','global-competitions-1','ux-stadium-setpieces-1']).optional().parse(origin?.rulesVersion);
  z.number().int().min(0).max(4294967295).parse(origin?.seed);
  if (!origin || !Array.isArray(origin.clubs) || origin.clubs.length < 2 || origin.clubs.length > 2048 || !Array.isArray(origin.competitions) || !origin.humanManagers || origin.humanManagers.length !== 1)
    fail();
  // Calendar saves also accept historical Dataset identities without re-ID. Only
  // the package namespace grammar is replaced; all competition metadata stays validated.
  const savedCompetition = dataPackageSchema.shape.competitions.element.extend({
    id,
    clubIds: z.array(id).min(2).max(64)
  });
  z.array(savedCompetition).min(1).max(160).parse(origin.competitions);
  const m = z.object({
    id: z.literal('manager-1'),
    name: z.string().min(1).max(200),
    clubId: id
  }).strict().parse(origin.humanManagers[0]);
  const allIds = new Set<string>();
  for (const club of origin.clubs) {
    for (const value of [club.id, ...club.players.map(p => p.id)]) {
      id.parse(value);
      if (allIds.has(value))
        fail();
      allIds.add(value);
    }
  }
  // Reuse club/player validation via tiny canonical classic worlds, never its schedule as authority.
  for (let i = 0; i < origin.clubs.length; i += 2) {
    const sourceClubs = origin.clubs.slice(i, i + 2);
    if (sourceClubs.length === 1)
      sourceClubs.push(origin.clubs[0]);
    const clubs = sourceClubs.map(club => ({ ...club, players: club.players.map(player => {
      if (player.individualAttributes !== undefined) individualAttributes.parse(player.individualAttributes);
      if (player.star !== undefined) z.boolean().parse(player.star);
      if (player.world_class !== undefined) z.boolean().parse(player.world_class);
      const { individualAttributes: _attributes, star: _star, world_class: _world, ...classic } = player;
      return classic;
    }) }));
    const base = {
      schemaVersion: 1,
      engineVersion: 'mvp-1',
      seed: origin.seed,
      source: {
        name: origin.source.name.slice(0, 100),
        version: origin.source.version.slice(0, 40),
        sha256: '0'.repeat(64),
        license: 'calendar-origin-validation'
      },
      competition: {
        id: 'validation',
        name: 'Validation',
        season: origin.options.seasonYear,
        selection: '',
        doubleRound: false
      },
      managedClubId: clubs[0].id,
      clubs,
      lineup: autoLineup(clubs[0]),
      mentality: 'balanced',
      round: 1,
      fixtures: createSchedule(clubs.map(c => c.id), false)
    };
    const parsed = decodeSave(JSON.stringify(base));
    if (!equal(parsed.clubs, clubs))
      fail();
  }
  if (!origin.clubs.some(c => c.id === m.clubId) || origin.competitions.some(c => c.clubIds.some(id => !origin.clubs.some(club => club.id === id))))
    fail();
}
function replay(raw: CalendarCareer): CalendarCareer {
  validateOrigin(raw.origin);
  const o = raw.origin, m = o.humanManagers[0];
  const data: Dataset = {
    schemaVersion: 1,
    source: {
      name: o.source.name.slice(0, 100),
      version: o.source.version.slice(0, 40),
      sha256: '0'.repeat(64),
      license: 'calendar-replay'
    },
    clubs: o.clubs,
    competition: o.competitions[0],
    competitions: o.competitions
  };
  let c = createCalendarCareer(data, m.clubId, o.seed, m.name, o.options, o.rulesVersion);
  c.origin.source = structuredClone(o.source);
  const transitions = z.array(z.unknown()).parse(raw.transitions).map(value => {
    if (!value || typeof value !== 'object') fail();
    const {marketDeals,...command} = value as Record<string,unknown>;
    return {...transition.parse(command),...(marketDeals !== undefined ? {marketDeals:z.array(signedDeal).max(2048).parse(marketDeals)} : {})};
  }) as CalendarTransition[];
  for (const t of transitions) {
    if (o.rulesVersion !== 'ux-stadium-setpieces-1' && t.type === 'matchday' && t.decisions.some(d => d.command.type === 'tactics' && d.command.setPieceTakers !== undefined)) fail();
    switch (t.type) {
      case 'setPieceTakers': c=setCalendarSetPieceTakers(c,t.actor,t.takers); break;
      case 'startStadiumExpansion': c=startStadiumExpansion(c,t.actor,t.size); break;
      case 'staffHire': c=hireStaff(c,t.actor,t.staffId,t.terms); break;
      case 'staffRenew': c=renewStaff(c,t.actor,t.staffId,t.terms); break;
      case 'staffDismiss': c=dismissStaff(c,t.actor,t.staffId); break;
      case 'sacrifice': c=setCalendarSacrifice(c,t.actor,t.playerId,t.fixtureId,t.enabled); break;
      case 'assistantSuggestion': c=applyAssistantSuggestion(c,t.actor,t.suggestionId); break;
      case 'managerResign': c=resignManager(c,t.managerId); break;
      case 'managerApply': c=applyManager(c,t.managerId,t.vacancyId); break;
      case 'managerOffer': c=respondJobOffer(c,t.managerId,t.offerId,t.accept); break;
      case 'managerAck': c=acknowledgeProfessional(c,t.managerId,t.noticeId); break;
      case 'marketOffer': c = proposeMarket(c,t.actor,t.playerId,t.kind,t.terms); break;
      case 'marketRespond': c = respondMarket(c,t.actor,t.negotiationId,t.response,t.terms); break;
      case 'marketListing': c = setMarketListing(c,t.actor,t.playerId,t.listing); break;
      case 'marketOption': c = exerciseLoanOption(c,t.actor,t.playerId); break;
      case 'commercial': c = signCommercialOffer(c,t.actor,t.kind,t.profile); break;
      case 'ticketPrice': c = setTicketPrice(c,t.actor,t.price); break;
      case 'membership': c = setMembershipPlan(c,t.actor,t.plan); break;
      case 'nextSeason':
        c = advanceToNextSeason(c);
        break;
      case 'promoteYouth':
        c = promoteYouthPlayer(c, t.playerId, t.actor);
        break;
      case 'releaseYouth':
        c = releaseYouthPlayer(c, t.playerId, t.actor);
        break;
      case 'addManager':
        c = addCalendarManager(c, t.manager);
        break;
      case 'advanceDay':
        c = advanceDay(c,t.marketDeals);
        break;
      case 'matchday':
        c = commitCalendarMatchday(c, replayCalendarMatchday(c, t.decisions));
        break;
      case 'lineup':
        c = setCalendarLineup(c, t.actor, t.lineup);
        break;
      case 'tactics':
        c = setCalendarTactics(c, t.actor, t.tactics);
        break;
      case 'focus':
        c = setCalendarFocus(c, t.actor, t.focus);
        break;
      case 'transfer':
        c = finalizeCalendarTransfer(c, t.playerId, t.amount, false, t.actor);
        break;
      case 'capacity':
        c = updateCalendarCapacity(c, t.actor, t.capacity);
        break;
      case 'ack':
        c = acknowledgeCalendarEvent(c, t.actor, t.eventId);
        break;
    }
    if (!equal(c.transitions.at(-1),t)) fail();
  }
  const watch = z.array(id).max(100000).parse(raw.management?.watchlist);
  if (new Set(watch).size !== watch.length || watch.some(id => !Object.hasOwn(c.players, id)))
    fail();
  c.management.watchlist = watch;
  if (!equal(c, raw))
    fail();
  return c;
}

export function validateCalendarCareer(career: CalendarCareer): void {
  replay(career);
}

export function decodeCalendarSave(text: string): CalendarCareer {
  if (new TextEncoder().encode(text).length > 32 * 1024 * 1024)
    throw new Error('Save excede 32 MB.');
  let raw: unknown;
  try {
    raw = unpackEvents(JSON.parse(text));
    const value=raw as CalendarCareer;
    if((value?.origin?.rulesVersion==='global-competitions-1' || value?.origin?.rulesVersion==='ux-stadium-setpieces-1') && value.international?.results)unpackEvents(value.international);
  }
  catch {
    throw new Error('JSON ou eventos calendar inválidos.');
  }
  if (!raw || typeof raw !== 'object' || !('schemaVersion' in raw) || raw.schemaVersion !== 4 || !('architectureVersion' in raw) || raw.architectureVersion !== 'calendar-1')
    fail();
  return replay(raw as CalendarCareer);
}

export function encodeCalendarSave(c: CalendarCareer): string {
  const text = JSON.stringify({
    ...c,
    results: Object.fromEntries(Object.entries(c.results).map(([id, r]) => [id, packEvents(r)])),
    ...(c.international?{international:{...c.international,results:Object.fromEntries(Object.entries(c.international.results).map(([id,r])=>[id,packEvents(r)]))}}:{})
  });
  decodeCalendarSave(text);
  return text;
}
