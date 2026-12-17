import { useState } from 'react';
import { standings } from '../domain/game';
import type { RoundSession } from '../domain/round';
import type { Career, Fixture } from '../domain/types';
import { ClubName } from '../components/ClubName';
import { MatchDetails } from '../components/MatchDetails';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export default function LiveRoundScreen({ career, session, paused, onPause, onResume, onStep, onFinish, onClub }: {
  career: Career;
  session: RoundSession | null;
  paused: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStep: () => void;
  onFinish: () => void;
  onClub: () => void;
}) {
  const [showTable, setShowTable] = useState(false);
  const clubs = new Map(career.clubs.map(club => [club.id, club]));
  const isOwn = (fixture: Fixture) => fixture.homeId === career.managedClubId || fixture.awayId === career.managedClubId;
  if (!session) return <RetroPanel title="Resumo Final da Rodada" className="post-round-summary">
    <ul className="final-score-list">{career.fixtures.filter(f => f.round === career.round - 1 && f.result).map(f => <li key={f.id}>{clubs.get(f.homeId)?.name} <strong>{f.result!.homeGoals} × {f.result!.awayGoals}</strong> {clubs.get(f.awayId)?.name}</li>)}</ul>
    <div className="screen-actions"><button onClick={() => setShowTable(v => !v)}>Ver Classificação</button><button className="primary" onClick={onClub}>Voltar ao Menu Principal</button></div>
    {showTable && <RetroTable caption="Classificação atualizada" rows={standings(career)} rowKey={row => row.clubId} columns={[{key:'name',label:'Clube',value:row=>row.name},{key:'points',label:'Pontos',value:row=>row.points}]} />}
  </RetroPanel>;

  // Partial results stay in presentation only; never mutate Career or expose a partial save.
  const matches: Fixture[] = session.matches.map(match => {
    const fixture = career.fixtures.find(item => item.id === match.fixtureId);
    return {
      id: match.fixtureId,
      round: session.round,
      homeId: fixture?.homeId ?? match.state.home.id,
      awayId: fixture?.awayId ?? match.state.away.id,
      result: match.state.result,
    };
  });
  const selected = matches.find(isOwn) ?? matches[0];
  const finished = session.minute >= 90;
  const ownBye = !matches.some(isOwn);
  return <div className="live-round-layout">
    <RetroPanel title={`Rodada ${session.round} ao vivo`} className="live-round-screen" aside={<span className="live-minute">{session.minute}′ · {finished ? 'Encerrada' : paused ? 'Pausada' : 'Em andamento'}</span>}>
      <div className="live-controls" aria-label="Controles da rodada ao vivo">
        <button type="button" onClick={paused ? onResume : onPause} disabled={finished}>{paused ? 'Continuar' : 'Pausar'}</button>
        <button type="button" onClick={onStep} disabled={!paused || finished}>Avançar minuto</button>
        <button type="button" className="primary" onClick={onFinish} disabled={finished}>Finalizar rodada</button>
      </div>
      <RetroTable<Fixture>
        caption={`Placares ao vivo da rodada ${session.round}`}
        className="games-table live-games-table"
        rows={matches}
        rowKey={fixture => fixture.id}
        rowClass={fixture => isOwn(fixture) ? 'own-row' : ''}
        columns={[
          { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.homeId)!} /> },
          { key: 'score', label: 'Placar', value: fixture => fixture.result!.homeGoals + fixture.result!.awayGoals, render: fixture => <strong className="score-cell" aria-label={`${fixture.result!.homeGoals} a ${fixture.result!.awayGoals}`}>{fixture.result!.homeGoals} × {fixture.result!.awayGoals}</strong> },
          { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId)?.name ?? '', render: fixture => <ClubName club={clubs.get(fixture.awayId)!} /> },
        ]}
      />
    </RetroPanel>
    {selected && <RetroPanel title="Detalhes da partida" className="live-match-details">
      {ownBye && <p className="muted">Seu clube folga nesta rodada. Acompanhando a primeira partida da liga.</p>}
      <MatchDetails career={career} fixture={selected} live />
    </RetroPanel>}
  </div>;
}
