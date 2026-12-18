import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INJURY_COEFFICIENTS, INJURY_DAY_RANGES, advanceMedicalRecord, applyInjury,
  authorizeSacrifice, injuryRisk, injuryStatus, medicalReturnEstimate, rollInjury,
  type Injury, type InjuryRiskContext, type InjurySeverity, type MedicalRecord,
} from '../src/domain/injuries';
import { random } from '../src/domain/random';

const base: InjuryRiskContext = {
  energy: 95, age: 24, restDays: 4, intensity: 1, prevention: 50,
  recovery: 50, loadControl: 50, sacrifice: false, recentInjuries: 0, cause: 'contact',
};
function injury(overrides: Partial<Injury> = {}): Injury {
  return { id: 'injury:1', playerId: 'player:1', clubId: 'club:1', occurredDate: '2027-01-01',
    returnDate: '2027-01-20', transitionDays: 4, severity: 'moderate', cause: 'contact', recurrence: false, ...overrides };
}
function forced(values: number[]): () => number {
  let index = 0;
  return () => { assert.ok(index < values.length, 'unexpected draw'); return values[index++]; };
}

test('risk responds continuously to each load factor with bounded, moderate staff reductions', () => {
  const reference = injuryRisk(base);
  for (const change of [{ energy: 94 }, { age: 26 }, { restDays: 3.9 }, { intensity: 1.01 }, { recentInjuries: .1 }, { sacrifice: true }]) {
    assert.ok(injuryRisk({ ...base, ...change }) > reference, JSON.stringify(change));
  }
  for (const key of ['prevention', 'recovery', 'loadControl'] as const) {
    assert.ok(injuryRisk({ ...base, [key]: 99 }) < reference);
  }
  const noStaff = injuryRisk({ ...base, prevention: 0, recovery: 0, loadControl: 0 });
  const bestStaff = injuryRisk({ ...base, prevention: 99, recovery: 99, loadControl: 99 });
  assert.ok(bestStaff > noStaff * .55 && bestStaff < noStaff);
  for (const cause of ['contact', 'effort', 'training'] as const) {
    for (const energy of [0, 10, 50, 100]) {
      const risk = injuryRisk({ ...base, cause, energy, age: 50, restDays: 0, sacrifice: true, recentInjuries: 5, intensity: 2 });
      assert.ok(risk > 0 && risk <= INJURY_COEFFICIENTS.maxRisk);
    }
  }
  assert.throws(() => injuryRisk({ ...base, energy: NaN }), RangeError);
});

test('paired independent seeds reproduce injuries exactly and show probability ratios without quotas', () => {
  let healthy = 0;
  let exhausted = 0;
  const loaded = { ...base, energy: 10, age: 36, restDays: 0, intensity: 2, sacrifice: true, recentInjuries: 2 };
  const count = 30_000;
  for (let seed = 0; seed < count; seed++) {
    const first = rollInjury('p', 'c', '2027-01-01', base, random(seed), `i:${seed}`);
    if (seed < 100) assert.deepEqual(first, rollInjury('p', 'c', '2027-01-01', base, random(seed), `i:${seed}`));
    const second = rollInjury('p', 'c', '2027-01-01', loaded, random(seed), `i:${seed}`);
    if (first) { healthy++; assert.ok(second); }
    if (second) exhausted++;
  }
  assert.ok(healthy > 0 && healthy < count);
  assert.ok(exhausted > healthy * 5 && exhausted < count);
  assert.ok(Math.abs(healthy / count - injuryRisk(base)) < .005);
  assert.ok(Math.abs(exhausted / count - injuryRisk(loaded)) < .012);
  const misses = forced([.99, .99, .99]);
  for (let exposure = 0; exposure < 3; exposure++) assert.equal(rollInjury('p', 'c', '2027-01-01', loaded, misses, 'i'), null);
});

test('all conditional severities have positive probability, bounded durations and no guaranteed severe', () => {
  assert.ok(Math.abs(Object.values(INJURY_COEFFICIENTS.severityProbability).reduce((a, b) => a + b, 0) - 1) < 1e-12);
  const samples: Array<[InjurySeverity, number]> = [['minor', .4], ['moderate', .9], ['serious', .99], ['severe', .9999]];
  for (const [severity, severityDraw] of samples) {
    assert.ok(INJURY_COEFFICIENTS.severityProbability[severity] > 0);
    for (const durationDraw of [0, .99999]) {
      const result = rollInjury('p', 'c', '2027-01-01', { ...base, recovery: 0 }, forced([0, severityDraw, durationDraw, .99]), 'i')!;
      assert.equal(result.severity, severity);
      const duration = (Date.parse(result.returnDate) - Date.parse(result.occurredDate)) / 86_400_000;
      assert.ok(duration >= INJURY_DAY_RANGES[severity][0] && duration <= INJURY_DAY_RANGES[severity][1]);
      assert.ok(result.transitionDays >= 1 && result.transitionDays <= 4 && result.transitionDays < duration);
    }
  }
  assert.ok(INJURY_COEFFICIENTS.severityProbability.severe < .001);
  let severe = 0;
  const rng = random(7128);
  // Conditional hits isolate severity from the much smaller per-exposure risk.
  for (let i = 0; i < 50_000; i++) {
    let drawIndex = 0;
    const result = rollInjury('p', 'c', '2027-01-01', base, () => drawIndex++ === 0 ? 0 : rng(), 'i')!;
    if (result.severity === 'severe') severe++;
  }
  assert.ok(severe > 0 && severe < 60);
});

test('recovery modestly shortens absence and reduces recurrence with the same draws', () => {
  const context = { ...base, recentInjuries: 1, sacrifice: false };
  const weak = rollInjury('p', 'c', '2027-01-01', { ...context, recovery: 0 }, forced([0, .9, .8, .16]), 'i')!;
  const strong = rollInjury('p', 'c', '2027-01-01', { ...context, recovery: 99 }, forced([0, .9, .8, .16]), 'i')!;
  assert.ok(strong.returnDate < weak.returnDate);
  assert.equal(weak.recurrence, true);
  assert.equal(strong.recurrence, false);
});

test('out/doubtful/fit transitions preserve fixture permission across days then clear on recovery', () => {
  const record: MedicalRecord = { active: injury(), history: [injury()], lastMatchDate: '2026-12-30' };
  const snapshot = JSON.stringify(record);
  assert.equal(injuryStatus(record, '2027-01-15'), 'out');
  assert.equal(injuryStatus(record, '2027-01-16'), 'doubtful');
  assert.throws(() => authorizeSacrifice(record, '2027-01-15', 'm', 'club:1', 'fixture:1'));
  assert.throws(() => authorizeSacrifice(record, '2027-01-16', 'm', 'club:1', '  '));
  assert.throws(() => authorizeSacrifice(record, '2027-01-16', 'm', 'other', 'f'));
  const authorized = authorizeSacrifice(record, '2027-01-16', 'm', 'club:1', 'fixture:1');
  for (const date of ['2027-01-17', '2027-01-18', '2027-01-19']) {
    assert.deepEqual(advanceMedicalRecord(authorized, date).sacrifice, authorized.sacrifice);
  }
  const recovered = advanceMedicalRecord(authorized, '2027-01-20');
  assert.equal(injuryStatus(record, '2027-01-20'), 'fit');
  assert.equal(recovered.active, undefined);
  assert.equal(recovered.sacrifice, undefined);
  assert.deepEqual(recovered.history, record.history);
  assert.equal(recovered.lastMatchDate, record.lastMatchDate);
  assert.equal(JSON.stringify(record), snapshot);
  assert.deepEqual(advanceMedicalRecord(recovered, '2027-02-01'), recovered);
});

test('applying recurrence extends absence, logs once, revokes permission and does not mutate history', () => {
  const original = injury();
  const record = authorizeSacrifice({ active: original, history: [original] }, '2027-01-17', 'm', 'club:1', 'f');
  const snapshot = JSON.stringify(record);
  const next = injury({ id: 'injury:2', occurredDate: '2027-01-18', returnDate: '2027-01-20' });
  const applied = applyInjury(record, next);
  assert.equal(applied.active?.recurrence, true);
  assert.equal(applied.active?.returnDate, '2027-01-21');
  assert.equal(applied.history.length, 2);
  assert.equal(applied.sacrifice, undefined);
  assert.equal(JSON.stringify(record), snapshot);
  assert.deepEqual(applyInjury(applied, next), applied);
  assert.deepEqual(applyInjury(applied, original), applied);
  applied.active!.returnDate = '2027-02-01';
  assert.equal(applied.history[1].returnDate, '2027-01-21');
});

test('diagnosis controls uncertainty without disclosing exact return by default', () => {
  const current = injury();
  const broad = medicalReturnEstimate(current, '2027-01-05', 20);
  const good = medicalReturnEstimate(current, '2027-01-05', 85);
  assert.deepEqual(good, { minDays: 14, maxDays: 16 });
  assert.ok(broad.minDays < good.minDays && broad.maxDays > good.maxDays);
  assert.ok(broad.minDays >= 0);
  assert.deepEqual(medicalReturnEstimate(current, '2027-01-20', 99), { minDays: 0, maxDays: 0 });
});

test('dates are civil UTC dates, validate strictly, and cross leap/year boundaries deterministically', () => {
  const result = rollInjury('p', 'c', '2028-02-28', { ...base, recovery: 0 }, forced([0, 0, 0, .99]), 'i')!;
  assert.equal(result.returnDate, '2028-03-01');
  assert.throws(() => rollInjury('p', 'c', '2027-02-29', base, random(1), 'i'), RangeError);
  assert.throws(() => rollInjury('p', 'c', '2027-01-01', base, () => 1, 'i'), RangeError);
  for (const cause of ['contact', 'effort', 'training'] as const) {
    assert.equal(rollInjury('p', 'c', '2027-12-31', { ...base, cause }, forced([0, 0, 0, .99]), 'i')!.cause, cause);
  }
});
