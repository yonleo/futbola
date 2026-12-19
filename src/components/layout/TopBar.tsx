import type { ReactNode } from 'react';
export interface MiniScore { home: string; away: string; homeGoals: number; awayGoals: number; minute: number; paused: boolean }
function Approval({ label, value }: {label:string;value:number}) {
  const percent=Math.max(0,Math.min(100,Math.round(value)));
  return <div className={`header-fact ux-approval ux-approval-${percent<35?'low':percent<60?'medium':'high'}`}><span>{label}</span><strong>{percent}%</strong><span className="ux-segments" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>{Array.from({length:10},(_,i)=><i key={i} className={i<Math.round(percent/10)?'filled':''} />)}</span></div>;
}
export default function TopBar({ roundLabel, hasCareer, dirty, busy, active, onSave, onLoad, onNew, children, currentDate, identity, theme, onTheme, primaryAction, cash, boardApproval, fanApproval }: {
  roundLabel: string; currentDate?: string; hasCareer: boolean; dirty: boolean; busy: boolean; active: boolean;
  onSave: () => void; onLoad: () => void; onNew: () => void; mini: MiniScore | null; onRound: () => void; children?: ReactNode;
  identity?: ReactNode; theme?: 'dark' | 'light'; onTheme?: () => void; primaryAction?: ReactNode; cash?: string; boardApproval?:number;fanApproval?:number;
}) {
  return <header className="topbar"><div className="topbar-inner">
    <div className="brand">{identity ?? <strong>Futbola</strong>}</div>
    <div className="top-actions">{cash && <div className="header-fact"><span>Caixa</span><strong>{cash}</strong></div>}
      {boardApproval!==undefined&&<Approval label="Diretoria" value={boardApproval} />}
      {fanApproval!==undefined&&<Approval label="Torcida" value={fanApproval} />}
      <div className="header-fact ux-date"><span>{roundLabel}</span>{currentDate && <time dateTime={currentDate}>{currentDate.split('-').reverse().join('/')}</time>}</div>
      <button type="button" className="theme-toggle ux-theme-switch" aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'} aria-pressed={theme==='dark'} onClick={onTheme}><span className="ux-switch-track" aria-hidden="true"><i /></span><span>{theme === 'dark' ? 'Escuro' : 'Claro'}</span></button>
      {hasCareer && <button type="button" className="file-action" aria-label="Salvar" title={dirty ? 'Salvar JSON — alterações não exportadas' : 'Salvar JSON'} onClick={onSave} disabled={busy || active}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 3h12l4 4v14H3V3h2Zm2 0v7h10V3M7 21v-7h10v7" /></svg></button>}
      <button type="button" className="file-action" aria-label="Carregar" title="Carregar JSON" onClick={onLoad} disabled={busy || active}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 8V5h7l3 3h8v13H3V8Zm9 10v-7m-3 3 3-3 3 3" /></svg></button>
      {hasCareer && <button type="button" className="file-action" aria-label="Nova carreira" title="Nova carreira" onClick={onNew} disabled={busy || active}>＋</button>}{children}{primaryAction}
    </div>
  </div></header>;
}
