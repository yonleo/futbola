import type { Player, Position } from './types';

export type StarLevel = 'none' | 'yellow' | 'red';

export interface PlayerStarState {
  level: StarLevel;
  belowSeasons: number;
  redDeclineSeasons: number;
}

/** One consolidated annual record per player, across all competitions/clubs. */
export interface AnnualPerformance {
  playerId: string;
  clubId: string;
  position: Position;
  appearances: number;
  leagueAppearances: number;
  leagueMatches: number;
  averageRating: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  saves: number;
  tackles: number;
  interceptions: number;
  keyPasses: number;
  mvps: number;
  /** Already weighted by actual competition exposure by the caller, in 0..10. */
  prestigeWeightedRating: number;
  /** Non-negative individual contribution to titles; not merely club titles. */
  titleContribution: number;
  /** Explicit global-only evidence from actual national-team appearances. */
  internationalAppearances?: number;
  name?: string;
}

/** IDs only: no references to mutable source players or performance records. */
export interface AnnualAwards {
  /** Ordered by sector: up to 1 GK, 4 CB/FB, 3 MF and 3 FW; never backfilled. */
  teamOfYear: string[];
  topScorer: string | null;
  topAssister: string | null;
  bestGoalkeeper: string | null;
  bestDefender: string | null;
  bestMidfielder: string | null;
  worldPlayer: string | null;
}

export interface SourceStarFlags {
  star?: boolean;
  world_class?: boolean;
}

export interface StarCompetition {
  prestige: number;
  reach: 'domestic' | 'continental' | 'world';
}

type Sector = 'GK' | 'DEF' | 'MF' | 'FW';
type MentorPlayer = Pick<Player, 'id' | 'age' | 'position'>;

function sector(position: Position): Sector {
  switch (position) {
    case 'GK': return 'GK';
    case 'CB': case 'FB': return 'DEF';
    case 'MF': return 'MF';
    case 'FW': return 'FW';
    default: throw new Error('Posição inválida para estrelas.');
  }
}

function nonNegative(value: number, label: string, integer = false): void {
  if (!Number.isFinite(value) || value < 0 || (integer && !Number.isInteger(value))) {
    throw new Error(`Valor inválido para estrelas: ${label}.`);
  }
}

function rating(value: number, label: string): void {
  nonNegative(value, label);
  if (value > 10) throw new Error(`Nota fora de 0..10: ${label}.`);
}

function validateState(state: PlayerStarState): void {
  if (state.level !== 'none' && state.level !== 'yellow' && state.level !== 'red') {
    throw new Error('Nível de estrela inválido.');
  }
  nonNegative(state.belowSeasons, 'belowSeasons', true);
  nonNegative(state.redDeclineSeasons, 'redDeclineSeasons', true);
}

function validatePerformance(performance: AnnualPerformance): void {
  sector(performance.position);
  const counts = [
    'appearances', 'leagueAppearances', 'leagueMatches', 'goals', 'assists',
    'cleanSheets', 'saves', 'tackles', 'interceptions', 'keyPasses', 'mvps',
  ] as const;
  for (const key of counts) nonNegative(performance[key], key, true);
  rating(performance.averageRating, 'averageRating');
  rating(performance.prestigeWeightedRating, 'prestigeWeightedRating');
  nonNegative(performance.titleContribution, 'titleContribution');
  if(performance.internationalAppearances!==undefined){nonNegative(performance.internationalAppearances,'internationalAppearances',true);if(performance.internationalAppearances>performance.appearances)throw new Error('Participação internacional inconsistente.');}
  if (performance.leagueAppearances > performance.leagueMatches
    || performance.leagueAppearances > performance.appearances
    || performance.cleanSheets > performance.appearances
    || performance.mvps > performance.appearances) {
    throw new Error(`Participação anual inconsistente: ${performance.playerId}.`);
  }
}

function sortedPlayers<T extends Pick<Player, 'id'>>(players: readonly T[]): T[] {
  const sorted = [...players].sort((a, b) => compareIds(a.id, b.id));
  for (let index = 0; index < sorted.length; index += 1) {
    if (!sorted[index]!.id || (index > 0 && sorted[index - 1]!.id === sorted[index]!.id)) {
      throw new Error('ID de jogador vazio ou repetido nas estrelas.');
    }
  }
  return sorted;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Only explicit source flags confer initial status. Player.traits is an untyped
 * string list, not a documented flag vocabulary: neither it nor overall/age is
 * interpreted. The optional per-ID adapter is useful for external source flags;
 * supplied flags replace that player's inline flags, and world_class wins.
 */
export function initializePlayerStars(
  players: readonly (Player & SourceStarFlags)[],
  sourceFlags: Readonly<Record<string, SourceStarFlags>> = {},
): Record<string, PlayerStarState> {
  return Object.fromEntries(sortedPlayers(players).map(player => {
    const flags = Object.hasOwn(sourceFlags, player.id) ? sourceFlags[player.id]! : player;
    const level: StarLevel = flags.world_class === true ? 'red' : flags.star === true ? 'yellow' : 'none';
    return [player.id, { level, belowSeasons: 0, redDeclineSeasons: 0 }];
  }));
}

function goodSeason(performance: AnnualPerformance | undefined): boolean {
  return performance !== undefined && performance.leagueMatches > 0
    && performance.leagueAppearances / performance.leagueMatches >= 0.6
    && performance.averageRating >= 7.35;
}

/**
 * Provisional award quorum: actual appearances in at least 60% of the declared
 * league schedule. With no league, only actual participation can be checked
 * (the contract has no cup-match denominator). Zero-game players never rank.
 * This quorum is distinct from the league-specific yellow-star requirement.
 */
function awardEligible(performance: AnnualPerformance): boolean {
  return performance.appearances > 0
    && performance.appearances >= Math.max(1, Math.ceil(performance.leagueMatches * 0.6));
}

/** Small, bounded per-appearance contributions complement the average rating. */
function positionalScore(performance: AnnualPerformance): number {
  const games = performance.appearances;
  const clean = Math.min(1, performance.cleanSheets / games);
  switch (sector(performance.position)) {
    case 'GK':
      return performance.averageRating + 0.6 * clean + Math.min(0.6, 0.08 * performance.saves / games);
    case 'DEF':
      return performance.averageRating + 0.3 * clean
        + Math.min(0.5, (performance.tackles + performance.interceptions) * 0.07 / games);
    case 'MF':
      return performance.averageRating
        + Math.min(0.5, performance.keyPasses * 0.1 / games)
        + Math.min(0.4, (performance.goals + performance.assists) * 0.3 / games);
    case 'FW':
      return performance.averageRating
        + Math.min(0.8, (performance.goals * 0.6 + performance.assists * 0.3) / games);
  }
}

function rank(
  performances: readonly AnnualPerformance[],
  score: (performance: AnnualPerformance) => number,
): AnnualPerformance[] {
  return [...performances].sort((a, b) => score(b) - score(a) || compareIds(a.playerId, b.playerId));
}

/**
 * Pure annual evaluation. Missing records count as below-standard seasons;
 * the caller must invoke this only for a completed season, not a partial year.
 * Existing stars do not have to win another award every year to remain stars.
 * An existing red first becomes yellow after two consecutive poor seasons;
 * its yellow-loss counter restarts then, so it cannot disappear in that step.
 * No age gate, RNG, mutation, migration, match effect or financial effect.
 */
export function evaluateAnnualStars(
  players: readonly Player[],
  previous: Readonly<Record<string, PlayerStarState>>,
  performances: readonly AnnualPerformance[],
  competitions: readonly StarCompetition[],
): { stars: Record<string, PlayerStarState>; awards: AnnualAwards } {
  const roster = sortedPlayers(players);
  const ids = new Set(roster.map(player => player.id));
  const records = new Map<string, AnnualPerformance>();
  for (const performance of performances) {
    if (!ids.has(performance.playerId) || records.has(performance.playerId)) {
      throw new Error(`Registro anual desconhecido ou repetido: ${performance.playerId}.`);
    }
    validatePerformance(performance);
    records.set(performance.playerId, performance);
  }
  for (const competition of competitions) {
    nonNegative(competition.prestige, 'competition.prestige');
    if (competition.prestige > 1000) throw new Error('Prestígio fora de 0..1000.');
    if (!['domestic', 'continental', 'world'].includes(competition.reach)) {
      throw new Error('Alcance de competição inválido para estrelas.');
    }
  }
  const eligible = performances.filter(awardEligible);
  const best = (candidates: readonly AnnualPerformance[]) => rank(candidates, positionalScore);
  const keepers = best(eligible.filter(player => sector(player.position) === 'GK'));
  const defenders = best(eligible.filter(player => sector(player.position) === 'DEF'));
  const midfielders = best(eligible.filter(player => sector(player.position) === 'MF'));
  const forwards = best(eligible.filter(player => sector(player.position) === 'FW'));
  const awards: AnnualAwards = {
    teamOfYear: [
      ...keepers.slice(0, 1), ...defenders.slice(0, 4),
      ...midfielders.slice(0, 3), ...forwards.slice(0, 3),
    ].map(player => player.playerId),
    topScorer: rank(eligible.filter(player => player.goals > 0), player => player.goals)[0]?.playerId ?? null,
    topAssister: rank(eligible.filter(player => player.assists > 0), player => player.assists)[0]?.playerId ?? null,
    bestGoalkeeper: keepers[0]?.playerId ?? null,
    bestDefender: defenders[0]?.playerId ?? null,
    bestMidfielder: midfielders[0]?.playerId ?? null,
    worldPlayer: null,
  };
  const distinctions = [
    ...awards.teamOfYear, awards.topScorer, awards.topAssister,
    awards.bestGoalkeeper, awards.bestDefender, awards.bestMidfielder,
  ].filter((id): id is string => id !== null);
  const distinguished = new Set(distinctions);
  const awardCount = new Map<string, number>();
  for (const id of distinctions) awardCount.set(id, (awardCount.get(id) ?? 0) + 1);
  // prestigeWeightedRating already reflects exposure; competition prestige must
  // not be applied again. The secondary components are deliberately bounded.
  const worldScore = (player: AnnualPerformance) => player.prestigeWeightedRating
    + Math.min(0.6, player.mvps / player.appearances * 1.2)
    + Math.min(0.8, player.titleContribution * 0.2)
    + Math.min(0.6, (awardCount.get(player.playerId) ?? 0) * 0.15)
    + Math.min(0.3, (player.goals + player.assists + player.keyPasses * 0.1
      + player.tackles * 0.05 + player.interceptions * 0.05 + player.saves * 0.05) / player.appearances * 0.2);
  const internationalUniverse = competitions.some(competition => competition.reach !== 'domestic') || performances.some(p=>(p.internationalAppearances??0)>0);
  awards.worldPlayer = internationalUniverse ? rank(eligible, worldScore)[0]?.playerId ?? null : null;
  if (awards.worldPlayer !== null) distinguished.add(awards.worldPlayer);
  const entries = roster.map(player => {
    const old = Object.hasOwn(previous, player.id) ? previous[player.id]! : {
      level: 'none' as const, belowSeasons: 0, redDeclineSeasons: 0,
    };
    validateState(old);
    const good = goodSeason(records.get(player.id));
    const earnsYellow = good && distinguished.has(player.id);
    let next: PlayerStarState;
    if (old.level === 'red') {
      const performance = records.get(player.id);
      const goodRed = performance !== undefined && awardEligible(performance)
        && performance.averageRating >= 7.35;
      const decline = goodRed ? 0 : old.redDeclineSeasons + 1;
      next = decline >= 2
        ? { level: 'yellow', belowSeasons: 0, redDeclineSeasons: 0 }
        : { level: 'red', belowSeasons: 0, redDeclineSeasons: decline };
    } else if (old.level === 'yellow') {
      const below = good ? 0 : old.belowSeasons + 1;
      next = below >= 2
        ? { level: 'none', belowSeasons: 0, redDeclineSeasons: 0 }
        : { level: 'yellow', belowSeasons: below, redDeclineSeasons: 0 };
    } else {
      next = { level: earnsYellow ? 'yellow' : 'none', belowSeasons: 0, redDeclineSeasons: 0 };
    }
    // International presence authorizes only this year's world winner. Unlike
    // yellow qualification, this title does not require domestic league games.
    // It does not remove existing reds, nor demote them for another winner.
    if (internationalUniverse && awards.worldPlayer === player.id) {
      next = { level: 'red', belowSeasons: 0, redDeclineSeasons: 0 };
    }
    return [player.id, next] as const;
  });
  return { stars: Object.fromEntries(entries), awards };
}

/** Same-club membership is the caller's responsibility. Best mentor only. */
export function mentorshipMultiplier(
  young: MentorPlayer,
  mentors: readonly { player: MentorPlayer; level: StarLevel; eligible?: boolean }[],
): 1 | 1.08 | 1.15 {
  if (young.age > 22 || !Number.isFinite(young.age) || young.age < 0) return 1;
  const youngSector = sector(young.position);
  let multiplier: 1 | 1.08 | 1.15 = 1;
  for (const mentor of mentors) {
    if (mentor.eligible === false || mentor.player.id === young.id || !Number.isFinite(mentor.player.age)
      || mentor.player.age < 25 || sector(mentor.player.position) !== youngSector) continue;
    if (mentor.level === 'red') return 1.15;
    if (mentor.level === 'yellow') multiplier = 1.08;
  }
  return multiplier;
}

/** Provisional relative commercial/reputation input; never applied globally. */
export function starOffFieldMultiplier(level: StarLevel): 1 | 1.08 | 1.15 {
  return level === 'red' ? 1.15 : level === 'yellow' ? 1.08 : 1;
}

export function starComposureBonus(level: StarLevel): 0 | 0.025 | 0.055 {
  return level === 'red' ? 0.055 : level === 'yellow' ? 0.025 : 0;
}

export function starFatigueMultiplier(level: StarLevel): 1 | 0.99 | 0.98 {
  return level === 'red' ? 0.98 : level === 'yellow' ? 0.99 : 1;
}
