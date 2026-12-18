import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutosave, indexedDbAutosaveStorage, type AutosaveStorage, type AutosaveSlots } from '../src/utils/autosave';

// Storage-only units: no claim of Worker, checkpoint, UI or official-codec integration.
function fixture() {
  let slots: AutosaveSlots = {};
  let failWrite = false;
  const storage: AutosaveStorage = {
    async read() { return structuredClone(slots); },
    async write(next) { if (failWrite) throw new Error('transaction aborted'); slots = structuredClone(next); },
    async clear() { slots = {}; },
  };
  const codec = {
    encode: (career: { turn: number }) => JSON.stringify(career),
    decode(text: string): { turn: number } {
      const value = JSON.parse(text);
      if (!Number.isSafeInteger(value.turn) || value.turn < 0) throw new Error('invalid fixture');
      return value;
    },
  };
  return { storage, codec, get slots() { return slots; }, corrupt() { slots.main!.text = 'corrupt'; }, fail() { failWrite = true; } };
}
test('autosave storage: rotates only after successful atomic commit and restores main', async () => {
  const f = fixture(), save = createAutosave(f.storage, f.codec, () => new Date('2026-12-18T12:00:00Z'));
  assert.equal((await save.restore()).status, 'empty');
  assert.equal((await save.save({ turn: 1 }, { matchActive: false, matchPaused: false })).status, 'saved');
  assert.equal((await save.save({ turn: 2 }, { matchActive: false, matchPaused: false })).status, 'saved');
  assert.equal(f.codec.decode(f.slots.backup!.text).turn, 1);
  const restored = await save.restore();
  assert.equal(restored.status, 'restored');
  if (restored.status === 'restored') { assert.equal(restored.source, 'main'); assert.equal(restored.career.turn, 2); }
});
test('autosave storage: corrupt main falls back to validated backup and preserves it on failure', async () => {
  const f = fixture(), save = createAutosave(f.storage, f.codec);
  await save.save({ turn: 1 }, { matchActive: false, matchPaused: false });
  await save.save({ turn: 2 }, { matchActive: false, matchPaused: false });
  f.corrupt();
  const restored = await save.restore();
  assert.equal(restored.status, 'restored');
  if (restored.status === 'restored') { assert.equal(restored.source, 'backup'); assert.equal(restored.career.turn, 1); }
  const before = structuredClone(f.slots); f.fail();
  assert.equal((await save.save({ turn: 3 }, { matchActive: false, matchPaused: false })).status, 'unavailable');
  assert.deepEqual(f.slots, before);
});
test('autosave storage: active or paused match does not encode or access storage', async () => {
  let calls = 0;
  const storage: AutosaveStorage = { async read() { calls++; return {}; }, async write() { calls++; }, async clear() { calls++; } };
  const save = createAutosave(storage, { encode() { calls++; return ''; }, decode() { calls++; return {}; } });
  assert.equal((await save.save({}, { matchActive: true, matchPaused: false })).status, 'skipped');
  assert.equal((await save.save({}, { matchActive: false, matchPaused: true })).status, 'skipped');
  assert.equal(calls, 0);
});
test('autosave storage: unavailable IndexedDB degrades without throwing', async () => {
  const f = fixture(), save = createAutosave(indexedDbAutosaveStorage(), f.codec);
  assert.equal((await save.restore()).status, 'unavailable');
  assert.equal((await save.save({ turn: 1 }, { matchActive: false, matchPaused: false })).status, 'unavailable');
  assert.equal((await save.clear()).status, 'unavailable');
});
test('autosave storage: both corrupt slots warn without discarding recovery data', async () => {
  const storage: AutosaveStorage = {
    async read() { return { main: { version: 1, text: 'invalid', savedAt: '2026-12-18T12:00:00Z' }, backup: { version: 1, text: '{}', savedAt: '2026-12-18T11:00:00Z' } }; },
    async write() { assert.fail('restore must not write'); },
    async clear() { assert.fail('restore must not erase'); },
  };
  const save = createAutosave(storage, fixture().codec);
  assert.equal((await save.restore()).status, 'unavailable');
});
test('autosave storage: unvalidated encoding never replaces slots', async () => {
  let accessed = false;
  const storage: AutosaveStorage = { async read() { accessed = true; return {}; }, async write() { accessed = true; }, async clear() {} };
  const save = createAutosave(storage, { encode() { return '{}'; }, decode(): object { throw new Error('official codec would reject'); } });
  assert.equal((await save.save({}, { matchActive: false, matchPaused: false })).status, 'unavailable');
  assert.equal(accessed, false);
});
test('autosave storage: queued writes preserve the immediately previous valid slot', async () => {
  const f = fixture(), save = createAutosave(f.storage, f.codec);
  await Promise.all([1, 2, 3].map(turn => save.save({ turn }, { matchActive: false, matchPaused: false })));
  assert.equal(f.codec.decode(f.slots.main!.text).turn, 3);
  assert.equal(f.codec.decode(f.slots.backup!.text).turn, 2);
  assert.equal((await save.clear()).status, 'empty');
  assert.deepEqual(f.slots, {});
});
