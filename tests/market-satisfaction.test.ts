import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSatisfaction, mentoringAllowed, recordSatisfaction, refuseFairOffer, renewalAllowed,
  type SatisfactionContext, type SatisfactionState, type SquadRole,
} from '../src/domain/satisfaction';

function play(
  count: number,
  context: SatisfactionContext = { role: 'pillar', minutes: 0 },
  initial: SatisfactionState = createSatisfaction(),
): SatisfactionState {
  let state = initial;
  for (let index = 0; index < count; index += 1) state = recordSatisfaction(state, context);
  return state;
}

test('new satisfaction is independent, deterministic and has no shared mutable state', () => {
  const initial = Object.freeze(createSatisfaction());
  const context = Object.freeze({ role: 'pillar' as const, minutes: 0 });
  assert.deepEqual(initial, {
    stage: 'satisfied', opportunities: 0, minutes: 0, deficitRuns: 0, recoveryRuns: 0, blockedFairOffers: 0,
  });
  assert.notStrictEqual(createSatisfaction(), createSatisfaction());
  assert.deepEqual(recordSatisfaction(initial, context), recordSatisfaction(initial, context));
  assert.notStrictEqual(recordSatisfaction(initial, context), initial);
  assert.equal(initial.opportunities, 0);
  assert.equal(renewalAllowed(initial), true);
  assert.equal(mentoringAllowed(initial), true);
});

test('only eligible matches consume the three-opportunity grace; escalation is gradual', () => {
  const grace = play(3);
  assert.equal(grace.stage, 'satisfied');
  assert.equal(grace.deficitRuns, 0);
  const firstDeficit = play(1, undefined, grace);
  assert.equal(firstDeficit.stage, 'satisfied');
  assert.equal(firstDeficit.deficitRuns, 1);
  const unsettled = play(1, undefined, firstDeficit);
  assert.equal(unsettled.stage, 'unsettled');
  assert.equal(mentoringAllowed(unsettled), true);
  assert.equal(renewalAllowed(unsettled), true);
  assert.equal(play(2, undefined, unsettled).stage, 'unsettled');
  const dissatisfied = play(3, undefined, unsettled);
  assert.equal(dissatisfied.stage, 'dissatisfied');
  assert.equal(dissatisfied.deficitRuns, 5);
  assert.equal(renewalAllowed(dissatisfied), false);
  assert.equal(mentoringAllowed(dissatisfied), true);
  assert.equal(play(1000).stage, 'dissatisfied', 'lack of minutes alone is never a formal request');
});

test('unavailable matches neither penalize nor reward nor advance grace/recovery', () => {
  const fresh = createSatisfaction();
  assert.deepEqual(play(30, { role: 'pillar', minutes: 0, available: false }, fresh), fresh);
  const recovering = play(1, { role: 'pillar', minutes: 90 }, play(8));
  const unavailable = recordSatisfaction(Object.freeze(recovering), { role: 'pillar', minutes: 0, available: false });
  assert.deepEqual(unavailable, recovering);
  assert.notStrictEqual(unavailable, recovering);
  assert.equal(play(1, { role: 'pillar', minutes: 90 }, unavailable).stage, 'unsettled');
  assert.equal(play(4, { role: 'pillar', minutes: 0, available: true }).deficitRuns, 1);
});

test('actual minutes, not an appearance, determine use; extra time is capped in assessment', () => {
  const cameo = play(8, { role: 'pillar', minutes: 1 });
  assert.equal(cameo.stage, 'dissatisfied');
  assert.equal(cameo.minutes, 8);
  assert.equal(play(8, { role: 'pillar', minutes: 90 }).stage, 'satisfied');
  assert.deepEqual(play(8, { role: 'pillar', minutes: 120 }), play(8, { role: 'pillar', minutes: 90 }));
  assert.deepEqual(play(8, { role: 'pillar', minutes: 150 }), play(8, { role: 'pillar', minutes: 90 }));
});

test('roles produce different expectations for the same actual minutes', () => {
  for (const role of ['pillar', 'important'] as const) {
    assert.equal(play(8, { role, minutes: 30 }).stage, 'dissatisfied');
  }
  for (const role of ['rotation', 'prospect', 'surplus'] as const) {
    assert.equal(play(8, { role, minutes: 30 }).stage, 'satisfied');
  }
  assert.equal(play(8, { role: 'prospect', minutes: 10 }).stage, 'dissatisfied');
  assert.equal(play(8, { role: 'surplus', minutes: 10 }).stage, 'satisfied');
  assert.equal(play(8, { role: 'surplus', minutes: 0 }).stage, 'dissatisfied');
  const thresholds: Record<SquadRole, number> = { pillar: 70, important: 55, rotation: 30, prospect: 15, surplus: 8 };
  for (const role of Object.keys(thresholds) as SquadRole[]) {
    assert.equal(play(100, { role, minutes: thresholds[role] }).stage, 'satisfied');
  }
});

test('star and explicit overall/reputation context add bounded relative expectations', () => {
  assert.equal(play(8, { role: 'rotation', minutes: 30, star: 'none' }).stage, 'satisfied');
  assert.equal(play(8, { role: 'rotation', minutes: 30, star: 'red' }).stage, 'dissatisfied');
  assert.equal(play(8, { role: 'rotation', minutes: 25, star: 'yellow' }).stage, 'dissatisfied');
  assert.equal(play(8, { role: 'rotation', minutes: 30, overall: 99, clubReputation: 0 }).stage, 'dissatisfied');
  assert.equal(play(8, { role: 'rotation', minutes: 30, overall: 50, clubReputation: 100 }).stage, 'satisfied');
  assert.equal(play(8, { role: 'rotation', minutes: 30, overall: 99 }).stage, 'satisfied');
  assert.equal(play(8, { role: 'rotation', minutes: 30, clubReputation: 0 }).stage, 'satisfied');
  assert.equal(play(8, { role: 'pillar', minutes: 90, star: 'red', overall: 99, clubReputation: 0 }).stage, 'satisfied');
});

test('both pre-formal stages recover with sustained real playing time, not one cameo', () => {
  const unhappy = play(1000);
  assert.equal(unhappy.deficitRuns, 8);
  const one = play(1, { role: 'pillar', minutes: 90 }, unhappy);
  assert.equal(one.stage, 'dissatisfied');
  assert.equal(one.recoveryRuns, 1);
  assert.equal(one.deficitRuns, 6);
  const two = play(1, { role: 'pillar', minutes: 90 }, one);
  assert.equal(two.stage, 'unsettled');
  assert.equal(two.deficitRuns, 4);
  const four = play(2, { role: 'pillar', minutes: 90 }, two);
  assert.equal(four.stage, 'satisfied');
  assert.equal(four.deficitRuns, 0);
  assert.equal(four.recoveryRuns, 0);
  assert.equal(play(1, { role: 'pillar', minutes: 1 }, one).stage, 'dissatisfied');
  assert.equal(play(1, { role: 'pillar', minutes: 1 }, one).recoveryRuns, 0);
});

test('assessment forgets distant minutes, does not bank immunity and stays bounded', () => {
  const busy = play(1000, { role: 'pillar', minutes: 90 });
  assert.equal(busy.opportunities, 8);
  assert.equal(busy.minutes, 720);
  const oneRest = play(1, undefined, busy);
  assert.equal(oneRest.deficitRuns, 0, 'a recent busy spell allows a rest');
  const benched = play(20, undefined, busy);
  assert.equal(benched.stage, 'dissatisfied');
  assert.ok(benched.minutes < busy.minutes);
  const longBenched = play(10000, undefined, benched);
  assert.equal(longBenched.opportunities, 8);
  assert.equal(longBenched.deficitRuns, 8);
  assert.ok(longBenched.minutes >= 0 && longBenched.minutes <= 720);
  assert.equal(play(4, { role: 'pillar', minutes: 90 }, longBenched).stage, 'satisfied');
});

test('a fair refusal formalizes existing dissatisfaction, or a repeated refusal formalizes any stage', () => {
  const happy = Object.freeze(createSatisfaction());
  const first = refuseFairOffer(happy);
  assert.equal(first.stage, 'satisfied');
  assert.equal(first.blockedFairOffers, 1);
  assert.equal(happy.blockedFairOffers, 0);
  const repeated = refuseFairOffer(Object.freeze(first));
  assert.equal(repeated.stage, 'transfer_requested');
  assert.equal(repeated.blockedFairOffers, 2);
  assert.equal(refuseFairOffer(repeated).blockedFairOffers, 2);
  const unhappy = Object.freeze(play(8));
  const formal = refuseFairOffer(unhappy);
  assert.equal(formal.stage, 'transfer_requested');
  assert.equal(formal.blockedFairOffers, 1);
  assert.equal(unhappy.stage, 'dissatisfied');
  assert.equal(renewalAllowed(formal), false);
  assert.equal(mentoringAllowed(formal), false);
  const playedAgain = play(100, { role: 'pillar', minutes: 90 }, formal);
  assert.equal(playedAgain.stage, 'transfer_requested');
  assert.equal(playedAgain.blockedFairOffers, 1);
  assert.equal(renewalAllowed(playedAgain), false);
});

test('repairing pre-formal satisfaction clears an isolated refusal grievance', () => {
  const isolated = refuseFairOffer(play(5));
  assert.equal(isolated.stage, 'unsettled');
  assert.equal(isolated.blockedFairOffers, 1);
  const repaired = play(2, { role: 'pillar', minutes: 90 }, isolated);
  assert.equal(repaired.stage, 'satisfied');
  assert.equal(repaired.blockedFairOffers, 0);
  assert.equal(refuseFairOffer(repaired).stage, 'satisfied');
});

test('invalid context values are rejected, including when player is unavailable', () => {
  const invalid: unknown[] = [
    null, undefined,
    { role: 'unknown', minutes: 0 }, { role: 'toString', minutes: 0 },
    { role: 'pillar', minutes: -1 }, { role: 'pillar', minutes: NaN },
    { role: 'pillar', minutes: Infinity }, { role: 'pillar', minutes: 151 },
    { role: 'pillar', minutes: 0.5 }, { role: 'pillar', minutes: '90' },
    { role: 'pillar', minutes: 1, available: false },
    { role: 'pillar', minutes: 0, available: 0 },
    { role: 'pillar', minutes: 0, star: 'blue' },
    { role: 'pillar', minutes: 0, clubReputation: -1 },
    { role: 'pillar', minutes: 0, clubReputation: 101 },
    { role: 'pillar', minutes: 0, clubReputation: NaN },
    { role: 'pillar', minutes: 0, overall: 0 },
    { role: 'pillar', minutes: 0, overall: 100 },
    { role: 'pillar', minutes: 0, overall: Infinity },
    { role: 'pillar', minutes: 0, overall: 100, available: false },
  ];
  for (const context of invalid) {
    assert.throws(() => recordSatisfaction(createSatisfaction(), context as SatisfactionContext), RangeError);
  }
});

test('every API consuming a state validates its stage and bounded counters', () => {
  const valid = createSatisfaction();
  const invalid: unknown[] = [
    null, undefined, {}, { ...valid, stage: 'angry' },
    { ...valid, opportunities: -1 }, { ...valid, opportunities: 9 },
    { ...valid, opportunities: 1.5 }, { ...valid, opportunities: Infinity },
    { ...valid, minutes: 1 }, { ...valid, minutes: -1 }, { ...valid, minutes: NaN },
    { ...valid, opportunities: 8, minutes: 721 },
    { ...valid, deficitRuns: -1 }, { ...valid, deficitRuns: 9 }, { ...valid, deficitRuns: 0.5 },
    { ...valid, recoveryRuns: -1 }, { ...valid, recoveryRuns: 3 }, { ...valid, recoveryRuns: NaN },
    { ...valid, blockedFairOffers: -1 }, { ...valid, blockedFairOffers: 3 },
    { ...valid, blockedFairOffers: 1.5 },
  ];
  for (const state of invalid) {
    const typed = state as SatisfactionState;
    assert.throws(() => recordSatisfaction(typed, { role: 'pillar', minutes: 0 }), RangeError);
    assert.throws(() => refuseFairOffer(typed), RangeError);
    assert.throws(() => renewalAllowed(typed), RangeError);
    assert.throws(() => mentoringAllowed(typed), RangeError);
  }
});
