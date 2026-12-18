import { clamp } from './random';

export type InjurySeverity = 'minor' | 'moderate' | 'serious' | 'severe';
export interface Injury {
  id: string;
  playerId: string;
  clubId: string;
  occurredDate: string;
  returnDate: string;
  transitionDays: number;
  severity: InjurySeverity;
  cause: 'contact' | 'effort' | 'training';
  recurrence: boolean;
}
export interface MedicalRecord {
  active?: Injury;
  history: Injury[];
  lastMatchDate?: string;
  sacrifice?: { managerId: string; clubId: string; fixtureId: string };
}
export interface MedicalState {
  model: 'staff-injuries-1';
  players: Record<string, MedicalRecord>;
}
export interface InjuryRiskContext {
  energy: number;
  age: number;
  restDays: number;
  intensity: number;
  prevention: number;
  recovery: number;
  loadControl: number;
  sacrifice: boolean;
  recentInjuries: number;
  cause: Injury['cause'];
}

/** Provisional calibration, not medical data. One contact, effort-minute or
 * daily training exposure respectively; callers must not also roll contact as
 * training. No counters, seasonal quotas, hidden seeds or forced occurrences.
 * Staff attributes use 0..99 (0 = vacant), intensity 0..2 (1 = normal).
 * Maximum combined staff risk reduction is ~42%; duration reduction <=15%.
 */
export const INJURY_COEFFICIENTS = Object.freeze({
  baseRisk: Object.freeze({ contact: .025, effort: .00006, training: .0003 }),
  maxRisk: .35,
  exhaustion: 3,
  shortRest: .75,
  intensity: .6,
  age: .035,
  recency: .3,
  sacrifice: 1.4,
  preventionReduction: .22,
  recoveryRiskReduction: .08,
  loadReduction: .2,
  durationReduction: .15,
  recurrenceReduction: .2,
  recurrenceBase: .18,
  severityProbability: Object.freeze({ minor: .84, moderate: .145, serious: .0146, severe: .0004 }),
});
export const INJURY_DAY_RANGES: Readonly<Record<InjurySeverity, readonly [number, number]>> = Object.freeze({
  minor: Object.freeze([2, 6] as const),
  moderate: Object.freeze([14, 35] as const),
  serious: Object.freeze([60, 120] as const),
  severe: Object.freeze([210, 330] as const),
});
const DAY = 86_400_000;
function finite(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Contexto médico deve ser finito');
  return value;
}
function day(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError('Data médica inválida');
  const value = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(value) || new Date(value).toISOString().slice(0, 10) !== date) throw new RangeError('Data médica inválida');
  return value / DAY;
}
function dateAt(value: number): string { return new Date(value * DAY).toISOString().slice(0, 10); }
function staff(value: number): number { return clamp(finite(value), 0, 99) / 99; }
function draw(rng: () => number): number {
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('RNG médico fora de [0,1)');
  return value;
}
function identity(value: string): boolean { return value.trim().length > 0; }

/** Probability per actual exposure, never a guaranteed injury. */
export function injuryRisk(context: InjuryRiskContext): number {
  const c = INJURY_COEFFICIENTS;
  const fatigue = 1 - clamp(finite(context.energy), 0, 100) / 100;
  const rest = 1 - clamp(finite(context.restDays), 0, 4) / 4;
  const intensity = clamp(finite(context.intensity), 0, 2);
  const age = clamp(finite(context.age) - 25, 0, 25);
  const recent = clamp(finite(context.recentInjuries), 0, 5);
  const risk = c.baseRisk[context.cause]
    * (1 + c.exhaustion * fatigue ** 2)
    * (1 + c.shortRest * rest)
    * (1 + c.intensity * intensity)
    * (1 + c.age * age)
    * (1 + c.recency * recent)
    * (context.sacrifice ? 1 + c.sacrifice : 1)
    * (1 - c.preventionReduction * staff(context.prevention))
    * (1 - c.recoveryRiskReduction * staff(context.recovery))
    * (1 - c.loadReduction * staff(context.loadControl));
  return clamp(risk, 0, c.maxRisk);
}

/** Uses only the supplied RNG. A miss consumes one draw; a hit consumes four.
 * Conditional severity probabilities remain positive, including very rare severe.
 */
export function rollInjury(playerId: string, clubId: string, date: string, context: InjuryRiskContext, rng: () => number, id: string): Injury | null {
  const occurred = day(date);
  if (![playerId, clubId, id].every(identity)) throw new RangeError('Identidade médica vazia');
  if (draw(rng) >= injuryRisk(context)) return null;
  const severityDraw = draw(rng);
  const probabilities = INJURY_COEFFICIENTS.severityProbability;
  const severity: InjurySeverity = severityDraw < probabilities.minor ? 'minor'
    : severityDraw < probabilities.minor + probabilities.moderate ? 'moderate'
    : severityDraw < 1 - probabilities.severe ? 'serious' : 'severe';
  const [min, max] = INJURY_DAY_RANGES[severity];
  const duration = Math.max(2, Math.round((min + Math.floor(draw(rng) * (max - min + 1)))
    * (1 - INJURY_COEFFICIENTS.durationReduction * staff(context.recovery))));
  const recurrenceDraw = draw(rng);
  const recurrenceRisk = clamp(INJURY_COEFFICIENTS.recurrenceBase * context.recentInjuries + (context.sacrifice ? .45 : 0), 0, .9)
    * (1 - INJURY_COEFFICIENTS.recurrenceReduction * staff(context.recovery));
  return {
    id, playerId, clubId, occurredDate: date, returnDate: dateAt(occurred + duration),
    transitionDays: Math.min(duration - 1, clamp(Math.round(duration * .1), 2, 4)),
    severity, cause: context.cause, recurrence: recurrenceDraw < recurrenceRisk,
  };
}

export function injuryStatus(record: MedicalRecord, date: string): 'fit' | 'out' | 'doubtful' {
  const today = day(date);
  if (!record.active) return 'fit';
  const remaining = day(record.active.returnDate) - today;
  if (remaining <= 0) return 'fit';
  return remaining <= record.active.transitionDays ? 'doubtful' : 'out';
}

/** An estimate, not the internal returnDate. Diagnosis >=85 gives +/-1 day;
 * lower diagnostic quality yields a broader, severity-dependent interval.
 */
export function medicalReturnEstimate(injury: Injury, date: string, diagnosis: number): { minDays: number; maxDays: number } {
  const remaining = Math.max(0, day(injury.returnDate) - day(date));
  if (remaining === 0) return { minDays: 0, maxDays: 0 };
  const quality = clamp(finite(diagnosis), 0, 99);
  const duration = day(injury.returnDate) - day(injury.occurredDate);
  const uncertainty = quality >= 85 ? 1 : Math.max(2, Math.ceil(duration * (.12 + .38 * (1 - quality / 85))));
  return { minDays: Math.max(0, remaining - uncertainty), maxDays: remaining + uncertainty };
}

/** Fixture-scoped permission survives daily ticks; consuming the fixture or a
 * departure must revoke it in the calendar. Full recovery always revokes it.
 */
export function advanceMedicalRecord(record: MedicalRecord, date: string): MedicalRecord {
  day(date);
  if (record.active && injuryStatus(record, date) !== 'fit') return { ...record, history: [...record.history] };
  const { active: _active, sacrifice: _sacrifice, ...rest } = record;
  return { ...rest, history: [...record.history] };
}

/** Immutable, idempotent by event id. A new injury during recovery is a
 * recurrence and cannot shorten the existing absence. Old events stay intact.
 */
export function applyInjury(record: MedicalRecord, injury: Injury): MedicalRecord {
  if (record.active?.id === injury.id || record.history.some(previous => previous.id === injury.id)) return record;
  day(injury.occurredDate);
  day(injury.returnDate);
  const previous = record.active;
  const recurrence = previous && day(previous.returnDate) > day(injury.occurredDate);
  if (recurrence && previous.playerId !== injury.playerId) throw new RangeError('Atleta incompatível com prontuário');
  const active = { ...injury };
  if (recurrence) {
    active.recurrence = true;
    active.returnDate = dateAt(Math.max(day(injury.returnDate), day(previous.returnDate) + 1));
  }
  const { sacrifice: _sacrifice, ...rest } = record;
  return { ...rest, active, history: [...record.history, { ...active }] };
}

export function authorizeSacrifice(record: MedicalRecord, date: string, managerId: string, clubId: string, fixtureId: string): MedicalRecord {
  if (injuryStatus(record, date) !== 'doubtful' || ![managerId, clubId, fixtureId].every(identity)
    || record.active?.clubId !== clubId) throw new RangeError('Sacrifício exige atleta em transição, clube e próxima partida válidos');
  return { ...record, history: [...record.history], sacrifice: { managerId, clubId, fixtureId } };
}
