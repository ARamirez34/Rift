import { content } from '../content';
import { allAchievements } from '../engine/achievements';
import { addDays, parseDay, toDay } from '../engine/date';
import { rankFor } from '../engine/ranks';
import { useProgress } from '../store/progress';

export function Stats() {
  const p = useProgress((s) => s.p);
  const today = toDay();
  const acc = p.totals.answered ? Math.round((p.totals.correct / p.totals.answered) * 100) : null;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const maxXp = Math.max(50, ...days.map((d) => p.days[d]?.xp ?? 0));
  const achievements = allAchievements(content);
  const unlockedCount = achievements.filter((a) => p.achievements[a.id]).length;

  const tiles: [string, string | number, string][] = [
    ['⚡', p.xp.lifetime, 'lifetime XP'],
    ['🏅', rankFor(p.xp.lifetime).label, 'rank'],
    ['❓', p.totals.answered, 'questions'],
    ['🎯', acc === null ? '–' : `${acc}%`, 'accuracy'],
    ['🔥', p.streak.current, 'current streak'],
    ['🏆', p.streak.longest, 'longest streak'],
    ['🎮', p.totals.sessions, 'sessions'],
    ['💎', p.totals.perfectSessions, 'flawless'],
    ['⚔️', p.totals.bestCombo, 'best combo'],
    ['📜', p.lessonsSeen.length, 'lessons read'],
    ['⌨️', p.totals.typedCorrect, 'queries typed right'],
  ];

  return (
    <section className="screen">
      <h1 className="screen-title">Stats</h1>
      <div className="stat-grid">
        {tiles.map(([icon, v, label]) => (
          <div key={label} className="card stat">
            <span className="stat-icon">{icon}</span>
            <b>{v}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>

      <div className="stats-cols">
        <div>
          <h2 className="section-label">Accuracy by unit</h2>
          <div className="card unit-acc">
            {content.units
              .filter((u) => !u.comingSoon)
              .map((u) => {
                const s = p.unitStats[u.id];
                const pct = s?.answered ? s.correct / s.answered : 0;
                return (
                  <div key={u.id} className="acc-row">
                    <span className="acc-name">
                      {u.icon} {u.title}
                    </span>
                    <div className="acc-bar">
                      <div style={{ width: `${pct * 100}%` }} className={pct >= 0.8 ? 'good' : pct >= 0.5 ? 'ok' : 'low'} />
                    </div>
                    <span className="acc-pct">{s?.answered ? `${Math.round(pct * 100)}%` : '–'}</span>
                  </div>
                );
              })}
          </div>
        </div>

        <div>
          <h2 className="section-label">XP: last 14 days</h2>
          <div className="card chart">
            <div className="bars">
              {days.map((d) => {
                const xp = p.days[d]?.xp ?? 0;
                const frozen = p.streak.frozenDays.includes(d);
                return (
                  <div key={d} className="bar-col" title={`${d}: ${xp} XP`}>
                    <div className="bar-track">
                      <div className={`bar${d === today ? ' today' : ''}`} style={{ height: `${(xp / maxXp) * 100}%` }} />
                    </div>
                    <span className="bar-label">{frozen ? '❄️' : parseDay(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <h2 className="section-label">
        Achievements · {unlockedCount}/{achievements.filter((a) => !a.hidden || p.achievements[a.id]).length}
      </h2>
      <div className="badges">
        {achievements
          .filter((a) => !a.hidden || p.achievements[a.id])
          .map((a) => {
            const got = !!p.achievements[a.id];
            return (
              <div key={a.id} className={`card badge${got ? ' got' : ''}`}>
                <span className="badge-icon">{a.icon}</span>
                <b>{a.name}</b>
                <small>{a.desc}</small>
                <span className="badge-xp">{got ? '✓' : `+${a.xp}`}</span>
              </div>
            );
          })}
      </div>
    </section>
  );
}
