import { useId, useState } from 'react';
import { FORMATIONS, PLAY_STYLES, TACTICAL_MENTALITIES, validateGridTactics, validateTactics, type Tactics } from '../../domain/tactics';
import { GRID_ANCHORS, GRID_FORMATIONS, gridSlots, moveAnchor } from '../../domain/formations';

export interface TacticsControlsProps {
  value: Tactics;
  onChange: (tactics: Tactics) => void;
  disabled?: boolean;
  idPrefix?: string;
  gridEnabled?: boolean;
  slotLabels?: readonly string[];
  movableSlots?: readonly number[];
  onMoveSlot?: (slot: number, anchorId: string) => void;
}

function isChoice<T extends object>(choices: T, value: string): value is Extract<keyof T, string> {
  return Object.hasOwn(choices, value);
}

export default function TacticsControls({ value, onChange, disabled = false, idPrefix, gridEnabled = false, slotLabels, movableSlots, onMoveSlot }: TacticsControlsProps) {
  const generatedId = useId();
  const prefix = idPrefix ?? `tactics-${generatedId}`;
  const [selectedSlot, setSelectedSlot] = useState(1);
  const formation = gridEnabled ? value.gridFormation ?? value.formation : value.formation;
  const slots = gridEnabled ? gridSlots(formation, value.anchors) : [];
  const movable = slots.map((_, slot) => slot).filter(slot => movableSlots === undefined || movableSlots.includes(slot));
  const slot = movable.includes(selectedSlot) ? selectedSlot : movable[0];
  const destinations = slot === undefined ? [] : GRID_ANCHORS.filter(anchor => {
    try { moveAnchor(formation, value.anchors, slot, anchor.anchorId); return true; }
    catch { return false; }
  });
  function change<K extends keyof Tactics>(key: K, choice: Tactics[K]) {
    if (!disabled) onChange((gridEnabled ? validateGridTactics : validateTactics)({ ...value, [key]: choice }));
  }
  return <fieldset className="tactics-controls" disabled={disabled}>
    <legend className="sr-only">Tática da equipe</legend>
    <label htmlFor={`${prefix}-mentality`}>Mentalidade</label>
    <select id={`${prefix}-mentality`} value={value.mentality} onChange={event => {
      const choice = event.target.value;
      if (isChoice(TACTICAL_MENTALITIES, choice)) change('mentality', choice);
    }}>
      {Object.entries(TACTICAL_MENTALITIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <label htmlFor={`${prefix}-style`}>Estilo de jogo</label>
    <select id={`${prefix}-style`} value={value.style} onChange={event => {
      const choice = event.target.value;
      if (isChoice(PLAY_STYLES, choice)) change('style', choice);
    }}>
      {Object.entries(PLAY_STYLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <label htmlFor={`${prefix}-formation`}>Formação</label>
    <select id={`${prefix}-formation`} value={formation} onChange={event => {
      const choice = event.target.value;
      if (disabled) return;
      if (gridEnabled && isChoice(GRID_FORMATIONS, choice)) {
        // A preset restores its anchors; player order and energy are not UI state.
        onChange(validateGridTactics({ ...value, formation: isChoice(FORMATIONS, choice) ? choice : value.formation, gridFormation: choice, anchors: undefined }));
      } else if (!gridEnabled && isChoice(FORMATIONS, choice)) change('formation', choice);
    }}>
      {Object.keys(gridEnabled ? GRID_FORMATIONS : FORMATIONS).map(formation => <option key={formation} value={formation}>{formation}</option>)}
    </select>
    {gridEnabled && <details className="ux-move-position"><summary>Mover posição</summary>
      <label htmlFor={`${prefix}-move-slot`}>Vaga para mover</label>
      <select id={`${prefix}-move-slot`} value={slot ?? ''} disabled={disabled || slot === undefined} onChange={event => setSelectedSlot(Number(event.target.value))}>
        {slot === undefined && <option value="">Nenhum jogador em campo</option>}
        {movable.map(index => <option key={index} value={index}>{index + 1} · {slotLabels?.[index] || slots[index].label}</option>)}
      </select>
      <label htmlFor={`${prefix}-move-anchor`}>Posição de destino</label>
      <select id={`${prefix}-move-anchor`} value={slot === undefined ? '' : slots[slot].anchorId} disabled={disabled || slot === undefined} onChange={event => {
        const anchorId = event.target.value;
        if (disabled || slot === undefined || !destinations.some(anchor => anchor.anchorId === anchorId) || slots[slot].anchorId === anchorId) return;
        const anchors = moveAnchor(formation, value.anchors, slot, anchorId);
        if (onMoveSlot) onMoveSlot(slot, anchorId);
        else onChange(validateGridTactics({ ...value, anchors }));
      }}>
        {slot === undefined && <option value="">Sem destino disponível</option>}
        {destinations.map(anchor => <option key={anchor.anchorId} value={anchor.anchorId}>{anchor.roleAlias} · {anchor.label}{slot !== undefined && slots[slot].anchorId === anchor.anchorId ? ' (atual)' : ''}</option>)}
      </select>
      <p className="table-help">Somente posições livres e válidas. A mudança mantém os jogadores e sua energia; escolher uma formação restaura suas posições.</p>
    </details>}
  </fieldset>;
}
