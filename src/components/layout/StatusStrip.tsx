export default function StatusStrip({ status, error }: { season: number; status: string; error: string; active: boolean }) {
  if (!status && !error) return null;
  return <div className="status-strip ux-status-strip">
    {status && <p className="status" role="status" aria-live="polite">{status}</p>}
    {error && <p className="error error-banner" role="alert">{error}</p>}
  </div>;
}
