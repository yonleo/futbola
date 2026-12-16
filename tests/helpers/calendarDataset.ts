import type { ModernDataset, Position } from '../../src/domain/types';

/** Synthetic, self-contained domain fixture: two disjoint leagues and one cup. */
export function calendarDataset(clubCount = 8): ModernDataset {
  if (!Number.isInteger(clubCount) || clubCount < 6 || clubCount > 8) throw new Error('Fixture accepts six to eight clubs.');
  const namespace = 'calendar-test';
  const clubs = Array.from({ length: clubCount }, (_, index) => {
    const id = `${namespace}:club-${index}`;
    return {
      id, name: `Clube sintético ${index}`, country: 'BRA', state: '', sourceLevel: 10,
      reputation: 5, stadium: `Campo ${index}`, capacity: 10000,
      players: Array.from({ length: 16 }, (_, p) => ({
        id: `${id}:player-${p}`, clubId: id, name: `Atleta ${index}-${p}`,
        position: (p < 2 ? 'GK' : p < 6 ? 'CB' : p < 8 ? 'FB' : p < 12 ? 'MF' : 'FW') as Position,
        side: 'B' as const, age: 24, country: 'BRA', potential: 6, sourceStarter: p !== 1 && p < 12,
        traits: [], overall: 60, attributes: { passing: 60, finishing: 60, defending: 60, goalkeeping: 60, stamina: 60 },
      })),
    };
  });
  const common = { season: 2027, selection: 'Fixture sintética calendar-1', doubleRound: true, promotionSlots: 0, relegationSlots: 0, scope: 'club' as const };
  const half = Math.ceil(clubCount / 2);
  return {
    schemaVersion: 2, namespace,
    source: { name: 'Fonte sintética de testes', version: '1', importedAt: '2026-12-16T00:00:00.000Z', selectedClubCount: clubs.length, selectedPlayerCount: clubs.length * 16 },
    clubs,
    competitions: [
      { ...common, id: `${namespace}:division-one`, name: 'Divisão sintética 1', tier: 1, format: 'league', clubIds: clubs.slice(0, half).map(c => c.id), promotionSlots: 0, relegationSlots: 1 },
      { ...common, id: `${namespace}:division-two`, name: 'Divisão sintética 2', tier: 2, format: 'league', clubIds: clubs.slice(half).map(c => c.id), promotionSlots: 1 },
      { ...common, id: `${namespace}:cup`, name: 'Copa sintética', tier: 1, format: 'cup', doubleRound: false, cup: { legs: 2, finalLegs: 1, advancePrize: 1000, titlePrize: 5000 }, clubIds: clubs.map(c => c.id) },
    ],
  };
}
