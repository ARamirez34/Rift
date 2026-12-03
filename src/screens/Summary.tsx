import { useEffect, useState } from 'react';
import { RankEmblem } from '../components/RankEmblem';
import { RankUpOverlay } from '../components/RankUpOverlay';
import { XpBar } from '../components/XpBar';
import type { SessionSummary } from '../engine/apply';
import { burst } from '../lib/confetti';
import { haptic } from '../lib/haptics';

function useCountUp(target: number, ms = 900, delay = 300) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / ms));
      setV(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

export function Summary({ s, onHome, onAgain }: { s: SessionSummary; onHome: () => void; onAgain: () => void }) {
  const total = useCountUp(s.total);
  const rankedUp = s.rankAfter.ordinal > s.rankBefore.ordinal;
  const [showRankUp, setShowRankUp] = useState(false);

  useEffect(() => {
    if (s.perfect) setTimeout(() => burst(), 400);
    if (rankedUp) {
      const t = setTimeout(() => setShowRankUp(true), 1500);
      return () => clearTimeout(t);
    }
  }, [s.perfect, rankedUp]);

  const title = s.perfect ? 'Flawless!' : s.correct / Math.max(1, s.answered) >= 0.7 ? 'Victory' : 'Session complete';
  const r = s.rankAfter;

  return (
    <div className="summary">
      <div className="summary-inner">
        <p className="eyebrow center">{s.perfect ? '💎 No mistakes' : 'GG'}</p>
        <h1 className="summary-title">{title}</h1>
        <div className="summary-stats">
          <span>
            <b>
              {s.correct}/{s.answered}
            </b>
            <small>correct</small>
          </span>
          <span>
            <b>🔥 {s.bestCombo}</b>
            <small>best combo</small>
          </span>
          <span>
            <b className="gold">+{total}</b>
            <small>XP</small>
          </span>
        </div>

        <div className="card xp-lines">
          {s.lines.map((l, i) => (
            <div key={l.label} className="xp-line" style={{ animationDelay: `${0.15 + i * 0.12}s` }}>
              <span>{l.label}</span>
              <b>+{l.xp}</b>
            </div>
          ))}
        </div>

        <div className="card rank-card">
          <RankEmblem rank={r} />
          <div className="rank-info">
            <div className="rank-name" style={{ color: rankedUp ? r.tier.color : undefined }}>
              {r.label}
              {rankedUp && <span className="chip chip-up">▲ up</span>}
            </div>
            <XpBar from={rankedUp ? 0 : s.rankBefore.progress} to={r.progress} delay={500} />
            <div className="rank-sub">
              {r.next !== null ? `${r.next - s.xpAfter} XP to ${r.nextLabel}` : 'Top of the ladder 👑'}
            </div>
          </div>
        </div>

        <div className="card streak-mini">
          <span className="streak-mini-flame">🔥</span>
          <span>
            <b>{s.streak.current}-day streak</b>
            <small>{s.streak.extended ? (s.streak.current === 1 ? 'Streak started!' : 'Streak extended!') : 'Already counted today. Nice extra work.'}</small>
          </span>
          {s.streak.earnedFreeze && <span className="chip chip-ice">+1 ❄️ freeze</span>}
        </div>

        {(s.achievements.length > 0 || s.unlockedUnits.length > 0 || s.clearedUnits.length > 0) && (
          <div className="summary-unlocks">
            {s.clearedUnits.map((u) => (
              <div key={'c' + u.id} className="card unlock-card">
                <span className="unlock-icon">{u.icon}</span>
                <span>
                  <b>Unit cleared: {u.title}</b>
                  <small>Keep reviewing it to earn the 👑</small>
                </span>
              </div>
            ))}
            {s.unlockedUnits.map((u) => (
              <div key={'u' + u.id} className="card unlock-card unlock-new">
                <span className="unlock-icon">🔓</span>
                <span>
                  <b>New unit unlocked: {u.title}</b>
                  <small>{u.subtitle}</small>
                </span>
              </div>
            ))}
            {s.achievements.map((a) => (
              <div key={a.id} className="card unlock-card">
                <span className="unlock-icon">{a.icon}</span>
                <span>
                  <b>{a.name}</b>
                  <small>{a.desc}</small>
                </span>
                <span className="chip">+{a.xp}</span>
              </div>
            ))}
          </div>
        )}

        <div className="summary-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              haptic('tap');
              onAgain();
            }}
          >
            Play another
          </button>
          <button type="button" className="btn btn-ghost" onClick={onHome}>
            Back home
          </button>
        </div>
      </div>

      {showRankUp && <RankUpOverlay from={s.rankBefore} to={s.rankAfter} onClose={() => setShowRankUp(false)} />}
    </div>
  );
}
