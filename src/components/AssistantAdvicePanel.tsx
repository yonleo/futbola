import type { CalendarCareer } from '../domain/calendarTypes';
import { assistantAdvice } from '../domain/assistantAdvice';
import { calendarNextFixture } from '../domain/calendar';
import { staffFor } from '../domain/staff';
import { PLAY_STYLES } from '../domain/tactics';
import RetroPanel from './layout/RetroPanel';

interface Props {
  calendar: CalendarCareer;
  locked: boolean;
  onApply: (suggestionId: string) => void;
}
const zones = { left: 'Esquerda', center: 'Centro', right: 'Direita' };

export default function AssistantAdvicePanel({ calendar, locked, onApply }: Props) {
  const manager = calendar.humanManagers[0];
  if (!calendar.staff || !manager || manager.clubId === null) return null;
  const advice = staffFor(calendar, manager.clubId, 'assistant_manager') && calendarNextFixture(calendar, manager.clubId)
    ? assistantAdvice(calendar, { managerId: manager.id, clubId: manager.clubId }) : null;
  if (!advice) return <RetroPanel title="Análise do auxiliar" className="assistant-panel">
    <p className="muted">A análise estará disponível com um auxiliar técnico contratado e um próximo adversário definido.</p>
  </RetroPanel>;
  const assistant = calendar.staff.members[advice.assistantId];
  const confidence = Math.round(Math.max(0, Math.min(1, advice.confidence)) * 100);
  return <RetroPanel title="Análise do auxiliar" className="assistant-panel" aside={assistant ? <span className="muted">{assistant.name}</span> : undefined}>
    <dl className="club-facts assistant-facts">
      <div><dt>Estilo provável do adversário</dt><dd>{PLAY_STYLES[advice.predictedStyle]}</dd></div>
      <div><dt>Confiança da leitura</dt><dd>{confidence}%</dd></div>
      <div><dt>Zona mais fraca do adversário</dt><dd>{zones[advice.weakZone]}</dd></div>
    </dl>
    <p className="muted">É uma previsão do auxiliar, não uma certeza. O adversário pode mudar sua forma de jogar.</p>
    <details className="assistant-zones">
      <summary>Força estimada por zona</summary>
      <dl className="club-facts">
        {(['left', 'center', 'right'] as const).map(zone => <div key={zone}><dt>{zones[zone]}</dt><dd>{advice.zoneStrengths[zone].toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</dd></div>)}
      </dl>
    </details>
    {advice.suggestions.length > 0 ? <ul className="assistant-suggestions">
      {advice.suggestions.slice(0, 3).map(suggestion => <li key={suggestion.id} className="assistant-suggestion">
        <h3>{suggestion.title}</h3>
        <p className="assistant-preview">{suggestion.preview}</p>
        {suggestion.action && <button type="button" disabled={locked} aria-label={`Aplicar sugestão: ${suggestion.title}`} onClick={() => { if (!locked) onApply(suggestion.id); }}>Aplicar sugestão</button>}
      </li>)}
    </ul> : <p className="muted">Nenhuma sugestão de mudança neste momento.</p>}
    {locked && <p className="muted" role="status">Sugestões somente para consulta durante o avanço do calendário e partidas ao vivo, inclusive em pausa.</p>}
  </RetroPanel>;
}
