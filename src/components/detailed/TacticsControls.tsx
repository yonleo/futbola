import { useId } from 'react';
import { FORMATIONS, PLAY_STYLES, TACTICAL_MENTALITIES, validateTactics, type Tactics } from '../../domain/tactics';

export interface TacticsControlsProps {
  value: Tactics;
  onChange: (tactics: Tactics) => void;
  disabled?: boolean;
  idPrefix?: string;
}

function isChoice<T extends object>(choices: T, value: string): value is Extract<keyof T, string> {
  return Object.hasOwn(choices, value);
}

export default function TacticsControls({ value, onChange, disabled = false, idPrefix }: TacticsControlsProps) {
  const generatedId = useId();
  const prefix = idPrefix ?? `tactics-${generatedId}`;
  function change<K extends keyof Tactics>(key: K, choice: Tactics[K]) {
    if (!disabled) onChange(validateTactics({ ...value, [key]: choice }));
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
    <select id={`${prefix}-formation`} value={value.formation} onChange={event => {
      const choice = event.target.value;
      if (isChoice(FORMATIONS, choice)) change('formation', choice);
    }}>
      {Object.keys(FORMATIONS).map(formation => <option key={formation} value={formation}>{formation}</option>)}
    </select>
  </fieldset>;
}
