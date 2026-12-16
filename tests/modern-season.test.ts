import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createModernCareer, prepareNextRound, startRound, finishRound, commitRound, isModernCareer } from '../src/domain/roundSimulator';
import { playerSalary } from '../src/domain/management';
import { ECONOMY_RULES } from '../src/domain/economy';
import { encodeCareerSave, decodeCareerSave } from '../src/domain/save';
import type { Dataset } from '../src/domain/types';

// Public, immutable historical dataset: this adapter opts into the modern
// constructor without changing the source fixture or requiring private saves.
const data: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));

test('modern season: 38 rounds reconcile evolution, frozen wages, ledger and save within 32 MiB', () => {
  const datasetBefore = structuredClone(data);
  let career = createModernCareer(data, data.clubs[0].id, 12345, 'Treinador de teste');
  const originBefore = structuredClone(career.origin);
  const attributesBefore = structuredClone(career.attributeDevelopment!.players);
  const wagesByClub = new Map(data.clubs.map(club => [club.id,
    -Math.round(club.players.reduce((sum, player) => sum + playerSalary(player), 0) * ECONOMY_RULES.annualWageMonths / 38),
  ]));

  assert.equal(data.clubs.length, 20);
  assert.equal(career.simulationModel, 'attributes-1');
  assert.equal(career.management.economy.model, 'round-ledger-1');
  while (career.round <= 38) {
    const prepared = prepareNextRound(career);
    const committed = commitRound(prepared, finishRound(startRound(prepared)));
    assert.ok(isModernCareer(committed));
    career = committed;
  }

  assert.equal(career.round, 39);
  assert.equal(Object.keys(career.results).length, 380);
  assert.ok(Object.values(career.results).every(result => result.simulationModel === 'attributes-1'));
  const ledger = career.management.economy.ledger;
  assert.equal(ledger.filter(entry => entry.type === 'wages').length, 760);
  assert.equal(ledger.filter(entry => entry.type === 'ticket').length, 380);
  assert.equal(ledger.filter(entry => entry.type === 'prize').length, 20);
  assert.equal(new Set(ledger.map(entry => entry.id)).size, ledger.length);
  for (const entry of ledger) {
    assert.ok(Number.isSafeInteger(entry.amount));
    if (entry.type === 'wages') assert.equal(entry.amount, wagesByClub.get(entry.clubId));
    if (entry.type === 'prize') assert.equal(entry.round, 38);
  }
  for (let round = 1; round <= 38; round++) {
    assert.equal(ledger.filter(entry => entry.type === 'wages' && entry.round === round).length, 20);
    assert.equal(ledger.filter(entry => entry.type === 'ticket' && entry.round === round).length, 10);
  }
  assert.notDeepEqual(career.attributeDevelopment!.players, attributesBefore, 'training must evolve player state without repricing signed wages');
  assert.deepEqual(career.origin, originBefore);
  assert.deepEqual(data, datasetBefore);
  assert.ok(career.origin.fixtures.every(fixture => fixture.result === null));
  assert.throws(() => startRound(career), /terminou/);

  const text = encodeCareerSave(career);
  const bytes = new TextEncoder().encode(text).length;
  assert.ok(bytes <= 32 * 1024 * 1024, `save has ${bytes} bytes`);
  assert.deepEqual(decodeCareerSave(text), career);
});
