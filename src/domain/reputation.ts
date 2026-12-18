import type { Competition } from './types';
import { clamp } from './random';

export interface ReputationState { value: number; drySeasons: number }
export type ReputationTier = 'Local' | 'Emergente' | 'Médio' | 'Grande' | 'Elite';
export type PrestigeKind =
  | 'superworld' | 'intercontinental' | 'champions' | 'libertadores'
  | 'nationalLeague' | 'nationalCup' | 'secondaryContinental' | 'division2'
  | 'recopa' | 'supercup' | 'regional' | 'division3' | 'division4'
  | 'stateDivision2' | 'derby' | 'challenger' | 'state';
export type CompetitionReach = 'domestic' | 'continental' | 'world';
export interface CompetitionPrestige {
  kind: PrestigeKind;
  value?: number;
  floor?: number;
  topFourBonus?: number;
  reach?: CompetitionReach;
  reputationCeiling?: number;
}

export const PRESTIGE_DEFAULTS: Readonly<Record<PrestigeKind, number>> = Object.freeze({
  superworld: 1000, intercontinental: 950, champions: 850, libertadores: 750,
  nationalLeague: 520, nationalCup: 380, secondaryContinental: 300, division2: 110,
  recopa: 95, supercup: 75, regional: 65, division3: 45, division4: 20,
  stateDivision2: 10, derby: 35, challenger: 50, state: 65,
});

// Structural bridge while Competition receives its optional metadata; no runtime dependency.
type PrestigeCompetition = Competition & { prestige?: CompetitionPrestige };

function bounded(value: number, min: number, max: number, label: string): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} deve estar entre ${min} e ${max}.`);
  }
  return value;
}

function validateState(state: ReputationState): void {
  bounded(state.value, 0, 100, 'Reputação');
  if (!Number.isSafeInteger(state.drySeasons) || state.drySeasons < 0) {
    throw new RangeError('Temporadas sem campanha expressiva devem ser um inteiro não negativo.');
  }
}

function metadata(competition: Competition): CompetitionPrestige | undefined {
  const prestige = (competition as PrestigeCompetition).prestige;
  if (!prestige) return undefined;
  if (!Object.hasOwn(PRESTIGE_DEFAULTS, prestige.kind)) throw new RangeError('Tipo de prestígio inválido.');
  if (prestige.value !== undefined) bounded(prestige.value, 0, 1000, 'Prestígio');
  if (prestige.floor !== undefined) bounded(prestige.floor, 0, 1000, 'Piso de prestígio');
  if (prestige.topFourBonus !== undefined) bounded(prestige.topFourBonus, 0, 1000, 'Bônus dos quatro melhores');
  if (prestige.reputationCeiling !== undefined) bounded(prestige.reputationCeiling, 0, 100, 'Teto de reputação');
  if (prestige.reach !== undefined && !['domestic', 'continental', 'world'].includes(prestige.reach)) {
    throw new RangeError('Alcance da competição inválido.');
  }
  return prestige;
}

/** Only explicit metadata, format and tier identify a competition; names never do. */
function competitionKind(competition: Competition): PrestigeKind {
  const explicit = metadata(competition)?.kind;
  if (explicit) return explicit;
  if (competition.format === 'cup' || competition.format === 'group-knockout' || competition.format === 'league-phase-knockout') return 'nationalCup';
  if (competition.tier === 2) return 'division2';
  if (competition.tier === 3) return 'division3';
  if (competition.tier >= 4) return 'division4';
  return 'nationalLeague';
}

export function reputationTier(value: number): ReputationTier {
  bounded(value, 0, 100, 'Reputação');
  if (value < 25) return 'Local';
  if (value < 45) return 'Emergente';
  if (value < 65) return 'Médio';
  if (value < 83) return 'Grande';
  return 'Elite';
}

export function competitionPrestige(competition: Competition, reputations: Record<string, { value: number }>): number {
  const meta = metadata(competition);
  const kind = competitionKind(competition);
  // An explicit value is a fixed override. Dynamic competitions use floor + top-four bonus.
  if (meta?.value !== undefined) return meta.value;
  const floor = Math.max(kind === 'state' ? PRESTIGE_DEFAULTS.state : 0, meta?.floor ?? PRESTIGE_DEFAULTS[kind]);
  const dynamic = ['nationalLeague', 'division2', 'division3', 'division4', 'state', 'stateDivision2'].includes(kind);
  if (!dynamic) return floor;
  const values = [...new Set(competition.clubIds)]
    .filter(id => Object.hasOwn(reputations, id))
    .map(id => bounded(reputations[id].value, 0, 100, 'Reputação participante'))
    .sort((a, b) => b - a).slice(0, 4);
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  return Math.min(1000, floor + average * (meta?.topFourBonus ?? 0.5));
}

export function getCompetitionReach(competition: Competition): CompetitionReach {
  const meta = metadata(competition);
  if (meta?.reach) return meta.reach;
  if (meta && ['superworld', 'intercontinental', 'derby', 'challenger'].includes(meta.kind)) return 'world';
  if (meta && ['champions', 'libertadores', 'secondaryContinental', 'recopa'].includes(meta.kind)) return 'continental';
  return 'domestic';
}

export function reputationCeiling(competition: Competition): number {
  const meta = metadata(competition);
  const kind = competitionKind(competition);
  const lowerTierCeilings: Partial<Record<PrestigeKind, number>> = {
    division2: 64, division3: 44, division4: 30, stateDivision2: 30,
    state: 65, regional: 65, derby: 64, challenger: 64,
  };
  const reachCeiling = getCompetitionReach(competition) === 'domestic' ? 82 : 100;
  return Math.min(reachCeiling, lowerTierCeilings[kind] ?? 100, meta?.reputationCeiling ?? 100);
}

export interface ReputationContext {
  competition: Competition;
  prestige: number;
  opponentReputation: number;
  result: -1 | 0 | 1;
  champion?: boolean;
}

/** Provisional slow-moving coefficients, entirely separate from goal simulation. */
export function updateReputation(state: ReputationState, context: ReputationContext): ReputationState {
  validateState(state);
  const prestige = bounded(context.prestige, 0, 1000, 'Prestígio');
  const opponent = bounded(context.opponentReputation, 0, 100, 'Reputação adversária');
  if (![-1, 0, 1].includes(context.result)) throw new RangeError('Resultado inválido.');
  const importance = 0.2 + 0.8 * prestige / 1000;
  const difference = (opponent - state.value) / 100;
  let delta = context.result === 1
    ? 0.16 * importance * clamp(1 + difference * 3, 0.2, 2.5)
    : context.result === -1
      ? -0.12 * importance * clamp(1 - difference * 2, 0.35, 2)
      : 0.08 * importance * difference;
  if (context.champion) delta += 3 * prestige / 1000;

  const ceiling = reputationCeiling(context.competition);
  if (delta > 0) {
    // Above a competition's influence, gains nearly vanish; wins never demote a club.
    delta *= state.value >= ceiling ? 0.015 : Math.min(1, (ceiling - state.value) / 10);
    delta *= Math.max(0.05, (100 - state.value) / 100);
    const eliteEligible = getCompetitionReach(context.competition) !== 'domestic' && prestige >= 750;
    const limit = eliteEligible ? 100 : 82;
    // Competition ceilings attenuate growth, not erase earned status. Only a prestigious
    // continental/world result can cross the global domestic ceiling into Elite.
    return { value: Math.max(state.value, Math.min(Math.max(state.value, limit), state.value + delta)), drySeasons: state.drySeasons };
  }
  return { value: clamp(state.value + delta, 0, 100), drySeasons: state.drySeasons };
}

export function closeReputationSeason(state: ReputationState, context: { expressive: boolean }): ReputationState {
  validateState(state);
  if (context.expressive) return { value: state.value, drySeasons: 0 };
  const drySeasons = Math.min(Number.MAX_SAFE_INTEGER, state.drySeasons + 1);
  if (drySeasons < 5) return { value: state.value, drySeasons };
  // No initial-category reset: sustained drought gradually takes Elite down to Grande.
  const floor = state.value >= 65 ? 65 : 0;
  const decay = state.value >= 65 ? Math.min(1.25, 0.35 + (drySeasons - 5) * 0.08) : 0.1;
  return { value: Math.max(floor, state.value - decay), drySeasons };
}

export function aggregateTitlePrestige(titles: ReadonlyArray<{ kind: string; prestige: number }>): number {
  const intercontinental = titles.some(title => title.kind === 'intercontinental');
  return titles.reduce((total, title) => {
    const prestige = bounded(title.prestige, 0, 1000, 'Prestígio do título');
    return total + (intercontinental && (title.kind === 'derby' || title.kind === 'challenger') ? 0 : prestige);
  }, 0);
}
