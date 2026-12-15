export type View = 'club' | 'squad' | 'round' | 'competitions' | 'market';
const tabs: { id: View; label: string }[] = [
  { id: 'club', label: 'Clube' },
  { id: 'squad', label: 'Elenco & Tática' },
  { id: 'round', label: 'Rodada' },
  { id: 'competitions', label: 'Campeonatos & Ligas' },
  { id: 'market', label: 'Mercado' },
];
export default function NavBar({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return <nav className="main-nav" aria-label="Telas da carreira">{tabs.map(tab => <button key={tab.id} type="button" aria-current={view === tab.id ? 'page' : undefined} onClick={() => onChange(tab.id)}>{tab.label}</button>)}</nav>;
}
