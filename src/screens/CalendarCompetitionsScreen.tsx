import { useState } from 'react';
import type { CalendarCareer } from '../domain/calendarTypes';
import type { CalendarFixture } from '../domain/competitionTypes';
import type { Career, Standing } from '../domain/types';
import { leagueStandings } from '../domain/competitions';
import { calendarCompetitions } from '../domain/calendar';
import { seasonHistory } from '../domain/seasonTransition';
import RetroPanel from '../components/layout/RetroPanel';
import RetroTable from '../components/layout/RetroTable';
import DetailedMatchDetails from '../components/detailed/DetailedMatchDetails';

const dateLabel = (date: string) => date.split('-').reverse().join('/');
export default function CalendarCompetitionsScreen({ calendar, career }: { calendar: CalendarCareer; career: Career }) {
  const competitions = calendarCompetitions(calendar);
  const [tab, setTab] = useState<'current' | 'history'>('current');
  const [competitionId, setCompetitionId] = useState(competitions[0].id);
  const [selectedId, setSelectedId] = useState('');
  const competition = competitions.find(item => item.id === competitionId) ?? competitions[0];
  const state = calendar.competitionStates.find(item => item.competitionId === competition.id);
  const fixtures = calendar.fixtures.filter(item => item.competitionId === competition.id);
  const clubs = new Map(calendar.origin.clubs.map(club => [club.id, club.name]));
  const selected = fixtures.find(fixture => fixture.id === selectedId);
  const result = selected && calendar.results[selected.id];
  const score = (fixture: CalendarFixture) => {
    const result = calendar.results[fixture.id];
    return result ? `${result.homeGoals} × ${result.awayGoals}${result.shootout ? ` (pênaltis ${result.shootout.homeGoals} × ${result.shootout.awayGoals})` : ''}` : 'A jogar';
  };
  return <div className="competitions-screen">
    <nav className="sub-nav" aria-label="Consultar temporadas">
      <button type="button" aria-pressed={tab === 'current'} onClick={() => setTab('current')}>Temporada atual</button>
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
    </RetroPanel> : <>
    <div className="competition-picker filter-field"><label htmlFor="calendar-competition-picker">Competição</label>
      <select id="calendar-competition-picker" value={competition.id} onChange={event => { setCompetitionId(event.target.value); setSelectedId(''); }}>
        {competitions.map(item => <option key={item.id} value={item.id}>{item.name} · {item.format === 'cup' ? 'Copa' : 'Liga'} · {item.season}</option>)}
      </select>
    </div>
    {state?.completed && <p role="status">Competição concluída · Campeão: {clubs.get(state.championId ?? '') ?? '—'}</p>}
    {competition.format === 'cup' ? <RetroPanel title="Chaveamento e fases">
      {Array.from(new Set(state?.ties.map(tie => tie.stage) ?? [])).map(stage => <section key={stage} aria-label={`Fase ${stage}`}>
        <h3>Fase {stage}</h3>
        <ul>{state?.ties.filter(tie => tie.stage === stage).map(tie => <li key={tie.id}>
          {tie.fixtureIds.length === 0 ? `${clubs.get(tie.homeId)} — avanço por folga` : <>{clubs.get(tie.homeId)} × {clubs.get(tie.awayId)}
            <ul>{tie.fixtureIds.map(id => { const fixture = fixtures.find(item => item.id === id); return fixture ? <li key={id}>{dateLabel(fixture.date)} · {clubs.get(fixture.homeId)} <button type="button" onClick={() => setSelectedId(id)}>{score(fixture)}</button> {clubs.get(fixture.awayId)}</li> : null; })}</ul>
          </>}
          {tie.winnerId && tie.fixtureIds.length > 0 && <strong> Classificado: {clubs.get(tie.winnerId)}</strong>}
        </li>)}</ul>
      </section>)}
      {!state?.completed && <p className="table-help">A fase seguinte é gerada ao concluir a fase atual. Pênaltis não contam como gols da partida.</p>}
    </RetroPanel> : <RetroPanel title="Classificação">
      <RetroTable<Standing> caption={`Classificação de ${competition.name}`} rows={leagueStandings(competition, calendar.fixtures, calendar.results)} rowKey={row => row.clubId} className="standings-table" columns={[
        { key: 'name', label: 'Clube', value: row => row.name, render: row => clubs.get(row.clubId) ?? row.clubId },
        { key: 'points', label: 'P', numeric: true, value: row => row.points },
        { key: 'played', label: 'J', numeric: true, value: row => row.played },
        { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
        { key: 'draws', label: 'E', numeric: true, value: row => row.draws },
        { key: 'losses', label: 'D', numeric: true, value: row => row.losses },
        { key: 'difference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
      ]} />
      <p className="table-help">Acesso e rebaixamento são aplicados na virada, entre divisões compatíveis da mesma pirâmide.</p>
    </RetroPanel>}
    <RetroPanel title="Agenda e resultados"><RetroTable<CalendarFixture> caption={`Partidas de ${competition.name}`} rows={fixtures} rowKey={fixture => fixture.id} className="games-table" columns={[
      { key: 'date', label: 'Data', value: fixture => fixture.date, render: fixture => dateLabel(fixture.date) },
      { key: 'stage', label: 'Fase / rodada', value: fixture => fixture.stage },
      { key: 'home', label: 'Mandante', value: fixture => clubs.get(fixture.homeId) ?? fixture.homeId },
      { key: 'score', label: 'Placar', value: fixture => score(fixture), render: fixture => <button type="button" onClick={() => setSelectedId(fixture.id)}>{score(fixture)}</button> },
      { key: 'away', label: 'Visitante', value: fixture => clubs.get(fixture.awayId) ?? fixture.awayId },
    ]} /></RetroPanel>
    {selected && result && <DetailedMatchDetails career={career} result={result} homeId={selected.homeId} awayId={selected.awayId} />}
    </>}
  </div>;
}
