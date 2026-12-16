import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import type { Dataset, Player } from '../src/domain/types';
import {
  ATTRIBUTE_NAMES, ATTRIBUTE_LABELS, ATTRIBUTE_MODEL_VERSION, POSITION_WEIGHTS, POSITION_ALIASES,
  calculateOverall, calculatePositionalOverall, generatePlayerAttributes, getPlayerAttributes,
  playerOverall, normalizeAttributePosition, type PlayerAttributes, type AttributePosition,
} from '../src/domain/attributes';

const players = (data as Dataset).clubs.flatMap(club => club.players);
const uniform = (level: number) => Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, level])) as PlayerAttributes;

test('18 atributos universais PT e matriz explícita de sete posições normalizada', () => {
  assert.equal(ATTRIBUTE_NAMES.length, 18);
  assert.equal(new Set(ATTRIBUTE_NAMES).size, 18);
  assert.deepEqual(Object.keys(ATTRIBUTE_LABELS).sort(), [...ATTRIBUTE_NAMES].sort());
  assert.deepEqual(Object.keys(POSITION_WEIGHTS), ['GK', 'CB', 'FB', 'DM', 'MF', 'WG', 'FW']);
  for (const [position, weights] of Object.entries(POSITION_WEIGHTS)) {
    assert.deepEqual(Object.keys(weights).sort(), [...ATTRIBUTE_NAMES].sort());
    assert(Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 1e-12, position);
    assert(Object.values(weights).every(weight => Number.isFinite(weight) && weight >= 0));
    assert.equal(calculateOverall(uniform(72), position), 72);
  }
  assert(POSITION_WEIGHTS.GK.reflexo > POSITION_WEIGHTS.GK.finalizacao);
  assert(POSITION_WEIGHTS.CB.desarme > POSITION_WEIGHTS.CB.finalizacao);
  assert(POSITION_WEIGHTS.MF.passe > POSITION_WEIGHTS.MF.marcacao);
  assert(POSITION_WEIGHTS.FW.finalizacao > POSITION_WEIGHTS.FW.desarme);
  assert.equal(POSITION_WEIGHTS.FW.reflexo, 0);
  assert.equal(POSITION_WEIGHTS.FW.defesaDePenalti, 0);
});

test('aliases e overall posicional são os mesmos pesos, sem fator global de inadequação', () => {
  const attrs = generatePlayerAttributes(players[0], 314);
  for (const [alias, position] of Object.entries(POSITION_ALIASES)) {
    assert.equal(normalizeAttributePosition(alias.toLowerCase()), position);
    assert.equal(calculatePositionalOverall(attrs, alias), calculateOverall(attrs, position));
  }
  assert.equal(calculatePositionalOverall(uniform(80), 'WG'), 80);
  assert.throws(() => calculateOverall(attrs, 'unknown'), RangeError);
  assert.throws(() => calculateOverall(attrs, 'toString'), RangeError);
  assert.throws(() => normalizeAttributePosition('__proto__'), RangeError);
});

test('648 jogadores: atributos inteiros 1..99, calibração ±1 e determinismo em três sementes', () => {
  assert.equal(players.length, 648);
  for (const player of players) {
    const before = JSON.stringify(player);
    for (const seed of [0, 315, 'attributes-test']) {
      const attrs = generatePlayerAttributes(player, seed);
      assert.deepEqual(attrs, generatePlayerAttributes(player, seed));
      assert.deepEqual(Object.keys(attrs), [...ATTRIBUTE_NAMES]);
      for (const value of Object.values(attrs)) assert(Number.isInteger(value) && value >= 1 && value <= 99);
      assert(Math.abs(calculateOverall(attrs, player.position) - player.overall) <= 1, player.id);
    }
    assert.equal(JSON.stringify(player), before);
  }
});

test('semente/id mudam perfis; nome, clube, potencial e atributos legados não são reputação oculta', () => {
  const player = players.find(p => p.position === 'MF')!;
  const first = generatePlayerAttributes(player, 123);
  assert.notDeepEqual(first, generatePlayerAttributes(player, 124));
  assert.notDeepEqual(first, generatePlayerAttributes({ ...player, id: 'independent-id' }, 123));
  assert.deepEqual(first, generatePlayerAttributes({
    ...player, name: 'Outro nome', clubId: 'other-club', potential: 1,
    sourceStarter: !player.sourceStarter, attributes: { passing: 1, finishing: 1, defending: 1, goalkeeping: 1, stamina: 1 },
  }, 123));
  assert.notDeepEqual(first, generatePlayerAttributes({ ...player, age: 39 }, 123));
});

test('traits reais orientam perfis; desconhecidos são neutros e duplicatas não acumulam', () => {
  const player: Player = { ...players.find(p => p.position === 'FW')!, traits: [] };
  const without = generatePlayerAttributes(player, 9);
  const withTrait = generatePlayerAttributes({ ...player, traits: ['finishing'] }, 9);
  assert(withTrait.finalizacao > without.finalizacao);
  assert.deepEqual(without, generatePlayerAttributes({ ...player, traits: ['invented-trait', '__proto__', 'toString'] }, 9));
  assert.deepEqual(withTrait, generatePlayerAttributes({ ...player, traits: ['finishing', 'finishing'] }, 9));
  const keeper = { ...players[0], traits: [] };
  assert(generatePlayerAttributes({ ...keeper, traits: ['penalty-saving'] }, 8).defesaDePenalti
    > generatePlayerAttributes(keeper, 8).defesaDePenalti);
});

test('getPlayerAttributes respeita valores persistidos e UI calcula overall em vez do legado', () => {
  const original = Object.freeze({ ...players[0], traits: Object.freeze([...players[0].traits]) }) as unknown as Player;
  assert.deepEqual(getPlayerAttributes(original), generatePlayerAttributes(original, ATTRIBUTE_MODEL_VERSION));
  const generated = getPlayerAttributes(original);
  generated.reflexo = 1;
  assert.notDeepEqual(getPlayerAttributes(original), generated, 'geração não mantém cache mutável');
  const attrs = uniform(61);
  const persisted = { ...original, individualAttributes: attrs, overall: 99 };
  assert.equal(getPlayerAttributes(persisted), attrs);
  assert.equal(playerOverall(persisted), 61);
  assert(!Object.hasOwn(original, 'individualAttributes'));
});

test('calibração também preserva extremos e perfis naturais são distintos', () => {
  for (const overall of [1, 2, 98, 99]) {
    for (const position of Object.keys(POSITION_WEIGHTS) as AttributePosition[]) {
      const player = { ...players[0], overall, position } as Player;
      const attrs = generatePlayerAttributes(player, 'extreme');
      assert(Math.abs(calculateOverall(attrs, position) - overall) <= 1);
      assert(Object.values(attrs).every(value => value >= 1 && value <= 99));
    }
  }
  const keeper = generatePlayerAttributes(players[0], 4);
  assert(keeper.reflexo > keeper.finalizacao);
  const forward = generatePlayerAttributes(players.find(p => p.position === 'FW')!, 4);
  assert(forward.finalizacao > forward.defesaDePenalti);
});
