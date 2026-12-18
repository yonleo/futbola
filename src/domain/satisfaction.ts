export type SquadRole = 'pillar' | 'important' | 'rotation' | 'prospect' | 'surplus';
export type SatisfactionStage = 'satisfied' | 'unsettled' | 'dissatisfied' | 'transfer_requested';

export interface SatisfactionState {
  stage: SatisfactionStage;
  /** Eligible opportunities, capped at the assessment horizon; not a career total. */
  opportunities: number;
  /** Decaying assessment minutes (0..90 per opportunity), not career minutes. */
  minutes: number;
  deficitRuns: number;
  recoveryRuns: number;
  blockedFairOffers: number;
}

export interface SatisfactionContext {
  role: SquadRole;
  /** Actual match minutes, including stoppage/extra time; assessed at most as 90. */
  minutes: number;
  /** Injury/suspension or another genuine impediment, not merely being benched. */
  available?: boolean;
  /** Medical interruption excuses the opportunity, including partial real minutes. */
  medicalExcused?: boolean;
  star?: 'none' | 'yellow' | 'red';
  clubReputation?: number;
  overall?: number;
}

// Provisional calibration, not approved final balancing: three eligible games of
// grace, an eight-game decaying horizon, and expected minutes by declared role.
// Star/relative-strength context adds at most 18 minutes, never overrides role.
const EXPECTED_MINUTES: Readonly<Record<SquadRole, number>> = Object.freeze({
  pillar: 70, important: 55, rotation: 30, prospect: 15, surplus: 8,
});
const GRACE = 3;
const HORIZON = 8;
const MAX_DEFICIT = 8;
const RECOVERY_TO_STEP = 2;
const STAGES: readonly SatisfactionStage[] = ['satisfied', 'unsettled', 'dissatisfied', 'transfer_requested'];

function bounded(value: number, min: number, max: number, label: string, integer = false): void {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) {
    throw new RangeError(`${label} deve estar entre ${min} e ${max}${integer ? ' (inteiro)' : ''}.`);
  }
}

function validateState(state: SatisfactionState): void {
  if (!state || !STAGES.includes(state.stage)) throw new RangeError('Estágio de satisfação inválido.');
  bounded(state.opportunities, 0, HORIZON, 'Oportunidades', true);
  bounded(state.minutes, 0, state.opportunities * 90, 'Minutos de avaliação');
  bounded(state.deficitRuns, 0, MAX_DEFICIT, 'Déficits', true);
  bounded(state.recoveryRuns, 0, RECOVERY_TO_STEP, 'Recuperações', true);
  bounded(state.blockedFairOffers, 0, 2, 'Ofertas justas recusadas', true);
}

function expectedMinutes(context: SatisfactionContext): number {
  if (!context || !Object.hasOwn(EXPECTED_MINUTES, context.role)) throw new RangeError('Papel no elenco inválido.');
  // 150 allows extra time and stoppages without accepting impossible durations.
  bounded(context.minutes, 0, 150, 'Minutos jogados', true);
  if (context.available !== undefined && typeof context.available !== 'boolean') {
    throw new RangeError('Disponibilidade inválida.');
  }
  if (context.available === false && context.minutes !== 0) {
    throw new RangeError('Jogador indisponível não pode registrar minutos jogados.');
  }
  if (context.star !== undefined && !['none', 'yellow', 'red'].includes(context.star)) {
    throw new RangeError('Estrela inválida.');
  }
  if (context.clubReputation !== undefined) bounded(context.clubReputation, 0, 100, 'Reputação');
  if (context.overall !== undefined) bounded(context.overall, 1, 99, 'Overall');
  const star = context.star === 'red' ? 10 : context.star === 'yellow' ? 5 : 0;
  // Only an explicitly supplied pair contributes. Neither name nor initial club
  // category sets expectations; the small relative adjustment remains provisional.
  const relative = context.overall !== undefined && context.clubReputation !== undefined
    ? Math.max(0, Math.min(8, (context.overall - context.clubReputation - 15) * 0.15)) : 0;
  return Math.min(90, EXPECTED_MINUTES[context.role] + star + relative);
}

export function createSatisfaction(): SatisfactionState {
  return { stage: 'satisfied', opportunities: 0, minutes: 0, deficitRuns: 0, recoveryRuns: 0, blockedFairOffers: 0 };
}

/**
 * Pure, deterministic per-player/per-match assessment. The caller supplies real
 * minutes and eligibility once per match; this module has no calendar dependency.
 * At the horizon, retaining 7/8 of prior minutes approximates a rolling window
 * without storing match history. A surplus of old minutes cannot buy immunity.
 * Provisional escalation: two deficits => unsettled, five => dissatisfied.
 * Two consecutive sufficiently played games recover one pre-formal stage; each
 * such game also removes two deficits. Bench cameos cannot fake a recovery.
 * Match participation alone never creates or withdraws a formal transfer request.
 */
export function recordSatisfaction(state: SatisfactionState, context: SatisfactionContext): SatisfactionState {
  validateState(state);
  const expected = expectedMinutes(context);
  const next = { ...state };
  if (context.medicalExcused !== undefined && typeof context.medicalExcused !== 'boolean') throw new RangeError('Dispensa médica inválida.');
  if (context.available === false || context.medicalExcused === true) return next;

  const played = Math.min(90, context.minutes);
  next.minutes = state.minutes * (state.opportunities === HORIZON ? (HORIZON - 1) / HORIZON : 1) + played;
  next.opportunities = Math.min(HORIZON, state.opportunities + 1);
  if (next.opportunities <= GRACE) return next;

  if (played >= expected) {
    next.deficitRuns = Math.max(0, state.deficitRuns - 2);
    next.recoveryRuns = Math.min(RECOVERY_TO_STEP, state.recoveryRuns + 1);
    if (next.recoveryRuns === RECOVERY_TO_STEP) {
      if (state.stage === 'dissatisfied') next.stage = 'unsettled';
      else if (state.stage === 'unsettled') next.stage = 'satisfied';
      next.recoveryRuns = 0;
      // A sustained repaired relationship clears a pre-formal refusal grievance.
      if (next.stage === 'satisfied') next.blockedFairOffers = 0;
    }
  } else {
    next.recoveryRuns = 0;
    // Both current use and recent average must fall short; rests after a busy
    // spell do not immediately count as deficits. Threshold is provisional 80%.
    if (next.minutes / next.opportunities < expected * 0.8) {
      next.deficitRuns = Math.min(MAX_DEFICIT, state.deficitRuns + 1);
      if (state.stage !== 'transfer_requested') {
        if (next.deficitRuns >= 5) next.stage = 'dissatisfied';
        else if (next.deficitRuns >= 2 && state.stage === 'satisfied') next.stage = 'unsettled';
      }
    }
  }
  return next;
}

/** The caller must establish fairness; rejecting an arbitrary offer is not enough. */
export function refuseFairOffer(state: SatisfactionState): SatisfactionState {
  validateState(state);
  const blockedFairOffers = Math.min(2, state.blockedFairOffers + 1);
  return {
    ...state, blockedFairOffers,
    stage: state.stage === 'transfer_requested' || state.stage === 'dissatisfied' || blockedFairOffers >= 2
      ? 'transfer_requested' : state.stage,
  };
}

/** Dissatisfaction blocks renewal even before a formal transfer request. */
export function renewalAllowed(state: SatisfactionState): boolean {
  validateState(state);
  return state.stage === 'satisfied' || state.stage === 'unsettled';
}

/** Only a formal transfer request disables the mentoring benefit. */
export function mentoringAllowed(state: SatisfactionState): boolean {
  validateState(state);
  return state.stage !== 'transfer_requested';
}
