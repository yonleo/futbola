import assert from 'node:assert/strict';
import test from 'node:test';
import { ATTRIBUTE_NAMES, type PlayerAttributes } from '../src/domain/attributes';
import { generateManagerProfile, neutralHumanProfile, profileTactics, styleAffinity } from '../src/domain/managers';
import type { PlayStyle } from '../src/domain/tactics';
import type { Player } from '../src/domain/types';

const STYLES: PlayStyle[] = ['possession', 'tikiTaka', 'counter', 'buildUp', 'longBall', 'highPress', 'lowBlock'];
function attributes(value: number, overrides: Partial<PlayerAttributes> = {}): PlayerAttributes {
  return { ...Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, value])), ...overrides } as PlayerAttributes;
}
function player(individualAttributes?: PlayerAttributes, metadata: Record<string, unknown> = {}): Player {
  // Affinity must not need unrelated legacy ratings, position or career state.
  return { id: 'player:1', name: 'Synthetic Player', age: 20, nationality: 'BR', individualAttributes, ...metadata } as unknown as Player;
}

test('manager identity and complete profile are deterministic without shared mutable state', () => {
  const club = Object.freeze({ country: 'BR', reputation: 60 });
  const first = generateManagerProfile(12345, 'coach:1', club, 2027);
  assert.deepEqual(first, generateManagerProfile(12345, 'coach:1', club, 2027));
  assert.deepEqual(JSON.parse(JSON.stringify(first)), first);
  assert.notDeepEqual(first, generateManagerProfile(12346, 'coach:1', club, 2027));
  assert.notDeepEqual(first, generateManagerProfile(12345, 'coach:2', club, 2027));
  assert.equal(first.id, 'coach:1');
  assert.match(first.name, /^\S+ \S+$/);
  assert.equal(first.nationality, 'BR');
  first.name = 'Changed locally';
  assert.notEqual(generateManagerProfile(12345, 'coach:1', club, 2027).name, first.name);
  const elsewhere = generateManagerProfile(12345, 'coach:1', { country: 'JP', reputation: 90 }, 2030);
  const original = generateManagerProfile(12345, 'coach:1', club, 2027);
  assert.equal(elsewhere.name, original.name);
  assert.equal(elsewhere.age, original.age);
  assert.equal(elsewhere.tacticalSkill >= 1, true);
});

test('generated salary, skill, reputation, age and contract remain bounded and contextual', () => {
  for (let seed = 0; seed < 100; seed++) {
    for (const reputation of [0, 20, 50, 80, 100]) {
      const profile = generateManagerProfile(seed, `coach:${seed}`, { country: 'BR', reputation }, 2027);
      assert.ok(Number.isInteger(profile.tacticalSkill) && profile.tacticalSkill >= 1 && profile.tacticalSkill <= 99);
      assert.ok(Number.isInteger(profile.reputation) && profile.reputation >= 0 && profile.reputation <= 100);
      assert.ok(Number.isInteger(profile.age) && profile.age >= 35 && profile.age <= 65);
      assert.ok(Number.isInteger(profile.salaryMonthly) && profile.salaryMonthly >= 1600 && profile.salaryMonthly <= 722400);
      assert.ok(profile.contractEndSeason >= 2028 && profile.contractEndSeason <= 2030);
      assert.ok(STYLES.includes(profile.preferredStyle));
    }
    const small = generateManagerProfile(seed, 'same-coach', { country: 'BR', reputation: 10 }, 2027);
    const elite = generateManagerProfile(seed, 'same-coach', { country: 'BR', reputation: 95 }, 2027);
    assert.ok(elite.salaryMonthly > small.salaryMonthly * 20);
    const signedSalary = small.salaryMonthly;
    generateManagerProfile(seed, 'same-coach', { country: 'BR', reputation: 95 }, 2028);
    assert.equal(small.salaryMonthly, signedSalary);
  }
});

test('human profile is neutral regardless of identity with salary left for hiring context', () => {
  for (const seed of [0, 1, 12345, -1]) {
    const human = neutralHumanProfile(seed, 'human:1', 'Chosen Name', 'BR', 2027);
    assert.deepEqual(human, neutralHumanProfile(seed, 'human:1', 'Chosen Name', 'BR', 2027));
    assert.equal(human.id, 'human:1');
    assert.equal(human.name, 'Chosen Name');
    assert.equal(human.nationality, 'BR');
    assert.equal(human.reputation, 20);
    assert.equal(human.tacticalSkill, 50);
    assert.equal(human.salaryMonthly, 0);
    assert.equal(human.contractEndSeason, 2028);
    assert.deepEqual(profileTactics(human), { mentality: 'balanced', style: 'buildUp', formation: '4-3-3' });
  }
});

test('profile tactics is a fresh projection and preserves nonlegacy formation identifiers', () => {
  const profile = neutralHumanProfile(1, 'human:1', 'Chosen Name', 'BR', 2027);
  profile.preferredFormation = 'grid:3-2-2-3';
  const tactics = profileTactics(profile);
  assert.equal(tactics.formation, 'grid:3-2-2-3');
  tactics.style = 'highPress';
  assert.equal(profile.preferredStyle, 'buildUp');
});

test('all seven affinities are bounded and normalized over the 18 attributes', () => {
  for (const style of STYLES) {
    for (const value of [0, 1, 25, 50, 75, 99]) {
      const source = Object.freeze(attributes(value));
      const subject = Object.freeze(player(source));
      assert.equal(styleAffinity(subject, style), value);
    }
    assert.equal(styleAffinity(player(attributes(-100)), style), 0);
    assert.equal(styleAffinity(player(attributes(200)), style), 99);
    assert.equal(styleAffinity(player(), style), 50);
  }
});

test('affinity never depends on age, nationality, name, identity, overall or position', () => {
  const source = attributes(50, { passe: 90, folego: 20, velocidade: 35, marcacao: 80 });
  const young = player(source, { age: 17, name: 'Young', nationality: 'BR', overall: 99, position: 'FW' });
  const old = player(source, { age: 42, name: 'Other', nationality: 'JP', overall: 1, position: 'GK', id: 'other' });
  for (const style of STYLES) {
    assert.equal(styleAffinity(young, style), styleAffinity(old, style));
    assert.equal(styleAffinity(player(undefined, { age: 17 }), style), styleAffinity(player(undefined, { age: 42 }), style));
  }
});

test('changing attributes flips technical, pressing and direct-game affinities', () => {
  const technical = player(attributes(15, { passe: 95, armacao: 95, visaoDeJogo: 95, saidaDeBola: 95 }));
  const presser = player(attributes(15, { marcacao: 95, desarme: 95, folego: 95, explosao: 95 }));
  const direct = player(attributes(15, { velocidade: 95, explosao: 95, forca: 95, cabeceio: 95 }));
  for (const style of ['possession', 'tikiTaka', 'buildUp'] as const) {
    assert.ok(styleAffinity(technical, style) > styleAffinity(presser, style));
    assert.ok(styleAffinity(technical, style) > styleAffinity(direct, style));
  }
  assert.ok(styleAffinity(presser, 'highPress') > styleAffinity(technical, 'highPress'));
  assert.ok(styleAffinity(presser, 'highPress') > styleAffinity(direct, 'highPress'));
  for (const style of ['counter', 'longBall'] as const) {
    assert.ok(styleAffinity(direct, style) > styleAffinity(technical, style));
    assert.ok(styleAffinity(direct, style) > styleAffinity(presser, style));
  }
  const defender = player(attributes(15, { marcacao: 95, desarme: 95, visaoDeJogo: 95, forca: 95, cabeceio: 95 }));
  assert.ok(styleAffinity(defender, 'lowBlock') > styleAffinity(technical, 'lowBlock'));
  assert.ok(styleAffinity(defender, 'lowBlock') > styleAffinity(direct, 'lowBlock'));
});

test('invalid profile inputs and nonfinite attributes are rejected', () => {
  for (const reputation of [-1, 101, NaN, Infinity]) {
    assert.throws(() => generateManagerProfile(1, 'coach:1', { country: 'BR', reputation }, 2027), RangeError);
  }
  for (const seed of [NaN, Infinity, 1.5]) {
    assert.throws(() => neutralHumanProfile(seed, 'human:1', 'Chosen Name', 'BR', 2027), RangeError);
  }
  for (const season of [0, -1, 2027.5, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => generateManagerProfile(1, 'coach:1', { country: 'BR', reputation: 50 }, season), RangeError);
  }
  assert.throws(() => neutralHumanProfile(1, '', 'Name', 'BR', 2027), RangeError);
  assert.throws(() => neutralHumanProfile(1, 'id', ' ', 'BR', 2027), RangeError);
  assert.throws(() => neutralHumanProfile(1, 'id', 'Name', '', 2027), RangeError);
  assert.throws(() => styleAffinity(player(attributes(50, { passe: NaN })), 'buildUp'), RangeError);
});
