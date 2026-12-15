import test from 'node:test';
import assert from 'node:assert/strict';
import type { Position } from '../src/domain/types';
import {
  DEFAULT_TACTICS, FORMATIONS, PLAY_STYLES, TACTICAL_MENTALITIES,
  effectiveAttribute, tacticalModifiers, validateTactics,
} from '../src/domain/tactics';
import type { Formation, PlayStyle, TacticalMentality, TacticalModifiers, Tactics } from '../src/domain/tactics';
import { emptyPlayerActions, ratePlayer, selectMvp } from '../src/domain/ratings';
import type { PlayerActions } from '../src/domain/ratings';

const formations = Object.keys(FORMATIONS) as Formation[];
const styles = Object.keys(PLAY_STYLES) as PlayStyle[];
const mentalities = Object.keys(TACTICAL_MENTALITIES) as TacticalMentality[];
const actions = (changes: Partial<PlayerActions> = {}): PlayerActions => ({ ...emptyPlayerActions(), minutes: 90, ...changes });
const tactics = (changes: Partial<Tactics> = {}): Tactics => ({ mentality: 'balanced', style: 'buildUp', formation: '4-4-2', ...changes });
const positions: Position[] = ['GK', 'CB', 'FB', 'MF', 'FW'];

test('formações têm 11 funções válidas e coordenadas únicas orientadas ao ataque', () => {
  assert.equal(formations.length, 5);
  for (const formation of formations) {
    const slots = FORMATIONS[formation];
    assert.equal(slots.length, 11, formation);
    assert.equal(slots.filter(slot => slot.position === 'GK').length, 1);
    assert.equal(slots[0].position, 'GK');
    assert.equal(new Set(slots.map(slot => `${slot.x},${slot.y}`)).size, 11);
    for (const slot of slots) {
      assert(positions.includes(slot.position));
      assert(Number.isFinite(slot.x) && slot.x >= 0 && slot.x <= 100);
      assert(Number.isFinite(slot.y) && slot.y >= 0 && slot.y <= 100);
      if (slot.position !== 'GK') assert(slot.y > slots[0].y);
    }
    const defenders = slots.filter(slot => slot.position === 'CB');
    const forwards = slots.filter(slot => slot.position === 'FW');
    assert(Math.max(...defenders.map(slot => slot.y)) < Math.min(...forwards.map(slot => slot.y)));
  }
  assert.deepEqual(FORMATIONS['4-4-2'].map(slot => slot.position), ['GK', 'FB', 'CB', 'CB', 'FB', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW']);
  assert.equal(FORMATIONS['4-2-3-1'].filter(slot => slot.position === 'MF').length, 5);
  assert.equal(FORMATIONS['3-5-2'].filter(slot => slot.position === 'CB').length, 3);
  assert.equal(FORMATIONS['5-3-2'].filter(slot => slot.position === 'CB' || slot.position === 'FB').length, 5);
});

test('validador aceita todas as escolhas explícitas, labels PT e devolve cópia isolada', () => {
  assert.equal(mentalities.length, 5);
  assert.equal(styles.length, 7);
  assert.equal(PLAY_STYLES.counter, 'Contra-ataque');
  assert.equal(TACTICAL_MENTALITIES.balanced, 'Equilibrada');
  for (const mentality of mentalities) for (const style of styles) for (const formation of formations) {
    const input = { mentality, style, formation };
    assert.deepEqual(validateTactics(input), input);
    assert.notEqual(validateTactics(input), input);
  }
  assert.deepEqual(validateTactics(DEFAULT_TACTICS), DEFAULT_TACTICS);
  const input = { ...DEFAULT_TACTICS, ignored: true };
  const copy = validateTactics(input);
  input.formation = '5-3-2';
  assert.equal(copy.formation, '4-3-3');
  assert.equal(Object.hasOwn(copy, 'ignored'), false);
});

test('validador rejeita tipos errados, campos ausentes, nomes herdados e valores não definidos', () => {
  for (const input of [null, undefined, true, 1, 'balanced', [], {},
    { ...DEFAULT_TACTICS, mentality: 'offensive' },
    { ...DEFAULT_TACTICS, style: 'toString' },
    { ...DEFAULT_TACTICS, mentality: '__proto__' },
    { ...DEFAULT_TACTICS, formation: 'constructor' },
    { ...DEFAULT_TACTICS, formation: '4-5-1' },
    { ...DEFAULT_TACTICS, style: null },
    { mentality: 'balanced', style: 'buildUp' },
  ]) assert.throws(() => validateTactics(input));
});

test('modificadores de todas as combinações são finitos, limitados, determinísticos e independentes', () => {
  for (const mentality of mentalities) for (const style of styles) for (const formation of formations) {
    const input = Object.freeze({ mentality, style, formation });
    const result = tacticalModifiers(input);
    assert.equal(Object.keys(result).length, 9);
    for (const value of Object.values(result)) assert(Number.isFinite(value) && value >= 0.75 && value <= 1.30);
    assert.deepEqual(result, tacticalModifiers(input));
    result.volume = -1;
    assert(tacticalModifiers(input).volume > 0);
  }
});

test('mentalidade, pressão, posse e formação apresentam benefícios com custos explícitos', () => {
  const attack = tacticalModifiers(tactics({ mentality: 'ultraAttacking' }));
  const defense = tacticalModifiers(tactics({ mentality: 'ultraDefensive' }));
  assert(attack.volume > defense.volume);
  assert(attack.exposure > defense.exposure);
  assert(attack.stamina > defense.stamina);
  const press = tacticalModifiers(tactics({ style: 'highPress' }));
  const block = tacticalModifiers(tactics({ style: 'lowBlock' }));
  assert(press.pressure > block.pressure && press.volume > block.volume);
  assert(press.stamina > block.stamina && press.fouls > block.fouls && press.exposure > block.exposure);
  const possession = tacticalModifiers(tactics({ style: 'tikiTaka' }));
  const direct = tacticalModifiers(tactics({ style: 'longBall' }));
  assert(possession.passes > direct.passes && possession.accuracy > direct.accuracy);
  assert(possession.volume < direct.volume && possession.stamina > direct.stamina);
  const frontThree = tacticalModifiers(tactics({ formation: '4-3-3' }));
  const backFive = tacticalModifiers(tactics({ formation: '5-3-2' }));
  assert(frontThree.volume > backFive.volume && frontThree.exposure > backFive.exposure);
});

test('nenhum estilo domina todos os demais fatores no contexto neutro', () => {
  const benefits: (keyof TacticalModifiers)[] = ['possession', 'volume', 'quality', 'passes', 'accuracy', 'pressure'];
  const costs: (keyof TacticalModifiers)[] = ['exposure', 'fouls', 'stamina'];
  for (const first of styles) for (const second of styles) {
    if (first === second) continue;
    const a = tacticalModifiers(tactics({ style: first }));
    const b = tacticalModifiers(tactics({ style: second }));
    const dominates = benefits.every(key => a[key] >= b[key]) && costs.every(key => a[key] <= b[key]);
    assert.equal(dominates, false, `${first} não deve dominar ${second}`);
  }
});

test('atributo efetivo aplica cansaço uma vez e fator posicional 0,8 sem alterar a base', () => {
  assert.equal(effectiveAttribute(80, 100, true), 80);
  assert.equal(effectiveAttribute(80, 0, true), 52);
  assert.equal(effectiveAttribute(80, 100, false), 64);
  for (const energy of [0, 25, 50, 75, 100]) {
    assert(Math.abs(effectiveAttribute(80, energy, false) - effectiveAttribute(80, energy, true) * 0.8) < 1e-10);
  }
  assert.equal(effectiveAttribute(80, -10, true), effectiveAttribute(80, 0, true));
  assert.equal(effectiveAttribute(80, 150, true), effectiveAttribute(80, 100, true));
  assert(effectiveAttribute(80, 50, true) < effectiveAttribute(80, 75, true));
  assert.equal(effectiveAttribute(0, 50, false), 0);
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.throws(() => effectiveAttribute(invalid, 100, true));
    assert.throws(() => effectiveAttribute(80, invalid, true));
  }
  assert.throws(() => effectiveAttribute(-1, 100, true));
});

test('acumuladores são novos e baseline é 6 sem jogar ou 6,2 com minutos', () => {
  const first = emptyPlayerActions(), second = emptyPlayerActions();
  assert(Object.values(first).every(value => value === 0));
  first.goals = 1;
  assert.equal(second.goals, 0);
  for (const position of positions) {
    assert.equal(ratePlayer(second, position), 6);
    assert.equal(ratePlayer(actions({ minutes: 1 }), position), 6.2);
    assert.equal(ratePlayer(actions(), position), 6.2);
  }
  assert.equal(ratePlayer(actions({ minutes: 0, goals: 5 }), 'FW'), 6);
});

test('ações cumulativas premiam gols/criação/defesa e punem desperdício/erros/cartões', () => {
  assert.equal(ratePlayer(actions({ goals: 1 }), 'FW'), 7.1);
  assert.equal(ratePlayer(actions({ assists: 1 }), 'MF'), 6.8);
  for (const field of ['goals', 'assists', 'shotsOnTarget', 'keyPasses', 'tackles', 'interceptions'] as const) {
    assert(ratePlayer(actions({ [field]: 3 }), 'CB') > 6.2, field);
  }
  for (const field of ['shotsOffTarget', 'bigChancesMissed', 'errors', 'yellowCards', 'redCards'] as const) {
    assert(ratePlayer(actions({ [field]: 3 }), 'FW') < 6.2, field);
  }
  assert(ratePlayer(actions({ goals: 2, assists: 1 }), 'FW') > ratePlayer(actions({ goals: 1 }), 'FW'));
  assert.equal(ratePlayer(actions({ minutes: 5, goals: 1 }), 'FW'), ratePlayer(actions({ goals: 1 }), 'FW'));
  const frozen = Object.freeze(actions({ goals: 1, tackles: 2 }));
  const before = { ...frozen };
  ratePlayer(frozen, 'MF');
  assert.deepEqual(frozen, before);
});

test('clean sheet é gradual, limitado aos minutos jogados e só beneficia goleiro/defensores', () => {
  for (const position of ['GK', 'CB', 'FB'] as const) {
    const partial = ratePlayer(actions({ minutes: 45, cleanSheetMinutes: 45 }), position);
    const full = ratePlayer(actions({ cleanSheetMinutes: 90 }), position);
    assert(partial > 6.2 && full > partial);
    assert(full <= (position === 'GK' ? 6.6 : 6.5));
    assert.equal(ratePlayer(actions({ minutes: 45, cleanSheetMinutes: 999 }), position), partial);
    assert.equal(ratePlayer(actions({ minutes: 180, cleanSheetMinutes: 180 }), position), full);
    assert.equal(ratePlayer(actions({ cleanSheetMinutes: 90, goalsConceded: 1 }), position), ratePlayer(actions({ goalsConceded: 1 }), position));
  }
  for (const position of ['MF', 'FW'] as const) assert.equal(ratePlayer(actions({ cleanSheetMinutes: 90 }), position), 6.2);
});

test('goleiro recebe defesas e adicional difícil sem duplicar ou aceitar defesas difíceis fantasmas', () => {
  const normal = ratePlayer(actions({ saves: 4 }), 'GK');
  const difficult = ratePlayer(actions({ saves: 4, difficultSaves: 4 }), 'GK');
  assert(normal > 6.2 && difficult > normal);
  assert.equal(ratePlayer(actions({ difficultSaves: 10 }), 'GK'), 6.2);
  assert.equal(ratePlayer(actions({ saves: 4, difficultSaves: 100 }), 'GK'), difficult);
  assert.equal(ratePlayer(actions({ saves: 10, difficultSaves: 10 }), 'FW'), 6.2);
  assert(ratePlayer(actions({ goalsConceded: 3 }), 'GK') < 6.2);
});

test('passes têm confiança por volume, precisão e bônus/penalidade limitados', () => {
  const passing = (attempted: number, completed: number) => ratePlayer(actions({ passesAttempted: attempted, passesCompleted: completed }), 'MF');
  assert(passing(30, 30) > passing(1, 1));
  assert.equal(passing(30, 30), passing(300000, 300000));
  assert.equal(passing(30, 30), passing(30, 1000));
  assert(passing(30, 30) <= 6.5);
  assert(passing(30, 0) < 6.2);
  assert.equal(passing(30, 0), passing(300000, 0));
  assert.equal(passing(0, 30), 6.2);
  assert.equal(passing(40, 30), 6.2);
});

test('notas mantêm uma decimal e limites 3..10 mesmo com contagens finitas extremas', () => {
  const positive = actions({ goals: Number.MAX_VALUE, assists: Number.MAX_VALUE, saves: Number.MAX_VALUE, difficultSaves: Number.MAX_VALUE });
  const negative = actions({ errors: Number.MAX_VALUE, redCards: Number.MAX_VALUE, bigChancesMissed: Number.MAX_VALUE });
  for (const position of positions) {
    assert.equal(ratePlayer(positive, position), 10);
    assert.equal(ratePlayer(negative, position), 3);
    for (let count = 0; count <= 20; count++) {
      const rating = ratePlayer(actions({ goals: count % 4, shotsOnTarget: count, errors: count % 3, tackles: count }), position);
      assert(rating >= 3 && rating <= 10);
      assert(Math.abs(rating * 10 - Math.round(rating * 10)) < 1e-10);
    }
  }
  for (const invalid of [-1, NaN, Infinity, -Infinity]) {
    assert.throws(() => ratePlayer(actions({ goals: invalid }), 'FW'));
    assert.throws(() => ratePlayer(actions({ minutes: invalid }), 'GK'));
  }
});

test('MVP ignora quem não jogou e desempata por ID independentemente da ordem', () => {
  assert.equal(selectMvp([]), null);
  assert.equal(selectMvp([{ id: 'bench', position: 'FW', actions: actions({ minutes: 0, goals: 9 }) }]), null);
  const players = [
    { id: 'bench', position: 'FW' as const, actions: actions({ minutes: 0, goals: 9 }) },
    { id: 'z', position: 'MF' as const, actions: actions({ goals: 1 }) },
    { id: 'a', position: 'FW' as const, actions: actions({ minutes: 1, goals: 1 }) },
    { id: 'b', position: 'CB' as const, actions: actions({ assists: 1 }) },
  ];
  const snapshot = structuredClone(players);
  assert.deepEqual(selectMvp(Object.freeze(players)), { playerId: 'a', rating: 7.1 });
  assert.deepEqual(selectMvp([...players].reverse()), { playerId: 'a', rating: 7.1 });
  assert.deepEqual(players, snapshot);
  assert.deepEqual(selectMvp([...players, { id: 'winner', position: 'FW', actions: actions({ goals: 2 }) }]), { playerId: 'winner', rating: 8 });
});
