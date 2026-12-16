import { useId, useState } from 'react';
import type { DetailedEvent, MomentumPoint } from '../domain/detailedTypes';
export default function MomentumChart({ points, events, homeName, awayName, playerNames = {} }: { points: MomentumPoint[]; events: DetailedEvent[]; homeName: string; awayName: string; playerNames?: Record<string, string> }) {
  const id = useId().replace(/:/g, '');
  const [selected, setSelected] = useState<number | null>(null);
  const [texture, setTexture] = useState(false);
  const point = points.find(point => point.minute === selected) ?? points.at(-1);
  const describe = (event: DetailedEvent) => `${event.type === 'goal' ? 'Gol' : event.type === 'red' ? 'Expulsão' : 'Substituição'}${event.playerId ? ' · ' + (playerNames[event.playerId] ?? event.playerId) : ''}${event.otherPlayerId ? ' → ' + (playerNames[event.otherPlayerId] ?? event.otherPlayerId) : ''}`;
  const eventLabels: Partial<Record<DetailedEvent['type'], string>> = { goal: 'Gol', red: 'Expulsão', substitution: 'Substituição' };
  return <section className="momentum-chart" aria-label="Fluxo de jogo">
    <div className="section-heading"><h3>Fluxo de jogo</h3><label><input type="checkbox" checked={texture} onChange={event => setTexture(event.target.checked)} /> Textura</label></div>
    <p className="chart-help">Acima de zero: {homeName}. Abaixo: {awayName}. Índice simulado, não probabilidade de gol.</p>
    <div className="chart-legend"><span><i className="home-swatch" />{homeName} (+)</span><span><i className="away-swatch" />{awayName} (−)</span></div>
    {!points.length ? <p className="muted">O fluxo aparece após o primeiro minuto.</p> : <>
      <svg viewBox="0 0 640 230" className={`momentum-plot${texture ? ' textured' : ''}`} role="img" aria-label={`Fluxo minuto a minuto de ${homeName} e ${awayName}; detalhes na tabela e seletor abaixo.`}>
        <defs><pattern id={`away-${id}`} width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" className="away-fill" /><path d="M0 5L5 0" className="texture-line" /></pattern></defs>
        <text x="3" y="25">+100</text><text x="15" y="117">0</text><text x="3" y="208">−100</text>
        <line x1="42" x2="628" y1="114" y2="114" className="chart-baseline" />
        {points.map(item => {
          const x = 43 + (item.minute - 1) * 6, height = Math.abs(item.value) * .85;
          const keyEvents = events.filter(event => item.eventIds.includes(event.id) && eventLabels[event.type]);
          return <g key={item.minute} onMouseEnter={() => setSelected(item.minute)} className={point?.minute === item.minute ? 'momentum-selected' : undefined}>
            <rect x={x} y={item.value >= 0 ? 114 - height : 114} width="4" height={height} rx="1" className={item.value >= 0 ? 'home-fill' : texture ? '' : 'away-fill'} fill={item.value < 0 && texture ? `url(#away-${id})` : undefined} />
            <rect x={x - 1} y="20" width="6" height="185" fill="transparent"><title>{item.minute}′: {item.value}; {keyEvents.map(describe).join('; ') || 'sem evento-chave'}</title></rect>
            {keyEvents.length > 0 && <text x={x + 2} y="215" textAnchor="middle" className="chart-event-marker"><title>{keyEvents.map(describe).join('; ')}</title>{keyEvents.some(event => event.type === 'goal') ? '●' : keyEvents.some(event => event.type === 'red') ? '×' : '↔'}</text>}
          </g>;
        })}
        <text x="43" y="229">1′</text><text x="310" y="229">45′</text><text x="580" y="229">90′+</text>
      </svg>
      <label className="momentum-minute">Consultar minuto<input type="range" min="1" max={points.length} value={point?.minute ?? 1} onChange={event => setSelected(Number(event.target.value))} /></label>
      <p className="chart-help">● Gol · × Expulsão · ↔ Substituição</p>
      <output className="momentum-readout">{point?.minute}′: <strong>{point?.value}</strong> · {events.filter(event => point?.eventIds.includes(event.id) && eventLabels[event.type]).map(describe).join('; ') || 'Sem evento-chave'}</output>
      <details><summary>Ver dados do fluxo em tabela</summary><div className="table-scroll"><table><caption className="sr-only">Fluxo por minuto e eventos-chave</caption><thead><tr><th>Minuto</th><th className="numeric">Índice</th><th>Eventos</th></tr></thead><tbody>{points.map(item => <tr key={item.minute}><td className="numeric">{item.minute}′</td><td className="numeric">{item.value}</td><td>{events.filter(event => item.eventIds.includes(event.id) && eventLabels[event.type]).map(event => eventLabels[event.type]).join(', ') || '—'}</td></tr>)}</tbody></table></div></details>
    </>}
  </section>;
}
