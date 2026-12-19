import { startDetailedMatch as createRoster, applyMatchDecision as rosterDecision } from './legacyMatchEngine';
import { clamp, randomStep } from './random';
import { DEFAULT_TACTICS, tacticalSlots, tacticalModifiers, validateGridTactics, hasGridTactics, type Tactics, type TacticalMentality } from './tactics';
import { autoLineupForFormation, formationAnchors, gridSlots, moveAnchor } from './formations';
import { calculatePositionalOverall, getPlayerAttributes, type AttributeName, type PlayerAttributes } from './attributes';
import { getEffectivePlayerAttributes, minuteEnergyCost, actionEnergyCost } from './energy';
import { ratePlayer, selectMvp } from './ratings';
import { starComposureBonus, starFatigueMultiplier } from './stars';
import { ATTRIBUTE_BALANCE as B } from './matchBalance';
import { rollInjury, type InjuryRiskContext } from './injuries';
import type { Club } from './types';
import type { DetailedEvent, DetailedMatch, LivePlayer, LiveTeam, MatchCommand, MatchOptions, SetPieceTakers, Side, Zone } from './detailedTypes';

// attributes-1: regras novas opt-in. Nenhum cálculo de events-1/legacy é alterado.
const otherSide = (side: Side): Side => side === 'home' ? 'away' : 'home';
const active = (team: LiveTeam) => team.lineup.flatMap(id => id ? [team.players[id]] : []);
const field = (team: LiveTeam) => active(team).filter(p => p.player.position !== 'GK');
function manualTaker(s: DetailedMatch, team: LiveTeam, kind: keyof SetPieceTakers): LivePlayer | undefined {
  if (s.setPieceContext?.rules !== 'ux-stadium-setpieces-1') return undefined;
  const id = team.setPieceTakers?.[kind];
  if (!id || !Object.hasOwn(team.players, id)) return undefined;
  const player = team.players[id];
  return player.status === 'playing' && team.lineup.includes(id) ? player : undefined;
}
function validateSetPieceTakers(team: LiveTeam, takers: SetPieceTakers) {
  if (!takers || typeof takers !== 'object' || Array.isArray(takers)
    || Object.keys(takers).some(key => !['penalty', 'freeKick', 'corner'].includes(key))
    || Object.values(takers).some(id => id !== undefined && id !== null && (typeof id !== 'string' || !Object.hasOwn(team.players, id)))) {
    throw new Error('Cobradores inválidos: selecione jogadores do próprio clube ou automático.');
  }
}
const slot = (p: LivePlayer, team: LiveTeam) => tacticalSlots(team.tactics)[p.slot!];
const effective = (p: LivePlayer): PlayerAttributes => {
  const attributes = getEffectivePlayerAttributes(p.player, p.energy, true, p.medical);
  const bonus = starComposureBonus(p.player.starStatus ?? 'none');
  if (!bonus) return attributes;
  // Consistency/poise only: no global strength or reputation multiplier, no extra RNG.
  return { ...attributes, passe: Math.min(99, attributes.passe * (1 + bonus)), visaoDeJogo: Math.min(99, attributes.visaoDeJogo * (1 + bonus)) };
};
const mix = (a: PlayerAttributes, weights: Partial<Record<AttributeName, number>>) => Object.entries(weights).reduce((sum, [key, weight]) => sum + a[key as AttributeName] * weight, 0);
const pressureAbility = (p: LivePlayer) => mix(effective(p), { marcacao: .25, desarme: .25, velocidade: .15, explosao: .15, folego: .20 });
const defensiveAbility = (p: LivePlayer) => mix(effective(p), { marcacao: .4, desarme: .4, forca: .2 });
const creativeAbility = (p: LivePlayer) => mix(effective(p), { armacao: .3, visaoDeJogo: .3, passe: .25, drible: .15 });
const buildAbility = (p: LivePlayer) => mix(effective(p), { saidaDeBola: .4, passe: .35, visaoDeJogo: .25 });
const wideAbility = (p: LivePlayer) => mix(effective(p), { velocidade: .20, explosao: .15, drible: .25, cruzamento: .4 });
const stat = (s: DetailedMatch, side: Side) => side === 'home' ? s.result.homeStats : s.result.awayStats;
/** Probabilidade condicional de conversão, não xG; recebe atributos já efetivos. */
export function shotConversionProbability(attacker: PlayerAttributes, keeper: PlayerAttributes | null, delivery: NonNullable<DetailedEvent['delivery']>, quality: number): number {
  const attacking = delivery === 'penalty' ? attacker.cobrancaDePenalti : delivery === 'directFreeKick' ? attacker.cobrancaDeFalta : delivery === 'header' || delivery === 'crossFreeKick' ? mix(attacker, { cabeceio: .65, forca: .35 }) : mix(attacker, { finalizacao: .7, explosao: .3 });
  const keeping = !keeper ? 10 : delivery === 'penalty' ? mix(keeper, { defesaDePenalti: .7, reflexo: .3 }) : keeper.reflexo;
  return clamp(quality * Math.exp((attacking - keeping) / B.conversionScale), .005, .96);
}
/** Único roll particionado em gol ou desfechos condicionais de não gol. */
export function resolveShotOutcome(conversion: number, block: number, roll: number): 'goal' | 'blocked' | 'save' | 'offTarget' {
  if (roll < conversion) return 'goal';
  const missRoll = (roll - conversion) / (1 - conversion);
  return missRoll < block ? 'blocked' : missRoll < block + .4 * (1 - block) ? 'save' : 'offTarget';
}
function emit(s: DetailedMatch, event: Omit<DetailedEvent, 'id' | 'minute'>) {
  const item: DetailedEvent = { ...event, id: `e${s.result.events.length + 1}`, minute: s.minute };
  s.result.events.push(item); return item;
}
function refresh(s: DetailedMatch) {
  const players = [...Object.values(s.home.players), ...Object.values(s.away.players)];
  for (const p of players) { p.rating = ratePlayer(p.actions, p.player.position); if (p.actions.minutes > 0) s.result.ratings[p.player.id] = p.rating; }
  s.result.mvp = selectMvp(players.map(p => ({ id: p.player.id, position: p.player.position, actions: p.actions })));
}
export function attributeTeamStrength(team: LiveTeam) {
  const players = field(team), shape = tacticalSlots(team.tactics);
  const sector = (test: (y: number) => boolean, score: (p: LivePlayer) => number) => {
    const indices = shape.flatMap((s, i) => s.position !== 'GK' && test(s.y) ? [i] : []);
    return indices.reduce((sum, i) => sum + (team.lineup[i] ? score(team.players[team.lineup[i]!]) : 0), 0) / Math.max(1, indices.length);
  };
  const keeper = active(team).find(p => p.player.position === 'GK');
  return { defense: sector(y => y < 50, defensiveAbility), midfield: sector(y => y >= 35 && y < 78, creativeAbility),
    attack: sector(y => y >= 65, p => effective(p).finalizacao), keeper: keeper ? effective(keeper).reflexo : 10,
    movement: sector(y => y >= 65, p => mix(effective(p), { explosao: .3, velocidade: .2, drible: .2, visaoDeJogo: .3 })),
    buildUp: sector(y => y < 65, buildAbility), count: players.length + (keeper ? 1 : 0) };
}
export function startAttributeMatch(home: Club, away: Club, options: MatchOptions): DetailedMatch {
  const materialize = (club: Club): Club => ({ ...club, players: club.players.map(p => ({ ...p, individualAttributes: { ...getPlayerAttributes(p) } })) });
  const modern = options.tacticalRules === 'manager-career-1';
  if (!modern && [options.homeTactics,options.awayTactics].some(t=>t && hasGridTactics(t))) throw new Error('Grade tática exige regras manager-career-1.');
  const clubs = { home: materialize(home), away: materialize(away) };
  const setup = (side: Side) => {
    const profile = side === 'home' ? options.homeManagerProfile : options.awayManagerProfile;
    const provided = side === 'home' ? options.homeTactics : options.awayTactics;
    const tactics = validateGridTactics(provided ?? (profile ? { ...DEFAULT_TACTICS, gridFormation: profile.preferredFormation, style: profile.preferredStyle, mentality: profile.preferredMentality } : DEFAULT_TACTICS));
    const anchors = formationAnchors(tactics.gridFormation ?? tactics.formation, tactics.anchors);
    const lineup = (side === 'home' ? options.homeLineup : options.awayLineup) ?? autoLineupForFormation(clubs[side].players, anchors, [], options.initialEnergy);
    const slots = gridSlots(tactics.gridFormation ?? tactics.formation, anchors);
    if (lineup.length !== 11 || new Set(lineup).size !== 11 || lineup.some((id, i) => {
      const p = clubs[side].players.find(player => player.id === id);
      return !p || (p.position === 'GK') !== (slots[i].position === 'GK');
    })) throw new Error('Escale onze jogadores diferentes, com goleiro na âncora de gol.');
    // O construtor histórico valida goleiro no slot zero; não conhece a grade.
    const bootstrap = [...lineup], keeper = slots.findIndex(item => item.position === 'GK');
    [bootstrap[0], bootstrap[keeper]] = [bootstrap[keeper], bootstrap[0]];
    return { tactics, lineup: [...lineup], bootstrap, profile };
  };
  const setups = modern ? { home: setup('home'), away: setup('away') } : undefined;
  const s = createRoster(clubs.home, clubs.away, setups ? { ...options, homeTactics: DEFAULT_TACTICS, awayTactics: DEFAULT_TACTICS, homeLineup: setups.home.bootstrap, awayLineup: setups.away.bootstrap } : options);
  if (setups) {
    s.tacticalRules = 'manager-career-1';
    for (const side of ['home', 'away'] as const) {
      const initial = setups[side], team = s[side];
      team.tactics = initial.tactics; team.lineup = initial.lineup;
      for (const p of Object.values(team.players)) { const index = team.lineup.indexOf(p.player.id); p.slot = index < 0 ? null : index; }
      if (initial.profile) team.managerProfile = structuredClone(initial.profile);
      team.aiReaction = { goals: 0, reds: 0, critical: [], lastMinute: 0 };
    }
  }
  if (options.medicalContext?.rules === 'staff-injuries-1') {
    s.medicalContext = structuredClone(options.medicalContext);
    for (const team of [s.home, s.away]) for (const p of Object.values(team.players)) {
      p.medical = { sacrifice: s.medicalContext.players[p.player.id]?.sacrifice ?? false };
    }
  }
  if (options.setPieceContext?.rules === 'ux-stadium-setpieces-1') {
    s.setPieceContext = structuredClone(options.setPieceContext);
    for (const side of ['home', 'away'] as const) {
      const takers = options.setPieceContext[side];
      if (takers) s[side].setPieceTakers = structuredClone(takers);
    }
  }
  s.simulationModel = 'attributes-1'; s.result.simulationModel = 'attributes-1'; s.sequenceCount = 0;
  const strength = (t: LiveTeam) => { const a = attributeTeamStrength(t); return Math.round((a.defense + a.midfield + a.attack + a.keeper) * 25) / 100; };
  s.result.context = { ...(options.competitionId ? { competitionId: options.competitionId } : {}), homeStrength: strength(s.home), awayStrength: strength(s.away) };
  for (const side of ['home', 'away'] as const) Object.assign(stat(s, side), { blockedShots: 0, offensiveRecoveries: 0 });
  return s;
}
function managerCommand(s: DetailedMatch, side: Side, command: MatchCommand) {
  const team = s[side];
  if (command.type === 'tactics') {
    let tactics = validateGridTactics(command.tactics);
    if (command.moveSlot) tactics = { ...tactics, anchors: moveAnchor(tactics.gridFormation ?? tactics.formation, tactics.anchors, command.moveSlot.slot, command.moveSlot.anchorId) };
    const slots = tacticalSlots(tactics);
    if (team.lineup.some((id, i) => id && (team.players[id].player.position === 'GK') !== (slots[i].position === 'GK'))) throw new Error('Movimento incompatível com a função de goleiro.');
    team.tactics = tactics;
    return emit(s, { type: 'tactics', teamId: team.id, tactics: structuredClone(tactics), reason: 'decision' });
  }
  const outgoing = team.players[command.outgoingId], incoming = team.players[command.incomingId];
  if (team.substitutions >= 5) throw new Error('Limite de cinco substituições atingido.');
  const medicalSlot = s.medicalContext && outgoing?.status === 'substituted' && outgoing.medical?.substitutionPending ? outgoing.medical.injuredSlot : undefined;
  const medicalSwap = medicalSlot !== undefined && Number.isInteger(medicalSlot) && medicalSlot >= 0 && medicalSlot < team.lineup.length && team.lineup[medicalSlot] === null;
  if (!outgoing || (!medicalSwap && (outgoing.status !== 'playing' || outgoing.slot === null || team.lineup[outgoing.slot] !== outgoing.player.id)) || !incoming || incoming.status !== 'bench'
    || s.medicalContext && (incoming.energy <= 0 || incoming.medical?.injury || team.lineup.includes(incoming.player.id))) throw new Error('Substituição inválida: jogador ausente, já substituído ou expulso.');
  const index = medicalSwap ? medicalSlot! : outgoing.slot!;
  if ((tacticalSlots(team.tactics)[index].position === 'GK') !== (incoming.player.position === 'GK')) throw new Error('Substituição incompatível com a função de goleiro.');
  outgoing.status = 'substituted'; outgoing.slot = null;
  if (medicalSwap) outgoing.medical!.substitutionPending = false;
  else outgoing.leftAt = s.minute;
  incoming.status = 'playing'; incoming.slot = index; incoming.enteredAt = s.minute;
  team.lineup[index] = incoming.player.id; team.substitutions++;
  // Energia efetiva do banco é preservada; a troca não cura fadiga.
  return emit(s, { type: 'substitution', teamId: team.id, playerId: outgoing.player.id, otherPlayerId: incoming.player.id });
}
export function attributeDecision(s: DetailedMatch, side: Side, command: MatchCommand): DetailedMatch {
  if (command.type === 'tactics' && command.setPieceTakers !== undefined) {
    if (s.setPieceContext?.rules !== 'ux-stadium-setpieces-1') throw new Error('Cobradores manuais exigem regras ux-stadium-setpieces-1.');
    if (side !== 'home' && side !== 'away') throw new Error('Lado inválido.');
    if (s.status === 'finished') throw new Error('A partida já terminou.');
    validateSetPieceTakers(s[side], command.setPieceTakers);
    s = cloneStep(s);
    s[side].setPieceTakers = structuredClone(command.setPieceTakers);
  }
  if (s.tacticalRules === 'manager-career-1' || s.medicalContext && command.type === 'substitute') {
    if (side !== 'home' && side !== 'away') throw new Error('Lado inválido.');
    if (s.status === 'finished') throw new Error('A partida já terminou.');
    const next = cloneStep(s), event = managerCommand(next, side, command);
    next.decisions.push({ minute: s.minute, side, command: structuredClone(command) });
    const point = next.result.momentumByMinute[next.minute - 1];
    if (point) point.eventIds.push(event.id);
    refresh(next); return next;
  }
  if (command.type === 'tactics' && (command.moveSlot || hasGridTactics(command.tactics))) throw new Error('Grade tática exige regras manager-career-1.');
  const next = rosterDecision(s, side, command);
  if (command.type === 'substitute') next[side].players[command.incomingId].energy = s[side].players[command.incomingId].energy;
  refresh(next); return next;
}
function ai(s: DetailedMatch, side: Side) {
  if (s.tacticalRules === 'manager-career-1') return;
  const team = s[side]; if (!team.ai || s.minute % 5 !== 0) return;
  const margin = (s.result.homeGoals - s.result.awayGoals) * (side === 'home' ? 1 : -1);
  if (s.minute >= 70) {
    const mentality = margin < 0 ? s.minute >= 85 ? 'ultraAttacking' : 'attacking' : margin > 0 ? 'defensive' : 'balanced';
    if (mentality !== team.tactics.mentality) {
      team.tactics = { ...team.tactics, mentality };
      emit(s, { type: 'tactics', teamId: team.id, tactics: { ...team.tactics } });
    }
  }
  if (s.minute < 55 || team.substitutions >= 5) return;
  const tired = field(team).filter(p => p.energy < 65).sort((a, b) => a.energy - b.energy || a.player.id.localeCompare(b.player.id))[0];
  if (!tired) return;
  const target = slot(tired, team).position;
  const score = (p: LivePlayer) => calculatePositionalOverall(effective(p), target);
  const reserves = Object.values(team.players).filter(p => p.status === 'bench' && p.player.position !== 'GK' && score(p) > score(tired) + 1).sort((a, b) =>
    score(b) - score(a) || a.player.id.localeCompare(b.player.id));
  const input = reserves[0]; if (!input) return;
  const index = tired.slot!; tired.leftAt = s.minute; tired.status = 'substituted'; tired.slot = null;
  input.enteredAt = s.minute; input.status = 'playing'; input.slot = index;
  // Reserva conserva a energia entre rodadas, não ganha recuperação fictícia.
  team.lineup[index] = input.player.id; team.substitutions++;
  emit(s, { type: 'substitution', teamId: team.id, playerId: tired.player.id, otherPlayerId: input.player.id });
}
// Política determinística: habilidade altera antecedência/seleção, nunca atributos,
// conversão ou RNG. Sinais novos furam o cooldown periódico no mesmo minuto.
function reactiveCoach(s: DetailedMatch, side: Side, medicalSignal = false) {
  const team = s[side]; if (!team.ai) return;
  const skill = clamp(team.managerProfile?.tacticalSkill ?? 50, 0, 100);
  const threshold = 30 + skill * .12;
  const critical = active(team).filter(p => p.energy <= threshold).map(p => p.player.id).sort();
  const goals = s.result.homeGoals + s.result.awayGoals;
  const reds = s.result.homeStats.redCards + s.result.awayStats.redCards;
  const previous = team.aiReaction ?? { goals: 0, reds: 0, critical: [], lastMinute: 0 };
  const goalSignal = goals !== previous.goals, redSignal = reds !== previous.reds;
  const conditionSignal = critical.some(id => !previous.critical.includes(id));
  const periodic = s.minute % 5 === 0 && s.minute - previous.lastMinute >= 3 + Math.floor((100 - skill) / 34);
  if (!goalSignal && !redSignal && !conditionSignal && !periodic && !medicalSignal) return;
  const margin = (s.result.homeGoals - s.result.awayGoals) * (side === 'home' ? 1 : -1);
  const shortHanded = active(team).length < active(s[otherSide(side)]).length;
  const philosophy = team.managerProfile;
  let mentality: TacticalMentality = philosophy?.preferredMentality ?? 'balanced';
  let style: Tactics['style'] = philosophy?.preferredStyle ?? 'buildUp';
  const urgency = s.minute >= 65 - Math.round(skill / 20);
  if (shortHanded) { mentality = margin < 0 && urgency ? 'balanced' : 'defensive'; style = 'counter'; }
  else if (margin < 0) {
    mentality = s.minute >= 85 ? 'ultraAttacking' : 'attacking';
    if (urgency) style = philosophy?.preferredStyle === 'longBall' ? 'longBall' : 'highPress';
  } else if (margin > 0) {
    mentality = s.minute >= 60 ? 'defensive' : 'balanced';
    if (s.minute >= 75) style = 'counter';
  }
  if (mentality !== team.tactics.mentality || style !== team.tactics.style) managerCommand(s, side, { type: 'tactics', tactics: { ...team.tactics, mentality, style } });
  if (team.substitutions < 5) {
    const eligible = active(team).filter(p => p.energy <= threshold || s.minute >= 55 && p.player.position !== 'GK' && p.energy < 65);
    eligible.sort((a, b) => a.energy - b.energy || a.player.id.localeCompare(b.player.id));
    const slots = gridSlots(team.tactics.gridFormation ?? team.tactics.formation, team.tactics.anchors);
    for (const outgoing of eligible) {
      const target = slots[outgoing.slot!].roleAlias;
      const score = (p: LivePlayer) => calculatePositionalOverall(effective(p), target);
      const candidates = Object.values(team.players).filter(p => p.status === 'bench' && (p.player.position === 'GK') === (outgoing.player.position === 'GK') && p.energy > outgoing.energy + 5 && score(p) > score(outgoing) + 1);
      candidates.sort((a, b) => score(b) - score(a) || a.player.id.localeCompare(b.player.id));
      if (!candidates.length) continue;
      managerCommand(s, side, { type: 'substitute', outgoingId: outgoing.player.id, incomingId: candidates[0].player.id });
      break;
    }
  }
  team.aiReaction = { goals, reds, critical: active(team).filter(p => p.energy <= threshold).map(p => p.player.id).sort(), lastMinute: s.minute };
}
/** One roll per causal contact or consumed effort-minute; absent context uses no RNG. */
function medicalExposure(s: DetailedMatch, team: LiveTeam, p: LivePlayer, cause: InjuryRiskContext['cause'], rng: () => number, context: Partial<DetailedEvent> = {}) {
  const medical = s.medicalContext;
  if (!medical || p.status !== 'playing' || p.slot === null) return;
  const staff = medical.clubs[team.id] ?? { prevention: 0, recovery: 0, loadControl: 0 };
  const history = medical.players[p.player.id] ?? { restDays: 4, recentInjuries: 0, sacrifice: false };
  const injury = rollInjury(p.player.id, team.id, medical.date, {
    ...staff, ...history, energy: p.energy, age: p.player.age,
    intensity: tacticalModifiers(team.tactics).stamina, cause,
  }, rng, `${medical.fixtureId}:injury:${s.result.events.length + 1}:${p.player.id}`);
  if (!injury) return;
  const index = p.slot;
  p.medical = { sacrifice: history.sacrifice, injury: { ...injury }, injuredSlot: index, substitutionPending: true };
  team.lineup[index] = null; p.slot = null; p.status = 'substituted'; p.leftAt = s.minute;
  emit(s, { ...context, type: 'injury', teamId: team.id, playerId: p.player.id, injury, description: 'Lesão exige saída do atleta.' });
}
function medicalReplacements(s: DetailedMatch, side: Side): boolean {
  const team = s[side];
  const pending = Object.values(team.players).filter(p => p.medical?.substitutionPending);
  if (!team.ai) return pending.length > 0;
  for (const p of pending) {
    const index = p.medical!.injuredSlot!;
    const target = tacticalSlots(team.tactics)[index];
    const candidates = Object.values(team.players).filter(candidate => candidate.status === 'bench' && candidate.energy > 0 && !candidate.medical?.injury
      && (candidate.player.position === 'GK') === (target.position === 'GK'));
    const score = (candidate: LivePlayer) => calculatePositionalOverall(effective(candidate), target.position);
    candidates.sort((a, b) => score(b) - score(a) || a.player.id.localeCompare(b.player.id));
    if (team.substitutions < 5 && candidates.length) managerCommand(s, side, { type: 'substitute', outgoingId: p.player.id, incomingId: candidates[0].player.id });
    else p.medical!.substitutionPending = false;
  }
  return pending.length > 0;
}
function cloneStep(s: DetailedMatch): DetailedMatch {
  const team = (t: LiveTeam): LiveTeam => ({ ...t, tactics: { ...t.tactics, ...(t.tactics.anchors ? { anchors: [...t.tactics.anchors] } : {}) }, ...(t.aiReaction ? { aiReaction: { ...t.aiReaction, critical: [...t.aiReaction.critical] } } : {}), lineup: [...t.lineup], players: Object.fromEntries(Object.entries(t.players).map(([id, p]) => [id, { ...p, actions: { ...p.actions }, ...(p.medical ? { medical: { ...p.medical, ...(p.medical.injury ? { injury: { ...p.medical.injury } } : {}) } } : {}) }])) });
  return { ...s, home: team(s.home), away: team(s.away), possession: s.possession ? { ...s.possession } : undefined,
    result: { ...s.result, homeStats: { ...s.result.homeStats }, awayStats: { ...s.result.awayStats }, events: [...s.result.events], momentumByMinute: s.tacticalRules === 'manager-career-1' || s.medicalContext ? s.result.momentumByMinute.map(point => ({ ...point, eventIds: [...point.eventIds] })) : [...s.result.momentumByMinute], ratings: { ...s.result.ratings } }, decisions: [...s.decisions] };
}
export function stepAttributeMinute(state: DetailedMatch): DetailedMatch {
  if (state.status === 'paused') return state;
  if (state.status === 'finished' || state.minute >= state.endMinute) throw new Error('A partida já terminou.');
  const s = cloneStep(state); s.minute++;
  const rng = () => { const next = randomStep(s.rngState); s.rngState = next.state; return next.value; };
  const weighted = (list: LivePlayer[], score: (p: LivePlayer) => number): LivePlayer => {
    if (!list.length) throw new Error('Nenhum atleta disponível.');
    const weights = list.map(p => Math.max(1, score(p)) ** 2), total = weights.reduce((a, b) => a + b, 0);
    let roll = rng() * total;
    for (let i = 0; i < list.length; i++) { roll -= weights[i]; if (roll <= 0) return list[i]; }
    return list[list.length - 1];
  };
  const spend = (p: LivePlayer, action: 'press' | 'sprint' | 'tackle') => { p.energy = Math.max(0, p.energy - actionEnergyCost(p.player, action) * starFatigueMultiplier(p.player.starStatus ?? 'none')); };
  const danger: Record<Side, number> = { home: 0, away: 0 }, time: Record<Side, number> = { home: 0, away: 0 };
  ai(s, 'home'); ai(s, 'away');
  const played = { home: new Set(active(s.home)), away: new Set(active(s.away)) };
  for (let episode = 0; episode < B.sequences; episode++) {
    s.sequenceCount = (s.sequenceCount ?? 0) + 1; const sequenceId = `s${s.sequenceCount}`;
    for (const side of ['home', 'away'] as const) for (const p of active(s[side])) played[side].add(p);
    let side: Side = s.possession?.side ?? (rng() < clamp(.5 + (attributeTeamStrength(s.home).midfield - attributeTeamStrength(s.away).midfield) / 260 + (s.neutral ? 0 : .018), .15, .85) ? 'home' : 'away');
    let zone: Zone = s.possession?.zone ?? 'defensive';
    let restart = s.possession?.restart, transition = s.possession?.transition ?? false;
    if (!field(s[side]).length || !field(s[otherSide(side)]).length) { s.possession = undefined; time[side]++; continue; }
    let recoverer: LivePlayer | undefined, high = false;
    // Uma pressão é disputa contra a saída adversária, não sorteio de território.
    const pressingTeam = s[otherSide(side)], pm = tacticalModifiers(pressingTeam.tactics);
    const firstLine = field(pressingTeam).filter(p => slot(p, pressingTeam).y >= 50);
    if (!restart && zone === 'defensive' && firstLine.length && rng() < B.pressAttempt * pm.pressure) {
      const presser = weighted(firstLine, pressureAbility), builders = active(s[side]).filter(p => slot(p, s[side]).y < 50);
      const builder = weighted(builders.length ? builders : field(s[side]), buildAbility);
      spend(presser, 'press');
      const win = clamp(B.pressWin + (pressureAbility(presser) - buildAbility(builder)) / B.pressScale + (pm.pressure - 1) * .6, .015, .70);
      if (rng() < win) { side = otherSide(side); zone = 'attacking'; recoverer = presser; high = true; transition = true; }
    }
    const team = s[side], rival = s[otherSide(side)], mod = tacticalModifiers(team.tactics), rm = tacticalModifiers(rival.tactics);
    const ownStrength = attributeTeamStrength(team), rivalStrength = attributeTeamStrength(rival);
    recoverer ??= weighted(field(team), p => zone === 'attacking' ? pressureAbility(p) : defensiveAbility(p));
    const context = { sequenceId, zone, phase: restart ? 'restart' as const : 'recovery' as const };
    emit(s, { ...context, type: 'recovery', teamId: team.id, playerId: recoverer.player.id, description: restart ? 'Reinício da partida.' : high ? 'Pressão da primeira linha recupera a bola.' : 'Controle após disputa.' });
    if (high) {
      recoverer.actions.interceptions++; stat(s, side).offensiveRecoveries!++;
      emit(s, { ...context, type: 'interception', teamId: team.id, playerId: recoverer.player.id, description: 'Interceptação alta força contra-ataque curto.' });
    }
    time[side]++; danger[side] += 2;
    // Saída/tiro de meta/posse do goleiro e faltas longe da área colocam a bola
    // em jogo; não conferem cobrança perigosa nem imunidade a faltas na área.
    if (restart === 'kickoff' || restart === 'goalKick' || restart === 'keeperHold' || restart === 'freeKick' && zone !== 'attacking') restart = undefined;
    const turnover = () => {
      emit(s, { type: 'turnover', teamId: team.id, sequenceId, zone, phase: 'progression' });
      s.possession = { side: otherSide(side), zone: zone === 'defensive' ? 'attacking' : zone === 'attacking' ? 'defensive' : 'midfield', transition: true };
    };
    const foul = (): boolean => {
      if (rng() >= B.foul * rm.fouls * rm.pressure) return false;
      const culprit = weighted(field(rival), defensiveAbility); spend(culprit, 'tackle');
      const st = stat(s, otherSide(side)); st.fouls++;
      emit(s, { type: 'foul', teamId: rival.id, playerId: culprit.player.id, sequenceId, zone, phase: 'progression', description: 'Falta ao disputar a bola.' });
      const card = rng();
      if (card < .20) {
        if (card >= .006) { culprit.actions.yellowCards++; st.yellowCards++; emit(s, { type: 'yellow', teamId: rival.id, playerId: culprit.player.id, sequenceId, zone, phase: 'progression' }); }
        if (card < .006 || culprit.actions.yellowCards >= 2) {
          culprit.actions.redCards++; st.redCards++; rival.lineup[culprit.slot!] = null; culprit.slot = null; culprit.status = 'sentOff'; culprit.leftAt = s.minute;
          emit(s, { type: 'red', teamId: rival.id, playerId: culprit.player.id, sequenceId, zone, phase: 'progression', reason: card < .006 ? 'directRed' : 'secondYellow' });
        }
      }
      if (s.medicalContext) {
        if (field(team).length) medicalExposure(s, team, weighted(field(team), p => effective(p).drible), 'contact', rng, { sequenceId, zone, phase: 'progression' });
      } else if (rng() < .002 && field(team).length) {
        const victim = weighted(field(team), p => effective(p).drible);
        victim.energy = Math.max(0, victim.energy - 8);
        emit(s, { type: 'injury', teamId: team.id, playerId: victim.player.id, sequenceId, zone, phase: 'progression', description: 'Pancada leve reduz condição física; jogador continua apto.' });
      }
      const penalty = zone === 'attacking' && rng() < B.penaltyFromAttackingFoul;
      s.possession = { side, zone, transition: false, restart: penalty ? 'penalty' : 'freeKick' };
      return true;
    };
    let creator: LivePlayer | undefined, failed = false;
    while (zone !== 'attacking') {
      if (foul()) { failed = true; break; }
      const build = zone === 'defensive', direct = team.tactics.style === 'longBall';
      const passers = active(team).filter(p => build ? slot(p, team).y < 50 : slot(p, team).y >= 35 && slot(p, team).y < 78);
      const count = direct ? 1 : ['possession', 'tikiTaka'].includes(team.tactics.style) ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const passer = weighted(passers.length ? passers : field(team), build ? buildAbility : creativeAbility); creator = passer;
        const line = field(rival).filter(p => !build || slot(p, rival).y >= 45);
        const defender = weighted(line.length ? line : field(rival), build ? pressureAbility : defensiveAbility);
        const attack = build ? buildAbility(passer) : mix(effective(passer), { passe: .5, armacao: .2, visaoDeJogo: .3 });
        const resist = build ? pressureAbility(defender) : defensiveAbility(defender);
        const completed = rng() < clamp(B.pass + (attack - resist) / 300 + (mod.accuracy - 1) * .5 - (rm.pressure - 1) * .12, .40, .97);
        passer.actions.passesAttempted++; stat(s, side).passesAttempted++; time[side] += .45;
        if (completed) { passer.actions.passesCompleted++; stat(s, side).passesCompleted++; }
        emit(s, { type: 'pass', teamId: team.id, playerId: passer.player.id, sequenceId, zone, phase: 'progression', completed });
        if (!completed) {
          defender.actions.interceptions++; spend(defender, build ? 'press' : 'tackle');
          emit(s, { type: 'interception', teamId: rival.id, playerId: defender.player.id, sequenceId, zone: build ? 'attacking' : 'midfield', phase: 'recovery' });
          turnover(); failed = true; break;
        }
      }
      if (failed) break;
      const carrier = creator!, defender = weighted(field(rival), defensiveAbility);
      const carry = mix(effective(carrier), { drible: .4, velocidade: .2, explosao: .2, passe: .2 });
      spend(carrier, 'sprint'); spend(defender, 'tackle');
      if (rng() > clamp(B.progression + (carry - defensiveAbility(defender)) / 330 - (direct ? 0 : (rm.pressure - 1) * .2) + (ownStrength.count - rivalStrength.count) * .04, .30, .96)) {
        defender.actions.tackles++;
        emit(s, { type: 'tackle', teamId: rival.id, playerId: defender.player.id, sequenceId, zone: 'midfield', phase: 'recovery' });
        turnover(); failed = true; break;
      }
      zone = build && !direct ? 'midfield' : 'attacking'; danger[side] += 5;
      emit(s, { type: 'progression', teamId: team.id, playerId: carrier.player.id, sequenceId, zone, phase: 'progression' });
    }
    if (failed) continue;
    // Não refazer falta sobre uma cobrança já concedida.
    if (!restart && foul()) continue;
    const setPiece = restart === 'corner' || restart === 'freeKick' || restart === 'penalty';
    const lateral = restart === 'corner' || (restart === 'freeKick' && rng() < .5) || (!setPiece && rng() < .35);
    let delivery: NonNullable<DetailedEvent['delivery']> = restart === 'penalty' ? 'penalty' : restart === 'freeKick' ? lateral ? 'crossFreeKick' : 'directFreeKick' : lateral ? 'header' : 'openPlay';
    const directShot = delivery === 'penalty' || delivery === 'directFreeKick';
    const attackers = field(team).filter(p => slot(p, team).y >= 65);
    const shotScore = (p: LivePlayer) => {
      const a = effective(p);
      return delivery === 'penalty' ? a.cobrancaDePenalti : delivery === 'directFreeKick' ? a.cobrancaDeFalta : lateral ? mix(a, { cabeceio: .65, forca: .35 }) : mix(a, { finalizacao: .7, explosao: .3 });
    };
    const manualShooter = directShot ? manualTaker(s, team, delivery === 'penalty' ? 'penalty' : 'freeKick') : undefined;
    const manualCreator = restart === 'corner' || delivery === 'crossFreeKick' ? manualTaker(s, team, 'corner') : undefined;
    const finishers = restart === 'corner' ? field(team) : attackers.length ? attackers : field(team);
    const manualFinishers = manualCreator ? finishers.filter(p => p !== manualCreator) : finishers;
    const shooter = manualShooter ?? (directShot ? [...active(team)].sort((a, b) => shotScore(b) - shotScore(a) || a.player.id.localeCompare(b.player.id))[0]
      : weighted(manualFinishers.length ? manualFinishers : active(team).filter(p => p !== manualCreator), shotScore));
    const creators = field(team).filter(p => p !== shooter && slot(p, team).y >= 35);
    const availableCreators = creators.length ? creators : field(team).filter(p => p !== shooter);
    creator = manualCreator ?? (directShot || !availableCreators.length ? undefined : weighted(availableCreators, p => lateral ? mix(effective(p), { cruzamento: .65, visaoDeJogo: .35 }) : creativeAbility(p)));
    const skill = creator ? lateral ? wideAbility(creator) : creativeAbility(creator) : 65;
    let volume = B.creation * mod.volume * clamp(1 + (skill - rivalStrength.defense) / 200, .45, 1.7) * (ownStrength.count / 11) ** 2;
    if (team.tactics.style === 'counter') volume *= .7;
    if (team.tactics.mentality === 'ultraDefensive') volume *= .58;
    if (setPiece) volume = restart === 'penalty' ? 1 : .40;
    if (high) volume = Math.min(.8, volume * 1.7);
    if (rng() >= volume) { s.possession = undefined; continue; }
    if (creator && lateral) spend(creator, 'sprint'); spend(shooter, 'sprint');
    const counter = high || transition && (team.tactics.style === 'counter' || rm.exposure > 1.08);
    const attackType = restart === 'rebound' ? 'rebound' : setPiece ? 'setPiece' : counter ? 'counter' : 'positional';
    let quality = B.quality + rng() * B.qualityRange + (skill - rivalStrength.defense) / 1500;
    if (lateral) quality += (mix(effective(shooter), { cabeceio: .6, forca: .4 }) - rivalStrength.defense) / 1600;
    quality *= mod.quality * rm.exposure;
    if (counter) quality += .09 + Math.max(0, rm.exposure - 1) * .4;
    if (['possession', 'tikiTaka'].includes(team.tactics.style) && rival.tactics.style === 'lowBlock') quality *= .8;
    quality = delivery === 'penalty' ? .76 : delivery === 'directFreeKick' ? .07 + rng() * .04 : clamp(quality, .04, .65);
    const keeper = active(rival).find(p => p.player.position === 'GK');
    const conversion = shotConversionProbability(effective(shooter), keeper ? effective(keeper) : null, delivery, quality);
    const roll = rng(), block = directShot ? 0 : clamp(.17 + (rivalStrength.defense - skill) / 700, .05, .32);
    const outcome = resolveShotOutcome(conversion, block, roll);
    const goal = outcome === 'goal', blocked = outcome === 'blocked';
    const onTarget = goal || outcome === 'save';
    const st = stat(s, side); st.shots++; st.xg += quality; if (quality >= .23) st.bigChances++;
    if (onTarget) { st.onTarget++; shooter.actions.shotsOnTarget++; }
    else if (blocked) st.blockedShots!++; else { st.offTarget++; shooter.actions.shotsOffTarget++; }
    if (!goal && quality >= .23) shooter.actions.bigChancesMissed++;
    if (creator) {
      creator.actions.keyPasses++; creator.actions.xgCreated = (creator.actions.xgCreated ?? 0) + quality;
      creator.actions.passesAttempted++; creator.actions.passesCompleted++; st.passesAttempted++; st.passesCompleted++;
      emit(s, { type: 'pass', teamId: team.id, playerId: creator.player.id, sequenceId, zone, phase: 'creation', completed: true, description: lateral ? 'Cruzamento cria a chance aérea.' : 'Passe decisivo rompe a defesa.' });
    }
    if (goal) {
      if (side === 'home') s.result.homeGoals++; else s.result.awayGoals++;
      shooter.actions.goals++; shooter.actions.xgConverted = (shooter.actions.xgConverted ?? 0) + quality;
      if (creator) creator.actions.assists++;
      for (const p of active(rival)) p.actions.goalsConceded++;
    } else if (onTarget) { stat(s, otherSide(side)).saves++; if (keeper) { keeper.actions.saves++; if (quality >= .18) keeper.actions.difficultSaves++; } }
    emit(s, { type: goal ? 'goal' : 'shot', teamId: team.id, playerId: shooter.player.id, ...(goal && creator ? { assistId: creator.player.id } : {}), sequenceId, zone, phase: 'finish', quality, outcome, onTarget, attackType, delivery,
      description: `${delivery === 'penalty' ? 'Pênalti' : delivery === 'directFreeKick' ? 'Cobrança direta de falta' : lateral ? 'Finalização aérea' : 'Finalização'}: ${goal ? 'gol' : blocked ? 'bloqueada' : onTarget ? 'defesa' : 'fora'}.` });
    danger[side] += 10 + quality * 75;
    s.possession = { side: otherSide(side), zone: goal ? 'midfield' : 'defensive', transition: false, restart: goal ? 'kickoff' : onTarget ? 'keeperHold' : 'goalKick' };
    if (blocked) s.possession = { side: otherSide(side), zone: 'defensive', transition: true };
    if (!goal && (blocked || onTarget) && delivery !== 'penalty') {
      const roll = rng();
      if (roll < (blocked ? .36 : .22)) {
        st.corners++; emit(s, { type: 'corner', teamId: team.id, sequenceId, zone, phase: 'restart' });
        s.possession = { side, zone: 'attacking', transition: false, restart: 'corner' };
      } else if (onTarget && roll < .32) s.possession = { side, zone: 'attacking', transition: false, restart: 'rebound' };
    }
  }
  for (const side of ['home', 'away'] as const) {
    const st = stat(s, side); st.possessionUnits += time[side] / Math.max(1, time.home + time.away); st.possession = st.possessionUnits / s.minute * 100;
    st.passAccuracy = st.passesAttempted ? st.passesCompleted / st.passesAttempted * 100 : 0;
    for (const p of played[side]) {
      const intensity = tacticalModifiers(s[side].tactics).stamina;
      // Load control only trims the elevated component, not baseline stamina or action costs.
      const loadControl = s.medicalContext?.clubs[s[side].id]?.loadControl ?? 0;
      const controlledIntensity = s.medicalContext ? intensity - Math.max(0, intensity - 1) * .15 * clamp(loadControl, 0, 99) / 99 : intensity;
      p.actions.minutes++; p.energy = Math.max(0, p.energy - minuteEnergyCost(p.player, controlledIntensity, p.actions.minutes) * starFatigueMultiplier(p.player.starStatus ?? 'none'));
      if (!p.actions.goalsConceded) p.actions.cleanSheetMinutes++;
      if (s.medicalContext) medicalExposure(s, s[side], p, 'effort', rng);
    }
  }
  const medicalSignal = { home: false, away: false };
  if (s.medicalContext) for (const side of ['home', 'away'] as const) medicalSignal[side] = medicalReplacements(s, side);
  if (s.tacticalRules === 'manager-career-1' && s.minute < s.endMinute) { reactiveCoach(s, 'home', medicalSignal.home); reactiveCoach(s, 'away', medicalSignal.away); }
  s.result.momentumByMinute.push({ minute: s.minute, value: Math.round(clamp(danger.home - danger.away, -100, 100)) || 0, eventIds: s.result.events.filter(e => e.minute === s.minute).map(e => e.id) });
  refresh(s);
  if (s.minute === s.endMinute) { s.status = 'finished'; s.result.homeStats.xg = Math.round(s.result.homeStats.xg * 1000) / 1000; s.result.awayStats.xg = Math.round(s.result.awayStats.xg * 1000) / 1000; }
  return s;
}
