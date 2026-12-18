import { useState } from 'react';
import type { CalendarCareer } from '../domain/calendarTypes';
import type { CalendarFixture, CalendarResult, CompetitionState } from '../domain/competitionTypes';
import type { Career, Competition, Standing } from '../domain/types';
import { competitionGroupStandings, leaguePhaseQualification, leagueStandings } from '../domain/competitions';
import { calendarCompetitions } from '../domain/calendar';
import { nationalTeamClubs } from '../domain/nationalTeams';
import { seasonHistory } from '../domain/seasonTransition';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';
import DetailedMatchDetails from '../components/detailed/DetailedMatchDetails';

const dateLabel = (date: string) => date.split('-').reverse().join('/');
const formatLabel = (competition: Competition) => {
  switch (competition.format) {
    case 'cup': return 'Copa';
    case 'group-knockout': return 'Grupos e mata-mata';
    case 'league-phase-knockout': return 'Fase de liga e mata-mata';
    default: return 'Liga';
  }
};
const phaseLabels = { groups: 'Fase de grupos', 'league-phase': 'Fase de liga', playoffs: 'Playoffs', knockout: 'Mata-mata' } as const;

function StandingsTable({ rows, names, caption, qualification }: {
  rows: Standing[]; names: Map<string, string>; caption: string; qualification?: (id: string) => string;
}) {
  const positions = new Map(rows.map((row, index) => [row.clubId, index + 1]));
  return <RetroTable<Standing> caption={caption} rows={rows} rowKey={row => row.clubId} className="standings-table" columns={[
    { key: 'position', label: 'Pos.', numeric: true, value: row => positions.get(row.clubId) ?? 0 },
    { key: 'name', label: 'Equipe', value: row => names.get(row.clubId) ?? row.name },
    { key: 'points', label: 'P', numeric: true, value: row => row.points },
    { key: 'played', label: 'J', numeric: true, value: row => row.played },
    { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
    { key: 'draws', label: 'E', numeric: true, value: row => row.draws },
    { key: 'losses', label: 'D', numeric: true, value: row => row.losses },
    { key: 'difference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
    ...(qualification ? [{ key: 'qualification', label: 'Faixa', value: (row: Standing) => qualification(row.clubId) }] : []),
  ]} />;
}

function CompetitionDetails({ competition, states, allFixtures, results, names, career, selectedId, onSelect }: {
  competition: Competition; states: CompetitionState[]; allFixtures: CalendarFixture[]; results: Record<string, CalendarResult>;
  names: Map<string, string>; career: Career; selectedId: string; onSelect: (id: string) => void;
}) {
  const state = states.find(item => item.competitionId === competition.id);
  const fixtures = allFixtures.filter(item => item.competitionId === competition.id);
  const selected = fixtures.find(fixture => fixture.id === selectedId);
  const result = selected && results[selected.id];
  const plan = { fixtures: allFixtures, states: Object.fromEntries(states.map(item => [item.competitionId, item])) };
  const groups = competition.format === 'group-knockout' ? competitionGroupStandings(competition, plan, results) : [];
  const leaguePhase = competition.format === 'league-phase-knockout' ? leaguePhaseQualification(competition, allFixtures, results) : null;
  const score = (fixture: CalendarFixture) => {
    const played = results[fixture.id];
    return played ? `${played.homeGoals} × ${played.awayGoals}${played.shootout ? ` (pênaltis ${played.shootout.homeGoals} × ${played.shootout.awayGoals})` : ''}` : 'A jogar';
  };
  const name = (id: string) => names.get(id) ?? id;
  return <>
    {state?.phase && <p className="global-competition-phase">{phaseLabels[state.phase]}</p>}
    {state?.completed && <p role="status">Competição concluída · Campeão: {names.get(state.championId ?? '') ?? '—'}</p>}
    {competition.format === 'group-knockout' && <RetroPanel title="Fase de grupos">
      {groups.length ? <div className="global-group-tables">{groups.map(group => <section key={group.id} aria-label={`Grupo ${group.id}`}>
        <h3>Grupo {group.id}</h3>
        <StandingsTable rows={group.standings} names={names} caption={`Classificação de ${competition.name}, grupo ${group.id}`} />
      </section>)}</div> : <p className="muted">Os grupos ainda não foram registrados.</p>}
      <p className="table-help">Avançam {competition.groups?.advancePerGroup ?? 2} por grupo ao término da fase. A ordem exibida é a classificação atual.</p>
    </RetroPanel>}
    {leaguePhase && <RetroPanel title="Fase de liga">
      <StandingsTable rows={leaguePhase.standings} names={names} caption={`Fase de liga de ${competition.name}`} qualification={id => leaguePhase.direct.includes(id) ? '1º–8º · direto' : leaguePhase.playoffs.includes(id) ? '9º–24º · playoffs' : '25º em diante · eliminado'} />
      <p className="table-help">1º–8º avançam diretamente; 9º–24º disputam playoffs. As faixas são provisórias até o encerramento da fase de liga.</p>
      {state?.directQualifiers && <p>Classificados diretos: {state.directQualifiers.map(name).join(', ') || 'Nenhum'}.</p>}
      {state?.playoffQualifiers && <p>Participantes dos playoffs: {state.playoffQualifiers.map(name).join(', ') || 'Nenhum'}.</p>}
      {!!state?.leaguePhase?.pots.length && <details className="global-competition-pots"><summary>Potes da fase de liga</summary>
        {state.leaguePhase.pots.map((pot, index) => <p key={index}><strong>Pote {index + 1}:</strong> {pot.map(name).join(', ')}</p>)}
      </details>}
    </RetroPanel>}
    {competition.format !== 'league' && competition.format !== undefined && <RetroPanel title="Chaveamento e fases">
      {Array.from(new Set(state?.ties.map(tie => tie.stage) ?? [])).map(stage => <section key={stage} aria-label={`Fase ${stage}`}>
        <h3>Fase {stage}</h3>
        <ul>{state?.ties.filter(tie => tie.stage === stage).map(tie => <li key={tie.id}>
          {tie.fixtureIds.length === 0 ? `${name(tie.homeId)} — avanço por folga` : <>{name(tie.homeId)} × {name(tie.awayId)}
            <ul>{tie.fixtureIds.map(id => { const fixture = fixtures.find(item => item.id === id); return fixture ? <li key={id}>{dateLabel(fixture.date)} · {name(fixture.homeId)} <button type="button" onClick={() => onSelect(id)}>{score(fixture)}</button> {name(fixture.awayId)}</li> : null; })}</ul>
          </>}
          {tie.winnerId && tie.fixtureIds.length > 0 && <strong> Classificado: {name(tie.winnerId)}</strong>}
        </li>)}</ul>
      </section>)}
      {!state?.ties.length && <p className="muted">Nenhum confronto de mata-mata registrado nesta fase.</p>}
      {!state?.completed && <p className="table-help">A fase seguinte é gerada ao concluir a fase atual. Pênaltis não contam como gols da partida.</p>}
    </RetroPanel>}
    {(competition.format === 'league' || competition.format === undefined) && <RetroPanel title="Classificação">
      <StandingsTable rows={leagueStandings(competition, allFixtures, results)} names={names} caption={`Classificação de ${competition.name}`} />
      {competition.scope !== 'national-team' && <p className="table-help">Acesso e rebaixamento são aplicados na virada, entre divisões compatíveis da mesma pirâmide.</p>}
    </RetroPanel>}
    <RetroPanel title="Agenda e resultados"><RetroTable<CalendarFixture> caption={`Partidas de ${competition.name}`} rows={fixtures} rowKey={fixture => fixture.id} className="games-table" columns={[
      { key: 'date', label: 'Data', value: fixture => fixture.date, render: fixture => dateLabel(fixture.date) },
      { key: 'stage', label: 'Fase / rodada', value: fixture => fixture.stage },
      { key: 'home', label: 'Mandante', value: fixture => name(fixture.homeId) },
      { key: 'score', label: 'Placar', value: fixture => score(fixture), render: fixture => <button type="button" onClick={() => onSelect(fixture.id)}>{score(fixture)}</button> },
      { key: 'away', label: 'Visitante', value: fixture => name(fixture.awayId) },
    ]} /></RetroPanel>
    {selected && result && <DetailedMatchDetails career={career} result={result} homeId={selected.homeId} awayId={selected.awayId} />}
  </>;
}

export default function CalendarCompetitionsScreen({ calendar, career }: { calendar: CalendarCareer; career: Career }) {
  const competitions = calendarCompetitions(calendar);
  const [tab, setTab] = useState<'current' | 'continental' | 'national' | 'history'>('current');
  const [competitionId, setCompetitionId] = useState(competitions[0]?.id ?? '');
  const [selectedId, setSelectedId] = useState('');
  const national = calendar.international;
  const visibleCompetitions = tab === 'national' ? national?.competitions ?? [] : tab === 'continental' ? competitions.filter(item => !!item.generated) : competitions.filter(item => !item.generated);
  const competition = visibleCompetitions.find(item => item.id === competitionId) ?? visibleCompetitions[0];
  const clubs = new Map([...calendar.origin.clubs, ...career.clubs].map(club => [club.id, club.name]));
  const nationalClubs = tab === 'national' && national ? nationalTeamClubs(calendar) : [];
  const nationalNames = new Map(national?.teams.map(team => [team.id, team.name]) ?? []);
  const playerNames = new Map([
    ...[...calendar.origin.clubs, ...career.clubs].flatMap(club => club.players).map(player => [player.id, player.name] as const),
    ...(calendar.seasonState?.history ?? []).flatMap(entry => entry.annualPlayers.map(player => [player.playerId, player.name] as const)),
  ]);
  const playerName = (id: string | null) => id ? playerNames.get(id) ?? id : 'Sem premiação';
  return <div className="competitions-screen">
    <nav className="sub-nav" aria-label="Consultar temporadas">
      <button type="button" aria-pressed={tab === 'current'} onClick={() => setTab('current')}>Temporada atual</button>
      <button type="button" aria-pressed={tab === 'continental'} onClick={() => setTab('continental')}>Continentais</button>
      <button type="button" aria-pressed={tab === 'national'} onClick={() => setTab('national')}>Seleções</button>
      <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>Histórico de Temporadas</button>
    </nav>
    {tab === 'history' ? <RetroPanel title="Histórico de Temporadas">
      {seasonHistory(calendar).length ? seasonHistory(calendar).map(entry => <section key={entry.year} aria-label={`Temporada ${entry.year}`}>
        <h3>Temporada {entry.year}</h3>
        {entry.competitions.map(item => <details key={item.competitionId}>
          <summary>{item.name} · Campeão: {clubs.get(item.championId) ?? item.championId}</summary>
          {item.runnerUpId && <p>Finalista: {clubs.get(item.runnerUpId) ?? item.runnerUpId}</p>}
          {item.table && <RetroTable<Standing> caption={`Tabela final de ${item.name} em ${entry.year}`} rows={item.table} rowKey={row => row.clubId} columns={[
            { key: 'name', label: 'Clube', value: row => clubs.get(row.clubId) ?? row.name },
            { key: 'points', label: 'P', numeric: true, value: row => row.points },
            { key: 'played', label: 'J', numeric: true, value: row => row.played },
            { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
            { key: 'difference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
          ]} />}
        </details>)}
      </section>) : <p>Nenhuma temporada arquivada. O histórico é registrado ao avançar para a próxima temporada.</p>}
      {calendar.living && <section aria-label="Premiações anuais">
        <h3>Premiações anuais</h3>
        {calendar.living.awards.length ? calendar.living.awards.map(entry => <details key={entry.year}>
          <summary>Prêmios de {entry.year}</summary>
          <dl className="club-facts">
            <div><dt>Artilheiro</dt><dd>{playerName(entry.awards.topScorer)}</dd></div>
            <div><dt>Mais assistências</dt><dd>{playerName(entry.awards.topAssister)}</dd></div>
            <div><dt>Melhor goleiro</dt><dd>{playerName(entry.awards.bestGoalkeeper)}</dd></div>
            <div><dt>Melhor defensor</dt><dd>{playerName(entry.awards.bestDefender)}</dd></div>
            <div><dt>Melhor meio-campista</dt><dd>{playerName(entry.awards.bestMidfielder)}</dd></div>
            <div><dt>Melhor do mundo</dt><dd>{entry.awards.worldPlayer ? playerName(entry.awards.worldPlayer) : 'Não concedido neste universo'}</dd></div>
          </dl>
          <h4>Seleção do ano</h4>
          {entry.awards.teamOfYear.length ? <ul>{entry.awards.teamOfYear.map(id => <li key={id}>{playerName(id)}</li>)}</ul> : <p>Sem seleção registrada.</p>}
        </details>) : <p>Nenhuma premiação anual registrada.</p>}
      </section>}
    </RetroPanel> : <>
      {competition ? <>
        <div className="competition-picker filter-field"><label htmlFor="calendar-competition-picker">Competição</label>
          <select id="calendar-competition-picker" value={competition.id} onChange={event => { setCompetitionId(event.target.value); setSelectedId(''); }}>
            {visibleCompetitions.map(item => <option key={item.id} value={item.id}>{item.name} · {formatLabel(item)} · {item.season}</option>)}
          </select>
        </div>
        <CompetitionDetails key={`${tab}-${competition.id}`} competition={competition} states={tab === 'national' ? national?.states ?? [] : calendar.competitionStates}
          allFixtures={tab === 'national' ? national?.fixtures ?? [] : calendar.fixtures} results={tab === 'national' ? national?.results ?? {} : calendar.results}
          names={tab === 'national' ? nationalNames : clubs} career={tab === 'national' ? { ...career, clubs: [...nationalClubs, ...career.clubs] } : career} selectedId={selectedId} onSelect={setSelectedId} />
      </> : <RetroPanel title={tab === 'national' ? 'Seleções' : tab === 'continental' ? 'Continentais' : 'Temporada atual'}>
        <p className="muted">{tab === 'national' ? 'Nenhuma competição de seleções registrada para esta temporada.' : tab === 'continental' ? 'Nenhuma competição continental ou mundial registrada neste universo.' : 'Nenhuma competição registrada.'}</p>
      </RetroPanel>}
      {tab === 'national' && national && <RetroPanel title="Convocações">
        {national.callUps.length ? national.callUps.map(callUp => <details key={`${callUp.teamId}-${callUp.from}`}>
          <summary>{nationalNames.get(callUp.teamId) ?? callUp.teamId} · {dateLabel(callUp.from)} a {dateLabel(callUp.until)}</summary>
          <ul>{callUp.playerIds.map(id => <li key={id}>{playerName(id)}</li>)}</ul>
        </details>) : <p className="muted">Nenhuma convocação registrada.</p>}
      </RetroPanel>}
    </>}
  </div>;
}
