import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { attributeClub, startAttributeFixture } from '../scripts/experiment-attributes';
import { startDetailedMatch, stepMinute, finishDetailedMatch, applyMatchDecision } from '../src/domain/matchEngine';
import { resolveShootout } from '../src/domain/competitions';
import type { DetailedMatch, MatchOptions, SetPieceTakers, Side } from '../src/domain/detailedTypes';

// Synthetic clubs only. Baselines captured before the preference implementation.
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rules = 'ux-stadium-setpieces-1' as const;
function fixture(seed = 1, takers: SetPieceTakers = {}, side: Side = 'home') {
  return startAttributeFixture(seed, undefined, undefined, { setPieceContext: { rules, [side]: takers } });
}
function restart(state: DetailedMatch, kind: 'penalty' | 'corner' | 'freeKick', side: Side = 'home') {
  state.possession = { side, zone: 'attacking', transition: false, restart: kind };
  const next = stepMinute(state);
  return next.result.events.filter(e => e.sequenceId === 's1');
}
function withoutPreferences(state: DetailedMatch) {
  const copy = structuredClone(state);
  delete copy.setPieceContext;
  delete copy.home.setPieceTakers;
  delete copy.away.setPieceTakers;
  return copy;
}

test('set pieces: historical synthetic match and shootout hashes stay exact', () => {
  const baselines = {
    'attributes-1': 'cfc6129e1b93fe0deaeae3c98e5b7e8c30946222bf8cbcc6e7554be3a927e435',
    'events-1': 'c01a5d0347c1f203afcc597ff5740f959ff1f6eafbc2fdc4178d80646ff9dd8e',
    legacy: '8d3ed1a91332539a86473547e516a3f3e90027ad6998f93431bb9e902895306c',
  };
  for (const simulationModel of ['attributes-1', 'events-1', 'legacy'] as const) {
    const home = attributeClub('home'), away = attributeClub('away');
    const initial = startDetailedMatch(home, away, { seed: 314159, simulationModel, homeAI: false, awayAI: false,
      homeLineup: home.players.slice(0, 11).map(p => p.id), awayLineup: away.players.slice(0, 11).map(p => p.id) });
    assert.equal(digest(finishDetailedMatch(initial)), baselines[simulationModel]);
    assert.equal(initial.setPieceContext, undefined);
    assert.equal(initial.home.setPieceTakers, undefined);
  }
  const initial = startAttributeFixture(314159);
  assert.equal(digest(resolveShootout(initial.home, initial.away, 314159)), '1112b32749eae38b0a04bf26fe43e0ce10306adf88c4ea1af5fbafedf953a2cf');
});

test('set pieces: explicit context is cloned; previous engines never activate preferences', () => {
  const context = { rules, home: { penalty: 'home-3' }, away: { corner: 'away-4' } };
  const state = startAttributeFixture(1, undefined, undefined, { setPieceContext: context });
  context.home.penalty = 'home-6';
  assert.equal(state.home.setPieceTakers?.penalty, 'home-3');
  assert.equal(state.setPieceContext?.home?.penalty, 'home-3');
  state.home.setPieceTakers!.penalty = null;
  assert.equal(state.setPieceContext?.home?.penalty, 'home-3');
  for (const simulationModel of ['events-1', 'legacy'] as const) {
    const old = startDetailedMatch(attributeClub('home'), attributeClub('away'), { seed: 1, simulationModel, setPieceContext: context });
    assert.equal(old.setPieceContext, undefined);
    assert.equal(old.home.setPieceTakers, undefined);
  }
  const invalidContext = { rules: 'not-enabled', home: { penalty: 'home-3' } } as unknown as MatchOptions['setPieceContext'];
  assert.equal(startAttributeFixture(1, undefined, undefined, { setPieceContext: invalidContext }).home.setPieceTakers, undefined);
});

test('set pieces: penalties and direct free kicks use a playing manual taker, even goalkeeper', () => {
  for (const side of ['home', 'away'] as const) for (const id of [`${side}-3`, `${side}-0`]) {
    let direct = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const penalty = restart(fixture(seed, { penalty: id }, side), 'penalty', side).find(e => e.delivery === 'penalty');
      assert(penalty);
      assert.equal(penalty.playerId, id);
      assert.equal(penalty.assistId, undefined);
      const freeKick = restart(fixture(seed, { freeKick: id }, side), 'freeKick', side).find(e => e.delivery === 'directFreeKick');
      if (freeKick) { direct++; assert.equal(freeKick.playerId, id); assert.equal(freeKick.assistId, undefined); }
    }
    assert(direct > 0);
  }
});

test('set pieces: corners and crossed free kicks use manual creator, never their own header', () => {
  for (const side of ['home', 'away'] as const) for (const id of [`${side}-8`, `${side}-0`]) {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) for (const kind of ['corner', 'freeKick'] as const) {
      const events = restart(fixture(seed, { corner: id, freeKick: `${side}-3` }, side), kind, side);
      const shot = events.find(e => e.delivery === (kind === 'corner' ? 'header' : 'crossFreeKick'));
      if (!shot) continue;
      seen.add(kind);
      const cross = events.find(e => e.type === 'pass' && e.phase === 'creation');
      assert(cross);
      assert.equal(cross.playerId, id);
      assert.notEqual(shot.playerId, id);
      if (shot.type === 'goal') assert.equal(shot.assistId, id);
    }
    assert.deepEqual([...seen].sort(), ['corner', 'freeKick']);
  }
});

test('set pieces: null, bench, missing/sold or unavailable preferences retain exact automatic RNG', () => {
  for (const taker of [null, 'home-12', 'sold-player', 'away-3']) for (const kind of ['corner', 'freeKick', 'penalty'] as const) {
    const baseline = startAttributeFixture(73);
    const manual = fixture(73, { penalty: taker, freeKick: taker, corner: taker });
    baseline.possession = manual.possession = { side: 'home', zone: 'attacking', transition: false, restart: kind };
    assert.deepEqual(withoutPreferences(stepMinute(manual)), stepMinute(baseline));
  }
  for (const status of ['bench', 'substituted', 'sentOff'] as const) {
    const baseline = startAttributeFixture(73);
    // Status takes precedence even if a stale lineup still holds the ID.
    baseline.home.players['home-3'].status = status;
    const manual = structuredClone(baseline);
    manual.setPieceContext = { rules };
    manual.home.setPieceTakers = { penalty: 'home-3', freeKick: 'home-3', corner: 'home-3' };
    for (const kind of ['corner', 'freeKick', 'penalty'] as const) {
      baseline.possession = manual.possession = { side: 'home', zone: 'attacking', transition: false, restart: kind };
      assert.deepEqual(withoutPreferences(stepMinute(manual)), stepMinute(baseline));
    }
  }
});

test('set pieces: normal tactics command accepts own bench IDs atomically, records clone and consumes no RNG', () => {
  for (const tacticalRules of [undefined, 'manager-career-1'] as const) {
    const initial = startAttributeFixture(17, undefined, undefined, { tacticalRules, setPieceContext: { rules } });
    const before = JSON.stringify(initial);
    const takers = { penalty: 'home-12', freeKick: 'home-3', corner: null };
    const command = { type: 'tactics' as const, tactics: { ...initial.home.tactics, mentality: 'attacking' as const }, setPieceTakers: takers };
    const next = applyMatchDecision(initial, 'home', command);
    assert.equal(JSON.stringify(initial), before);
    assert.equal(next.rngState, initial.rngState);
    assert.deepEqual(next.home.setPieceTakers, takers);
    assert.equal(next.home.tactics.mentality, 'attacking');
    assert.equal(next.decisions.length, 1);
    assert.deepEqual(next.decisions[0].command, command);
    takers.freeKick = 'home-5';
    assert.equal(next.home.setPieceTakers?.freeKick, 'home-3');
    const cleared = applyMatchDecision(next, 'home', { type: 'tactics', tactics: next.home.tactics, setPieceTakers: {} });
    assert.deepEqual(cleared.home.setPieceTakers, {});
    assert.deepEqual(next.home.setPieceTakers, { penalty: 'home-12', freeKick: 'home-3', corner: null });
    const played = stepMinute(next);
    assert.notEqual(played.rngState, next.rngState);
  }
});

test('set pieces: selected bench taker becomes active after substitution; outgoing choice falls back', () => {
  const initial = fixture(31, { penalty: 'home-12' });
  const sub = { type: 'substitute' as const, outgoingId: 'home-1', incomingId: 'home-12' };
  const entered = applyMatchDecision(initial, 'home', sub);
  assert.equal(entered.home.players['home-12'].status, 'playing');
  assert.equal(restart(entered, 'penalty').find(e => e.delivery === 'penalty')?.playerId, 'home-12');
  const replaced = fixture(31, { penalty: 'home-1' });
  const after = applyMatchDecision(replaced, 'home', sub);
  assert.notEqual(restart(after, 'penalty').find(e => e.delivery === 'penalty')?.playerId, 'home-1');
});

test('set pieces: serialized live commands replay exactly and do not alter open-play selection', () => {
  const initial = fixture(19, { penalty: 'home-3', freeKick: 'home-3', corner: 'home-3' });
  const baseline = startAttributeFixture(19);
  const withPrefs = restart(initial, 'penalty');
  assert(withPrefs.some(e => e.playerId === 'home-3' && e.delivery === 'penalty'));
  // Preferences alone do not add a roll or alter ordinary attacking selection.
  const ordinary = fixture(19, { penalty: 'home-3', freeKick: 'home-3', corner: 'home-3' });
  ordinary.possession = baseline.possession = { side: 'home', zone: 'attacking', transition: false };
  assert.deepEqual(withoutPreferences(stepMinute(ordinary)), stepMinute(baseline));
  let first = fixture(19), replay = JSON.parse(JSON.stringify(first)) as DetailedMatch;
  for (let minute = 0; minute < 20; minute++) {
    if (minute === 10) {
      const command = { type: 'tactics' as const, tactics: first.home.tactics, setPieceTakers: { corner: 'home-3', penalty: 'home-0' } };
      const before = JSON.stringify(first);
      first = applyMatchDecision(first, 'home', command);
      replay = applyMatchDecision(replay, 'home', JSON.parse(JSON.stringify(command)));
      assert.notEqual(JSON.stringify(first), before);
    }
    first = stepMinute(first);
    replay = stepMinute(JSON.parse(JSON.stringify(replay)) as DetailedMatch);
  }
  assert.deepEqual(first, replay);
});

test('set pieces: command rejects wrong IDs and old context without mutating state', () => {
  const state = fixture(42);
  const before = JSON.stringify(state);
  for (const takers of [{ penalty: 'away-3' }, { freeKick: 'missing' }, { corner: '' }, { penalty: 'toString' }]) {
    assert.throws(() => applyMatchDecision(state, 'home', { type: 'tactics', tactics: state.home.tactics, setPieceTakers: takers }), /Cobradores inválidos/);
    assert.equal(JSON.stringify(state), before);
  }
  const old = startAttributeFixture(42);
  assert.throws(() => applyMatchDecision(old, 'home', { type: 'tactics', tactics: old.home.tactics, setPieceTakers: {} }), /ux-stadium-setpieces-1/);
  assert.throws(() => applyMatchDecision({ ...state, status: 'finished' }, 'home', { type: 'tactics', tactics: state.home.tactics, setPieceTakers: {} }), /terminou/);
});

test('set pieces: shootout puts playing preferred penalty taker first and preserves automatic rest', () => {
  const initial = fixture(7, { penalty: 'home-9' });
  initial.away.setPieceTakers = { penalty: 'away-9' };
  const before = JSON.stringify(initial);
  const result = resolveShootout(initial.home, initial.away, 99);
  for (const side of ['home', 'away'] as const) {
    const kicks = result.kicks.filter(k => k.clubId === initial[side].id);
    assert.equal(kicks[0].playerId, `${side}-9`);
    assert.equal(kicks[1].playerId, `${side}-0`);
  }
  assert.deepEqual(result, resolveShootout(initial.home, initial.away, 99));
  assert.equal(JSON.stringify(initial), before);
  const automatic = startAttributeFixture(7);
  for (const id of [null, 'missing', 'home-12']) {
    const manual = fixture(7, { penalty: id });
    assert.deepEqual(resolveShootout(manual.home, manual.away, 99), resolveShootout(automatic.home, automatic.away, 99));
  }
});

test('set pieces: shootout reduction preserves keeper, eligible manual and stable remaining order', () => {
  const state = fixture(7, { penalty: 'home-9' });
  for (const id of ['away-8', 'away-9', 'away-10']) {
    state.away.players[id].status = 'sentOff';
    state.away.lineup[state.away.players[id].slot!] = null;
    state.away.players[id].slot = null;
  }
  const result = resolveShootout(state.home, state.away, 100);
  assert.equal(result.kicks.find(k => k.clubId === 'home')?.playerId, 'home-9');
  assert(result.kicks.every(k => state[k.clubId as Side].players[k.playerId].status === 'playing'));
  const unavailable = structuredClone(state);
  unavailable.home.players['home-9'].status = 'substituted';
  unavailable.home.lineup[9] = null;
  const automatic = structuredClone(unavailable);
  delete automatic.home.setPieceTakers;
  assert.deepEqual(resolveShootout(unavailable.home, unavailable.away, 100), resolveShootout(automatic.home, automatic.away, 100));
});
