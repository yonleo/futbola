import type { ReactNode } from 'react';
export default function RetroPanel({ title, children, className = '', aside }: { title: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return <section className={`retro-panel ${className}`} aria-label={title}>
    <div className="panel-heading"><h2>{title}</h2>{aside && <div className="panel-aside">{aside}</div>}</div>
    <div className="panel-body">{children}</div>
  </section>;
}
