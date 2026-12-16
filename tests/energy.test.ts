import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/data/brazil-mvp.json';
import type { Dataset, Player } from '../src/domain/types';
import { ATTRIBUTE_NAMES, type PlayerAttributes } from '../src/domain/attributes';
import { getEffectivePlayerAttributes, minuteEnergyCost, actionEnergyCost, recoverPlayerEnergy } from '../src/domain/energy';

const source = (data as Dataset).clubs.flatMap(c => c.players).find(p => p.position === 'MF')!;
const attrs = Object.fromEntries(ATTRIBUTE_NAMES.map(name => [name, 80])) as PlayerAttributes;
const player: Player = { ...source, age: 25, individualAttributes: attrs };

test('energia100 preserva atributos; fadiga maior nos físicos e menor nos mentais/técnicos', () => {
  const before = JSON.stringify(player);
  assert.deepEqual(getEffectivePlayerAttributes(player, 100), attrs);
  const fresh = getEffectivePlayerAttributes(player, 100);
  const tired = getEffectivePlayerAttributes(player, 20);
  const empty = getEffectivePlayerAttributes(player, 0);
  for (const name of ATTRIBUTE_NAMES) {
    assert(tired[name] <= fresh[name]);
    assert(empty[name] <= tired[name]);
    assert(empty[name] >= 1 && fresh[name] <= 99);
  }
  assert(fresh.explosao - tired.explosao > fresh.passe - tired.passe);
  assert(fresh.velocidade - tired.velocidade > fresh.armacao - tired.armacao);
  assert(fresh.passe - tired.passe > fresh.visaoDeJogo - tired.visaoDeJogo);
  assert.deepEqual(getEffectivePlayerAttributes(player, 20, false), tired);
  assert.deepEqual(getEffectivePlayerAttributes(player, 120), fresh);
  assert.deepEqual(getEffectivePlayerAttributes(player, -10), empty);
  assert.equal(JSON.stringify(player), before);
});

test('fôlego é forte no consumo/recuperação, não uma segunda redução efetiva', () => {
  const low = { ...player, individualAttributes: { ...attrs, folego: 10 } };
  const high = { ...player, individualAttributes: { ...attrs, folego: 99 } };
  assert(minuteEnergyCost(low, 1) > minuteEnergyCost(high, 1) * 1.8);
  for (const action of ['press', 'sprint', 'tackle'] as const) {
    assert(actionEnergyCost(low, action) > actionEnergyCost(high, action) * 1.8);
  }
  assert(recoverPlayerEnergy(high, 30, 2) > recoverPlayerEnergy(low, 30, 2));
  assert.equal(getEffectivePlayerAttributes(low, 20).passe, getEffectivePlayerAttributes(high, 20).passe);
});

test('auge22–28, pior32+, jovem ligeiramente oscilante mas determinístico; GK consome menos', () => {
  const cost = (age: number) => minuteEnergyCost({ ...player, age }, 1);
  assert.equal(cost(22), cost(28));
  assert(cost(33) > cost(28));
  assert(cost(39) > cost(33));
  assert(cost(19) >= cost(25) && cost(19) < cost(25) * 1.1);
  assert.equal(cost(19), cost(19));
  const keeper = { ...player, position: 'GK' } as Player;
  assert(minuteEnergyCost(keeper, 1) < minuteEnergyCost(player, 1) * .5);
  assert(actionEnergyCost(keeper, 'sprint') < actionEnergyCost(player, 'sprint'));
  assert(recoverPlayerEnergy({ ...player, age: 25 }, 30, 2) > recoverPlayerEnergy({ ...player, age: 38 }, 30, 2));
  const youngCosts = new Set(Array.from({ length: 20 }, (_, i) => minuteEnergyCost({ ...player, age: 19, id: `young-${i}` }, 1)));
  assert(youngCosts.size > 1);
});

test('custos positivos por minuto/ação, intensidade e duração graduais sem RNG global', () => {
  assert(minuteEnergyCost(player, 2) > minuteEnergyCost(player, 1));
  assert(minuteEnergyCost(player, 1) > minuteEnergyCost(player, 0));
  assert(minuteEnergyCost(player, 1, 95) > minuteEnergyCost(player, 1, 30));
  assert(actionEnergyCost(player, 'sprint') > actionEnergyCost(player, 'press'));
  assert(actionEnergyCost(player, 'press') > actionEnergyCost(player, 'tackle'));
  const players = (data as Dataset).clubs.flatMap(c => c.players);
  for (const p of players) {
    const cost = minuteEnergyCost(p, 1, 90);
    assert(Number.isFinite(cost) && cost > 0 && cost < 2);
    const effective = getEffectivePlayerAttributes(p, 15);
    assert(Object.values(effective).every(value => Number.isFinite(value) && value >= 1 && value <= 99));
  }
});

test('recuperação limitada a100, dias0/fracionários e valores finitos validados', () => {
  assert.equal(recoverPlayerEnergy(player, 40, 0), 40);
  assert.equal(recoverPlayerEnergy(player, 40, -1), 40);
  assert.equal(recoverPlayerEnergy(player, 40, 100), 100);
  assert.equal(recoverPlayerEnergy(player, 200, 1), 100);
  assert(recoverPlayerEnergy(player, 40, .5) > 40);
  assert(recoverPlayerEnergy(player, 40, .5) < recoverPlayerEnergy(player, 40, 1));
  assert.throws(() => recoverPlayerEnergy(player, NaN, 1), RangeError);
  assert.throws(() => recoverPlayerEnergy(player, 40, Infinity), RangeError);
  assert.throws(() => getEffectivePlayerAttributes(player, NaN), RangeError);
  assert.throws(() => minuteEnergyCost(player, Infinity), RangeError);
  assert.throws(() => minuteEnergyCost(player, 1, NaN), RangeError);
});
