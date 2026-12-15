import { useState } from 'react';
import type { Club } from '../domain/types';

function Crest({ club }: { club: Club }) {
  const [failed, setFailed] = useState(false);
  // Imported saves must never cause requests to external hosts.
  const path = club.crest;
  const local = path && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(path);
  return local && !failed
    ? <img className="crest" src={path} alt="" width={28} height={28} onError={() => setFailed(true)} />
    : <span className="crest crest-fallback" aria-hidden="true">{club.name.slice(0, 2)}</span>;
}

export function ClubName({ club }: { club: Club }) {
  return <span className="club-name"><Crest key={`${club.id}-${club.crest}`} club={club} /><span>{club.name}</span></span>;
}
