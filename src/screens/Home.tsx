import { content } from '../content';
import { RankEmblem } from '../components/RankEmblem';
import { XpBar } from '../components/XpBar';
import { daysBetween, toDay } from '../engine/date';
import { rankFor } from '../engine/ranks';
import { unitStatuses } from '../engine/unlock';
import { haptic } from '../lib/haptics';
import type { ScreenId } from '../nav';
import { useProgress } from '../store/progress';

export function Home({ onGo, onStart }: { onGo: (s: ScreenId) => void; onStart: () => void }) {
  const p = useProgress((s) => s.p);
  const dismissNotice = useProgress((s) => s.dismissNotice);
  const today = toDay();
  const rank = rankFor(p.xp.lifetime);
  const doneToday = p.streak.lastActiveDay === today;
  const day = p.days[today];
  const evening = new Date().getHours() >= 18;
  const current = unitStatuses(content, p.cards, p.unlockedUnits).find((s) => s.state === 'current');
  const needsBackup =
    p.totals.sessions >= 3 && (!p.lastBackupAt || daysBetween(toDay(new Date(p.lastBackupAt)), today) > 7);

  const greeting = doneToday ? 'Streak secured. Keep climbing?' : p.streak.current > 0 ? 'Keep the fire going' : 'Ready to climb?';

  return (
    <section className="screen home">
      <header className="home-header">
        <p className="eyebrow">{doneToday ? '✓ Done for today' : 'Daily grind'}</p>
        <h1 className="screen-title">{greeting}</h1>
      </header>

      {p.notice && (
        <div className={`card notice ${p.notice.kind === 'lost' ? 'notice-bad' : 'notice-ice'}`}>
          <span className="notice-icon">{p.notice.kind === 'lost' ? '💔' : '🧊'}</span>
          <span>
            {p.notice.kind === 'frozen' ? (
              <>
                <b>
                  {p.notice.days === 1 ? 'A streak freeze' : `${p.notice.days} streak freezes`} saved your {p.notice.streak}-day streak
                </b>
                <small>Do a session today to keep it going.</small>
              </>
            ) : (
              <>
                <b>Your {p.notice.streak}-day streak ended</b>
                <small>Every Challenger started at day 1. Start a new one today.</small>
              </>
            )}
          </span>
          <button type="button" className="icon-btn" onClick={dismissNotice} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      <div className="home-grid">
        <div className="home-col">
          <div className={`card streak-card${doneToday ? ' is-done' : evening && p.streak.current > 0 ? ' is-danger' : ''}`}>
            <div className={`streak-flame${p.streak.current === 0 ? ' is-out' : ''}`} aria-hidden>
              🔥
            </div>
            <div>
              <div className="streak-num">{p.streak.current}</div>
              <div className="streak-label">day streak</div>
            </div>
            <div className="streak-side">
              <div className="streak-freezes" title="Streak freezes">
                ❄️ <b>{p.streak.freezes}</b>
              </div>
              <div className="streak-state">
                {doneToday ? '✓ today' : evening && p.streak.current > 0 ? 'at risk!' : 'play 1 today'}
              </div>
            </div>
          </div>

          <div className="card rank-card">
            <RankEmblem rank={rank} />
            <div className="rank-info">
              <div className="rank-name" style={{ color: rank.tier.color }}>
                {rank.label}
              </div>
              <XpBar to={rank.progress} />
              <div className="rank-sub">
                {rank.next !== null ? `${p.xp.lifetime - rank.floor} / ${rank.next - rank.floor} XP to ${rank.nextLabel}` : `${p.xp.lifetime} XP · Top of the ladder`}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-xl start-btn"
            onClick={() => {
              haptic('success');
              onStart();
            }}
          >
            <span>{p.totals.sessions === 0 ? 'Start your first session' : 'Start session'}</span>
            <small>5 questions · ~3 min</small>
          </button>
        </div>

        <div className="home-col">
          {needsBackup && (
            <button type="button" className="card tile tile-warn" onClick={() => onGo('settings')}>
              <span className="tile-icon">💾</span>
              <span>
                <b>Back up your progress</b>
                <small>{p.lastBackupAt ? 'Last backup over a week ago' : 'You haven’t made a backup yet'}</small>
              </span>
              <span className="tile-arrow">›</span>
            </button>
          )}
          <button type="button" className="card tile" onClick={() => onGo('map')}>
            <span className="tile-icon">{current?.unit.icon ?? '🗺️'}</span>
            <span>
              <b>Learning path</b>
              <small>
                {current
                  ? `Unit ${current.unit.order} · ${current.unit.title} · ${Math.round(current.clearProgress * 100)}%`
                  : 'Every unit cleared. Keep your reviews going! 🏆'}
              </small>
            </span>
            <span className="tile-arrow">›</span>
          </button>
          <button type="button" className="card tile" onClick={() => onGo('shop')}>
            <span className="tile-icon">🎁</span>
            <span>
              <b>Reward shop</b>
              <small>{p.xp.spendable} XP to spend</small>
            </span>
            <span className="tile-arrow">›</span>
          </button>
          <div className="card today">
            <b>Today</b>
            <div className="today-row">
              <span>
                <b>{day?.sessions ?? 0}</b>
                <small>sessions</small>
              </span>
              <span>
                <b>{day?.xp ?? 0}</b>
                <small>XP</small>
              </span>
              <span>
                <b>{day?.answered ? `${Math.round((day.correct / day.answered) * 100)}%` : '–'}</b>
                <small>accuracy</small>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
