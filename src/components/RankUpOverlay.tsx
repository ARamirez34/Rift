import { useEffect } from 'react';
import type { Rank } from '../engine/ranks';
import { burst } from '../lib/confetti';
import { haptic } from '../lib/haptics';
import { sfx } from '../lib/sound';
import { RankEmblem } from './RankEmblem';

/** Tier-up: full-screen ceremony. Division-up: smaller pop. */
export function RankUpOverlay({ from, to, onClose }: { from: Rank; to: Rank; onClose: () => void }) {
  const major = to.tierIndex > from.tierIndex;
  useEffect(() => {
    haptic('success');
    sfx.rankUp();
    const t = setTimeout(() => burst([to.tier.color, to.tier.color2, '#ffffff'], major ? 2 : 1), major ? 650 : 250);
    return () => clearTimeout(t);
  }, [major, to]);
  return (
    <div className={`rankup${major ? ' rankup--major' : ''}`} onClick={onClose} role="dialog" aria-modal="true">
      <div className="rankup-rays" style={{ ['--c1' as string]: to.tier.color }} aria-hidden />
      <div className="rankup-content">
        <p className="rankup-kicker">{major ? 'PROMOTED' : 'Division up'}</p>
        <div className="rankup-emblem">
          <RankEmblem rank={to} size={major ? 150 : 110} glow />
        </div>
        <h2 className="rankup-title" style={{ color: to.tier.color }}>
          {to.label}
        </h2>
        <p className="rankup-sub">from {from.label}</p>
        <button type="button" className="btn btn-primary rankup-btn" onClick={onClose}>
          {major ? 'Let’s go' : 'Nice'}
        </button>
      </div>
    </div>
  );
}
