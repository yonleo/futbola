import type { ReactNode } from 'react';
export interface MiniScore { home: string; away: string; homeGoals: number; awayGoals: number; minute: number; paused: boolean }
export default function TopBar({ roundLabel, hasCareer, dirty, busy, active, onSave, onLoad, onNew, children, currentDate, identity, theme, onTheme, primaryAction, cash }: {
  roundLabel: string; currentDate?: string; hasCareer: boolean; dirty: boolean; busy: boolean; active: boolean;
  onSave: () => void; onLoad: () => void; onNew: () => void; mini: MiniScore | null; onRound: () => void; children?: ReactNode;
  identity?: ReactNode; theme?: 'dark' | 'light'; onTheme?: () => void; primaryAction?: ReactNode; cash?: string;
}) {
  return <header className="topbar"><div className="topbar-inner">
    <div className="brand">{identity ?? <strong>Futbola</strong>}<span>{roundLabel}</span></div>
    <div className="top-actions">{cash && <div className="header-fact"><span>Caixa</span><strong>{cash}</strong></div>}
      {currentDate && <div className="header-fact"><time dateTime={currentDate}>{currentDate.split('-').reverse().join('/')}</time></div>}
      <button type="button" className="theme-toggle" aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'} onClick={onTheme}>{theme === 'dark' ? '☾ Escuro' : '☀ Claro'}</button>
      {hasCareer && <button type="button" className="file-action" aria-label="Salvar" title={dirty ? 'Salvar — alterações não exportadas' : 'Salvar'} onClick={onSave} disabled={busy || active}>▣</button>}
      <button type="button" className="file-action" aria-label="Carregar" title="Carregar" onClick={onLoad} disabled={busy || active}>▱</button>
      {hasCareer && <button type="button" className="file-action" aria-label="Nova carreira" title="Nova carreira" onClick={onNew} disabled={busy || active}>＋</button>}{children}{primaryAction}
    </div>
  </div></header>;
}
