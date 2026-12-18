import assert from 'node:assert/strict';
import test from 'node:test';
import {
  autoLineupForFormation, formationAnchors, GRID_ANCHORS, GRID_FORMATIONS,
  gridSlots, moveAnchor, validateAnchors, type GridFormation,
} from '../src/domain/formations';
import {
  ATTRIBUTE_NAMES, calculatePositionalOverall, getPlayerAttributes, POSITION_ALIASES,
  type PlayerAttributes,
} from '../src/domain/attributes';
import { getEffectivePlayerAttributes } from '../src/domain/energy';
import { FORMATIONS } from '../src/domain/tactics';
import type { Player, Position } from '../src/domain/types';

function attributes(value: number, overrides: Partial<PlayerAttributes> = {}): PlayerAttributes {
  return { ...Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, value])), ...overrides } as PlayerAttributes;
}
function player(id: string, position: Position = 'MF', value = 60, overrides: Partial<PlayerAttributes> = {}): Player {
  return {
    id, position, clubId: 'test', name: id, side: 'B', age: 25, country: 'BR', potential: 99,
    sourceStarter: false, traits: [], overall: 1,
    attributes: { passing: 1, finishing: 1, defending: 1, goalkeeping: 1, stamina: 1 },
    individualAttributes: attributes(value, overrides),
  };
}
function squad(): Player[] {
  return [player('keeper', 'GK'), ...Array.from({ length: 10 }, (_, index) => player(`field-${index}`))];
}
function score(players: readonly Player[], lineup: readonly string[], formation: string | readonly string[], energy?: Readonly<Record<string, number>>): number {
  const slots = typeof formation === 'string' ? gridSlots(formation) : gridSlots('4-4-2', formation);
  return slots.reduce((total, slot, index) => {
    const selected = players.find(candidate => candidate.id === lineup[index])!;
    const attrs = energy ? getEffectivePlayerAttributes(selected, Object.hasOwn(energy, selected.id) ? energy[selected.id] : 100)
      : getPlayerAttributes(selected);
    return total + calculatePositionalOverall(attrs, POSITION_ALIASES[slot.roleAlias]);
  }, 0);
}

const EXPECTED_FORMATIONS = [
  '4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '5-3-2', '4-3-3-fechado', '4-1-4-1',
  '4-4-2-losango', '4-2-2-2', '4-3-2-1', '4-5-1', '3-4-3', '3-4-2-1', '3-4-1-2', '5-4-1', '5-2-3',
] as const satisfies readonly GridFormation[];

test('grade tem 26 pontos únicos, coordenadas e aliases explícitos nos 11 grupos', () => {
  assert.equal(GRID_ANCHORS.length, 26);
  assert.equal(new Set(GRID_ANCHORS.map(anchor => anchor.anchorId)).size, 26);
  assert.equal(new Set(GRID_ANCHORS.map(anchor => `${anchor.x},${anchor.y}`)).size, 26);
  const groups = ['gk', 'cb', 'fb', 'wb', 'dm', 'cm', 'wm', 'am', 'wg', 'ss', 'cf'];
  assert.deepEqual(groups.map(group => GRID_ANCHORS.filter(anchor => anchor.anchorId.split('-')[0] === group).length),
    [1, 3, 2, 2, 3, 3, 2, 3, 2, 2, 3]);
  for (const anchor of GRID_ANCHORS) {
    assert.ok(anchor.label.length > 0);
    assert.ok(anchor.x >= 0 && anchor.x <= 100 && anchor.y >= 0 && anchor.y <= 100);
    assert.ok(Object.hasOwn(POSITION_ALIASES, anchor.roleAlias));
    assert.ok(['GK', 'CB', 'FB', 'MF', 'FW'].includes(anchor.position));
  }
  assert.equal(GRID_ANCHORS.find(anchor => anchor.anchorId === 'dm-c')!.roleAlias, 'VOL');
  assert.equal(GRID_ANCHORS.find(anchor => anchor.anchorId === 'wg-l')!.roleAlias, 'PON');
});

test('os 16 presets têm onze slots válidos, sem compartilhar arrays mutáveis', () => {
  assert.deepEqual(Object.keys(GRID_FORMATIONS), EXPECTED_FORMATIONS);
  for (const formation of EXPECTED_FORMATIONS) {
    assert.deepEqual(validateAnchors(GRID_FORMATIONS[formation]), GRID_FORMATIONS[formation]);
    const resolved = formationAnchors(formation);
    assert.equal(resolved.length, 11);
    assert.equal(resolved[0], 'gk');
    assert.notEqual(resolved, GRID_FORMATIONS[formation]);
    resolved[0] = 'changed';
    assert.equal(formationAnchors(formation)[0], 'gk');
    assert.deepEqual(gridSlots(formation).map(slot => slot.anchorId), GRID_FORMATIONS[formation]);
  }
  const copied = gridSlots('4-4-2');
  assert.notEqual(copied[0], GRID_ANCHORS[0]);
  assert.ok(Object.isFrozen(GRID_ANCHORS) && Object.isFrozen(GRID_ANCHORS[0]));
  assert.ok(Object.isFrozen(GRID_FORMATIONS) && Object.isFrozen(GRID_FORMATIONS['4-4-2']));
});

test('grade independente não modifica coordenadas históricas de tactics.ts', () => {
  const historical = structuredClone(FORMATIONS);
  for (const formation of EXPECTED_FORMATIONS) gridSlots(formation);
  moveAnchor('4-4-2', undefined, 1, 'wb-l');
  autoLineupForFormation(squad(), '4-4-2');
  assert.deepEqual(FORMATIONS, historical);
  assert.deepEqual(FORMATIONS['4-4-2'][2], { position: 'CB', x: 38, y: 25 });
  assert.deepEqual(FORMATIONS['3-5-2'][4], { position: 'FB', x: 10, y: 54 });
});

test('validação rejeita formatos, IDs desconhecidos, repetições e onze sem goleiro', () => {
  for (const invalid of [undefined, null, {}, '4-4-2', [], new Array(11), [...GRID_FORMATIONS['4-4-2'], 'gk']]) {
    assert.throws(() => validateAnchors(invalid), RangeError);
  }
  const preset = formationAnchors('4-4-2');
  for (const invalidId of ['unknown', '__proto__', 'constructor', 1, null]) {
    assert.throws(() => validateAnchors([invalidId, ...preset.slice(1)]), /desconhecida/);
  }
  assert.throws(() => validateAnchors([preset[1], ...preset.slice(1)]), /únicas/);
  assert.throws(() => validateAnchors(['am-c', ...preset.slice(1)]), /goleiro/);
});

test('sanidade exige dois defensores, um meio e no máximo cinco atacantes', () => {
  assert.throws(() => validateAnchors(['gk', 'cb-c', 'dm-l', 'dm-c', 'dm-r', 'cm-l', 'cm-c', 'cm-r', 'am-l', 'am-c', 'am-r']), /2 defensores/);
  assert.throws(() => validateAnchors(['gk', 'cb-l', 'cb-c', 'cb-r', 'fb-l', 'fb-r', 'wg-l', 'wg-r', 'cf-l', 'cf-c', 'cf-r']), /meio-campo/);
  assert.throws(() => validateAnchors(['gk', 'cb-l', 'cb-r', 'dm-c', 'wg-l', 'wg-r', 'ss-l', 'ss-r', 'cf-l', 'cf-c', 'cf-r']), /5 atacantes/);
  assert.equal(validateAnchors(['gk', 'cb-l', 'cb-r', 'dm-l', 'dm-c', 'dm-r', 'wg-l', 'wg-r', 'cf-l', 'cf-c', 'cf-r']).length, 11);
});

test('resolver aceita grade personalizada, rejeita formação desconhecida e devolve cópia', () => {
  const custom = [...GRID_FORMATIONS['4-4-2']].reverse();
  assert.deepEqual(formationAnchors('4-4-2', custom), custom);
  assert.notEqual(formationAnchors('4-4-2', custom), custom);
  assert.deepEqual(gridSlots('4-4-2', custom).map(slot => slot.anchorId), custom);
  for (const invalid of ['unknown', '__proto__', 'constructor', '']) {
    assert.throws(() => formationAnchors(invalid), /Formação desconhecida/);
    assert.throws(() => formationAnchors(invalid, custom), /Formação desconhecida/);
    assert.throws(() => gridSlots(invalid), /Formação desconhecida/);
  }
  assert.throws(() => formationAnchors('4-4-2', []), /11 âncoras/);
});

test('movimento puro só usa ponto livre e preserva ordem e sanidade', () => {
  const original = formationAnchors('4-4-2');
  const moved = moveAnchor('4-4-2', original, 1, 'wb-l');
  assert.equal(moved[1], 'wb-l');
  assert.equal(original[1], 'fb-l');
  assert.deepEqual(moved.filter((_, index) => index !== 1), original.filter((_, index) => index !== 1));
  assert.deepEqual(moveAnchor('4-4-2', original, 1, 'fb-l'), original);
  assert.notEqual(moveAnchor('4-4-2', original, 1, 'fb-l'), original);
  assert.throws(() => moveAnchor('4-4-2', original, 1, 'fb-r'), /ocupada/);
  assert.throws(() => moveAnchor('4-4-2', original, 1, 'unknown'), /desconhecida/);
  for (const invalid of [-1, 11, 0.5, NaN, Infinity]) assert.throws(() => moveAnchor('4-4-2', original, invalid, 'wb-l'), /Slot inválido/);
  assert.throws(() => moveAnchor('4-4-2', original, 0, 'am-c'), /goleiro/);
  const minimalDefense = ['gk', 'cb-l', 'cb-r', 'dm-l', 'dm-c', 'dm-r', 'wg-l', 'wg-r', 'cf-l', 'cf-c', 'cf-r'];
  assert.throws(() => moveAnchor('4-4-2', minimalDefense, 1, 'cm-c'), /2 defensores/);
});

test('autoescalação encontra ótimo global em conflito conhecido, superior ao guloso', () => {
  const anchors = ['gk', 'cb-l', 'cb-r', 'dm-l', 'dm-c', 'dm-r', 'wg-l', 'wg-r', 'cf-l', 'cf-c', 'cf-r'];
  const defensive = { desarme: 99, marcacao: 99, forca: 99, cabeceio: 99 };
  const players = [player('keeper', 'GK', 50), player('a-versatile', 'MF', 80),
    player('b-specialist', 'CB', 1, defensive), player('c-specialist', 'CB', 1, defensive),
    ...Array.from({ length: 7 }, (_, index) => player(`z-${index}`, 'MF', 1))];
  const before = structuredClone(players);
  const lineup = autoLineupForFormation(players, anchors);
  const specialistScore = calculatePositionalOverall(attributes(1, defensive), 'CB');
  // Upper bound attainable: every player scores their own maximum simultaneously.
  assert.equal(score(players, lineup, anchors), 50 + 80 + specialistScore * 2 + 7);
  assert.deepEqual(lineup.slice(0, 3), ['keeper', 'b-specialist', 'c-specialist']);
  assert.equal(lineup[3], 'a-versatile');
  const remaining = [...players];
  const greedy = gridSlots('4-4-2', anchors).map(slot => {
    const eligible = remaining.filter(candidate => (candidate.position === 'GK') === (slot.position === 'GK'));
    eligible.sort((a, b) => calculatePositionalOverall(getPlayerAttributes(b), POSITION_ALIASES[slot.roleAlias])
      - calculatePositionalOverall(getPlayerAttributes(a), POSITION_ALIASES[slot.roleAlias]) || (a.id < b.id ? -1 : 1));
    const chosen = eligible[0];
    remaining.splice(remaining.indexOf(chosen), 1);
    return chosen.id;
  });
  assert.ok(score(players, lineup, anchors) > score(players, greedy, anchors));
  assert.deepEqual(players, before);
});

test('atributos posicionais, inclusive VOL e PON, são a função objetivo sem penalidade global', () => {
  const players = [player('keeper', 'GK', 50), player('a-defense', 'FW', 1, { desarme: 99, marcacao: 99, forca: 99, cabeceio: 99 }),
    player('b-wing', 'CB', 1, { drible: 99, velocidade: 99, explosao: 99, finalizacao: 99 }),
    ...Array.from({ length: 8 }, (_, index) => player(`z-${index}`, 'MF', 1))];
  const anchors = formationAnchors('4-3-3');
  const lineup = autoLineupForFormation(players, anchors);
  assert.equal(lineup[2], 'a-defense');
  assert.equal(lineup[8], 'b-wing');
  const expected = 50 + calculatePositionalOverall(players[1].individualAttributes!, 'CB')
    + calculatePositionalOverall(players[2].individualAttributes!, 'WG') + 8;
  assert.equal(score(players, lineup, anchors), expected);
  const uniform = squad();
  assert.equal(score(uniform, autoLineupForFormation(uniform, '4-3-3'), '4-3-3'), 11 * 60);
});

test('ótimo global coincide com enumeração exaustiva de três especialistas em todos os slots de linha', () => {
  const anchors = formationAnchors('4-3-3');
  const slots = gridSlots('4-3-3');
  const fieldSlots = Array.from({ length: 10 }, (_, index) => index + 1);
  for (let sample = 0; sample < 6; sample++) {
    const specialists = Array.from({ length: 3 }, (_, index) => player(`expert-${index}`, 'MF', 1,
      Object.fromEntries(ATTRIBUTE_NAMES.map((name, attribute) => [name, 20 + ((attribute * 17 + index * 29 + sample * 13) % 80)]))));
    const players = [player('keeper', 'GK', 55), ...specialists,
      ...Array.from({ length: 7 }, (_, index) => player(`base-${index}`, 'FW', 1))];
    const energy = sample % 2 ? { 'expert-0': 0, 'expert-1': 40, 'expert-2': 80 } : undefined;
    const ratings = specialists.map(selected => {
      const attrs = energy ? getEffectivePlayerAttributes(selected, energy[selected.id as keyof typeof energy]) : getPlayerAttributes(selected);
      return slots.map(slot => calculatePositionalOverall(attrs, POSITION_ALIASES[slot.roleAlias]));
    });
    let oracle = -Infinity;
    for (const first of fieldSlots) for (const second of fieldSlots) for (const third of fieldSlots) {
      if (first === second || first === third || second === third) continue;
      oracle = Math.max(oracle, 55 + 7 + ratings[0][first] + ratings[1][second] + ratings[2][third]);
    }
    const lineup = autoLineupForFormation(players, anchors, [], energy);
    assert.equal(score(players, lineup, anchors, energy), oracle);
    assert.deepEqual(autoLineupForFormation([...players].reverse(), anchors, [], energy), lineup);
  }
});

test('empates são lexicográficos por ID e independentes da ordem de entrada ou posição nominal de linha', () => {
  const players = [...squad(), player('a-keeper', 'GK'), player('z-extra', 'FW')];
  const before = structuredClone(players);
  const expected = ['a-keeper', ...Array.from({ length: 10 }, (_, index) => `field-${index}`)];
  for (const formation of EXPECTED_FORMATIONS) {
    assert.deepEqual(autoLineupForFormation(players, formation), expected);
    assert.deepEqual(autoLineupForFormation([...players].reverse(), formation), expected);
  }
  const reordered = [...GRID_FORMATIONS['4-4-2']].reverse();
  const reversedLineup = autoLineupForFormation(players, reordered);
  assert.equal(reversedLineup[10], 'a-keeper');
  assert.deepEqual(reversedLineup.slice(0, 10), expected.slice(1));
  assert.deepEqual(players, before);
});

test('energia real muda seleção, omissão é 100 e fadiga não se aplica duas vezes', () => {
  const players = [...squad().filter(candidate => candidate.position !== 'GK'), player('a-keeper', 'GK', 90), player('b-keeper', 'GK', 72)];
  const before = structuredClone(players);
  const energy = { 'a-keeper': 0 };
  const once = calculatePositionalOverall(getEffectivePlayerAttributes(players[10], 0), 'GK');
  assert.ok(once > 72 && once < 90);
  // Duplicar o redutor faria o goleiro de 72 ganhar indevidamente.
  const twice = calculatePositionalOverall(getEffectivePlayerAttributes({ ...players[10], individualAttributes: getEffectivePlayerAttributes(players[10], 0) }, 0), 'GK');
  assert.ok(twice < 72);
  assert.equal(autoLineupForFormation(players, '4-4-2', [], energy)[0], 'a-keeper');
  const second = players.map(candidate => candidate.id === 'b-keeper' ? { ...candidate, individualAttributes: attributes(85) } : candidate);
  assert.equal(autoLineupForFormation(second, '4-4-2')[0], 'a-keeper');
  assert.equal(autoLineupForFormation(second, '4-4-2', [], energy)[0], 'b-keeper');
  assert.deepEqual(autoLineupForFormation(second, '4-4-2', [], {}), autoLineupForFormation(second, '4-4-2'));
  assert.deepEqual(energy, { 'a-keeper': 0 });
  assert.deepEqual(players, before);
  assert.throws(() => autoLineupForFormation(players, '4-4-2', [], { 'a-keeper': NaN }), /finito/);
  assert.throws(() => autoLineupForFormation(players, '4-4-2', [], { 'a-keeper': Infinity }), /finito/);
});

test('indisponíveis são excluídos e não há goleiro improvisado nem goleiro na linha', () => {
  const players = [...squad(), player('a-keeper', 'GK', 99), player('a-extra', 'FW', 99)];
  const unavailable = Object.freeze(['a-keeper', 'a-extra', 'not-in-squad']);
  const lineup = autoLineupForFormation(players, '4-4-2', unavailable, { 'a-keeper': NaN });
  assert.equal(lineup[0], 'keeper');
  assert.ok(!lineup.includes('a-extra') && !lineup.includes('a-keeper'));
  assert.equal(new Set(lineup).size, 11);
  assert.throws(() => autoLineupForFormation(players.filter(candidate => candidate.position !== 'GK'), '4-4-2'), /insuficiente/);
  assert.throws(() => autoLineupForFormation(players.filter(candidate => candidate.id !== 'field-0' && candidate.id !== 'a-extra'), '4-4-2'), /insuficiente/);
  assert.throws(() => autoLineupForFormation(squad(), '4-4-2', ['field-0']), /insuficiente/);
});

test('IDs inválidos/duplicados são rejeitados; IDs reservados não acessam protótipos de mapas', () => {
  const players = squad();
  for (const id of ['', '   ']) assert.throws(() => autoLineupForFormation([{ ...players[0], id }, ...players.slice(1)], '4-4-2'), /IDs/);
  assert.throws(() => autoLineupForFormation([...players, { ...players[1] }], '4-4-2'), /IDs/);
  assert.throws(() => autoLineupForFormation([...players, { ...players[1] }], '4-4-2', [players[1].id]), /IDs/);
  const reserved = players.map((candidate, index) => ({ ...candidate, id: index === 0 ? '__proto__' : index === 1 ? 'constructor' : candidate.id }));
  assert.deepEqual(autoLineupForFormation(reserved, '4-4-2', [], {}), autoLineupForFormation(reserved, '4-4-2'));
  assert.equal(autoLineupForFormation(reserved, '4-4-2')[0], '__proto__');
});

test('atributos gerados são suportados sem anexar estado ao jogador de origem', () => {
  const players = squad().map(({ individualAttributes: _, ...candidate }) => ({ ...candidate, overall: 60 }));
  const before = structuredClone(players);
  const lineup = autoLineupForFormation(players, '4-3-3');
  assert.equal(lineup.length, 11);
  assert.deepEqual(autoLineupForFormation([...players].reverse(), '4-3-3', [], {}), lineup);
  assert.deepEqual(players, before);
});
