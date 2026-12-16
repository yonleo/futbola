import type { DetailedResult, DetailedStats } from '../../domain/detailedTypes';

export interface LiveMatchStatsProps {
  result: DetailedResult;
  homeName: string;
  awayName: string;
}

type StatField = { key: keyof DetailedStats; label: string; percent?: boolean };
const fields: StatField[] = [
  { key: 'possession', label: 'Posse de bola', percent: true },
  { key: 'shots', label: 'Finalizações' },
  { key: 'onTarget', label: 'No alvo' },
  { key: 'offTarget', label: 'Fora do alvo' },
  { key: 'blockedShots', label: 'Bloqueadas' },
  { key: 'offensiveRecoveries', label: 'Recuperações ofensivas' },
  { key: 'bigChances', label: 'Grandes chances' },
  { key: 'xg', label: 'Gols esperados (xG)' },
  { key: 'corners', label: 'Escanteios' },
  { key: 'fouls', label: 'Faltas' },
  { key: 'yellowCards', label: 'Cartões amarelos' },
  { key: 'redCards', label: 'Cartões vermelhos' },
  { key: 'saves', label: 'Defesas' },
  { key: 'passesAttempted', label: 'Passes tentados' },
  { key: 'passesCompleted', label: 'Passes completos' },
  { key: 'passAccuracy', label: 'Precisão dos passes', percent: true },
];
// Presentation is rounded; bar lengths still use the unchanged engine values.
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const percentNumber = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const xgNumber = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const format = (value: number | undefined, field: StatField) => value === undefined ? '—' : field.percent
  ? `${percentNumber.format(value)}%`
  : field.key === 'xg' ? xgNumber.format(value) : number.format(value);
const HOME_COLOR = '#257de0';
const AWAY_COLOR = '#f47230';

export default function LiveMatchStats({ result, homeName, awayName }: LiveMatchStatsProps) {
  const rows = fields.filter(field => result.homeStats[field.key] !== undefined || result.awayStats[field.key] !== undefined).map(field => {
    const home = result.homeStats[field.key];
    const away = result.awayStats[field.key];
    const maximum = field.percent ? 100 : Math.max(...[home, away].filter((value): value is number => value !== undefined));
    const width = (value: number | undefined) => value !== undefined && maximum > 0 ? Math.min(100, Math.max(0, value / maximum * 100)) : 0;
    const scale = field.percent
      ? 'Escala de 0 a 100% para cada equipe, independentemente; as barras não são somadas.'
      : `Escala compartilhada nesta comparação: 0 a ${format(maximum, field)} (maior valor do par; rótulo arredondado). Não compare comprimentos entre estatísticas.`;
    return { ...field, home, away, homeWidth: width(home), awayWidth: width(away), scale };
  });

  return <section className="live-stats" aria-label="Estatísticas da partida">
    <div className="stat-legend">
      <span><svg width="12" height="4" aria-hidden="true"><rect width="12" height="4" fill={HOME_COLOR} /></svg>{' '}Mandante — {homeName}</span>
      <span><svg width="12" height="4" aria-hidden="true"><rect width="12" height="4" fill={AWAY_COLOR} /></svg>{' '}Visitante — {awayName}</span>
    </div>
    {rows.map(row => <div className="stat-comparison" key={row.key} title={row.scale}>
      <div className="stat-values">
        <span className="stat-home-value" aria-label={`${homeName}: ${format(row.home, row)}`}>{format(row.home, row)}</span>
        <span className="stat-label">{row.label}</span>
        <span className="stat-away-value" aria-label={`${awayName}: ${format(row.away, row)}`}>{format(row.away, row)}</span>
      </div>
      <svg className="stat-bars" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"
        style={{ display: 'block', width: '100%', height: 10, background: '#edf0ed' }}>
        <title>{`${row.label} — ${homeName}: ${format(row.home, row)}; ${awayName}: ${format(row.away, row)}. ${row.scale}`}</title>
        {row.homeWidth > 0 && <rect className="stat-home" x="0" y="0" width={row.homeWidth} height="4" fill={HOME_COLOR} />}
        {row.awayWidth > 0 && <rect className="stat-away" x="0" y="6" width={row.awayWidth} height="4" fill={AWAY_COLOR} />}
      </svg>
    </div>)}
    <details className="live-stats-table">
      <summary>Ver estatísticas em tabela</summary>
      <table>
        <caption>Estatísticas da partida — apresentação arredondada: percentuais com 1 decimal, xG com 2; contagens inteiras. Barras usam os valores originais do motor.</caption>
        <thead><tr><th scope="col">Estatística</th><th scope="col">{homeName} (mandante)</th><th scope="col">{awayName} (visitante)</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}>
          <th scope="row">{row.label}</th>
          <td>{format(row.home, row)}</td>
          <td>{format(row.away, row)}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </section>;
}
