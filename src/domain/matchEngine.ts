import { autoLineup } from './game';
import { clamp, randomStep } from './random';
import { MATCH_BALANCE as B } from './matchBalance';
import { DEFAULT_TACTICS, FORMATIONS, getEffectivePlayerAttributes, tacticalModifiers, validateTactics } from './tactics';
import { emptyPlayerActions, ratePlayer, selectMvp } from './ratings';
import * as legacy from './legacyMatchEngine';
import { startAttributeMatch, stepAttributeMinute, attributeDecision } from './attributeMatchEngine';
import type { Club } from './types';
import type { DetailedEvent, DetailedMatch, DetailedStats, LivePlayer, LiveTeam, MatchCommand, MatchOptions, PitchPlayer, Side, Zone } from './detailedTypes';
export type { DetailedMatch, DetailedResult, MatchCommand, MatchOptions, MomentumPoint } from './detailedTypes';

const opposite = (side: Side): Side => side === 'home' ? 'away' : 'home';
const statsOf = (s: DetailedMatch, side: Side) => side === 'home' ? s.result.homeStats : s.result.awayStats;
const active = (team: LiveTeam) => team.lineup.flatMap(id => id ? [team.players[id]] : []);
const field = (team: LiveTeam) => active(team).filter(p => p.player.position !== 'GK');
const effective = (p: LivePlayer, team: LiveTeam) => getEffectivePlayerAttributes(p.player, p.energy, p.player.position === FORMATIONS[team.tactics.formation][p.slot!].position);
function emit(s: DetailedMatch, event: Omit<DetailedEvent, 'id' | 'minute'>) {
  const item: DetailedEvent = { ...event, id: `e${s.result.events.length + 1}`, minute: s.minute };
  s.result.events.push(item);
  return item;
}
function linkCurrentMinute(s: DetailedMatch, event: DetailedEvent) {
  s.result.momentumByMinute[s.minute - 1]?.eventIds.push(event.id);
}
export function teamStrength(team: LiveTeam) {
  const slots = FORMATIONS[team.tactics.formation];
  const sector = (test: (y: number) => boolean, attribute: 'passing' | 'finishing' | 'defending') => {
    const indices = slots.flatMap((slot, i) => slot.position !== 'GK' && test(slot.y) ? [i] : []);
    return indices.reduce((sum, i) => sum + (team.lineup[i] ? effective(team.players[team.lineup[i]!], team)[attribute] : 0), 0) / Math.max(1, indices.length);
  };
  const keeper = team.lineup[0] ? effective(team.players[team.lineup[0]!], team).goalkeeping : B.missingKeeper;
  return { defense: sector(y => y < 50, 'defending'), midfield: sector(y => y >= 35 && y < 78, 'passing'),
    // Conversion strength is NOT used for the number of attacks or chance quality.
    attack: sector(y => y >= 65, 'finishing'), keeper, count: active(team).length,
    movement: sector(y => y >= 65, 'passing'), buildUp: sector(y => y < 65, 'passing') };
}
export function startDetailedMatch(home: Club, away: Club, options: MatchOptions): DetailedMatch {
  if (options.simulationModel === 'attributes-1') return startAttributeMatch(home, away, options);
  if (options.simulationModel === 'legacy') return legacy.startDetailedMatch(home, away, options);
  if (options.simulationModel !== undefined && options.simulationModel !== 'events-1') throw new Error('Modelo de simulação inválido.');
  // Reuse only validated roster construction, not the legacy simulation loop.
  const state = legacy.startDetailedMatch(home, away, options);
  state.simulationModel = 'events-1'; state.result.simulationModel = 'events-1'; state.sequenceCount = 0;
  state.endMinute = 90 + B.stoppageMin + Math.floor(randomStep(options.seed).value * B.stoppageRange);
  state.home.tactics = validateTactics(options.homeTactics ?? DEFAULT_TACTICS);
  state.away.tactics = validateTactics(options.awayTactics ?? DEFAULT_TACTICS);
  for (const team of [state.home, state.away]) for (const p of Object.values(team.players)) p.actions = emptyPlayerActions();
  state.result.context = { ...(options.competitionId ? { competitionId: options.competitionId } : {}),
    homeStrength: strengthIndex(state.home), awayStrength: strengthIndex(state.away) };
  for (const side of ['home', 'away'] as const) Object.assign(statsOf(state, side), { blockedShots: 0, offensiveRecoveries: 0 });
  return state;
}
function strengthIndex(team: LiveTeam) {
  const s = teamStrength(team); return Math.round((s.defense + s.midfield + s.attack + s.keeper) / 4 * 100) / 100;
}
export const pauseMatch = (s: DetailedMatch): DetailedMatch => s.status === 'finished' ? s : { ...s, status: 'paused' };
export const resumeMatch = (s: DetailedMatch): DetailedMatch => s.status === 'finished' ? s : { ...s, status: 'playing' };
export function pitchPlayers(team: LiveTeam): PitchPlayer[] {
  return team.lineup.flatMap((id, i) => id ? [{ ...FORMATIONS[team.tactics.formation][i], id, energy: team.players[id].energy, rating: team.players[id].rating }] : []);
}
function command(s: DetailedMatch, side: Side, c: MatchCommand) {
  const team = s[side];
  if (c.type === 'tactics') {
    team.tactics = validateTactics(c.tactics);
    return emit(s, { type: 'tactics', teamId: team.id, tactics: { ...team.tactics }, description: 'Mudança tática.' });
  }
  const out = team.players[c.outgoingId], input = team.players[c.incomingId];
  if (team.substitutions >= B.maxSubs) throw new Error('Limite de cinco substituições atingido.');
  if (!out || out.status !== 'playing' || out.slot === null || !input || input.status !== 'bench') throw new Error('Substituição inválida: jogador ausente, já substituído ou expulso.');
  const slot = out.slot;
  if ((slot === 0) !== (input.player.position === 'GK')) throw new Error('Substituição incompatível com a função de goleiro.');
  out.status = 'substituted'; out.slot = null; out.leftAt = s.minute;
  input.status = 'playing'; input.slot = slot; input.enteredAt = s.minute; input.energy = 100;
  team.lineup[slot] = input.player.id; team.substitutions++;
  return emit(s, { type: 'substitution', teamId: team.id, playerId: out.player.id, otherPlayerId: input.player.id, description: 'Substituição.' });
}
export function applyMatchDecision(s: DetailedMatch, side: Side, c: MatchCommand): DetailedMatch {
  if (s.simulationModel === 'attributes-1') return attributeDecision(s, side, c);
  if (s.simulationModel !== 'events-1') return legacy.applyMatchDecision(s, side, c);
  if (side !== 'home' && side !== 'away') throw new Error('Lado inválido.');
  if (s.status === 'finished') throw new Error('A partida já terminou.');
  const next = structuredClone(s); linkCurrentMinute(next, command(next, side, c));
  next.decisions.push({ minute: s.minute, side, command: structuredClone(c) });
  updateRatings(next); return next;
}
function ai(s: DetailedMatch, side: Side, reactive = false) {
  const team = s[side]; if (!team.ai || (!reactive && s.minute % B.aiInterval !== 0)) return;
  const margin = side === 'home' ? s.result.homeGoals - s.result.awayGoals : s.result.awayGoals - s.result.homeGoals;
  const stronger = strengthIndex(team) >= strengthIndex(s[opposite(side)]);
  if (s.minute >= B.aiRiskMinute) {
    const mentality = margin < 0 ? (s.minute >= B.aiAllInMinute ? 'ultraAttacking' : 'attacking') : margin > 0 ? 'defensive' : 'balanced';
    const style = margin > 0 ? (stronger ? 'possession' : 'lowBlock') : team.tactics.style;
    if (mentality !== team.tactics.mentality || style !== team.tactics.style) command(s, side, { type: 'tactics', tactics: { ...team.tactics, mentality, style } });
  }
  if (team.substitutions >= B.maxSubs) return;
  const candidates = field(team).filter(p => p.energy <= B.criticalEnergy || (s.minute >= B.aiSubMinute && p.energy < B.aiSubEnergy) || (s.minute >= B.aiYellowRisk && p.actions.yellowCards > 0));
  candidates.sort((a, b) => a.energy - b.energy || b.actions.yellowCards - a.actions.yellowCards || a.player.id.localeCompare(b.player.id));
  const out = candidates[0]; if (!out) return;
  const reserves = Object.values(team.players).filter(p => p.status === 'bench' && p.player.position !== 'GK');
  reserves.sort((a, b) => Number(b.player.position === out.player.position) - Number(a.player.position === out.player.position) || b.player.overall - a.player.overall || a.player.id.localeCompare(b.player.id));
  if (reserves[0]) command(s, side, { type: 'substitute', outgoingId: out.player.id, incomingId: reserves[0].player.id });
}
function updateRatings(s: DetailedMatch) {
  const players = [...Object.values(s.home.players), ...Object.values(s.away.players)];
  for (const p of players) {
    p.rating = ratePlayer(p.actions, p.player.position);
    if (p.actions.minutes > 0) s.result.ratings[p.player.id] = p.rating;
  }
  s.result.mvp = selectMvp(players.map(p => ({ id: p.player.id, position: p.player.position, actions: p.actions })));
}
// Clone mutable records only. Immutable player data and prior events are shared safely.
function cloneStep(s: DetailedMatch): DetailedMatch {
  const team = (t: LiveTeam): LiveTeam => ({ ...t, tactics: { ...t.tactics }, lineup: [...t.lineup], players: Object.fromEntries(Object.entries(t.players).map(([id, p]) => [id, { ...p, actions: { ...p.actions } }])) });
  return { ...s, home: team(s.home), away: team(s.away), possession: s.possession ? { ...s.possession } : undefined,
    result: { ...s.result, homeStats: { ...s.result.homeStats }, awayStats: { ...s.result.awayStats }, events: [...s.result.events], momentumByMinute: [...s.result.momentumByMinute], ratings: { ...s.result.ratings } }, decisions: [...s.decisions] };
}
export function stepMinute(state: DetailedMatch): DetailedMatch {
  if (state.simulationModel === 'attributes-1') return stepAttributeMinute(state);
  if (state.simulationModel !== 'events-1') return legacy.stepMinute(state);
  if (state.status === 'paused') return state;
  if (state.status === 'finished' || state.minute >= state.endMinute) throw new Error('A partida já terminou.');
  const s = cloneStep(state); s.minute++;
  const rng = () => { const r = randomStep(s.rngState); s.rngState = r.state; return r.value; };
  const pick = (list: LivePlayer[]): LivePlayer => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
  const danger: Record<Side, number> = { home: 0, away: 0 };
  const time: Record<Side, number> = { home: 0, away: 0 };
  for (const side of ['home', 'away'] as const) ai(s, side);
  const played = { home: new Set(active(s.home)), away: new Set(active(s.away)) };
  function turnover(side: Side, zone: Zone, sequenceId: string) {
    emit(s, { type: 'turnover', teamId: s[side].id, sequenceId, zone, phase: 'progression', description: 'Perda de posse na progressão.' });
    s.possession = { side: opposite(side), zone: zone === 'defensive' ? 'attacking' : zone === 'attacking' ? 'defensive' : 'midfield', transition: true };
  }
  function foul(side: Side, zone: Zone, sequenceId: string): boolean {
    // A falta só existe como resultado da disputa/progressão com bola.
    const defenders = field(s[opposite(side)]); if (!defenders.length) return false;
    const mod = tacticalModifiers(s[opposite(side)].tactics);
    if (rng() >= B.foulBase * mod.fouls * mod.pressure) return false;
    const culprit = pick(defenders), st = statsOf(s, opposite(side));
    st.fouls++; emit(s, { type: 'foul', teamId: s[opposite(side)].id, playerId: culprit.player.id, sequenceId, zone, phase: 'progression', description: 'Falta ao disputar a bola.' });
    const roll = rng();
    if (roll < B.directRedGivenFoul || (roll < B.yellowGivenFoul && culprit.actions.yellowCards > 0)) {
      if (roll >= B.directRedGivenFoul) { culprit.actions.yellowCards++; st.yellowCards++; emit(s, { type: 'yellow', teamId: s[opposite(side)].id, playerId: culprit.player.id, sequenceId, zone, phase: 'progression', description: 'Segundo amarelo.' }); }
      culprit.actions.redCards++; st.redCards++; s[opposite(side)].lineup[culprit.slot!] = null; culprit.slot = null; culprit.status = 'sentOff'; culprit.leftAt = s.minute;
      emit(s, { type: 'red', teamId: s[opposite(side)].id, playerId: culprit.player.id, reason: roll < B.directRedGivenFoul ? 'directRed' : 'secondYellow', sequenceId, zone, phase: 'progression', description: 'Expulsão.' });
      ai(s, opposite(side), true);
    } else if (roll < B.yellowGivenFoul) {
      culprit.actions.yellowCards++; st.yellowCards++; emit(s, { type: 'yellow', teamId: s[opposite(side)].id, playerId: culprit.player.id, sequenceId, zone, phase: 'progression', description: 'Cartão amarelo.' });
    }
    if (rng() < B.injuryGivenFoul && field(s[side]).length) {
      const p = pick(field(s[side])); p.energy = Math.max(0, p.energy - B.injuryEnergyLoss);
      emit(s, { type: 'injury', teamId: s[side].id, playerId: p.player.id, sequenceId, zone, phase: 'progression', description: 'Pancada leve reduz condição física; jogador continua apto.' });
      ai(s, side, true);
    }
    s.possession = { side, zone: zone === 'defensive' ? 'midfield' : 'attacking', transition: false, restart: 'freeKick' };
    return true;
  }
  for (let seq = 0; seq < B.sequencesPerMinute; seq++) {
    for (const side of ['home', 'away'] as const) for (const p of active(s[side])) played[side].add(p);
    s.sequenceCount = (s.sequenceCount ?? 0) + 1;
    const sequenceId = `s${s.sequenceCount}`;
    let side: Side;
    if (s.possession) side = s.possession.side;
    else {
      const h = teamStrength(s.home), a = teamStrength(s.away), hm = tacticalModifiers(s.home.tactics), am = tacticalModifiers(s.away.tactics);
      const probability = clamp(.5 + (h.midfield - a.midfield) / B.controlScale + (h.count - a.count) * B.playerCountControl + (hm.possession - am.possession) * B.possessionStyleWeight + (s.neutral ? 0 : B.homeControl), B.controlMin, B.controlMax);
      side = rng() < probability ? 'home' : 'away';
    }
    const team = s[side], other = s[opposite(side)];
    if (!field(team).length) { s.possession = undefined; time[opposite(side)] += 1; continue; }
    const mod = tacticalModifiers(team.tactics), rivalMod = tacticalModifiers(other.tactics);
    let zone: Zone = s.possession?.zone ?? 'defensive';
    const restart = s.possession?.restart;
    const transition = s.possession?.transition ?? false;
    const high = !restart && rng() < clamp(B.highRecoveryBase + (mod.pressure - 1) * B.highRecoveryPressure, B.highRecoveryMin, B.highRecoveryMax);
    if (high) zone = 'attacking';
    const recoverer = pick(field(team));
    if (high) { recoverer.actions.interceptions++; statsOf(s, side).offensiveRecoveries!++; }
    emit(s, { type: 'recovery', teamId: team.id, playerId: recoverer.player.id, sequenceId, zone, phase: restart ? 'restart' : 'recovery', description: restart ? 'Reinício com bola parada ou rebote.' : 'Controle da bola após disputa.' });
    if (high) emit(s, { type: 'interception', teamId: team.id, playerId: recoverer.player.id, sequenceId, zone, phase: 'recovery', description: 'Recuperação no campo ofensivo.' });
    danger[side] += B.momentumRecovery;
    time[side] += 1;
    let creator: LivePlayer | undefined;
    let failed = false;
    while (zone !== 'attacking') {
      if (foul(side, zone, sequenceId)) { failed = true; break; }
      const strength = teamStrength(team), rival = teamStrength(other);
      const direct = team.tactics.style === 'longBall';
      const passes = direct ? B.directPasses : B.passesPerStage + (['possession', 'tikiTaka'].includes(team.tactics.style) ? B.possessionExtraPasses : 0);
      for (let i = 0; i < passes; i++) {
        const list = field(team); if (!list.length) { failed = true; break; }
        const passer = pick(list); creator = passer;
        const passRate = clamp(B.passBase + (effective(passer, team).passing - B.attributeReference) / B.passScale + (mod.accuracy - 1) * B.passAccuracyWeight - (rivalMod.pressure - 1) * B.passPressureCost, B.passMin, B.passMax);
        const completed = rng() < passRate;
        time[side] += B.passDuration;
        passer.actions.passesAttempted++; statsOf(s, side).passesAttempted++;
        if (completed) { passer.actions.passesCompleted++; statsOf(s, side).passesCompleted++; }
        emit(s, { type: 'pass', teamId: team.id, playerId: passer.player.id, completed, sequenceId, zone, phase: 'progression', description: completed ? 'Passe completo.' : 'Passe interceptado.' });
        if (!completed) {
          const defenders = field(other);
          if (defenders.length) { const p = pick(defenders); p.actions.interceptions++; emit(s, { type: 'interception', teamId: other.id, playerId: p.player.id, sequenceId, zone: zone === 'defensive' ? 'attacking' : 'midfield', phase: 'recovery', description: 'Interceptação encerra a construção.' }); }
          turnover(side, zone, sequenceId); failed = true; break;
        }
      }
      if (failed) break;
      const progression = clamp(B.progressionBase + (strength.midfield + strength.buildUp - rival.midfield - rival.defense) / B.progressionScale + (strength.count - rival.count) * B.numericalProgression - (direct ? 0 : (rivalMod.pressure - 1) * B.pressureCost), B.progressionMin, B.progressionMax);
      if (rng() > progression) {
        const p = field(other).length ? pick(field(other)) : undefined;
        if (p) { p.actions.tackles++; emit(s, { type: 'tackle', teamId: other.id, playerId: p.player.id, sequenceId, zone: 'midfield', phase: 'recovery', description: 'Desarme interrompe a progressão.' }); }
        turnover(side, zone, sequenceId); failed = true; break;
      }
      zone = zone === 'defensive' && !direct ? 'midfield' : 'attacking';
      emit(s, { type: 'progression', teamId: team.id, playerId: creator?.player.id ?? recoverer.player.id, sequenceId, zone, phase: 'progression', description: direct ? 'Ligação direta supera a primeira linha.' : 'Progressão para o setor seguinte.' });
      danger[side] += B.momentumProgression;
    }
    if (failed) continue;
    if (foul(side, zone, sequenceId)) continue;
    // Quantity uses passing/build-up/movement, NEVER finishing or club reputation.
    const own = teamStrength(team), rival = teamStrength(other);
    let volume = B.chanceBase * mod.volume * clamp(1 + (own.midfield + own.buildUp - rival.midfield - rival.defense) / B.creationScale, B.creationMin, B.creationMax);
    if (team.tactics.style === 'counter') volume *= B.counterVolume;
    if (team.tactics.mentality === 'ultraDefensive') volume *= B.ultraDefensiveVolume;
    if (restart === 'corner' || restart === 'rebound' || restart === 'freeKick') volume = B.setPieceVolume * mod.volume;
    // Available supporting runners matter independently of attributes; no extra fatigue penalty.
    volume *= (own.count / 11) ** B.numericalCreationExponent;
    if (rng() >= volume) { s.possession = undefined; continue; }
    const shooters = field(team).filter(p => FORMATIONS[team.tactics.formation][p.slot!].y >= 65);
    const shooter = pick(shooters.length ? shooters : field(team));
    const isCounter = transition && (team.tactics.style === 'counter' || rivalMod.exposure > B.counterExposureThreshold);
    const attackType = restart === 'rebound' ? 'rebound' : restart === 'corner' || restart === 'freeKick' ? 'setPiece' : isCounter ? 'counter' : 'positional';
    let quality = B.qualityBase + rng() * B.qualityRange + (own.movement - rival.defense) / B.qualityDefenseScale;
    quality *= mod.quality * rivalMod.exposure;
    if (isCounter) quality += B.counterQuality + Math.max(0, rivalMod.exposure - 1) * B.counterSpaceBonus + (team.tactics.style === 'counter' ? B.specialistCounterBonus : 0);
    if (attackType === 'setPiece') quality += B.setPieceQuality;
    if (['possession', 'tikiTaka'].includes(team.tactics.style) && other.tactics.style === 'lowBlock') quality *= B.lowBlockQuality;
    quality = clamp(quality, B.minXg, B.maxXg);
    const st = statsOf(s, side); st.shots++; st.xg += quality;
    if (quality >= B.bigChanceXg) st.bigChances++;
    // Effective finishing/keeper each enter conversion once; xG remains chance quality.
    const conversion = clamp(quality * Math.exp((effective(shooter, team).finishing - rival.keeper) / B.conversionScale), B.conversionMin, B.conversionMax);
    const goalRoll = rng(), blockProbability = clamp(B.blockBase + (rival.defense - own.movement) / B.blockDefenseScale, B.blockMin, B.blockMax);
    const goal = goalRoll < conversion;
    const blocked = !goal && goalRoll < conversion + blockProbability;
    const onTarget = goal || (!blocked && goalRoll < conversion + blockProbability + B.targetBase * (1 - conversion - blockProbability));
    const outcome = goal ? 'goal' : blocked ? 'blocked' : onTarget ? 'save' : 'offTarget';
    if (onTarget) { st.onTarget++; shooter.actions.shotsOnTarget++; }
    else if (blocked) st.blockedShots!++;
    else { st.offTarget++; shooter.actions.shotsOffTarget++; }
    if (!goal && quality >= B.bigChanceXg) shooter.actions.bigChancesMissed++;
    if (creator?.player.id === shooter.player.id || !creator || creator.status !== 'playing') creator = field(team).find(p => p.player.id !== shooter.player.id);
    if (creator) {
      creator.actions.keyPasses++;
      creator.actions.xgCreated = (creator.actions.xgCreated ?? 0) + quality;
      creator.actions.passesAttempted++; creator.actions.passesCompleted++;
      st.passesAttempted++; st.passesCompleted++;
      emit(s, { type: 'pass', teamId: team.id, playerId: creator.player.id, completed: true, sequenceId, zone: 'attacking', phase: 'creation', description: 'Passe decisivo cria a finalização.' });
    }
    if (goal) {
      if (side === 'home') s.result.homeGoals++; else s.result.awayGoals++;
      shooter.actions.goals++; shooter.actions.xgConverted = (shooter.actions.xgConverted ?? 0) + quality; if (creator) creator.actions.assists++;
      for (const p of active(other)) p.actions.goalsConceded++;
    } else if (onTarget) {
      statsOf(s, opposite(side)).saves++;
      const keeper = other.lineup[0] ? other.players[other.lineup[0]] : undefined;
      if (keeper) { keeper.actions.saves++; if (quality >= B.difficultSaveXg) keeper.actions.difficultSaves++; }
    }
    emit(s, { type: goal ? 'goal' : 'shot', teamId: team.id, playerId: shooter.player.id, ...(goal && creator ? { assistId: creator.player.id } : {}), quality, onTarget, outcome, sequenceId, zone: 'attacking', phase: 'finish', attackType,
      description: goal ? 'Gol após finalização.' : blocked ? 'Finalização bloqueada.' : onTarget ? 'Defesa do goleiro.' : 'Finalização para fora.' });
    danger[side] += B.momentumShot + quality * B.momentumXg;
    // A concluded shot has a football restart, not a fresh neutral possession draw.
    s.possession = { side: opposite(side), zone: goal ? 'midfield' : 'defensive', transition: false,
      restart: goal ? 'kickoff' : onTarget ? 'keeperHold' : 'goalKick' };
    if (blocked) s.possession = { side: opposite(side), zone: 'defensive', transition: true };
    if (!goal && (blocked || onTarget)) {
      const restartRoll = rng();
      if (restartRoll < (blocked ? B.cornerFromBlock : B.cornerFromSave)) {
        st.corners++; emit(s, { type: 'corner', teamId: team.id, sequenceId, zone: 'attacking', phase: 'restart', description: 'Desvio cede escanteio.' });
        s.possession = { side, zone: 'attacking', transition: false, restart: 'corner' };
      } else if (onTarget && restartRoll < B.cornerFromSave + B.reboundFromSave) s.possession = { side, zone: 'attacking', transition: false, restart: 'rebound' };
    }
    if (goal) { ai(s, 'home', true); ai(s, 'away', true); }
  }
  for (const side of ['home', 'away'] as const) {
    const st = statsOf(s, side), mod = tacticalModifiers(s[side].tactics);
    st.possessionUnits += time[side] / Math.max(1, time.home + time.away);
    st.possession = st.possessionUnits / s.minute * 100;
    st.passAccuracy = st.passesAttempted ? st.passesCompleted / st.passesAttempted * 100 : 0;
    for (const p of played[side]) {
      // Each participant is counted once, including reactive entrants; exited players retain their minute.
      p.actions.minutes++;
      const use = (B.staminaBase + (100 - p.player.attributes.stamina) * B.staminaAttributeCost) * mod.stamina * (p.player.position === 'GK' ? B.keeperUsage : 1);
      p.energy = Math.max(0, p.energy - use);
      if (p.actions.goalsConceded === 0) p.actions.cleanSheetMinutes++;
    }
  }
  s.result.momentumByMinute.push({ minute: s.minute, value: Math.round(clamp(danger.home - danger.away, -100, 100)) || 0,
    eventIds: s.result.events.filter(e => e.minute === s.minute).map(e => e.id) });
  updateRatings(s);
  if (s.minute === s.endMinute) {
    s.status = 'finished';
    s.result.homeStats.xg = Math.round(s.result.homeStats.xg * 1000) / 1000;
    s.result.awayStats.xg = Math.round(s.result.awayStats.xg * 1000) / 1000;
  }
  return s;
}
export function finishDetailedMatch(s: DetailedMatch): DetailedMatch {
  s = resumeMatch(s); while (s.status !== 'finished') s = stepMinute(s); return s;
}
