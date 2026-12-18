import { Fragment, useId, useState, type ReactNode } from 'react';
import { ATTRIBUTE_LABELS, calculatePositionalOverall, getPlayerAttributes, playerOverall, POSITION_ALIASES } from '../domain/attributes';
import { getEffectivePlayerAttributes } from '../domain/energy';
import { autoLineupForFormation, gridSlots } from '../domain/formations';
import { TRAINING_FOCI, type TrainingFocus } from '../domain/development';
import IndividualAttributes from '../components/detailed/IndividualAttributes';
import PlayerStar from '../components/detailed/PlayerStar';
import PlayerContractDrawer from '../components/PlayerContractDrawer';
import AssistantAdvicePanel from '../components/AssistantAdvicePanel';
import { calendarNextFixture, medicallyAvailable } from '../domain/calendar';
import { injuryStatus, medicalReturnEstimate } from '../domain/injuries';
import { staffFor } from '../domain/staff';
import { onInternationalDuty } from '../domain/nationalTeams';
import type { DealKind, MarketTerms } from '../domain/contracts';
import type { CalendarCareer } from '../domain/calendarTypes';
import { autoLineup, validateLineup } from '../domain/game';
import type { Career, Mentality, Player } from '../domain/types';
import { MENTALITIES, POSITIONS, SLOTS } from '../domain/types';
import RetroPanel from '../components/layout/RetroPanel';
import SquadPitch from '../components/SquadPitch';

import type { DetailedCareer } from '../domain/detailedTypes';
import { FORMATIONS, validateGridTactics, type Tactics } from '../domain/tactics';
import TacticsControls from '../components/detailed/TacticsControls';

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const forceHelp = 'Atributos gerados para a simulação deste MVP; não representam uma avaliação real dos jogadores.';
const positionLabels = { GK: 'GOL', CB: 'ZAG', FB: 'LAT', MF: 'MEI', FW: 'ATA' } as const;
type SortKey = 'position' | 'name' | 'age' | 'overall' | 'discipline';

export default function SquadTacticsScreen({ calendar, career, onChange, locked, detailed, onTactics, onTrainingFocus, nextCompetitionName, nextFixture, onMarketOffer, onMarketListing, onMarketOption, onSacrifice, onAssistantSuggestion }: {
  onSacrifice?: (playerId: string, enabled: boolean) => void;
  onAssistantSuggestion?: (id: string) => void;
  onMarketOffer?: (id:string,kind:DealKind,terms:MarketTerms)=>void;
  onMarketListing?: (id:string,listing:'sale'|'loan'|null)=>void;
  onMarketOption?: (id:string)=>void;
  calendar?: CalendarCareer | null; nextFixture?: ReactNode; nextCompetitionName?: string; onTrainingFocus?: (focus: TrainingFocus) => void; detailed?: DetailedCareer | null; onTactics?: (tactics: Tactics) => void; career: Career; onChange: (career: Career) => void; locked: boolean;
}) {
  const id = useId();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [tacticsError, setTacticsError] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({ key: 'position', direction: 'asc' });
  function togglePlayer(playerId: string) {
    setExpandedIds(current => {
      const next = new Set(current);
      if (next.has(playerId)) next.delete(playerId); else next.add(playerId);
      return next;
    });
  }
  const overall = (player: Player) => detailed?.simulationModel === 'attributes-1' ? playerOverall(player) : player.overall;
  const club = career.clubs.find(item => item.id === career.managedClubId);
  if (!club) return <p className="error" role="alert">Clube da carreira não encontrado.</p>;
  const gridEnabled = !!calendar?.professional;
  const grid = gridEnabled && detailed ? gridSlots(detailed.tactics.gridFormation ?? detailed.tactics.formation, detailed.tactics.anchors) : null;
  const slots = grid ? grid.map(slot => slot.position) : detailed ? FORMATIONS[detailed.tactics.formation].map(slot => slot.position) : SLOTS;
  const energyMap = Object.fromEntries(club.players.map(player => [player.id, detailed?.players[player.id]?.energy ?? 100]));
  const slotOverall = (player: Player, index: number) => grid
    ? calculatePositionalOverall(getEffectivePlayerAttributes(player, energyMap[player.id]), POSITION_ALIASES[grid[index].roleAlias])
    : detailed?.simulationModel === 'attributes-1' ? calculatePositionalOverall(getPlayerAttributes(player), slots[index]) : overall(player);
  const medicalFixture = calendar ? calendarNextFixture(calendar, club.id) : undefined;
  const medicallyEligible = (playerId: string) => !calendar || medicallyAvailable(calendar, playerId, club.id, medicalFixture?.id);
  const availableClub = { ...club, players: club.players.filter(player => !detailed?.players[player.id]?.suspendedGames && medicallyEligible(player.id)) };
  const lineupError = validateLineup(club, career.lineup);
  const playerName = (a: Player, b: Player) => a.name.localeCompare(b.name, 'pt-BR');
  const positionOrder = Object.keys(positionLabels);
  const sortValue = (player: Player): string | number => {
    switch (sort.key) {
      case 'position': return positionOrder.indexOf(player.position);
      case 'name': return player.name;
      case 'age': return player.age;
      case 'overall': return overall(player);
      case 'discipline': {
        const state = detailed?.players[player.id];
        return state ? state.suspendedGames * 100 + state.yellowCards : -1;
      }
    }
  };
  const players = [...club.players].sort((a, b) => {
    const x = sortValue(a), y = sortValue(b);
    const comparison = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR');
    return (sort.direction === 'asc' ? comparison : -comparison) || playerName(a, b);
  });
  const headers: { key: SortKey; label: string }[] = [
    { key: 'position', label: 'Posição' }, { key: 'name', label: 'Nome' },
    { key: 'age', label: 'Idade' }, { key: 'overall', label: 'Força' },
    { key: 'discipline', label: 'Cartões / suspensão' },
  ];
  function selectPlayer(index: number, id: string) {
    if (locked) return;
    const player = club!.players.find(item => item.id === id);
    if (!player || !medicallyEligible(id) || detailed?.players[id]?.suspendedGames || career.lineup.some((value, slot) => value === id && slot !== index)) return;
    if ((slots[index] === 'GK') !== (player.position === 'GK')) return;
    onChange({ ...career, lineup: career.lineup.map((value, slot) => slot === index ? id : value) });
  }
  return <div className="squad-layout">
    <RetroPanel title="Elenco" className="roster-section" aside={<span className="muted">{club.players.length} jogadores</span>}>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`Elenco de ${club.name}`}>
        <table className="retro-table roster-table">
          <caption className="sr-only">Elenco de {club.name}. Expanda jogadores para ver energia e atributos.</caption>
          <thead><tr>{headers.map(header => <th key={header.key} scope="col" aria-sort={sort.key === header.key ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
            <button type="button" className="sort-button" onClick={() => setSort(current => ({ key: header.key, direction: current.key === header.key && current.direction === 'asc' ? 'desc' : 'asc' }))}>
              {header.label}<span className="sort-mark" aria-hidden="true">{sort.key === header.key ? sort.direction === 'asc' ? '▴' : '▾' : '↕'}</span>
            </button>
          </th>)}<th scope="col"><span className="sr-only">Detalhes</span></th></tr></thead>
          <tbody>{players.map(player => {
            const expanded = expandedIds.has(player.id);
            const state = detailed?.players[player.id];
            const internationalDuty = !!calendar && onInternationalDuty(calendar, player.id);
            const medical = calendar?.medical?.players[player.id];
            const status = calendar && medical ? injuryStatus(medical, calendar.currentDate) : 'fit';
            const estimate = calendar && medical?.active && status !== 'fit'
              ? medicalReturnEstimate(medical.active, calendar.currentDate, staffFor(calendar, club.id, 'head_doctor')?.attributes.diagnostico ?? 0) : null;
            const sacrificeChecked = !!medicalFixture && medical?.sacrifice?.fixtureId === medicalFixture.id
              && medical.sacrifice.clubId === club.id && medical.sacrifice.managerId === calendar?.humanManagers.find(manager => manager.clubId === club.id)?.id;
            const expansionId = `${id}-player-${player.id}`;
            const attributes = detailed?.simulationModel === 'attributes-1' ? getPlayerAttributes(player) : null;
            const mainAttributes = attributes ? (Object.keys(ATTRIBUTE_LABELS) as (keyof typeof attributes)[])
              .sort((a, b) => attributes[b] - attributes[a]).slice(0, 5) : [];
            return <Fragment key={player.id}>
              <tr className={career.lineup.includes(player.id) ? 'roster-player is-starter' : 'roster-player'}>
                <td><span className="position-badge">{positionLabels[player.position]}</span></td>
                <td>{player.name}{internationalDuty && <span className="global-duty-badge" title="Ausente a serviço da seleção">Convocado</span>}{status !== 'fit' && <span className="assistant-medical-icon" role="img" aria-label={status === 'out' ? 'Afastado por lesão' : 'Em transição médica'} title={status === 'out' ? 'Afastado por lesão' : 'Em transição médica'}><span aria-hidden="true">✚</span></span>}<PlayerStar level={calendar?.living?.stars[player.id]?.level} />{career.lineup.includes(player.id) && <span className="starter" title="Titular"><span aria-hidden="true">T</span><span className="sr-only"> — titular</span></span>}</td>
                <td className="numeric">{player.age}</td>
                <td className="numeric"><span title={forceHelp}>{number.format(overall(player))}</span></td>
                <td>{state ? <span className={state.suspendedGames > 0 ? 'player-suspended' : 'player-discipline'}>{state.yellowCards > 0 && <span className="player-yellow-cards" aria-label={`${state.yellowCards} cartão(ões) amarelo(s)`}>{state.yellowCards} amarelo(s) · </span>}{state.suspendedGames > 0 ? `Suspenso: ${state.suspendedGames} jogo(s)` : 'Sem suspensão'}</span> : <span aria-label="Disciplina indisponível">—</span>}</td>
                <td><button type="button" className="player-expand" aria-label={`${expanded ? 'Recolher' : 'Expandir'} detalhes de ${player.name}`} aria-expanded={expanded} aria-controls={expansionId} onClick={() => togglePlayer(player.id)}><span aria-hidden="true">{expanded ? '▴' : '▾'}</span></button></td>
              </tr>
              <tr className="player-expansion" hidden={!expanded} id={expansionId}><td colSpan={6}>
                {expanded && <section aria-label={`Detalhes de ${player.name}`}>
                  {internationalDuty && <p className="table-help">A serviço da seleção. Indisponível para partidas do clube durante a convocação.</p>}
                  {estimate && <div className="assistant-medical-details">
                    <p><strong>{status === 'out' ? 'Afastado por lesão' : 'Em transição para retorno'}.</strong> Previsão médica de alta: {estimate.minDays}–{estimate.maxDays} dias.{medical?.active?.recurrence ? ' Reincidência.' : ''}</p>
                    {status === 'doubtful' && <><p className="table-help">Jogar no sacrifício aumenta o risco de nova lesão. A autorização vale para a próxima partida do clube, até a alta ou saída do atleta.</p>
                      {onSacrifice && <label><input type="checkbox" checked={sacrificeChecked} disabled={locked || !medicalFixture} onChange={event => onSacrifice(player.id, event.target.checked)} /> Escalar no sacrifício</label>}</>}
                  </div>}
                  {calendar?.living?.stars[player.id]?.level !== undefined && calendar.living.stars[player.id].level !== 'none' && <p>Reconhecimento <PlayerStar level={calendar.living.stars[player.id].level} /></p>}
                  {calendar?.market && onMarketOffer && onMarketListing && onMarketOption && <PlayerContractDrawer career={calendar} playerId={player.id} actor={{managerId:calendar.humanManagers[0].id,clubId:club.id}} locked={locked} onOffer={onMarketOffer} onListing={onMarketListing} onOption={onMarketOption} />}
                  {state && <div className="player-energy"><span>Energia <strong>{Math.round(state.energy)}%</strong></span><progress max={100} value={state.energy} aria-label={`Energia de ${player.name}`} aria-valuetext={`${Math.round(state.energy)}%`}>{Math.round(state.energy)}%</progress></div>}
                  {attributes && <div className="player-main-attributes">{mainAttributes.map(attribute => <div key={attribute} className="player-attribute"><span>{ATTRIBUTE_LABELS[attribute]}</span><strong>{number.format(attributes[attribute])}</strong><progress max={100} value={attributes[attribute]} aria-label={`${ATTRIBUTE_LABELS[attribute]} de ${player.name}`}>{number.format(attributes[attribute])}</progress></div>)}</div>}
                  {detailed?.simulationModel === 'attributes-1' && <details className="player-full-attributes"><summary>Ficha completa</summary><IndividualAttributes player={player} detailed={detailed} /></details>}
                  {!state && !attributes && <p className="muted">Energia e atributos individuais indisponíveis nesta carreira.</p>}
                </section>}
              </td></tr>
            </Fragment>;
          })}</tbody>
        </table>
        {!players.length && <p className="empty-message">Nenhum jogador no elenco.</p>}
      </div>
      <p className="table-help">T = titular. {forceHelp}</p>
    </RetroPanel>
    <RetroPanel title="Equipe" className="lineup-section">
      <SquadPitch players={club.players} lineup={career.lineup} formation={detailed?.tactics.formation ?? '4-3-3'} overall={overall} tactics={detailed?.tactics} gridEnabled={gridEnabled} />
      {detailed && onTactics && <TacticsControls value={detailed.tactics} gridEnabled={gridEnabled} slotLabels={career.lineup.map(playerId => club.players.find(player => player.id === playerId)?.name ?? 'Vaga livre')} onChange={tactics => {
        if (locked) return;
        try { onTactics(gridEnabled ? validateGridTactics(tactics) : tactics); setTacticsError(null); }
        catch (error) { setTacticsError(error instanceof Error ? error.message : 'Não foi possível aplicar a tática.'); }
      }} disabled={locked} idPrefix="pregame" />}
      <button type="button" className="auto-lineup" disabled={locked} onClick={() => {
        if (locked) return;
        try {
          const lineup = grid ? autoLineupForFormation(club.players, grid.map(slot => slot.anchorId), club.players.filter(player => detailed?.players[player.id]?.suspendedGames || !medicallyEligible(player.id)).map(player => player.id), energyMap) : autoLineup(availableClub);
          onChange({ ...career, lineup });
          setTacticsError(null);
        } catch (error) { setTacticsError(error instanceof Error ? error.message : 'Não foi possível escalar a equipe.'); }
      }}>Autoescalar</button>
      {tacticsError && <p className="error" role="alert">{tacticsError}</p>}
      <details className="squad-lineup-controls"><summary>Escalação</summary>
      {nextCompetitionName && <p className="table-help">Suspensões para o próximo torneio: {nextCompetitionName}.</p>}
      <fieldset disabled={locked} className="lineup-fields">
        <legend className="sr-only">Titulares e tática</legend>
        {slots.map((position, index) => {
          const eligible = club.players.filter(player => medicallyEligible(player.id) && (position === 'GK' ? player.position === 'GK' : player.position !== 'GK'));
          const matching = eligible.filter(player => player.position === position).sort((a, b) => (grid ? slotOverall(b, index) - slotOverall(a, index) : overall(b) - overall(a)) || playerName(a, b));
          const others = eligible.filter(player => player.position !== position).sort(playerName);
          const option = (player: Player) => <option key={player.id} value={player.id} disabled={!!detailed?.players[player.id]?.suspendedGames || career.lineup.some((id, slot) => id === player.id && slot !== index)}>
            {player.name} · {POSITIONS[player.position]} · {number.format(slotOverall(player, index))}{grid ? ` em ${grid[index].roleAlias} (energia atual)` : detailed?.simulationModel === 'attributes-1' ? ` em ${POSITIONS[position]}` : ''}
          </option>;
          return <div className="lineup-row" key={index}>
            <label htmlFor={`slot-${index}`}><span className="slot-number">{index + 1}</span> {grid ? `${grid[index].roleAlias} · ${grid[index].label}` : POSITIONS[position]}</label>
            <select id={`slot-${index}`} value={career.lineup[index] ?? ''} onChange={event => selectPlayer(index, event.target.value)}>
              {(!career.lineup[index] || !medicallyEligible(career.lineup[index])) && <option value={career.lineup[index] ?? ''} disabled>{career.lineup[index] ? calendar && onInternationalDuty(calendar, career.lineup[index]) ? 'Jogador a serviço da seleção' : 'Jogador indisponível por condição médica' : 'Escolher jogador'}</option>}
              <optgroup label={POSITIONS[position]}>{matching.map(option)}</optgroup>
              {others.length > 0 && <optgroup label="Outras posições de linha">{others.map(option)}</optgroup>}
            </select>
          </div>;
        })}
        {!detailed && <><label className="tactic-label" htmlFor="mentality">Tática</label><select id="mentality" value={career.mentality} onChange={event => onChange({ ...career, mentality: event.target.value as Mentality })}>{(Object.keys(MENTALITIES) as Mentality[]).map(mentality => <option value={mentality} key={mentality}>{MENTALITIES[mentality]}</option>)}</select></>}
      </fieldset>
      {detailed?.attributeDevelopment && onTrainingFocus && <div className="lineup-fields">
        <label htmlFor="training-focus">Foco de treino do clube</label>
        <select id="training-focus" value={detailed.attributeDevelopment.focus} disabled={locked} onChange={event => onTrainingFocus(event.target.value as TrainingFocus)}>
          {(Object.keys(TRAINING_FOCI) as TrainingFocus[]).map(focus => <option key={focus} value={focus}>{TRAINING_FOCI[focus]}</option>)}
        </select>
      </div>}
      {lineupError && <p className="error" role="alert">{lineupError}</p>}
      </details>
      {calendar?.staff && onAssistantSuggestion && <details className="assistant-quick-panel"><summary>Conselhos do auxiliar</summary><AssistantAdvicePanel calendar={calendar} locked={locked} onApply={onAssistantSuggestion} /></details>}
      {nextFixture}
    </RetroPanel>
  </div>;
}
