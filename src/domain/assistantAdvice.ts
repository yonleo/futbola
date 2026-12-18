import type { CalendarActor, CalendarCareer } from './calendarTypes';
import type { Player } from './types';
import { appendCalendarTransition, calendarCurrentClubs, calendarNextFixture, medicallyAvailable } from './calendar';
import { calculatePositionalOverall, POSITION_ALIASES } from './attributes';
import { getEffectivePlayerAttributes } from './energy';
import { autoLineupForFormation, gridSlots } from './formations';
import { DEFAULT_TACTICS, PLAY_STYLES, TACTICAL_MENTALITIES, type PlayStyle, type TacticalMentality, type Tactics } from './tactics';
import { clamp, hash } from './random';
import { staffFor, staffAttribute } from './staff';

export type AssistantAction = Readonly<{ type: 'lineup'; slot: number; outgoingId: string; incomingId: string }>
  | Readonly<{ type: 'tactics'; style?: PlayStyle; mentality?: TacticalMentality }>;
export interface AssistantSuggestion {
  readonly id: string; readonly priority: number; readonly title: string; readonly preview: string; readonly action?: AssistantAction;
}
export interface AssistantAdvice {
  readonly assistantId: string; readonly predictedStyle: PlayStyle; readonly confidence: number;
  readonly weakZone: 'left' | 'center' | 'right';
  readonly zoneStrengths: Readonly<Record<'left' | 'center' | 'right', number>>;
  readonly suggestions: readonly AssistantSuggestion[];
}
const STYLES = Object.keys(PLAY_STYLES) as PlayStyle[];
const ZONES = ['left', 'center', 'right'] as const;
function authority(c: CalendarCareer, actor: CalendarActor): void {
  if (!actor || !c.humanManagers.some(m => m.id === actor.managerId && m.clubId !== null && m.clubId === actor.clubId)
    || !c.managerStates[actor.managerId]) throw new Error('Treinador não autorizado.');
}
function opponentTactics(c: CalendarCareer, clubId: string): Tactics {
  const human = c.humanManagers.find(m => m.clubId === clubId);
  if (human) return c.managerStates[human.id].tactics;
  const profile = c.professional?.profiles[c.professional.clubManagers[clubId]];
  return profile ? { ...DEFAULT_TACTICS, gridFormation: profile.preferredFormation, style: profile.preferredStyle, mentality: profile.preferredMentality } : DEFAULT_TACTICS;
}
function fingerprint(c: CalendarCareer, actor: CalendarActor, fixture: unknown, clubs: unknown): string {
  // Current information only. Sequence makes applied recommendations single-use.
  const snapshot = JSON.stringify([c.origin.seed, c.currentDate, c.transitions.length, actor, fixture, clubs,
    c.managerStates, c.players, c.disciplineByCompetition, c.medical, c.staff,
    c.professional?.clubManagers, c.professional?.profiles, c.market?.satisfaction]);
  return `${hash(snapshot).toString(36)}-${hash(`assistant-fingerprint:${snapshot}`).toString(36)}`;
}

/** Fresh immutable projection; never repairs a lineup or mutates a career. */
export function assistantAdvice(c: CalendarCareer, actor: CalendarActor): AssistantAdvice {
  authority(c, actor);
  const assistant = staffFor(c, actor.clubId, 'assistant_manager');
  if (!assistant) throw new Error('Clube sem auxiliar técnico contratado.');
  const fixture = calendarNextFixture(c, actor.clubId);
  if (!fixture) throw new Error('Clube sem próxima partida.');
  const rivalId = fixture.homeId === actor.clubId ? fixture.awayId : fixture.homeId;
  const clubs = calendarCurrentClubs(c), club = clubs.find(x => x.id === actor.clubId)!, rival = clubs.find(x => x.id === rivalId)!;
  const eligible = (p: Player, clubId: string) => (c.disciplineByCompetition[fixture.competitionId]?.[p.id]?.suspendedGames ?? 0) === 0
    && medicallyAvailable(c, p.id, clubId, fixture.id);
  const energy = Object.fromEntries(Object.entries(c.players).map(([id, record]) => [id, record.energy]));
  const actual = opponentTactics(c, rivalId), anchors = gridSlots(actual.gridFormation ?? actual.formation, actual.anchors);
  const humanRival = c.humanManagers.find(m => m.clubId === rivalId);
  const selected = humanRival ? c.managerStates[humanRival.id].lineup : [];
  const availableRival = rival.players.filter(p => eligible(p, rivalId));
  const selectedPlayers = selected.map(id => availableRival.find(p => p.id === id));
  const validSelected = selected.length === 11 && new Set(selected).size === 11 && selectedPlayers.every(Boolean)
    && selectedPlayers.every((p, index) => (p!.position === 'GK') === (anchors[index].position === 'GK'));
  let probable = validSelected ? [...selected] : [];
  if (!validSelected && availableRival.some(p => p.position === 'GK') && availableRival.filter(p => p.position !== 'GK').length >= 10) {
    probable = autoLineupForFormation(availableRival, actual.anchors ?? actual.gridFormation ?? actual.formation, [], energy);
  }
  const totals = { left: 0, center: 0, right: 0 }, counts = { left: 0, center: 0, right: 0 };
  for (let slot = 0; slot < probable.length; slot++) {
    const anchor = anchors[slot];
    if (anchor.sector !== 'defense' && anchor.roleAlias !== 'VOL') continue;
    const p = availableRival.find(p => p.id === probable[slot])!;
    const a = getEffectivePlayerAttributes(p, energy[p.id] ?? 100, true, { sacrifice: c.medical?.players[p.id]?.sacrifice?.fixtureId === fixture.id });
    // Centre-backs protect the centre; fullbacks/wingbacks and wide pivots expose flanks.
    const zone = anchor.roleAlias === 'ZAG' ? 'center' : anchor.x < 40 ? 'left' : anchor.x > 60 ? 'right' : 'center';
    totals[zone] += .4 * a.marcacao + .35 * a.desarme + .15 * a.velocidade + .1 * a.forca;
    counts[zone]++;
  }
  const zoneStrengths = Object.fromEntries(ZONES.map(zone => [zone, counts[zone] ? Math.round(totals[zone] / counts[zone] * 100) / 100 : 0])) as Record<typeof ZONES[number], number>;
  const weakZone = ZONES.reduce<typeof ZONES[number]>((weak, zone) => zoneStrengths[zone] < zoneStrengths[weak] ? zone : weak, ZONES[0]);
  const reading = staffAttribute(c, actor.clubId, 'assistant_manager', 'leituraTatica');
  const errorRate = reading < 60 ? 30 : reading < 85 ? 15 : 2;
  const predictionKey = `${c.origin.seed}:${fixture.id}:${assistant.id}:assistant-prediction-1`;
  const wrong = hash(predictionKey) % 10000 < errorRate * 100, alternatives = STYLES.filter(style => style !== actual.style);
  const predictedStyle = wrong ? alternatives[hash(`${predictionKey}:alternative`) % alternatives.length] : actual.style;
  const state = c.managerStates[actor.managerId], slots = gridSlots(state.tactics.gridFormation ?? state.tactics.formation, state.tactics.anchors);
  const bench = club.players.filter(p => !state.lineup.includes(p.id) && eligible(p, club.id));
  const usedIncoming = new Set<string>(), usedSlots = new Set<number>();
  const drafts: Omit<AssistantSuggestion, 'id'>[] = [];
  const bestBench = (slot: number, candidates = bench) => candidates.filter(p => !usedIncoming.has(p.id)
    && (p.position === 'GK') === (slots[slot].position === 'GK')).map(p => ({ p, strength: calculatePositionalOverall(
      getEffectivePlayerAttributes(p, energy[p.id] ?? 100, true, { sacrifice: c.medical?.players[p.id]?.sacrifice?.fixtureId === fixture.id }), POSITION_ALIASES[slots[slot].roleAlias]),
    })).sort((a, b) => b.strength - a.strength || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0))[0]?.p;
  const replace = (slot: number, incoming: Player, title: string, reason: string, priority: number) => {
    const outgoingId = state.lineup[slot], outgoing = club.players.find(p => p.id === outgoingId);
    drafts.push({ priority, title, preview: `${outgoing?.name ?? outgoingId} → ${incoming.name}. ${reason}`,
      action: { type: 'lineup', slot, outgoingId, incomingId: incoming.id } });
    usedIncoming.add(incoming.id); usedSlots.add(slot);
  };
  const concerns = state.lineup.map((id, slot) => ({ slot, player: club.players.find(p => p.id === id), id }))
    .sort((a, b) => Number(!!a.player && eligible(a.player, club.id)) - Number(!!b.player && eligible(b.player, club.id))
      || (energy[a.id] ?? 100) - (energy[b.id] ?? 100) || a.slot - b.slot);
  for (const { slot, player, id } of concerns) {
    if (drafts.length >= 3) break;
    const unavailable = !player || !eligible(player, club.id), fatigued = (energy[id] ?? 100) < 65;
    if (!unavailable && !fatigued) continue;
    const incoming = bestBench(slot, unavailable ? bench : bench.filter(p => (energy[p.id] ?? 100) > (energy[id] ?? 100) + 10));
    if (incoming) replace(slot, incoming, unavailable ? 'Substituir titular indisponível' : 'Poupar titular fatigado',
      unavailable ? 'Reserva disponível para a próxima partida.' : `Energia ${Math.round(energy[id])} → ${Math.round(energy[incoming.id] ?? 100)}.`, unavailable ? 100 : 90);
    else drafts.push({ priority: unavailable ? 100 : 90, title: unavailable ? 'Titular indisponível sem reserva elegível' : 'Titular fatigado sem reserva mais descansado',
      preview: `${player?.name ?? id}: revise este slot antes da próxima partida.` });
  }
  if (drafts.length < 3) {
    // Better squad management notices early, unsettled cases; every assistant
    // still recognizes explicit dissatisfaction. This is advice, not a mood bonus.
    const management = staffAttribute(c, actor.clubId, 'assistant_manager', 'gestaoElenco');
    const noticedStages = management >= 60 ? ['unsettled', 'dissatisfied', 'transfer_requested'] : ['dissatisfied', 'transfer_requested'];
    const unhappy = [...bench].filter(p => !usedIncoming.has(p.id) && (energy[p.id] ?? 100) >= 65
      && noticedStages.includes(c.market?.satisfaction[p.id]?.stage ?? 'satisfied'))
      .sort((a, b) => (c.market!.satisfaction[b.id].deficitRuns - c.market!.satisfaction[a.id].deficitRuns) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const candidate of unhappy) {
      const slot = state.lineup.findIndex((id, index) => !usedSlots.has(index)
        && club.players.find(p => p.id === id)?.position === candidate.position);
      if (slot < 0) continue;
      replace(slot, candidate, 'Dar minutos a atleta insatisfeito', 'Troca apenas este titular; não promete minutos futuros nem resolve a insatisfação automaticamente.', 70);
      break;
    }
  }
  if (drafts.length < 3) drafts.push({ priority: 50, title: `Explorar ${weakZone === 'center' ? 'o centro' : weakZone === 'left' ? 'a esquerda' : 'a direita'} da defesa rival`,
    preview: `Força defensiva provável: esquerda ${zoneStrengths.left}, centro ${zoneStrengths.center}, direita ${zoneStrengths.right}. Considere o lado oposto do seu ataque.` });
  if (drafts.length < 3) {
    const style: PlayStyle = predictedStyle === 'highPress' ? 'longBall' : predictedStyle === 'lowBlock' ? 'possession'
      : predictedStyle === 'counter' ? 'buildUp' : 'counter';
    if (style !== state.tactics.style) drafts.push({ priority: 40, title: `Preparar resposta a ${PLAY_STYLES[predictedStyle]}`,
      preview: `Alterar somente o estilo: ${PLAY_STYLES[state.tactics.style]} → ${PLAY_STYLES[style]}. Previsão sujeita a erro.`, action: { type: 'tactics', style } });
    else {
      const mentality: TacticalMentality = predictedStyle === 'lowBlock' ? 'attacking' : 'balanced';
      drafts.push({ priority: 40, title: `Rival provável: ${PLAY_STYLES[predictedStyle]}`, preview: mentality === state.tactics.mentality
        ? 'A preparação atual já corresponde à resposta sugerida; previsão sujeita a erro.' : `Alterar somente a mentalidade: ${TACTICAL_MENTALITIES[state.tactics.mentality]} → ${TACTICAL_MENTALITIES[mentality]}.`,
        ...(mentality !== state.tactics.mentality ? { action: { type: 'tactics' as const, mentality } } : {}) });
    }
  }
  const stamp = fingerprint(c, actor, fixture, [club, rival]);
  const suggestions = drafts.slice(0, 3).map((draft, index) => Object.freeze({ ...draft,
    ...(draft.action ? { action: Object.freeze({ ...draft.action }) } : {}),
    id: `assistant:${assistant.id}:${fixture.id}:${stamp}:${index}:${hash(JSON.stringify(draft)).toString(36)}` }));
  return Object.freeze({ assistantId: assistant.id, predictedStyle, confidence: 1 - errorRate / 100, weakZone,
    zoneStrengths: Object.freeze(zoneStrengths), suggestions: Object.freeze(suggestions) });
}

/** Executes exactly the current displayed action; no nested lineup/tactic reducers. */
export function applyAssistantSuggestion(c: CalendarCareer, actor: CalendarActor, suggestionId: string): CalendarCareer {
  const suggestion = assistantAdvice(c, actor).suggestions.find(s => s.id === suggestionId);
  if (!suggestion?.action) throw new Error('Sugestão obsoleta, inválida ou sem ação.');
  const next = structuredClone(c), state = next.managerStates[actor.managerId], action = suggestion.action;
  if (action.type === 'lineup') {
    if (state.lineup[action.slot] !== action.outgoingId || state.lineup.includes(action.incomingId)) throw new Error('Sugestão obsoleta.');
    state.lineup[action.slot] = action.incomingId;
  } else state.tactics = { ...state.tactics, ...(action.style ? { style: action.style } : {}), ...(action.mentality ? { mentality: action.mentality } : {}) };
  return appendCalendarTransition(next, { type: 'assistantSuggestion', actor: { ...actor }, suggestionId });
}

/** Potential uses the existing 0..10 source scale; staff narrows uncertainty, never changes truth. */
export function scoutingPotentialEstimate(c: CalendarCareer, clubId: string, player: Player): { min: number; max: number } {
  const skill = (staffAttribute(c, clubId, 'head_of_youth_scouting', 'avaliacaoAtual') + staffAttribute(c, clubId, 'head_of_youth_scouting', 'avaliacaoPotencial')) / 2;
  const radius = Math.max(.25, 3 * (1 - clamp(skill, 0, 100) / 100));
  return { min: Math.floor(clamp(player.potential - radius, 0, 10) * 100) / 100, max: Math.ceil(clamp(player.potential + radius, 0, 10) * 100) / 100 };
}

/** Modest opt-in recruitment effects, not automatic attribute growth. */
export function staffYouthAdjustment(c: CalendarCareer, clubId: string): { qualityBonus: number; potentialBonus: number } {
  if (!c.staff) return { qualityBonus: 0, potentialBonus: 0 };
  const skill = (staffAttribute(c, clubId, 'head_of_youth_scouting', 'avaliacaoAtual') + staffAttribute(c, clubId, 'head_of_youth_scouting', 'avaliacaoPotencial')
    + staffAttribute(c, clubId, 'head_of_youth_scouting', 'redeRecrutamento')) / 3;
  return { qualityBonus: clamp((skill - 50) / 12.5, 0, 4), potentialBonus: clamp((skill - 50) / 50, 0, 1) };
}
