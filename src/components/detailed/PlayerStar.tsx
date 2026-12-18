import type { StarLevel } from '../../domain/stars';

export default function PlayerStar({ level }: { level?: StarLevel }) {
  if (!level || level === 'none') return null;
  const label = level === 'red' ? 'Estrela vermelha' : 'Estrela amarela';
  return <span role="img" aria-label={label} title={label} style={{ color: level === 'red' ? '#f47777' : '#d5a400' }}> {level === 'red' ? '★' : '☆'}</span>;
}
