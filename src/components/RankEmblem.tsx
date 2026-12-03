import { romanOf, type Rank } from '../engine/ranks';

export function RankEmblem({ rank, size = 62, glow }: { rank: Rank; size?: number; glow?: boolean }) {
  const { tier } = rank;
  const label = rank.division ? romanOf(rank.division) : tier.id === 'challenger' ? '★' : tier.id === 'grandmaster' ? '♛' : '♚';
  return (
    <div
      className={`emblem${glow ? ' emblem--glow' : ''}`}
      style={{ width: size, height: size, ['--c1' as string]: tier.color, ['--c2' as string]: tier.color2, fontSize: size * 0.3 }}
      aria-label={rank.label}
      role="img"
    >
      <div className="emblem-hex">
        <div className="emblem-inner">{label}</div>
      </div>
    </div>
  );
}
