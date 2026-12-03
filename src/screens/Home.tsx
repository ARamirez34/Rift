import { useState } from 'react';
import { haptic } from '../lib/haptics';
import type { ScreenId } from '../nav';

/** Step 1: layout only — numbers are placeholders until XP/streak land in steps 5–6. */
export function Home({ onGo }: { onGo: (s: ScreenId) => void }) {
  const [toast, setToast] = useState(false);
  const xp = 0;
  const next = 100;

  return (
    <section className="screen home">
      <header className="home-header">
        <div>
          <p className="eyebrow">Daily grind</p>
          <h1 className="screen-title">Ready to climb?</h1>
        </div>
      </header>

      <div className="home-grid">
        <div className="home-col">
          <div className="card streak-card">
            <div className="streak-flame" aria-hidden>
              🔥
            </div>
            <div>
              <div className="streak-num">0</div>
              <div className="streak-label">day streak</div>
            </div>
            <div className="streak-freezes" title="Streak freezes">
              ❄️ <b>0</b>
            </div>
          </div>

          <div className="card rank-card">
            <div className="rank-emblem rank-iron" aria-hidden>
              IV
            </div>
            <div className="rank-info">
              <div className="rank-name">Iron IV</div>
              <div className="xpbar" role="progressbar" aria-valuemin={0} aria-valuemax={next} aria-valuenow={xp}>
                <div className="xpbar-fill" style={{ width: `${(xp / next) * 100}%` }} />
              </div>
              <div className="rank-sub">
                {xp} / {next} XP to Iron III
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-xl start-btn"
            onClick={() => {
              haptic('success');
              setToast(true);
              setTimeout(() => setToast(false), 2200);
            }}
          >
            <span>Start session</span>
            <small>5 questions · ~3 min</small>
          </button>
        </div>

        <div className="home-col">
          <button type="button" className="card tile" onClick={() => onGo('map')}>
            <span className="tile-icon">🗺️</span>
            <span>
              <b>Learning path</b>
              <small>Unit 1 · SELECT &amp; FROM</small>
            </span>
            <span className="tile-arrow">›</span>
          </button>
          <button type="button" className="card tile" onClick={() => onGo('shop')}>
            <span className="tile-icon">🎁</span>
            <span>
              <b>Reward shop</b>
              <small>0 XP to spend</small>
            </span>
            <span className="tile-arrow">›</span>
          </button>
          <div className="card today">
            <b>Today</b>
            <div className="today-row">
              <span>
                <b>0</b>
                <small>sessions</small>
              </span>
              <span>
                <b>0</b>
                <small>XP</small>
              </span>
              <span>
                <b>–</b>
                <small>accuracy</small>
              </span>
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div className="toast" role="status">
          Sessions unlock in step 3 ⚔️
        </div>
      )}
    </section>
  );
}
