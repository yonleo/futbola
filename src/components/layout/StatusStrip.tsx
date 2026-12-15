export default function StatusStrip({ season, status, error, active }: { season: number; status: string; error: string; active: boolean }) {
  return <div className="status-strip">
    <div className="notice-row"><span><i className={`connection-light${active ? ' active' : ''}`} aria-hidden="true" />{active ? 'Rodada em andamento' : 'Gestão local'} <span className="notice-detail">/ Atributos gerados para teste</span></span><span>{season} · Liga de teste</span></div>
    <p className="status" role="status" aria-live="polite">{status}</p>
    {error && <p className="error error-banner" role="alert">{error}</p>}
  </div>;
}
