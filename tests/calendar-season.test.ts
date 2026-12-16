import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCalendarCareer, calendarPauseReason, advanceUntilNextPause, startCalendarMatchday, commitCalendarMatchday } from '../src/domain/calendar';
import { finishRound } from '../src/domain/roundSimulator';
import { encodeCareerSave, decodeCareerSave } from '../src/domain/save';
import { playerSalary } from '../src/domain/management';
import { createRequire } from 'node:module';
import type { Dataset, ModernDataset } from '../src/domain/types';

// Public historical fixture, explicitly adapted as the app's external package;
// never a personal save. Exercises 380 matches, daily development and full replay.
const require = createRequire(import.meta.url);
const { toDataPackage } = require('../scripts/import-data.cjs');
const baseline: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
const data: ModernDataset = toDataPackage(baseline, { namespace: 'calendar-season', importedAt: '2026-12-16T00:00:00.000Z' });

test('calendar default: full 20-club season preserves source and reconciles monthly wages/save', () => {
  const before = structuredClone(data);
  let career = createCalendarCareer(data, data.clubs[0].id, 12345);
  const origin = structuredClone(career.origin);
  const attributes = structuredClone(career.attributeDevelopment.players);
  let matchdays = 0;
  while (calendarPauseReason(career)?.type !== 'finished') {
    career = advanceUntilNextPause(career);
    if (calendarPauseReason(career)?.type === 'matchday') {
      career = commitCalendarMatchday(career, { ...finishRound(startCalendarMatchday(career)), date: career.currentDate });
      assert.ok(++matchdays <= 38);
    }
  }
  assert.equal(matchdays, 38);
  assert.equal(career.fixtures.length, 380);
  assert.equal(Object.keys(career.results).length, 380);
  assert.ok(career.competitionStates.every(state => state.completed));
  assert.ok(Object.values(career.results).every(result => result.simulationModel === 'attributes-1'));
  const ledger = career.management.economy.ledger;
  const wages = ledger.filter(entry => entry.type === 'wages');
  const months = new Set(wages.map(entry => entry.date.slice(0, 7)));
  assert.equal(wages.length, months.size * 20);
  assert.equal(new Set(wages.map(entry => `${entry.clubId}:${entry.date.slice(0, 7)}`)).size, wages.length);
  for (const club of data.clubs) {
    const salary = -club.players.reduce((sum, player) => sum + playerSalary(player), 0);
    assert.ok(wages.filter(entry => entry.clubId === club.id).every(entry => entry.amount === salary));
  }
  assert.equal(ledger.filter(entry => entry.type === 'ticket').length, 380);
  assert.equal(ledger.filter(entry => entry.type === 'prize').length, 20);
  assert.equal(new Set(ledger.map(entry => entry.id)).size, ledger.length);
  assert.deepEqual(career.origin, origin);
  assert.deepEqual(data, before);
  assert.notDeepEqual(career.attributeDevelopment.players, attributes);
  const save = encodeCareerSave(career);
  const bytes = new TextEncoder().encode(save).length;
  assert.ok(bytes <= 32 * 1024 * 1024, `save has ${bytes} bytes`);
  assert.deepEqual(decodeCareerSave(save), career);
});
