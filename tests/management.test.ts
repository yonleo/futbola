import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { advanceRound, autoLineup, createCareer, validateLineup } from '../src/domain/game';
import { careerView } from '../src/domain/careerView';
import { decodeSave, encodeSave } from '../src/domain/save';
import { decodeDetailedSave, encodeDetailedSave } from '../src/domain/detailedSave';
import {
  clubFinance, currentClubs, finalizeTransfer, marketPlayers, toggleWatchlist,
  transferPreview, upgradeManagement,
} from '../src/domain/management';
import {
  commitRound, finishRound, migrateCareer, prepareNextRound, startRound, stepMinute,
} from '../src/domain/roundSimulator';
import type { DetailedCareer } from '../src/domain/detailedTypes';
import type { Dataset } from '../src/domain/types';

// Base pública local, sem saves pessoais. Preços e salários são apenas economia provisória.
const data: Dataset = JSON.parse(fs.readFileSync(new URL('../src/data/brazil-mvp.json', import.meta.url), 'utf8'));
const initial = (dataset = data): DetailedCareer => migrateCareer(createCareer(dataset, dataset.clubs[0].id, 12345));
const managed = (dataset = data): DetailedCareer => upgradeManagement(initial(dataset));
const playRound = (career: DetailedCareer): DetailedCareer => commitRound(career, finishRound(startRound(career)));

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function management(career: DetailedCareer) {
  assert(career.management, 'fixture precisa de gestão ativada');
  return career.management;
}
function buyable(career: DetailedCareer, accept: (id: string) => boolean = () => true) {
  const candidates = marketPlayers(career)
    .filter(row => row.club.id !== career.origin.managedClubId && accept(row.player.id))
    .sort((a, b) => a.value - b.value || a.player.id.localeCompare(b.player.id));
  for (const entry of candidates) {
    const preview = transferPreview(career, entry.player.id);
    if (preview.reason === null && preview.askingPrice <= preview.cash) return { entry, preview };
  }
  assert.fail('base local precisa de alvo com preview.reason === null e preço acessível');
}
function expectedRatings(career: DetailedCareer) {
  const totals: Record<string, { sum: number; appearances: number }> = {};
  for (const result of Object.values(career.results)) {
    for (const [id, rating] of Object.entries(result.ratings)) {
      const previous = totals[id] ?? { sum: 0, appearances: 0 };
      totals[id] = { sum: Math.round((previous.sum + rating) * 10) / 10, appearances: previous.appearances + 1 };
    }
  }
  return totals;
}
function rejectsSave(career: DetailedCareer, label: string) {
  assert.throws(() => decodeDetailedSave(JSON.stringify(career)), `decode: ${label}`);
  assert.throws(() => encodeDetailedSave(career), `encode: ${label}`);
}

// Amostra clonada para isolar recusas, sem depender de valores/níveis reais de clubes.
function refusalFixture(kind: 'cash' | 'interest' | 'minimum' | 'goalkeeper') {
  const dataset = structuredClone(data);
  const own = dataset.clubs[0], seller = dataset.clubs[1];
  own.players.forEach(player => { player.overall = kind === 'cash' || kind === 'interest' ? 1 : 80; });
  if (kind === 'minimum') {
    const lineup = autoLineup(seller);
    seller.players = seller.players.filter(player => lineup.includes(player.id));
  }
  if (kind === 'goalkeeper') {
    const keeper = seller.players.find(player => player.position === 'GK')!;
    seller.players = seller.players.filter(player => player.position !== 'GK' || player.id === keeper.id);
  }
  const target = kind === 'goalkeeper' ? seller.players.find(player => player.position === 'GK')! : seller.players.find(player => player.position !== 'GK')!;
  target.overall = kind === 'interest' ? 100 : kind === 'cash' ? 10 : 70;
  target.age = 25;
  const career = managed(dataset);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(career)), career, 'fixture de recusa deve ser save válido');
  return { career, target };
}

test('gestão: upgrade v2 -> v3 não muta entrada nem origem e agrega notas já disputadas', () => {
  const v2 = freeze(playRound(initial()));
  const before = JSON.stringify(v2);
  const upgraded = upgradeManagement(v2);
  assert.equal(upgraded.schemaVersion, 3);
  assert.equal(v2.schemaVersion, 2);
  assert.equal(v2.management, undefined);
  assert.deepEqual(management(upgraded), {
    startedRound: v2.round, watchlist: [], transfers: [], ratingTotals: expectedRatings(v2),
  });
  assert.deepEqual({ ...upgraded, schemaVersion: 2, management: undefined }, { ...v2, management: undefined });
  assert.notEqual(upgraded.origin, v2.origin);
  assert.deepEqual(upgraded.origin, v2.origin);
  assert.equal(JSON.stringify(v2), before);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(upgraded)), upgraded);
  assert.deepEqual(upgradeManagement(upgraded), upgraded, 'reativar não reinicializa gestão');
});

test('gestão: mercado expõe cada atleta, clube, titularidade e observação sem editar a carreira', () => {
  const career = freeze(managed());
  const before = JSON.stringify(career);
  const rows = marketPlayers(career);
  const allIds = career.origin.clubs.flatMap(club => club.players.map(player => player.id));
  assert.equal(rows.length, allIds.length);
  assert.deepEqual(new Set(rows.map(row => row.player.id)), new Set(allIds));
  const lineups = new Map(currentClubs(career).map(club => [club.id, autoLineup(club)]));
  for (const row of rows) {
    assert.equal(row.player.clubId, row.club.id);
    assert(row.club.players.some(player => player.id === row.player.id));
    assert.equal(row.status, lineups.get(row.club.id)!.includes(row.player.id) ? 'Titular' : 'Reserva');
    assert.equal(row.watched, false);
    assert(Number.isSafeInteger(row.value) && row.value >= 0);
    assert(Number.isSafeInteger(row.salary) && row.salary > 0);
  }
  assert.equal(JSON.stringify(career), before);
});

test('gestão: contratação efetiva caixa, folha e ownership dos dois clubes sem mutar origem', () => {
  const career = freeze(managed());
  const before = JSON.stringify(career);
  const { entry, preview } = buyable(career);
  const buyerId = career.origin.managedClubId, sellerId = entry.club.id;
  const buyerBefore = clubFinance(career, buyerId), sellerBefore = clubFinance(career, sellerId);
  const next = finalizeTransfer(career, entry.player.id, preview.askingPrice, false);
  assert.deepEqual(management(next).transfers, [{
    round: career.round, playerId: entry.player.id, from: sellerId, to: buyerId, amount: preview.askingPrice,
  }]);
  assert.deepEqual(clubFinance(next, buyerId), {
    ...buyerBefore, cash: buyerBefore.cash - preview.askingPrice, wageBill: buyerBefore.wageBill + preview.salary,
  });
  assert.deepEqual(clubFinance(next, sellerId), {
    ...sellerBefore, cash: sellerBefore.cash + preview.askingPrice, wageBill: sellerBefore.wageBill - preview.salary,
  });
  const clubs = currentClubs(next);
  const buyer = clubs.find(club => club.id === buyerId)!;
  const seller = clubs.find(club => club.id === sellerId)!;
  assert.deepEqual(buyer.players.find(player => player.id === entry.player.id), { ...entry.player, clubId: buyerId });
  assert(!seller.players.some(player => player.id === entry.player.id));
  assert.equal(clubs.flatMap(club => club.players).filter(player => player.id === entry.player.id).length, 1);
  assert.equal(validateLineup(seller, autoLineup(seller)), null);
  assert.equal(marketPlayers(next).find(row => row.player.id === entry.player.id)!.club.id, buyerId);
  assert.deepEqual(careerView(next).clubs, clubs);
  assert.deepEqual(next.players, career.players);
  assert.deepEqual(next.origin, career.origin);
  assert.equal(JSON.stringify(career), before);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(next)), next);
});

test('gestão: transferir após rodada e jogar outra preserva relações históricas e save v3', () => {
  const afterFirst = freeze(playRound(managed()));
  const firstResults = structuredClone(afterFirst.results);
  const { entry, preview } = buyable(afterFirst, id =>
    Object.values(afterFirst.results).some(result => Object.hasOwn(result.ratings, id)) &&
    afterFirst.players[id].suspendedGames === 0);
  const signed = finalizeTransfer(afterFirst, entry.player.id, preview.askingPrice, false);
  assert.equal(management(signed).transfers[0].round, 2);
  assert.equal(currentClubs(signed, 1).find(club => club.players.some(player => player.id === entry.player.id))!.id, entry.club.id);
  assert.equal(currentClubs(signed, 2).find(club => club.players.some(player => player.id === entry.player.id))!.id, signed.origin.managedClubId);
  // Escala o contratado na nova equipe para exercer as relações dos eventos/notas pós-transferência.
  const lineup = [...(signed.lineup ?? signed.origin.lineup)];
  lineup[entry.player.position === 'GK' ? 0 : 1] = entry.player.id;
  const ready = freeze(prepareNextRound({ ...signed, lineup }));
  const before = JSON.stringify(ready);
  const round = startRound(ready);
  const ownMatch = round.matches.find(match => [match.state.home.id, match.state.away.id].includes(ready.origin.managedClubId))!;
  const ownTeam = ownMatch.state.home.id === ready.origin.managedClubId ? ownMatch.state.home : ownMatch.state.away;
  assert(ownTeam.lineup.includes(entry.player.id));
  const next = commitRound(ready, finishRound(round));
  assert.equal(next.round, 3);
  const nextFixtures = next.origin.fixtures.filter(fixture => fixture.round === 2);
  assert.equal(Object.keys(next.results).length, Object.keys(firstResults).length + nextFixtures.length);
  for (const [id, result] of Object.entries(firstResults)) assert.deepEqual(next.results[id], result);
  assert(Object.hasOwn(next.results[ownMatch.fixtureId].ratings, entry.player.id));
  assert.equal(management(next).ratingTotals[entry.player.id].appearances, 2);
  assert.deepEqual(management(next).ratingTotals, expectedRatings(next));
  assert.deepEqual(next.origin, afterFirst.origin);
  assert.equal(JSON.stringify(ready), before);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(next)), next);
  assert.deepEqual(careerView(next).clubs, currentClubs(next));
});

test('gestão: regressão v1 mantém codec/continuação clássica e migração explícita', () => {
  const classic = freeze(advanceRound(createCareer(data, data.clubs[0].id, 12345)));
  const before = JSON.stringify(classic);
  const restored = decodeSave(encodeSave(classic));
  assert.deepEqual(restored, classic);
  assert.equal(restored.schemaVersion, 1);
  assert.deepEqual(advanceRound(restored), advanceRound(classic));
  const v2 = migrateCareer(restored);
  assert.equal(v2.schemaVersion, 2);
  assert.equal(v2.management, undefined);
  const v3 = upgradeManagement(v2);
  assert.deepEqual(v3.origin, classic);
  assert.equal(management(v3).startedRound, classic.round);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(v3)), v3);
  assert.throws(() => decodeSave(encodeDetailedSave(v3)), /incompatível/);
  assert.equal(JSON.stringify(classic), before);
});

test('gestão: regressão v2 sem metadados novos preserva codec e resultados após upgrade', () => {
  const old = playRound(initial());
  delete old.lineup;
  delete old.restedRound;
  const legacy = freeze(old);
  const before = JSON.stringify(legacy);
  const restored = decodeDetailedSave(encodeDetailedSave(legacy));
  assert.deepEqual(restored, legacy);
  assert.equal(restored.schemaVersion, 2);
  assert.equal(Object.hasOwn(restored, 'management'), false);
  const classicDetailed = playRound(prepareNextRound(restored));
  const withManagement = playRound(prepareNextRound(upgradeManagement(restored)));
  assert.deepEqual(withManagement.results, classicDetailed.results);
  assert.deepEqual(withManagement.players, classicDetailed.players);
  assert.deepEqual(withManagement.origin, classicDetailed.origin);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(classicDetailed)), classicDetailed);
  assert.equal(JSON.stringify(legacy), before);
});

test('gestão: watchlist alterna sem duplicar, persiste e rejeita atleta inválido ou gestão inativa', () => {
  const career = freeze(managed());
  const before = JSON.stringify(career);
  const { entry } = buyable(career);
  const watched = toggleWatchlist(career, entry.player.id);
  assert.deepEqual(management(watched).watchlist, [entry.player.id]);
  assert.equal(marketPlayers(watched).find(row => row.player.id === entry.player.id)!.watched, true);
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(watched)), watched);
  const removed = toggleWatchlist(freeze(watched), entry.player.id);
  assert.deepEqual(management(removed).watchlist, []);
  assert.equal(marketPlayers(removed).find(row => row.player.id === entry.player.id)!.watched, false);
  assert.throws(() => toggleWatchlist(career, 'atleta-inexistente'), /válido/);
  assert.throws(() => toggleWatchlist(initial(), entry.player.id), /Ative/);
  assert.equal(JSON.stringify(career), before);
});

test('gestão: watchlist alterada durante partida aceita commit sem perda ou alteração esportiva', () => {
  const base = managed();
  const ids = marketPlayers(base).slice(0, 3).map(row => row.player.id);
  const career = freeze(toggleWatchlist(base, ids[0]));
  const before = JSON.stringify(career);
  const started = stepMinute(startRound(career));
  const startedBefore = JSON.stringify(started);
  const edited = freeze(toggleWatchlist(toggleWatchlist(toggleWatchlist(career, ids[1]), ids[0]), ids[2]));
  const editedBefore = JSON.stringify(edited);
  const finished = finishRound(started);
  const control = commitRound(career, finished);
  const next = commitRound(edited, finished);
  assert.deepEqual(management(next).watchlist, [ids[1], ids[2]]);
  assert.deepEqual(next, { ...control, management: { ...management(control), watchlist: [ids[1], ids[2]] } });
  assert.deepEqual(management(next).ratingTotals, expectedRatings(next));
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(next)), next);
  assert.equal(JSON.stringify(career), before);
  assert.equal(JSON.stringify(edited), editedBefore);
  assert.equal(JSON.stringify(started), startedBefore);
});

test('gestão: active=true rejeita transferência válida sem alterar carreira ou sessão', () => {
  const career = freeze(managed());
  const { entry, preview } = buyable(career);
  const session = startRound(career);
  const before = JSON.stringify(career), sessionBefore = JSON.stringify(session);
  assert.throws(() => finalizeTransfer(career, entry.player.id, preview.askingPrice, true), /apito final/);
  assert.equal(JSON.stringify(career), before);
  assert.equal(JSON.stringify(session), sessionBefore);
});

test('gestão: preços inválidos, fracionários, não finitos e acima do caixa são rejeitados', () => {
  const career = freeze(managed());
  const { entry, preview } = buyable(career);
  const before = JSON.stringify(career);
  for (const amount of [-1, 0, preview.askingPrice - 1, preview.askingPrice + .5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, preview.cash + 1]) {
    assert.throws(() => finalizeTransfer(career, entry.player.id, amount, false), /Oferta inválida/, `valor ${amount}`);
  }
  assert.equal(JSON.stringify(career), before);
});

test('gestão: não negocia jogador próprio, inexistente ou sem ativação explícita', () => {
  const career = freeze(managed());
  const ownId = career.origin.lineup[1];
  const preview = transferPreview(career, ownId);
  assert.match(preview.reason!, /já pertence/);
  assert.equal(preview.clubInterest, false);
  assert.throws(() => finalizeTransfer(career, ownId, preview.askingPrice, false), /já pertence/);
  assert.throws(() => transferPreview(career, 'atleta-inexistente'), /não encontrado/);
  assert.throws(() => finalizeTransfer(career, 'atleta-inexistente', 1, false), /não encontrado/);
  const { entry, preview: valid } = buyable(career);
  assert.throws(() => finalizeTransfer(initial(), entry.player.id, valid.askingPrice, false), /Ative a gestão/);
});

test('gestão: preview e negociação recusam caixa insuficiente', () => {
  const { career, target } = refusalFixture('cash');
  const before = JSON.stringify(freeze(career));
  const preview = transferPreview(career, target.id);
  assert.equal(preview.playerInterest, true);
  assert.equal(preview.clubInterest, true);
  assert(preview.cash < preview.askingPrice);
  assert.match(preview.reason!, /Caixa insuficiente/);
  assert.throws(() => finalizeTransfer(career, target.id, preview.askingPrice, false), /Caixa insuficiente/);
  assert.equal(JSON.stringify(career), before);
});

test('gestão: preview e negociação respeitam falta de interesse do jogador', () => {
  const { career, target } = refusalFixture('interest');
  const before = JSON.stringify(freeze(career));
  const preview = transferPreview(career, target.id);
  assert.equal(preview.playerInterest, false);
  assert.equal(preview.clubInterest, true);
  assert.match(preview.reason!, /não tem interesse/);
  assert.throws(() => finalizeTransfer(career, target.id, preview.askingPrice, false), /não tem interesse/);
  assert.equal(JSON.stringify(career), before);
});

test('gestão: vendedor não libera atleta de elenco mínimo nem seu único goleiro', () => {
  for (const kind of ['minimum', 'goalkeeper'] as const) {
    const { career, target } = refusalFixture(kind);
    const before = JSON.stringify(freeze(career));
    const preview = transferPreview(career, target.id);
    assert.equal(preview.playerInterest, true);
    assert.equal(preview.clubInterest, false);
    assert.match(preview.reason!, /comprometer o elenco/);
    assert.throws(() => finalizeTransfer(career, target.id, preview.askingPrice, false), /comprometer o elenco/);
    assert.equal(JSON.stringify(career), before);
  }
});

test('gestão: codec rejeita ledger adulterado, duplicado, futuro ou anterior à ativação', () => {
  const career = upgradeManagement(playRound(initial()));
  const { entry, preview } = buyable(career);
  const valid = freeze(finalizeTransfer(career, entry.player.id, preview.askingPrice, false));
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(valid)), valid);
  const changes: [string, (broken: DetailedCareer) => void][] = [
    ['vendedor incorreto', c => { management(c).transfers[0].from = c.origin.managedClubId; }],
    ['comprador incorreto', c => { management(c).transfers[0].to = entry.club.id; }],
    ['atleta inexistente', c => { management(c).transfers[0].playerId = 'atleta-inexistente'; }],
    ['compra duplicada', c => { management(c).transfers.push({ ...management(c).transfers[0] }); }],
    ['antes da ativação', c => { management(c).transfers[0].round = management(c).startedRound - 1; }],
    ['rodada futura', c => { management(c).transfers[0].round = c.round + 1; }],
    ['preço insuficiente', c => { management(c).transfers[0].amount = preview.askingPrice - 1; }],
    ['valor acima do caixa', c => { management(c).transfers[0].amount = preview.cash + 1; }],
    ['valor fracionário', c => { management(c).transfers[0].amount += .5; }],
    ['gestão ausente no v3', c => { delete c.management; }],
    ['gestão indevida no v2', c => { c.schemaVersion = 2; }],
  ];
  for (const [label, change] of changes) {
    const broken = structuredClone(valid);
    change(broken);
    rejectsSave(broken, label);
  }
});

test('gestão: codec rejeita watchlist inválida e totais de notas adulterados', () => {
  const valid = freeze(playRound(managed()));
  const [id] = Object.keys(management(valid).ratingTotals);
  assert(id, 'rodada precisa ter notas calculadas');
  const changes: [string, (broken: DetailedCareer) => void][] = [
    ['watchlist inexistente', c => { management(c).watchlist = ['atleta-inexistente']; }],
    ['watchlist duplicada', c => { management(c).watchlist = [id, id]; }],
    ['soma alterada', c => { management(c).ratingTotals[id].sum += .1; }],
    ['presenças alteradas', c => { management(c).ratingTotals[id].appearances++; }],
    ['total removido', c => { delete management(c).ratingTotals[id]; }],
    ['total de atleta inexistente', c => { management(c).ratingTotals['atleta-inexistente'] = { sum: 6, appearances: 1 }; }],
  ];
  assert.deepEqual(decodeDetailedSave(encodeDetailedSave(valid)), valid);
  for (const [label, change] of changes) {
    const broken = structuredClone(valid);
    change(broken);
    rejectsSave(broken, label);
  }
});
