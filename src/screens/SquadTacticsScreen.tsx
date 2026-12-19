import { Fragment, useId, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { ATTRIBUTE_LABELS, ATTRIBUTE_NAMES, calculatePositionalOverall, getPlayerAttributes, playerOverall, POSITION_ALIASES, POSITION_WEIGHTS } from '../domain/attributes';
import { getEffectivePlayerAttributes } from '../domain/energy';
import { autoLineupForFormation, gridSlots, moveAnchor } from '../domain/formations';
import { TRAINING_FOCI, type TrainingFocus } from '../domain/development';
import IndividualAttributes from '../components/detailed/IndividualAttributes';
import PlayerStar from '../components/detailed/PlayerStar';
import PlayerContractDrawer, { contractMoney, contractRoleLabels } from '../components/PlayerContractDrawer';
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
import SquadPitch, { squadPositionClass, type SquadDragInteractions, type SquadDropTarget } from '../components/SquadPitch';

import type { DetailedCareer, SetPieceTakers } from '../domain/detailedTypes';
import { FORMATIONS, validateGridTactics, type Tactics } from '../domain/tactics';
import TacticsControls from '../components/detailed/TacticsControls';

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const forceHelp = 'Atributos gerados para a simulação deste MVP; não representam uma avaliação real dos jogadores.';
const positionLabels = { GK: 'GOL', CB: 'ZAG', FB: 'LAT', MF: 'MEI', FW: 'ATA' } as const;
type SortKey = 'position' | 'name' | 'age' | 'overall' | 'energy' | 'discipline';
const targetKey = (target: SquadDropTarget) => target.kind === 'slot' ? `slot:${target.slot}` : target.kind === 'anchor' ? `anchor:${target.anchorId}` : `bench:${target.playerId ?? ''}`;

export default function SquadTacticsScreen({ calendar, career, onChange, locked, detailed, onTactics, onTrainingFocus, nextCompetitionName, nextFixture, onMarketOffer, onMarketListing, onMarketOption, onSacrifice, onAssistantSuggestion, onSetPieceTakers }: {
  onSetPieceTakers?: (takers: SetPieceTakers) => void;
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
  const [sourceId, setSourceId] = useState<string | null>(null);
  const sourceRef = useRef<string | null>(null);
  const touchStart = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const suppressClickUntil = useRef(0);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);
  const [dragNotice, setDragNotice] = useState('');
  function clearDrag() { sourceRef.current = null; setSourceId(null); setHoverTarget(null); }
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
  const eligiblePlayer = (playerId: string) => medicallyEligible(playerId) && !detailed?.players[playerId]?.suspendedGames && !(calendar && onInternationalDuty(calendar, playerId));
  const availableClub = { ...club, players: club.players.filter(player => eligiblePlayer(player.id)) };
  const human = calendar?.humanManagers.find(manager => manager.clubId === club.id);
  const takers = human ? calendar?.managerStates[human.id]?.setPieceTakers ?? {} : {};
  const newRules = calendar?.origin.rulesVersion === 'ux-stadium-setpieces-1';
  const lineupError = validateLineup(club, career.lineup);
  const playerName = (a: Player, b: Player) => a.name.localeCompare(b.name, 'pt-BR');
  const positionOrder = Object.keys(positionLabels);
  const sortValue = (player: Player): string | number => {
    switch (sort.key) {
      case 'position': return positionOrder.indexOf(player.position);
      case 'name': return player.name;
      case 'age': return player.age;
      case 'overall': return overall(player);
      case 'energy': return detailed?.players[player.id]?.energy ?? -1;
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
    { key: 'position', label: 'Pos' }, { key: 'name', label: 'Jogador' },
    { key: 'age', label: 'Idade' }, { key: 'overall', label: 'Força' },
    { key: 'energy', label: 'Energia%' }, { key: 'discipline', label: 'Cartões' },
  ];
  function applyLineup(lineup: string[]) {
    if (locked || validateLineup(club!, lineup) || lineup.some(playerId => !eligiblePlayer(playerId))) return;
    onChange({ ...career, lineup });
    setTacticsError(null);
  }
  function selectPlayer(index: number, playerId: string) {
    if (locked) return;
    const player = club!.players.find(item => item.id === playerId);
    if (!player || !eligiblePlayer(playerId) || career.lineup.some((value, slot) => value === playerId && slot !== index)) return;
    if ((slots[index] === 'GK') !== (player.position === 'GK')) return;
    applyLineup(career.lineup.map((value, slot) => slot === index ? playerId : value));
  }
  // Each gesture dispatches exactly one parent update: lineup OR anchors, never both.
  function dropAction(playerId: string | null, target: SquadDropTarget): { lineup: string[] } | { tactics: Tactics } | null {
    if (locked || !playerId || !eligiblePlayer(playerId)) return null;
    const player = club!.players.find(item => item.id === playerId);
    if (!player) return null;
    const sourceSlot = career.lineup.indexOf(playerId);
    if (target.kind === 'anchor') {
      if (!grid || !detailed || !onTactics || sourceSlot < 0 || grid[sourceSlot].anchorId === target.anchorId) return null;
      try {
        const anchors = moveAnchor(detailed.tactics.gridFormation ?? detailed.tactics.formation, detailed.tactics.anchors, sourceSlot, target.anchorId);
        if ((player.position === 'GK') !== (gridSlots(detailed.tactics.gridFormation ?? detailed.tactics.formation, anchors)[sourceSlot].position === 'GK')) return null;
        return { tactics: validateGridTactics({ ...detailed.tactics, anchors }) };
      } catch { return null; }
    }
    let targetSlot: number;
    let incomingId: string;
    if (target.kind === 'bench') {
      if (sourceSlot < 0) return null;
      const compatible = (candidate: Player) => !career.lineup.includes(candidate.id) && eligiblePlayer(candidate.id) && ((slots[sourceSlot] === 'GK') === (candidate.position === 'GK'));
      const reserve = target.playerId ? club!.players.find(candidate => candidate.id === target.playerId && compatible(candidate)) : club!.players.find(compatible);
      if (!reserve) return null;
      targetSlot = sourceSlot;
      incomingId = reserve.id;
    } else {
      targetSlot = target.slot;
      incomingId = playerId;
      if (!Number.isInteger(targetSlot) || targetSlot < 0 || targetSlot >= slots.length || targetSlot === sourceSlot) return null;
      if ((slots[targetSlot] === 'GK') !== (player.position === 'GK')) return null;
      if (sourceSlot >= 0 && !eligiblePlayer(career.lineup[targetSlot])) return null;
    }
    const lineup = [...career.lineup];
    if (target.kind === 'slot' && sourceSlot >= 0) lineup[sourceSlot] = lineup[targetSlot];
    lineup[targetSlot] = incomingId;
    if (validateLineup(club!, lineup) || lineup.some(value => !eligiblePlayer(value))) return null;
    return { lineup };
  }
  function performDrop(target: SquadDropTarget) {
    const action = dropAction(sourceRef.current, target);
    if (!action) { setDragNotice('Destino indisponível. Escolha um jogador elegível e uma posição compatível.'); clearDrag(); return; }
    try {
      if ('lineup' in action) applyLineup(action.lineup);
      else onTactics?.(action.tactics);
      setDragNotice('Equipe atualizada.'); setTacticsError(null);
    } catch (error) { setTacticsError(error instanceof Error ? error.message : 'Não foi possível mover o jogador.'); }
    clearDrag();
  }
  function activatePlayer(playerId: string) {
    if (locked || Date.now() < suppressClickUntil.current) return;
    if (sourceRef.current === playerId) { clearDrag(); return; }
    if (sourceRef.current) {
      const slot = career.lineup.indexOf(playerId);
      performDrop(slot >= 0 ? { kind: 'slot', slot } : { kind: 'bench', playerId });
    } else if (eligiblePlayer(playerId)) {
      sourceRef.current = playerId; setSourceId(playerId); setDragNotice('Escolha o destino no campo ou no banco. Escape cancela.');
    }
  }
  function targetAt(element: Element | null): SquadDropTarget | null {
    const target = element?.closest<HTMLElement>('[data-drop-slot], [data-drop-anchor], [data-drop-bench]');
    if (!target) return null;
    if (target.dataset.dropSlot !== undefined) return { kind: 'slot', slot: Number(target.dataset.dropSlot) };
    if (target.dataset.dropAnchor !== undefined) return { kind: 'anchor', anchorId: target.dataset.dropAnchor };
    return { kind: 'bench', playerId: target.dataset.dropBench || undefined };
  }
  function sourceProps(playerId: string): HTMLAttributes<HTMLElement> {
    const enabled = !locked && eligiblePlayer(playerId);
    return {
      draggable: enabled,
      onDragStart: event => {
        if (!enabled) { event.preventDefault(); return; }
        sourceRef.current = playerId; setSourceId(playerId); setHoverTarget(null);
        event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', playerId);
      },
      onDragEnd: clearDrag,
      onPointerDown: event => {
        if (!enabled || event.pointerType !== 'touch') return;
        touchStart.current = { x: event.clientX, y: event.clientY, moved: false };
      },
      onPointerMove: event => {
        const start = touchStart.current;
        if (event.pointerType !== 'touch' || !start) return;
        if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return;
        if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
        start.moved = true; sourceRef.current = playerId; setSourceId(playerId);
        const target = targetAt(document.elementFromPoint(event.clientX, event.clientY));
        setHoverTarget(target ? targetKey(target) : null);
      },
      onPointerUp: event => {
        const start = touchStart.current; touchStart.current = null;
        if (event.pointerType !== 'touch' || !start?.moved) return;
        suppressClickUntil.current = Date.now() + 500;
        const target = targetAt(document.elementFromPoint(event.clientX, event.clientY));
        event.preventDefault();
        if (target) performDrop(target); else clearDrag();
      },
      // Native HTML5 drag emits pointercancel for the mouse at dragstart;
      // only cancel an actual touch gesture, not the native drag source.
      onPointerCancel: event => { if (event.pointerType === 'touch' && touchStart.current) { touchStart.current = null; clearDrag(); } },
    };
  }
  const drag: SquadDragInteractions = {
    sourceId: locked ? null : sourceId, sourceProps, activatePlayer, activateTarget: performDrop,
    targetClass: target => sourceId && hoverTarget === targetKey(target) ? dropAction(sourceId, target) ? ' ux-drop-target' : ' ux-drop-invalid' : '',
    targetProps: target => ({
      onDragOver: event => {
        if (!sourceRef.current) return;
        event.stopPropagation(); event.preventDefault();
        event.dataTransfer.dropEffect = dropAction(sourceRef.current, target) ? 'move' : 'none';
        setHoverTarget(targetKey(target));
      },
      onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHoverTarget(null); },
      onDrop: event => { event.stopPropagation(); event.preventDefault(); if (sourceRef.current) performDrop(target); },
    }),
  };
  return <div className="squad-layout ux-squad-compact" onKeyDown={event => { if (event.key === 'Escape') { clearDrag(); setDragNotice('Movimento cancelado.'); } }}>
    <RetroPanel title="Elenco" className="roster-section" aside={<span className="muted">{club.players.length} jogadores</span>}>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`Elenco de ${club.name}`}>
        <table className="retro-table roster-table">
          <caption className="sr-only">Elenco de {club.name}. Expanda jogadores para ver energia e atributos.</caption>
          <thead><tr>{headers.map(header => <th key={header.key} scope="col" aria-sort={sort.key === header.key ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none'}>
            <button type="button" className="sort-button" onClick={() => setSort(current => ({ key: header.key, direction: current.key === header.key && current.direction === 'asc' ? 'desc' : 'asc' }))}>
              {header.label}<span className="sort-mark" aria-hidden="true">{sort.key === header.key ? sort.direction === 'asc' ? '▴' : '▾' : '↕'}</span>
            </button>
          </th>)}<th scope="col"><span aria-hidden="true">-</span><span className="sr-only">Mover</span></th><th scope="col">Ver</th></tr></thead>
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
            const assignedSlot = career.lineup.indexOf(player.id);
            const roleAlias = assignedSlot >= 0 ? grid?.[assignedSlot].roleAlias : undefined;
            const weights = POSITION_WEIGHTS[roleAlias ? POSITION_ALIASES[roleAlias] : player.position];
            const mainAttributes = attributes ? [...ATTRIBUTE_NAMES].sort((a, b) => weights[b] - weights[a]).slice(0, 6) : [];
            const contract = calendar?.market?.contracts[player.id];
            const loan = calendar?.market?.loans[player.id];
            return <Fragment key={player.id}>
              <tr data-player-id={player.id} {...sourceProps(player.id)} className={`roster-player ${squadPositionClass(player.position, roleAlias)}${assignedSlot >= 0 ? ' is-starter' : ''}${sourceId === player.id ? ' ux-drag-source' : ''}`}>
                <td><span className="position-badge">{roleAlias ?? positionLabels[player.position]}</span></td>
                <td>{player.name}{internationalDuty && <span className="global-duty-badge" title="Ausente a serviço da seleção">Convocado</span>}{status !== 'fit' && <span className="assistant-medical-icon" role="img" aria-label={status === 'out' ? 'Afastado por lesão' : 'Em transição médica'} title={status === 'out' ? 'Afastado por lesão' : 'Em transição médica'}><span aria-hidden="true">✚</span></span>}<PlayerStar level={calendar?.living?.stars[player.id]?.level} />{career.lineup.includes(player.id) && <span className="starter" title="Titular"><span aria-hidden="true">T</span><span className="sr-only"> — titular</span></span>}</td>
                <td className="numeric">{player.age}</td>
                <td className="numeric"><span title={forceHelp}>{number.format(overall(player))}</span></td>
                <td className="numeric ux-energy-cell">{state ? <span aria-label={`Energia de ${player.name}: ${Math.round(state.energy)}%`}>{Math.round(state.energy)}%</span> : '—'}</td>
                <td className="ux-discipline-cell">{state ? <span className={state.suspendedGames > 0 ? 'player-suspended' : 'player-discipline'}>{state.yellowCards > 0 && <span className="player-yellow-cards" aria-label={`${state.yellowCards} cartão(ões) amarelo(s)`}>{state.yellowCards}A</span>}{state.suspendedGames > 0 ? <span aria-label={`Suspenso: ${state.suspendedGames} jogo(s)`}> {state.suspendedGames}S</span> : state.yellowCards === 0 ? <span aria-label="Sem cartões ou suspensão">—</span> : null}</span> : <span aria-label="Disciplina indisponível">—</span>}</td>
                <td><button type="button" className="ux-drag-handle" disabled={locked || !eligiblePlayer(player.id)} aria-label={`Mover ${player.name}`} aria-pressed={sourceId === player.id} onClick={() => activatePlayer(player.id)}><span aria-hidden="true">↔</span></button></td>
                <td><button type="button" className="player-expand" aria-label={`${expanded ? 'Recolher' : 'Expandir'} detalhes de ${player.name}`} aria-expanded={expanded} aria-controls={expansionId} onClick={() => togglePlayer(player.id)}><span aria-hidden="true">{expanded ? '▴' : '▾'}</span></button></td>
              </tr>
              <tr className="player-expansion" hidden={!expanded} id={expansionId}><td colSpan={8}>
                {expanded && <section aria-label={`Detalhes de ${player.name}`}>
                  {internationalDuty && <p className="table-help">A serviço da seleção. Indisponível para partidas do clube durante a convocação.</p>}
                  {estimate && <div className="assistant-medical-details">
                    <p><strong>{status === 'out' ? 'Afastado por lesão' : 'Em transição para retorno'}.</strong> Previsão médica de alta: {estimate.minDays}–{estimate.maxDays} dias.{medical?.active?.recurrence ? ' Reincidência.' : ''}</p>
                    {status === 'doubtful' && <><p className="table-help">Jogar no sacrifício aumenta o risco de nova lesão. A autorização vale para a próxima partida do clube, até a alta ou saída do atleta.</p>
                      {onSacrifice && <label><input type="checkbox" checked={sacrificeChecked} disabled={locked || !medicalFixture} onChange={event => onSacrifice(player.id, event.target.checked)} /> Escalar no sacrifício</label>}</>}
                  </div>}
                  {calendar?.living?.stars[player.id]?.level !== undefined && calendar.living.stars[player.id].level !== 'none' && <p>Reconhecimento <PlayerStar level={calendar.living.stars[player.id].level} /></p>}
                  {contract && <p className="ux-contract-summary">{contractMoney.format(loan?.salaryMonthly ?? contract.salaryMonthly)}/mês · até {loan ? loan.endDate.slice(0, 4) : contract.endSeason} · {contractRoleLabels[loan?.promisedRole ?? contract.promisedRole]}</p>}
                  {calendar?.market && human && onMarketOffer && onMarketListing && onMarketOption && <details className="ux-player-actions"><summary>Ações contratuais</summary><PlayerContractDrawer career={calendar} playerId={player.id} actor={{managerId:human.id,clubId:club.id}} locked={locked} onOffer={onMarketOffer} onListing={onMarketListing} onOption={onMarketOption} /></details>}
                  {state && <div className="player-energy"><span>Energia <strong>{Math.round(state.energy)}%</strong></span><progress max={100} value={state.energy} aria-label={`Energia de ${player.name}`} aria-valuetext={`${Math.round(state.energy)}%`}>{Math.round(state.energy)}%</progress></div>}
                  {attributes && <div className="player-main-attributes">{mainAttributes.map(attribute => <div key={attribute} className="player-attribute"><span>{ATTRIBUTE_LABELS[attribute]}</span><strong>{number.format(attributes[attribute])}</strong><progress max={100} value={attributes[attribute]} aria-label={`${ATTRIBUTE_LABELS[attribute]} de ${player.name}`}>{number.format(attributes[attribute])}</progress></div>)}</div>}
                  {detailed?.simulationModel === 'attributes-1' && <details className="player-full-attributes"><summary aria-label={`Ficha completa de ${player.name}`}>Ficha completa</summary><IndividualAttributes player={player} detailed={detailed} /></details>}
                  {!state && !attributes && <p className="muted">Energia e atributos individuais indisponíveis nesta carreira.</p>}
                </section>}
              </td></tr>
            </Fragment>;
          })}</tbody>
        </table>
        {!players.length && <p className="empty-message">Nenhum jogador no elenco.</p>}
      </div>
      <p className="sr-only" role="status" aria-live="polite">{dragNotice}</p>
    </RetroPanel>
    <RetroPanel title="Equipe" className="lineup-section">
      <SquadPitch players={club.players} lineup={career.lineup} formation={detailed?.tactics.formation ?? '4-3-3'} overall={overall} tactics={detailed?.tactics} gridEnabled={gridEnabled} drag={drag} />
      {detailed && onTactics && <TacticsControls value={detailed.tactics} gridEnabled={gridEnabled} slotLabels={career.lineup.map(playerId => club.players.find(player => player.id === playerId)?.name ?? 'Vaga livre')} onChange={tactics => {
        if (locked) return;
        try { onTactics(gridEnabled ? validateGridTactics(tactics) : tactics); setTacticsError(null); }
        catch (error) { setTacticsError(error instanceof Error ? error.message : 'Não foi possível aplicar a tática.'); }
      }} disabled={locked} idPrefix="pregame" />}
      {newRules && human && onSetPieceTakers && <details className="ux-setpiece-controls"><summary>Cobradores</summary>
        <fieldset className="lineup-fields" disabled={locked}><legend className="sr-only">Cobradores da equipe</legend>
          {([{ key: 'penalty', label: 'Pênaltis', attribute: 'cobrancaDePenalti' }, { key: 'freeKick', label: 'Faltas', attribute: 'cobrancaDeFalta' }, { key: 'corner', label: 'Escanteios', attribute: 'cruzamento' }] as const).map(({ key, label, attribute }) => <div key={key} className="lineup-row">
            <label htmlFor={`setpiece-${key}`}>{label}</label>
            <select id={`setpiece-${key}`} value={takers[key] ?? ''} onChange={event => {
              if (locked) return;
              const playerId = event.target.value;
              if (playerId && !club.players.some(player => player.id === playerId)) return;
              const currentTakers = Object.fromEntries(Object.entries(takers).filter(([, id]) => id === null || club.players.some(player => player.id === id)));
              onSetPieceTakers({ ...currentTakers, [key]: playerId || null });
            }}><option value="">Auto</option>{club.players.map(player => <option key={player.id} value={player.id}>{player.name} · {ATTRIBUTE_LABELS[attribute]} {number.format(getPlayerAttributes(player)[attribute])}</option>)}</select>
          </div>)}
        </fieldset>
      </details>}
      <button type="button" className="auto-lineup" disabled={locked} onClick={() => {
        if (locked) return;
        try {
          const lineup = grid ? autoLineupForFormation(club.players, grid.map(slot => slot.anchorId), club.players.filter(player => !eligiblePlayer(player.id)).map(player => player.id), energyMap) : autoLineup(availableClub);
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
          const eligible = club.players.filter(player => eligiblePlayer(player.id) && (position === 'GK' ? player.position === 'GK' : player.position !== 'GK'));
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
