import { useCallback, useRef, useState } from 'react';
import { standings } from '../domain/game';
import { currentClubs } from '../domain/management';
import type { Career, Club, Fixture, Standing } from '../domain/types';
import type { DetailedCareer } from '../domain/detailedTypes';
import { ClubName } from '../components/ClubName';
import ClubQuickView from '../components/ClubQuickView';
import { MatchDetails } from '../components/MatchDetails';
import DetailedMatchDetails from '../components/detailed/DetailedMatchDetails';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';

export interface CompetitionView {
  competition: Career['competition'];
  clubs: Career['clubs'];
  fixtures: Career['fixtures'];
}

type RankedStanding = Standing & { rank: number };
type Leader = {
  playerId: string; name: string; clubId: string; goals: number; assists: number;
  ratingSum: number; games: number; average: number | null;
};
const views = ['Classificação', 'Tabela de Rodadas', 'Artilharia & Líderes'] as const;
const formLabels = { V: 'Vitória', E: 'Empate', D: 'Derrota' };
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// A projection and its original fixtures describe the same matches, not extra goals.
// Only completed, persisted results participate; no live snapshot or career counters.
function competitionLeaders(view: CompetitionView, detailed?: DetailedCareer | null): Leader[] {
  const sameCompetition = detailed && (detailed.competitions?.some(item => item.id === view.competition.id) || detailed.origin.competition.id === view.competition.id) ? detailed : null;
  const players = new Map([
    ...(sameCompetition?.origin.clubs ?? []).flatMap(club => club.players),
    ...view.clubs.flatMap(club => club.players),
  ].map(player => [player.id, player]));
  const fixtures = new Map([
    ...(sameCompetition?.origin.fixtures.filter(fixture => !fixture.competitionId || fixture.competitionId === view.competition.id) ?? []), ...view.fixtures,
  ].map(fixture => [fixture.id, fixture]));
  const leaders = new Map<string, Leader>();
  function playerRow(playerId: string, teamId?: string): Leader {
    let row = leaders.get(playerId);
    if (!row) {
      const player = players.get(playerId);
      row = { playerId, name: player?.name ?? playerId, clubId: player?.clubId ?? teamId ?? '', goals: 0, assists: 0, ratingSum: 0, games: 0, average: null };
      leaders.set(playerId, row);
    }
    return row;
  }
  for (const fixture of fixtures.values()) {
    const result = sameCompetition?.results[fixture.id];
    // Detailed goals replace their projected copies; classic historical goals remain.
    for (const goal of (result?.events ?? fixture.result?.events ?? [])) {
      if (goal.type !== 'goal' || !goal.playerId) continue;
      playerRow(goal.playerId, goal.teamId).goals++;
    }
    if (!result) continue;
    for (const event of result.events) {
      if (event.type === 'goal' && event.assistId) playerRow(event.assistId, event.teamId).assists++;
    }
    for (const [playerId, rating] of Object.entries(result.ratings)) {
      if (!Number.isFinite(rating)) continue;
      const row = playerRow(playerId);
      row.ratingSum += rating;
      row.games++;
    }
  }
  return [...leaders.values()].map(row => ({ ...row, average: row.games ? row.ratingSum / row.games : null }))
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.playerId.localeCompare(b.playerId));
}

export default function CompetitionsScreen({ career, round, setRound, detailed, competitions }: {
  detailed?: DetailedCareer | null; career: Career; round: number; setRound: (round: number) => void;
  competitions?: CompetitionView[];
}) {
  const [view, setView] = useState<typeof views[number]>('Classificação');
  const [competitionId, setCompetitionId] = useState(career.competition.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [clubSelection, setClubSelection] = useState<{ competitionId: string; clubId: string } | null>(null);
  const clubTrigger = useRef<HTMLButtonElement | null>(null);
  // The selector contains loaded IDs only. An absent/empty list uses the actual career.
  const careerCompetitions: CompetitionView[] = detailed?.competitions?.map(competition => ({ competition,
    clubs: career.clubs.filter(club => competition.clubIds.includes(club.id)),
    fixtures: career.fixtures.filter(fixture => fixture.competitionId === competition.id) })) ?? [career];
  const loaded = [...new Map((competitions?.length ? competitions : careerCompetitions).map(item => [item.competition.id, item])).values()];
  const competition = loaded.find(item => item.competition.id === competitionId) ?? loaded[0];
  const selectedCareer: Career = { ...career, ...competition };
  const sameDetailed = detailed && (detailed.competitions?.some(item => item.id === competition.competition.id) || detailed.origin.competition.id === competition.competition.id) ? detailed : null;
  const clubs = new Map(competition.clubs.map(club => [club.id, club]));
  // Capture sporting rank before RetroTable applies any presentation-only sort.
  const rows: RankedStanding[] = standings(selectedCareer).map((row, index) => ({ ...row, rank: index + 1 }));
  const rounds = [...new Set(competition.fixtures.map(fixture => fixture.round))].sort((a, b) => a - b);
  const activeRound = rounds.includes(round) ? round : (rounds.find(value => value >= round) ?? rounds.at(-1));
  const roundIndex = activeRound === undefined ? -1 : rounds.indexOf(activeRound);
  const fixtures = competition.fixtures.filter(fixture => fixture.round === activeRound);
  const isOwn = (fixture: Fixture) => fixture.homeId === career.managedClubId || fixture.awayId === career.managedClubId;
  const selected = fixtures.find(fixture => fixture.id === selectedId) ?? fixtures.find(isOwn) ?? fixtures[0];
  const selectedClub = clubSelection?.competitionId === competition.competition.id ? clubs.get(clubSelection.clubId) : undefined;
  const leaders = competitionLeaders(competition, sameDetailed);
  const closeClub = useCallback(() => {
    setClubSelection(null);
    clubTrigger.current?.focus();
  }, []);
  const changeRound = (value: number) => { setRound(value); setSelectedId(null); };
  function clubButton(club?: Club) {
    if (!club) return <span className="muted">Clube não encontrado</span>;
    return <button type="button" className="club-link" aria-label={`Ver ficha de ${club.name}`}
      aria-expanded={selectedClub?.id === club.id}
      onClick={event => {
        clubTrigger.current = event.currentTarget;
        setClubSelection({ competitionId: competition.competition.id, clubId: club.id });
      }}><ClubName club={club} /></button>;
  }

  return <div className="competitions-screen">
    <div className="competition-picker filter-field">
      <label htmlFor="competition-picker">Competição</label>
      <select id="competition-picker" value={competition.competition.id} onChange={event => {
        const next = loaded.find(item => item.competition.id === event.target.value);
        if (!next) return;
        setCompetitionId(next.competition.id);
        setSelectedId(null);
        setClubSelection(null);
        const nextRounds = [...new Set(next.fixtures.map(fixture => fixture.round))].sort((a, b) => a - b);
        if (!nextRounds.includes(round) && nextRounds.length) setRound(nextRounds[0]);
      }}>
        {loaded.map(item => <option key={item.competition.id} value={item.competition.id}>{item.competition.name} · {item.competition.season}</option>)}
      </select>
    </div>
    {loaded.length === 1 && <p className="table-help">Apenas uma competição carregada. Outras ligas não estão disponíveis nesta carreira.</p>}
    <nav className="sub-nav" aria-label="Consultar competição">
      {views.map(item => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>{item}</button>)}
    </nav>
    {selectedClub && <ClubQuickView club={selectedClub} standing={rows.find(row => row.clubId === selectedClub.id)} onClose={closeClub} />}
    {view === 'Classificação' ? <RetroPanel key={`${competition.competition.id}:standings`} title="Classificação" aside={<span className="muted">{competition.competition.name}</span>}>
      <RetroTable<RankedStanding>
        caption="Classificação da competição; seu clube está destacado. Ordenar colunas não altera a posição nem as faixas."
        className="standings-table"
        rows={rows}
        rowKey={row => row.clubId}
        rowClass={row => [
          row.clubId === career.managedClubId ? 'own-row' : '',
          row.rank === 1 ? 'zone-title' : '',
          rows.length >= 8 && row.rank <= Math.min(4, rows.length) ? 'zone-top' : '',
          rows.length >= 8 && row.rank > rows.length - 4 ? 'zone-bottom' : '',
        ].filter(Boolean).join(' ')}
        columns={[
          { key: 'rank', label: 'Pos', numeric: true, value: row => row.rank },
          { key: 'club', label: 'Clube', value: row => row.name, render: row => <>{clubButton(clubs.get(row.clubId))}{row.clubId === career.managedClubId && <span className="sr-only"> — seu clube</span>}</> },
          { key: 'points', label: 'P', numeric: true, value: row => row.points, render: row => <strong className="points">{row.points}</strong> },
          { key: 'played', label: 'J', numeric: true, value: row => row.played },
          { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
          { key: 'draws', label: 'E', numeric: true, value: row => row.draws },
          { key: 'losses', label: 'D', numeric: true, value: row => row.losses },
          { key: 'goalsFor', label: 'GP', numeric: true, value: row => row.goalsFor },
          { key: 'goalsAgainst', label: 'GC', numeric: true, value: row => row.goalsAgainst },
          { key: 'goalDifference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
          { key: 'form', label: 'Últimos 5', value: row => row.form.slice(-5).join(''), render: row => {
            const form = row.form.slice(-5);
            return <span className="form-dots" role="img" aria-label={`Últimos jogos, do mais antigo ao mais recente: ${form.length ? form.map(value => formLabels[value]).join(', ') : 'nenhum jogo'}`}>
              {Array.from({ length: 5 }, (_, index) => {
                const result = form[index];
                return <span key={index} aria-hidden="true" className={`form-dot ${result ? `form-${result.toLowerCase()}` : 'form-empty'}`} title={result ? formLabels[result] : 'Sem jogo'}>{result ?? '–'}</span>;
              })}
            </span>;
          } },
        ]}
      />
      <p className="table-help">P: pontos; J: jogos; V: vitórias; E: empates; D: derrotas; GP: gols pró; GC: gols contra; SG: saldo de gols. Últimos 5: do mais antigo ao mais recente.</p>
      <p className="table-help zone-legend">Faixas ilustrativas, regulamento/acesso/rebaixamento não simulados. Líder{rows.length >= 8 ? '; quatro primeiros e quatro últimos' : ''}.</p>
    </RetroPanel> : view === 'Artilharia & Líderes' ? <RetroPanel key={`${competition.competition.id}:leaders`} title="Artilharia & Líderes">
      <RetroTable<Leader>
        caption="Líderes da competição: gols, assistências registradas e média das notas de partidas concluídas. Ordene pelos cabeçalhos."
        className="leaders-table"
        rows={leaders}
        rowKey={row => row.playerId}
        defaultSort={{ key: 'goals', direction: 'desc' }}
        columns={[
          { key: 'name', label: 'Jogador', value: row => row.name },
          { key: 'club', label: 'Clube atual', value: row => clubs.get(row.clubId)?.name ?? row.clubId, render: row => clubs.has(row.clubId) ? clubButton(clubs.get(row.clubId)) : row.clubId || 'Não identificado' },
          { key: 'goals', label: 'Gols', numeric: true, value: row => row.goals },
          { key: 'assists', label: 'Assistências', numeric: true, value: row => row.assists, render: row => sameDetailed ? row.assists : '—' },
          { key: 'average', label: 'Média', numeric: true, value: row => row.average ?? -1, render: row => row.average === null ? <span aria-label="Sem notas registradas">—</span> : decimal.format(row.average) },
          { key: 'games', label: 'J c/ nota', numeric: true, value: row => row.games },
        ]}
      />
      <p className="table-help">Gols de resultados concluídos, sem duplicar histórico e projeção. Assistências apenas de eventos detalhados; histórico clássico indisponível.</p>
      <p className="table-help">Média = soma das notas / partidas com nota (J c/ nota). Sem ponderação por minutos: os resultados salvos não guardam minutos individuais. Jogadores sem nota não têm média; quem tem assistência ou nota aparece mesmo sem gols. Notas simuladas, não oficiais.</p>
    </RetroPanel> : <RetroPanel key={`${competition.competition.id}:fixtures`} title="Tabela de Rodadas" aside={<div className="round-picker">
      <button type="button" disabled={roundIndex <= 0} onClick={() => changeRound(rounds[roundIndex - 1])}>Anterior</button>
      <label htmlFor="games-round">Rodada</label>
      <select id="games-round" value={activeRound ?? ''} disabled={!rounds.length} onChange={event => changeRound(Number(event.target.value))}>
        {!rounds.length && <option value="">Sem rodadas</option>}
        {rounds.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
      <button type="button" disabled={roundIndex < 0 || roundIndex >= rounds.length - 1} onClick={() => changeRound(rounds[roundIndex + 1])}>Próximo</button>
    </div>}>
      <div className="games-layout">
        <RetroTable<Fixture>
          caption={`Rodada ${activeRound ?? 'indisponível'}. Selecione um placar para ver os detalhes.`}
          className="games-table"
          rows={fixtures}
          rowKey={fixture => fixture.id}
          rowClass={fixture => isOwn(fixture) ? 'own-row' : ''}
          columns={[
            { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId)?.name ?? fixture.homeId, render: fixture => clubButton(clubs.get(fixture.homeId)) },
            { key: 'score', label: 'Placar', value: fixture => fixture.result ? fixture.result.homeGoals + fixture.result.awayGoals : -1, render: fixture => <span className="score-cell"><button
              type="button"
              aria-pressed={selected?.id === fixture.id}
              aria-label={`Detalhes: ${clubs.get(fixture.homeId)?.name ?? fixture.homeId} ${fixture.result ? `${fixture.result.homeGoals} a ${fixture.result.awayGoals}` : 'contra'} ${clubs.get(fixture.awayId)?.name ?? fixture.awayId}`}
              onClick={() => setSelectedId(fixture.id)}
            >{fixture.result ? `${fixture.result.homeGoals} × ${fixture.result.awayGoals}` : 'A jogar'}</button></span> },
            { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId)?.name ?? fixture.awayId, render: fixture => clubButton(clubs.get(fixture.awayId)) },
          ]}
        />
        {selected ? <section className="game-detail-section" aria-labelledby="game-detail-heading">
          <h3 id="game-detail-heading">Detalhes da partida</h3>
          {sameDetailed?.results[selected.id] ? <DetailedMatchDetails career={{ ...selectedCareer, clubs: currentClubs(sameDetailed, selected.round) }} result={sameDetailed.results[selected.id]} homeId={selected.homeId} awayId={selected.awayId} /> : <MatchDetails career={selectedCareer} fixture={selected} />}
        </section> : <p className="muted">Nenhuma partida nesta rodada.</p>}
      </div>
    </RetroPanel>}
  </div>;
}
