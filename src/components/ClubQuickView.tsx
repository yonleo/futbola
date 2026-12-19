import { useEffect, useRef } from 'react';
import type { Club, Standing } from '../domain/types';
import { POSITIONS } from '../domain/types';
import { ClubName } from './ClubName';
import RetroPanel from './layout/RetroPanel';
import RetroTable from './layout/RetroTable';

export interface ClubQuickViewProps {
  club: Club;
  standing?: Standing;
  onClose: () => void;
}

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export default function ClubQuickView({ club, standing, onClose }: ClubQuickViewProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = closeButton.current;
    if (button && !button.closest('[hidden], [inert], [aria-hidden="true"]')) button.focus();
  }, [club.id]);
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || closeButton.current?.closest('[hidden], [inert], [aria-hidden="true"]')) return;
      event.preventDefault();
      onClose();
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return <RetroPanel title={`Ficha do clube: ${club.name}`} className="club-quick-view" aside={
    <button ref={closeButton} type="button" onClick={onClose} aria-label={`Fechar ficha de ${club.name}`}>Fechar ficha (Esc)</button>
  }>
    <p><ClubName club={club} /> · {club.country}{club.state && ` / ${club.state}`}</p>
    <p className="muted">{club.stadium} · Capacidade: {club.capacity.toLocaleString('pt-BR')}</p>
    <RetroTable<Standing>
      caption={`Campanha de ${club.name} na competição selecionada`}
      className="club-campaign-table"
      rows={standing ? [standing] : []}
      rowKey={row => row.clubId}
      columns={[
        { key: 'points', label: 'P', numeric: true, value: row => row.points },
        { key: 'played', label: 'J', numeric: true, value: row => row.played },
        { key: 'wins', label: 'V', numeric: true, value: row => row.wins },
        { key: 'draws', label: 'E', numeric: true, value: row => row.draws },
        { key: 'losses', label: 'D', numeric: true, value: row => row.losses },
        { key: 'goalsFor', label: 'GP', numeric: true, value: row => row.goalsFor },
        { key: 'goalsAgainst', label: 'GC', numeric: true, value: row => row.goalsAgainst },
        { key: 'goalDifference', label: 'SG', numeric: true, value: row => row.goalsFor - row.goalsAgainst },
      ]}
    />
    {!standing && <p className="muted">Campanha indisponível nesta competição.</p>}
    <h3>Elenco atual</h3>
    <RetroTable
      caption={`Elenco atual de ${club.name}; força simulada e potencial da fonte são medidas diferentes.`}
      className="club-roster-table"
      rows={club.players}
      rowKey={player => player.id}
      defaultSort={{ key: 'name', direction: 'asc' }}
      columns={[
        { key: 'name', label: 'Jogador', value: player => player.name },
        { key: 'position', label: 'Posição', value: player => POSITIONS[player.position] },
        { key: 'age', label: 'Idade', numeric: true, value: player => player.age },
        { key: 'overall', label: 'Força simulada', numeric: true, value: player => player.overall, render: player => number.format(player.overall) },
        { key: 'potential', label: 'Potencial (fonte)', numeric: true, value: player => player.potential, render: player => number.format(player.potential) },
      ]}
    />
    <p className="table-help">Força gerada para a simulação, não uma avaliação real. Potencial da fonte não equivale à força atual.</p>
  </RetroPanel>;
}
