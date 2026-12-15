import { autoLineup } from './game';
import { clamp, randomStep } from './random';
import { DEFAULT_TACTICS, FORMATIONS, effectiveAttribute, tacticalModifiers, validateTactics } from './tactics';
import { emptyPlayerActions, ratePlayer, selectMvp } from './ratings';
import type { Club } from './types';
import type { DetailedEvent, DetailedMatch, DetailedStats, LivePlayer, LiveTeam, MatchCommand, MatchOptions, PitchPlayer, Side } from './detailedTypes';
export type { DetailedMatch, DetailedResult, MatchCommand, MatchOptions, MomentumPoint } from './detailedTypes';

const opponent = (side: Side): Side => side === 'home' ? 'away' : 'home';
const statsOf = (state: DetailedMatch, side: Side) => side === 'home' ? state.result.homeStats : state.result.awayStats;
const active = (team: LiveTeam) => team.lineup.flatMap(id => id ? [team.players[id]] : []);
const emptyStats = (): DetailedStats => ({ possession: 50, possessionUnits: 0, shots: 0, onTarget: 0, offTarget: 0, bigChances: 0, xg: 0, corners: 0, fouls: 0, yellowCards: 0, redCards: 0, saves: 0, passesAttempted: 0, passesCompleted: 0, passAccuracy: 0 });
function teamState(club: Club, ids: string[], tactics: LiveTeam['tactics'], ai: boolean, energy: Record<string, number>): LiveTeam {
  const slots = FORMATIONS[tactics.formation];
  if (new Set(club.players.map(player => player.id)).size !== club.players.length) throw new Error('IDs duplicados no elenco.');
  if (ids.length !== 11 || new Set(ids).size !== 11 || ids.some(id => !club.players.some(player => player.id === id))) throw new Error('Escale onze jogadores diferentes do clube.');
  const players: LiveTeam['players'] = {};
  for (const player of club.players) {
    const slot = ids.indexOf(player.id);
    if (slot >= 0 && ((slots[slot].position === 'GK') !== (player.position === 'GK'))) throw new Error('Use um goleiro no gol e jogadores de linha nas demais funções.');
    const initial = energy[player.id] ?? 100;
    if (!Number.isFinite(initial) || initial < 0 || initial > 100) throw new Error('Energia inicial inválida.');
    players[player.id] = { player: structuredClone(player), energy: initial, status: slot >= 0 ? 'playing' : 'bench', slot: slot < 0 ? null : slot, enteredAt: slot < 0 ? null : 0, leftAt: null, actions: emptyPlayerActions(), rating: slot >= 0 ? 6.2 : 6 };
  }
  return { id: club.id, tactics: structuredClone(tactics), lineup: [...ids], players, substitutions: 0, ai };
}
export function startDetailedMatch(home: Club, away: Club, options: MatchOptions): DetailedMatch {
  if (home.id === away.id) throw new Error('Mandante e visitante devem ser diferentes.');
  if (home.players.some(player => away.players.some(other => other.id === player.id))) throw new Error('IDs de atletas devem ser únicos na partida.');
  if (!Number.isInteger(options.seed) || options.seed < 0 || options.seed > 4294967295) throw new Error('Seed deve ser uint32.');
  const rng = randomStep(options.seed);
  return { stateVersion: 2, engineVersion: 'detailed-1', minute: 0, endMinute: 93 + Math.floor(rng.value * 5), rngState: rng.state, neutral: options.neutral ?? false, status: 'playing',
    home: teamState(home, options.homeLineup ?? autoLineup(home), validateTactics(options.homeTactics ?? DEFAULT_TACTICS), options.homeAI ?? false, options.initialEnergy ?? {}),
    away: teamState(away, options.awayLineup ?? autoLineup(away), validateTactics(options.awayTactics ?? DEFAULT_TACTICS), options.awayAI ?? true, options.initialEnergy ?? {}),
    result: { homeGoals: 0, awayGoals: 0, homeStats: emptyStats(), awayStats: emptyStats(), events: [], seed: options.seed, momentumByMinute: [], ratings: {}, mvp: null }, decisions: [] };
}
export function pauseMatch(state: DetailedMatch): DetailedMatch {
  return state.status === 'finished' ? state : { ...state, status: 'paused' };
}
export function resumeMatch(state: DetailedMatch): DetailedMatch {
  return state.status === 'finished' ? state : { ...state, status: 'playing' };
}
function addEvent(state: DetailedMatch, event: Omit<DetailedEvent, 'id' | 'minute'>) {
  const item: DetailedEvent = { ...event, id: `e${state.result.events.length + 1}`, minute: state.minute };
  state.result.events.push(item);
  // Decisões entre ticks pertencem ao instante atual, inclusive substituições no intervalo.
  const point = state.result.momentumByMinute[state.minute - 1];
  if (point) point.eventIds.push(item.id);
}
function applyCommandMutable(state: DetailedMatch, side: Side, command: MatchCommand) {
  const team = state[side];
  if (command.type === 'tactics') {
    const tactics = validateTactics(command.tactics);
    team.tactics = structuredClone(tactics);
    addEvent(state, { teamId: team.id, type: 'tactics', tactics: structuredClone(tactics) });
  } else {
    const outgoing = team.players[command.outgoingId], incoming = team.players[command.incomingId];
    if (team.substitutions >= 5) throw new Error('Limite de cinco substituições atingido.');
    if (!outgoing || outgoing.status !== 'playing' || outgoing.slot === null || !incoming || incoming.status !== 'bench') throw new Error('Substituição inválida: jogador ausente, já substituído ou expulso.');
    const slot = outgoing.slot;
    const keeperSlot = FORMATIONS[team.tactics.formation][slot].position === 'GK';
    if (keeperSlot !== (incoming.player.position === 'GK')) throw new Error('Substituição incompatível com a função de goleiro.');
    outgoing.status = 'substituted'; outgoing.slot = null; outgoing.leftAt = state.minute;
    incoming.status = 'playing'; incoming.slot = slot; incoming.enteredAt = state.minute;
    incoming.energy = 100; // Regra deste motor: reserva entra com energia cheia.
    team.lineup[slot] = incoming.player.id;
    team.substitutions++;
    addEvent(state, { teamId: team.id, type: 'substitution', playerId: outgoing.player.id, otherPlayerId: incoming.player.id });
  }
}
export function applyMatchDecision(state: DetailedMatch, side: Side, command: MatchCommand): DetailedMatch {
  if (side !== 'home' && side !== 'away') throw new Error('Lado inválido.');
  if (state.status === 'finished') throw new Error('A partida já terminou.');
  const next = structuredClone(state);
  applyCommandMutable(next, side, command);
  next.decisions.push({ minute: state.minute, side, command: structuredClone(command) });
  return next;
}
export function pitchPlayers(team: LiveTeam): PitchPlayer[] {
  return team.lineup.flatMap((id, index) => id ? [{ ...FORMATIONS[team.tactics.formation][index], id, energy: team.players[id].energy, rating: team.players[id].rating }] : []);
}
export function teamStrength(team: LiveTeam) {
  const players = active(team), slots = FORMATIONS[team.tactics.formation];
  const attr = (player: LivePlayer, key: keyof LivePlayer['player']['attributes']) => effectiveAttribute(player.player.attributes[key], player.energy, player.player.position === slots[player.slot!].position);
  const sector = (test: (y: number) => boolean, key: keyof LivePlayer['player']['attributes']) => {
    const indices = slots.flatMap((slot, i) => slot.position !== 'GK' && test(slot.y) ? [i] : []);
    // Divide pelo número previsto de funções: uma expulsão realmente deixa um espaço vazio.
    return indices.reduce((sum, i) => sum + (team.lineup[i] ? attr(team.players[team.lineup[i]!], key) : 0), 0) / Math.max(1, indices.length);
  };
  const goalkeeper = players.find(player => slots[player.slot!].position === 'GK');
  return { midfield: sector(y => y >= 35 && y < 78, 'passing'), defense: sector(y => y < 50, 'defending'), attack: sector(y => y >= 65, 'finishing'), keeper: goalkeeper ? attr(goalkeeper, 'goalkeeping') : 10, count: players.length };
}
function aiDecisions(state: DetailedMatch, side: Side) {
  const team = state[side];
  if (!team.ai) return;
  const margin = side === 'home' ? state.result.homeGoals - state.result.awayGoals : state.result.awayGoals - state.result.homeGoals;
  if (state.minute >= 75 && state.minute % 5 === 0) {
    const mentality = margin > 0 ? 'defensive' : margin < 0 ? state.minute >= 85 ? 'ultraAttacking' : 'attacking' : 'balanced';
    if (mentality !== team.tactics.mentality) applyCommandMutable(state, side, { type: 'tactics', tactics: { ...team.tactics, mentality } });
  }
  if (state.minute >= 55 && state.minute <= 85 && state.minute % 5 === 0 && team.substitutions < 5) {
    const tired = active(team).filter(player => player.player.position !== 'GK').sort((a, b) => a.energy - b.energy || a.player.id.localeCompare(b.player.id));
    for (const outgoing of tired) {
      if (outgoing.energy > 77) break;
      const candidates = Object.values(team.players).filter(player => player.status === 'bench' && player.player.position !== 'GK').sort((a, b) => Number(b.player.position === outgoing.player.position) - Number(a.player.position === outgoing.player.position) || b.player.overall - a.player.overall || a.player.id.localeCompare(b.player.id));
      if (candidates[0]) { applyCommandMutable(state, side, { type: 'substitute', outgoingId: outgoing.player.id, incomingId: candidates[0].player.id }); break; }
    }
  }
}
function updateRatings(state: DetailedMatch) {
  const players = [...Object.values(state.home.players), ...Object.values(state.away.players)];
  for (const player of players) {
    player.rating = ratePlayer(player.actions, player.player.position);
    if (player.enteredAt !== null) state.result.ratings[player.player.id] = player.rating;
  }
  state.result.mvp = selectMvp(players.map(player => ({ id: player.player.id, position: player.player.position, actions: player.actions })));
}
export function stepMinute(state: DetailedMatch): DetailedMatch {
  if (state.status === 'paused') return state;
  if (state.status === 'finished' || state.minute >= state.endMinute) throw new Error('A partida já terminou.');
  const next = structuredClone(state);
  next.minute++;
  const rng = () => { const roll = randomStep(next.rngState); next.rngState = roll.state; return roll.value; };
  const pick = (list: LivePlayer[]) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
  for (const side of ['home', 'away'] as const) aiDecisions(next, side);
  const h = teamStrength(next.home), a = teamStrength(next.away);
  const hm = tacticalModifiers(next.home.tactics), am = tacticalModifiers(next.away.tactics);
  const possession = clamp(.5 + (h.midfield - a.midfield) / 260 + (hm.possession - am.possession) * .32 + (h.count - a.count) * .025 + (next.neutral ? 0 : .018), .15, .85);
  const minuteShare = clamp(possession + (rng() - .5) * .18, .1, .9);
  const danger: Record<Side, number> = { home: 0, away: 0 };
  for (const side of ['home', 'away'] as const) {
    const team = next[side], other = next[opponent(side)], stats = statsOf(next, side);
    const ownStrength = side === 'home' ? h : a, otherStrength = side === 'home' ? a : h;
    const modifiers = side === 'home' ? hm : am, otherModifiers = side === 'home' ? am : hm;
    const share = side === 'home' ? minuteShare : 1 - minuteShare;
    const playing = active(team), outfield = playing.filter(player => player.player.position !== 'GK');
    stats.possessionUnits += share;
    stats.possession = stats.possessionUnits / next.minute * 100;
    const attempts = Math.max(0, Math.round((3 + rng() * 5) * modifiers.passes * share * 2 * ownStrength.count / 11));
    const passingRate = clamp(.72 + (ownStrength.midfield - 60) / 280 + (modifiers.accuracy - 1) * .35 - (otherModifiers.pressure - 1) * .08, .45, .96);
    for (let pass = 0; pass < attempts && outfield.length; pass++) {
      const passer = pick(outfield);
      passer.actions.passesAttempted++; stats.passesAttempted++;
      if (rng() < passingRate) { passer.actions.passesCompleted++; stats.passesCompleted++; }
    }
    stats.passAccuracy = stats.passesAttempted ? 100 * stats.passesCompleted / stats.passesAttempted : 0;
    // Recuperações e erros são ações de jogadores, não bônus aleatórios na nota final.
    if (outfield.length && rng() < .28 * otherModifiers.volume) {
      const defender = pick(outfield), interception = rng() < .5;
      if (interception) defender.actions.interceptions++; else defender.actions.tackles++;
      addEvent(next, { teamId: team.id, playerId: defender.player.id, type: interception ? 'interception' : 'tackle' });
    }
    let error = false;
    const defenders = active(other).filter(player => player.player.position === 'CB' || player.player.position === 'FB');
    if (defenders.length && rng() < .016 * otherModifiers.exposure) {
      const culprit = pick(defenders); culprit.actions.errors++; error = true;
      addEvent(next, { teamId: other.id, playerId: culprit.player.id, type: 'error' });
    }
    const attacks = Math.max(0, Math.round((rng() * 3 + .3) * share * 2 * modifiers.pressure));
    danger[side] = share * 20 + attacks * 8;
    const chance = clamp(.125 * Math.exp((ownStrength.attack - otherStrength.defense) / 110) * modifiers.volume * otherModifiers.exposure * (.6 + share * .8) * (ownStrength.count / 11) * (side === 'home' && !next.neutral ? 1.08 : 1), .015, .42);
    if (outfield.length && rng() < chance) {
      const attackers = outfield.filter(player => FORMATIONS[team.tactics.formation][player.slot!].y >= 60);
      const shooter = pick(attackers.length ? attackers : outfield);
      const quality = clamp((.035 + rng() * .18 + (ownStrength.attack - otherStrength.defense) / 1000 + (error ? .12 : 0)) * modifiers.quality, .015, .65);
      // Fadiga/adequação já entram no setor que cria a qualidade: não descontar de novo.
      const shotAttribute = shooter.player.attributes.finishing;
      const goalProbability = clamp(quality * Math.exp((shotAttribute - otherStrength.keeper) / 180), .01, .7);
      const roll = rng();
      const goal = roll < goalProbability, onTarget = roll < Math.max(.34, goalProbability);
      stats.shots++; stats.xg += goalProbability;
      if (quality >= .23) stats.bigChances++;
      if (onTarget) { stats.onTarget++; shooter.actions.shotsOnTarget++; }
      else { stats.offTarget++; shooter.actions.shotsOffTarget++; }
      if (!goal && quality >= .23) shooter.actions.bigChancesMissed++;
      let assist: LivePlayer | undefined;
      const creators = outfield.filter(player => player.player.id !== shooter.player.id);
      if (creators.length && rng() < .72) { assist = pick(creators); assist.actions.keyPasses++; }
      if (goal) {
        if (side === 'home') next.result.homeGoals++; else next.result.awayGoals++;
        shooter.actions.goals++;
        if (assist) assist.actions.assists++;
        for (const player of active(other)) player.actions.goalsConceded++;
      } else if (onTarget) {
        statsOf(next, opponent(side)).saves++;
        const keeper = active(other).find(player => player.slot === 0);
        if (keeper) { keeper.actions.saves++; if (goalProbability >= .18) keeper.actions.difficultSaves++; }
      }
      addEvent(next, { teamId: team.id, playerId: shooter.player.id, type: goal ? 'goal' : 'shot', quality: goalProbability, onTarget, ...(goal && assist ? { assistId: assist.player.id } : {}) });
      danger[side] += 18 + goalProbability * 75 + (goal ? 20 : 0);
      if (!goal && rng() < .25) { stats.corners++; addEvent(next, { teamId: team.id, type: 'corner' }); }
    }
    if (outfield.length && rng() < .14 * modifiers.fouls * (1.3 - share * .5)) {
      const culprit = pick(outfield); stats.fouls++;
      addEvent(next, { teamId: team.id, playerId: culprit.player.id, type: 'foul' });
      const card = rng();
      if (card < .035 || (card < .26 && culprit.actions.yellowCards >= 1)) {
        if (card >= .035) { culprit.actions.yellowCards++; stats.yellowCards++; addEvent(next, { teamId: team.id, type: 'yellow', playerId: culprit.player.id }); }
        culprit.actions.redCards++; stats.redCards++;
        team.lineup[culprit.slot!] = null; culprit.slot = null; culprit.status = 'sentOff'; culprit.leftAt = next.minute;
        addEvent(next, { teamId: team.id, type: 'red', playerId: culprit.player.id, reason: card < .035 ? 'directRed' : 'secondYellow' });
      } else if (card < .26) {
        culprit.actions.yellowCards++; stats.yellowCards++;
        addEvent(next, { teamId: team.id, type: 'yellow', playerId: culprit.player.id });
      }
    }
    // A lista no início do minuto inclui quem saiu por cartão durante este passo.
    for (const player of playing) {
      player.actions.minutes++;
      const usage = (.25 + (100 - player.player.attributes.stamina) * .003) * modifiers.stamina * (player.player.position === 'GK' ? .4 : 1);
      player.energy = Math.max(0, player.energy - usage);
    }
  }
  for (const side of ['home', 'away'] as const) {
    const conceded = side === 'home' ? next.result.awayGoals : next.result.homeGoals;
    if (!conceded) for (const player of active(next[side])) player.actions.cleanSheetMinutes++;
  }
  // Momentum deriva apenas de posse/território/ataques/chances deste passo; não sorteia placar.
  next.result.momentumByMinute.push({ minute: next.minute, value: Math.round(clamp(danger.home - danger.away, -100, 100)) || 0, eventIds: next.result.events.filter(event => event.minute === next.minute).map(event => event.id) });
  updateRatings(next);
  if (next.minute === next.endMinute) {
    next.status = 'finished';
    next.result.homeStats.xg = Math.round(next.result.homeStats.xg * 1000) / 1000;
    next.result.awayStats.xg = Math.round(next.result.awayStats.xg * 1000) / 1000;
  }
  return next;
}
export function finishDetailedMatch(state: DetailedMatch): DetailedMatch {
  state = resumeMatch(state);
  while (state.status !== 'finished') state = stepMinute(state);
  return state;
}
