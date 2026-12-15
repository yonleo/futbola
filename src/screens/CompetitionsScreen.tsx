import { useState } from 'react';
import { standings } from '../domain/game';
import type { Career, Fixture, Standing } from '../domain/types';
import { ClubName } from '../components/ClubName';
import { MatchDetails } from '../components/MatchDetails';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

import type { DetailedCareer } from '../domain/detailedTypes';
import { topScorers } from '../domain/roundSimulator';
import DetailedMatchDetails from '../components/detailed/DetailedMatchDetails';

type RankedStanding = Standing & { rank: number };

export default function CompetitionsScreen({ career, round, setRound, detailed }: {
  detailed?: DetailedCareer | null; career: Career; round: number; setRound: (round: number) => void;
}) {
  const [view, setView] = useState<'Tabela' | 'Jogos' | 'Artilharia'>('Tabela');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const clubs = new Map(career.clubs.map(club => [club.id, club]));
  // The actual league position is captured before any presentation-only sort.
  const rows: RankedStanding[] = standings(career).map((row, index) => ({ ...row, rank: index + 1 }));
  const rounds = [...new Set(career.fixtures.map(fixture => fixture.round))].sort((a, b) => a - b);
  const fixtures = career.fixtures.filter(fixture => fixture.round === round);
  const isOwn = (fixture: Fixture) => fixture.homeId === career.managedClubId || fixture.awayId === career.managedClubId;
  const selected = fixtures.find(fixture => fixture.id === selectedId) ?? fixtures.find(isOwn) ?? fixtures[0];
  return <div className="competitions-screen">
    <nav className="sub-nav" aria-label="Consultar competição">
      {(['Tabela', 'Jogos', ...(detailed ? ['Artilharia' as const] : [])] as const).map(item => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}
    </nav>
    {view === 'Artilharia' && detailed ? <RetroPanel title="Artilharia"><RetroTable caption="Gols e assistências na carreira; assistências antigas indisponíveis." rows={topScorers(detailed)} rowKey={row => row.playerId} columns={[{ key: 'name', label: 'Jogador', value: row => row.name }, { key: 'club', label: 'Clube', value: row => clubs.get(row.clubId)?.name ?? '' }, { key: 'goals', label: 'Gols', numeric: true, value: row => row.goals }, { key: 'assists', label: 'Assistências', numeric: true, value: row => row.assists }]} /></RetroPanel> : view === 'Tabela' ? <RetroPanel title="Tabela" aside={<span className="muted">Liga de teste</span>}>
      <RetroTable<RankedStanding>
        caption="Classificação da Liga de teste; seu clube está destacado. Ordenar colunas não altera a posição na competição."
        className="standings-table"
        rows={rows}
        rowKey={row => row.clubId}
        rowClass={row => row.clubId === career.managedClubId ? 'own-row' : ''}
        columns={[
          { key: 'rank', label: '#', numeric: true, value: row => row.rank },
          { key: 'club', label: 'Clube', value: row => row.name, render: row => <><ClubName club={clubs.get(row.clubId)!} />{row.clubId === career.managedClubId && <span className="sr-only"> — seu clube</span>}</> },
          { key: 'points', label: 'P', numeric: true, value: row => row.points, render: row => <strong className="points">{row.points}</strong> },
          { key: 'played', label: 'J', numeric: true, value: row => row.played },
          { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
          { key: 'draws', label: 'E', numeric: true, value: row => row.draws },
          { key: 'losses', label: 'D', numeric: true, value: row => row.losses },
          { key: 'goalsFor', label: 'GP', numeric: true, value: row => row.goalsFor },
          { key: 'goalsAgainst', label: 'GC', numeric: true, value: row => row.goalsAgainst },
          { key: 'goalDifference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
        ]}
      />
      <p className="table-help">P: pontos; J: jogos; V: vitórias; E: empates; D: derrotas; GP: gols pró; GC: gols contra; SG: saldo de gols.</p>
    </RetroPanel> : <RetroPanel title="Jogos" aside={<div className="round-picker">
      <label htmlFor="games-round">Rodada</label>
      <select id="games-round" value={round} onChange={event => { setRound(Number(event.target.value)); setSelectedId(null); }}>
        {rounds.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </div>}>
      <div className="games-layout">
        <RetroTable<Fixture>
          caption={`Rodada ${round}. Selecione um placar para ver os detalhes.`}
          className="games-table"
          rows={fixtures}
          rowKey={fixture => fixture.id}
          rowClass={fixture => isOwn(fixture) ? 'own-row' : ''}
          columns={[
            { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.homeId)!} /> },
            { key: 'score', label: 'Placar', value: fixture => fixture.result ? fixture.result.homeGoals + fixture.result.awayGoals : -1, render: fixture => <span className="score-cell"><button
              type="button"
              aria-pressed={selected?.id === fixture.id}
              aria-label={`Detalhes: ${clubs.get(fixture.homeId)?.name} ${fixture.result ? `${fixture.result.homeGoals} a ${fixture.result.awayGoals}` : 'contra'} ${clubs.get(fixture.awayId)?.name}`}
              onClick={() => setSelectedId(fixture.id)}
            >{fixture.result ? `${fixture.result.homeGoals} × ${fixture.result.awayGoals}` : 'A jogar'}</button></span> },
            { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.awayId)!} /> },
          ]}
        />
        {selected ? <section className="game-detail-section" aria-labelledby="game-detail-heading">
          <h3 id="game-detail-heading">Detalhes da partida</h3>
          {detailed?.results[selected.id] ? <DetailedMatchDetails career={career} result={detailed.results[selected.id]} homeId={selected.homeId} awayId={selected.awayId} /> : <MatchDetails career={career} fixture={selected} />}
        </section> : <p className="muted">Nenhuma partida nesta rodada.</p>}
      </div>
    </RetroPanel>}
  </div>;
}
