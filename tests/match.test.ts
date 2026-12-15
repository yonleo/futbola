import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import { startMatch, advanceMatchMinute, simulateMatch, autoLineup } from '../src/domain/game';
import { random, randomStep } from '../src/domain/random';
import type { Dataset, MatchState, Mentality } from '../src/domain/types';
import { baseline } from './helpers/engine-baseline';

const clubs = (data as Dataset).clubs;
const start = (seed = 12345, homeMentality: Mentality = 'balanced', awayMentality: Mentality = 'balanced', neutral = false) =>
  startMatch(clubs[0], clubs[7], autoLineup(clubs[0]), autoLineup(clubs[7]), homeMentality, awayMentality, seed, neutral);
function finish(state: MatchState): MatchState {
  while (state.minute < 90) state = advanceMatchMinute(state);
  return state;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.freeze(value); Object.values(value).forEach(freeze); }
  return value;
}

test('regressão mvp-1: 90 confrontos e saves mantêm hashes capturados antes da extração', () => {
  assert.deepEqual(baseline(), {
    matches: '6a6a7f43a1c9695358c94d266f17c2653a9d55c9ae5eb7c05a6cb79a5f626a00',
    firstRoundSave: 'ea73991e341caf4f3bc1b1faba77902577a22014a9b754721886b5b53cce0f20',
    secondRoundSave: '873f04283720d00ac645b3a7876299ef5fc9f80f87bc7ca80f476f8d83b6d5f0',
  });
});

test('RNG explícito preserva sequência Mulberry32 anterior e retomada uint32', () => {
  for (const seed of [0, 1, 12345, 2147483648, 4294967295]) {
    let previousState = seed >>> 0, explicitState = seed >>> 0;
    const closure = random(seed);
    for (let i = 0; i < 1000; i++) {
      // Algoritmo anterior preservado aqui como oráculo independente da função nova.
      previousState = (previousState + 0x6d2b79f5) >>> 0;
      let t = Math.imul(previousState ^ (previousState >>> 15), previousState | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      const expected = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      const next = randomStep(explicitState);
      assert.equal(next.value, expected);
      assert.equal(closure(), expected);
      explicitState = JSON.parse(JSON.stringify(next.state));
      assert.equal(explicitState, previousState);
    }
  }
});

test('passos e pausas JSON nos minutos 0, 1, 44, 45, 89 e 90 equivalem ao modo rápido', () => {
  for (const seed of [0, 1, 12345, 4294967295]) {
    for (const mentality of ['defensive', 'balanced', 'attacking'] as const) for (const neutral of [false, true]) {
      const initial = start(seed, mentality, 'attacking', neutral);
      const expected = simulateMatch(clubs[0], clubs[7], autoLineup(clubs[0]), autoLineup(clubs[7]), mentality, 'attacking', seed, neutral);
      let continuous = initial;
      for (let minute = 0; minute <= 90; minute++) {
        assert.equal(continuous.minute, minute);
        assert(continuous.result.events.every(event => event.minute <= minute));
        if ([0, 1, 44, 45, 89, 90].includes(minute)) {
          const restored: MatchState = JSON.parse(JSON.stringify(continuous));
          assert.deepEqual(finish(restored).result, expected);
          assert.deepEqual(finish(restored), finish(continuous));
        }
        if (minute < 90) continuous = advanceMatchMinute(continuous);
      }
      assert.deepEqual(continuous.result, expected);
    }
  }
});

test('transição não altera entrada congelada e partidas intercaladas não compartilham RNG', () => {
  let first = start(1), second = start(2);
  const expectedFirst = finish(first), expectedSecond = finish(second);
  for (let i = 0; i < 90; i++) {
    const before = JSON.stringify(first);
    const next = advanceMatchMinute(freeze(first));
    assert.equal(JSON.stringify(first), before);
    assert.deepEqual(advanceMatchMinute(first), next);
    first = next;
    second = advanceMatchMinute(second);
  }
  assert.deepEqual(first, expectedFirst);
  assert.deepEqual(second, expectedSecond);
});

test('snapshot não depende de mutações futuras no elenco/escalação de origem', () => {
  const home = structuredClone(clubs[0]), away = structuredClone(clubs[7]);
  const lineup = autoLineup(home);
  const initial = startMatch(home, away, lineup, autoLineup(away), 'balanced', 'balanced', 12345);
  const expected = finish(initial);
  home.players.forEach(player => { player.attributes.finishing = 1; player.name = 'Alterado'; });
  away.players.length = 0;
  lineup.reverse();
  assert.deepEqual(finish(initial), expected);
});

test('limites: último passo encerra; não avança minuto 91 ou snapshot incompatível', () => {
  let state = start();
  while (state.minute < 89) state = advanceMatchMinute(state);
  const final = advanceMatchMinute(state);
  assert.equal(final.minute, 90);
  assert.throws(() => advanceMatchMinute(final), /90 minutos/);
  assert.throws(() => advanceMatchMinute({ ...state, minute: -1 }), /90 minutos/);
  assert.throws(() => advanceMatchMinute({ ...state, minute: 1.5 }), /90 minutos/);
  assert.throws(() => advanceMatchMinute({ ...state, rngState: NaN }), /aleatório/);
  assert.throws(() => advanceMatchMinute({ ...state, engineVersion: 'outro' } as unknown as MatchState), /incompatível/);
  assert.throws(() => startMatch(clubs[0], clubs[7], [], autoLineup(clubs[7]), 'balanced', 'balanced', 1), /onze/);
});
