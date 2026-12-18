export type View = 'club' | 'squad' | 'round' | 'competitions' | 'market' | 'staff';
const tabs: { id: View; label: string; path: string }[] = [
  { id: 'club', label: 'Clube', path: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6Z' },
  { id: 'squad', label: 'Elenco & Tática', path: 'M12 7V4M5 17v-6h14v6M12 11V7M3 17h4v4H3Zm7-13h4v4h-4Zm7 13h4v4h-4ZM10 17h4v4h-4Z' },
  { id: 'competitions', label: 'Campeonatos & Ligas', path: 'M8 3h8v8a4 4 0 0 1-8 0ZM8 5H4v3a5 5 0 0 0 5 5M16 5h4v3a5 5 0 0 1-5 5M12 15v5M7 21h10' },
  { id: 'staff', label: 'Comissão Técnica / Staff', path: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-6 10v-3a6 6 0 0 1 12 0v3m2-16a4 4 0 0 1 0 8m1 3a5 5 0 0 1 5 5' },
  { id: 'market', label: 'Mercado', path: 'M4 7h16m-5-5 5 5-5 5M20 17H4m5-5-5 5 5 5' },
];
function Icon({ path }: { path: string }) { return <svg className="nav-icon" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>; }
export default function NavBar({ view, onChange, finance, onFinance, staffEnabled = false }: { staffEnabled?: boolean; view: View; onChange: (view: View) => void; finance?: boolean; onFinance?: () => void }) {
  return <nav className="main-nav" aria-label="Telas da carreira">{tabs.filter(tab=>tab.id!=='staff'||staffEnabled).map(tab => <button key={tab.id} type="button" aria-current={!finance && view === tab.id ? 'page' : undefined} onClick={() => onChange(tab.id)}><Icon path={tab.path} /><span>{tab.label}</span></button>)}
    <button type="button" aria-current={finance ? 'page' : undefined} onClick={onFinance}><Icon path="M3 6c0-4 14-4 14 0s-14 4-14 0Zm0 0v5c0 3 8 4 13 1M3 11v5c0 3 7 4 11 2M21 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-4-3v6m2-5h-3v2h2v2h-3" /><span>Finanças</span></button><div className="nav-future" aria-hidden="true" />
  </nav>;
}
