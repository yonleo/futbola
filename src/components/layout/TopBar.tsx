import type { ReactNode } from 'react';
export interface MiniScore { home: string; away: string; homeGoals: number; awayGoals: number; minute: number; paused: boolean }
export default function TopBar({ roundLabel, hasCareer, dirty, busy, active, onSave, onLoad, onNew, mini, onRound, children, currentDate }: {
  roundLabel: string; currentDate?: string; hasCareer: boolean; dirty: boolean; busy: boolean; active: boolean;
  onSave: () => void; onLoad: () => void; onNew: () => void; mini: MiniScore | null; onRound: () => void; children?: ReactNode;
}) {
  return <header className="topbar"><div className="topbar-inner">
    <div className="brand"><strong><span className="brand-emblem" aria-hidden="true">▥</span> Brasfoot Local</strong><span>{roundLabel}</span>{currentDate && <time dateTime={currentDate}>{currentDate.split('-').reverse().join('/')}</time>}</div>
    <div className="top-actions">{hasCareer && <><span className="save-state">{dirty ? 'Não exportado' : 'Arquivo em dia'}</span><button type="button" onClick={onSave} disabled={busy || active} title={active ? 'Conclua a rodada antes de exportar.' : undefined}>Salvar</button></>}
      <button type="button" onClick={onLoad} disabled={busy || active}>{busy ? 'Carregando…' : 'Carregar'}</button>
      {hasCareer && <button type="button" onClick={onNew} disabled={busy || active}>Nova carreira</button>}{children}
    </div>
  </div>{mini && <button type="button" className="mini-score" onClick={onRound} aria-label="Voltar à rodada ao vivo">
    <span className="mini-live">{mini.paused ? 'Pausada' : 'Ao vivo'}</span><span className="clock">{String(mini.minute).padStart(2, '0')}′</span><span className="mini-team">{mini.home}</span><strong>{mini.homeGoals} : {mini.awayGoals}</strong><span className="mini-team">{mini.away}</span><span className="mini-open" aria-hidden="true">Abrir rodada</span>
  </button>}</header>;
}
