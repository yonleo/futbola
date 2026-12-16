import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import type { Dataset, Player } from '../src/domain/types';
import { ATTRIBUTE_NAMES, calculateOverall, type PlayerAttributes } from '../src/domain/attributes';
import { developPlayer, TRAINING_FOCI, type DevelopmentContext, type TrainingFocus } from '../src/domain/development';

const source = (data as Dataset).clubs.flatMap(c => c.players).find(p => p.position === 'MF')!;
const attrs = Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, 60])) as PlayerAttributes;
const player: Player = { ...source, age: 20, potential: 10, individualAttributes: attrs };
const context: DevelopmentContext = { seed: 42, minutes: 3420, rating: 8, focus: 'balanced', phase: 'season', round: 38 };
const gain = (result: ReturnType<typeof developPlayer>) => Object.values(result.development.deltas).reduce((a, b) => a + b, 0);
const develop = (changes: Partial<Player> = {}, ctx: Partial<DevelopmentContext> = {}) => developPlayer({ ...player, ...changes }, { ...context, ...ctx });

test('desenvolvimento é puro, determinístico e não altera atributos legados/origem', () => {
  const frozen = Object.freeze({ ...player, individualAttributes: Object.freeze({ ...attrs }), attributes: Object.freeze({ ...player.attributes }) });
  const before = JSON.stringify(frozen);
  const result = developPlayer(frozen, context);
  assert.deepEqual(result, developPlayer(frozen, context));
  assert.equal(JSON.stringify(frozen), before);
  assert.notEqual(result.player, frozen);
  assert.notEqual(result.player.individualAttributes, frozen.individualAttributes);
  assert.equal(result.player.attributes, frozen.attributes);
  assert.deepEqual(result.player.attributes, player.attributes);
  assert.equal(result.player.age, player.age, 'aniversário é responsabilidade da carreira');
  assert.equal(result.player.overall, calculateOverall(result.player.individualAttributes!, player.position));
  assert.equal(result.development.overallDelta, result.player.overall - calculateOverall(attrs, player.position));
  for (const name of ATTRIBUTE_NAMES) {
    const expected = result.player.individualAttributes![name] - attrs[name];
    assert(Math.abs((result.development.deltas[name] ?? 0) - expected) < 1e-6);
  }
  assert.notDeepEqual(result, develop({}, { seed: 43 }));
  assert.notDeepEqual(result, develop({}, { round: 37 }));
});

test('jovens crescem com minutos, nota e potencial; reservas ainda podem treinar', () => {
  const full = develop();
  const bench = develop({}, { minutes: 0 });
  assert(gain(full) > gain(bench));
  assert(full.development.overallDelta > 0, 'treino/minutos de jovem também elevam o overall derivado');
  assert(gain(bench) > 0);
  assert(gain(develop({}, { rating: 9 })) > gain(develop({}, { rating: 4 })));
  assert(gain(develop({ potential: 10 })) > gain(develop({ potential: 1 })));
  assert(gain(develop({ age: 20 })) > gain(develop({ age: 27 })));
  assert(gain(develop({ age: 27 })) > gain(develop({ age: 31 })));
  assert.deepEqual(develop({}, { minutes: 0, rating: 10 }), develop({}, { minutes: 0, rating: 1 }));
});

test('focos conhecidos privilegiam alvos sem converter potencial em força inicial', () => {
  assert.deepEqual(Object.keys(TRAINING_FOCI), ['balanced', 'finishing', 'passing', 'defending', 'physical', 'goalkeeping']);
  const balanced = develop().player.individualAttributes!;
  const focusAttribute = {
    finishing: 'finalizacao', passing: 'passe', defending: 'desarme', physical: 'folego',
    goalkeeping: 'reflexo',
  } as const;
  for (const [focus, name] of Object.entries(focusAttribute)) {
    const focused = develop({}, { focus: focus as TrainingFocus }).player.individualAttributes!;
    assert(focused[name] > balanced[name], focus);
    assert(focused[name] - attrs[name] > focused.marcacao - attrs.marcacao || focus === 'defending');
  }
  const ceiling = develop({ potential: 1 }).development.growthCeiling;
  const above = { ...attrs, passe: 95 };
  const result = develop({ potential: 1, individualAttributes: above });
  assert(ceiling < 95);
  assert.equal(result.player.individualAttributes!.passe, 95, 'teto não força regressão');
});

test('físicos declinam30+, técnicos preservados até33–35 e goleiros até35+', () => {
  const age30 = develop({ age: 30 });
  assert(age30.development.deltas.velocidade! < 0);
  assert(age30.development.deltas.passe! > 0);
  const age33 = develop({ age: 33 });
  assert(age33.development.deltas.passe! > 0);
  const age36 = develop({ age: 36 });
  assert(age36.development.deltas.passe! < 0);
  const keeper35 = develop({ age: 35, position: 'GK' }, { focus: 'goalkeeping' });
  assert(keeper35.development.deltas.reflexo! > 0);
  assert(keeper35.development.deltas.velocidade! < 0);
  const keeper38 = develop({ age: 38, position: 'GK' }, { focus: 'goalkeeping' });
  assert(keeper38.development.deltas.reflexo! < 0);
  assert(keeper35.development.deltas.velocidade! > develop({ age: 35 }).development.deltas.velocidade!);
});

test('rodadas acumulam frações persistíveis; season é alternativa agregada de38 períodos', () => {
  const round = develop({}, { phase: 'round', minutes: 90, round: 1 });
  assert(gain(round) > 0 && gain(round) < gain(develop()));
  assert(Object.values(round.development.deltas).some(value => value > 0 && value < 1));
  let current = player;
  for (let r = 1; r <= 38; r++) {
    current = developPlayer(current, { ...context, phase: 'round', minutes: 90, round: r }).player;
  }
  assert(current.individualAttributes!.passe > attrs.passe);
  const reload = JSON.parse(JSON.stringify(current)) as Player;
  const nextContext = { ...context, phase: 'round' as const, minutes: 90, round: 39 };
  assert.deepEqual(developPlayer(current, nextContext), developPlayer(reload, nextContext));
  assert.equal(developPlayer(player, { ...nextContext, minutes: 1000 }).development.minutes, 90);
});

test('648 jogadores e seis focos mantêm limites e origem; entrada inválida falha explicitamente', () => {
  for (const p of (data as Dataset).clubs.flatMap(c => c.players)) {
    const before = JSON.stringify(p);
    for (const focus of Object.keys(TRAINING_FOCI) as TrainingFocus[]) {
      const result = developPlayer(p, { ...context, focus });
      assert(Object.values(result.player.individualAttributes!).every(value => Number.isFinite(value) && value >= 1 && value <= 99));
      assert.equal(result.player.attributes, p.attributes);
      assert(!Object.hasOwn(p, 'individualAttributes'));
    }
    assert.equal(JSON.stringify(p), before);
  }
  assert.throws(() => develop({}, { minutes: NaN }), RangeError);
  assert.throws(() => develop({}, { rating: Infinity }), RangeError);
  assert.throws(() => develop({}, { seed: NaN }), RangeError);
  assert.throws(() => develop({}, { focus: 'toString' as TrainingFocus }), RangeError);
  assert.throws(() => develop({}, { focus: '__proto__' as TrainingFocus }), RangeError);
});
