import { useState } from 'react';
import { content } from '../content';
import type { Lesson } from '../content/types';
import { LessonCard } from '../components/LessonCard';
import { ResultTable } from '../components/ResultTable';
import { Sheet } from '../components/Sheet';
import { unitStatuses, type UnitStatus } from '../engine/unlock';
import { haptic } from '../lib/haptics';
import { useProgress } from '../store/progress';

function Ring({ value, size = 84 }: { value: number; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="ring-fg"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

const OFFSETS = [0, 1, 0, -1];

const STATE_LABEL: Record<UnitStatus['state'], string> = {
  locked: 'Locked',
  current: 'In progress',
  cleared: 'Cleared',
  mastered: 'Mastered 👑',
  soon: 'Coming soon',
};

export function PathMap() {
  const p = useProgress((s) => s.p);
  const statuses = unitStatuses(content, p.cards, p.unlockedUnits);
  const [open, setOpen] = useState<UnitStatus | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [showData, setShowData] = useState(false);

  return (
    <section className="screen">
      <div className="screen-head">
        <h1 className="screen-title">Learning path</h1>
        <button type="button" className="chip-btn" onClick={() => setShowData(true)}>
          📖 Dataset
        </button>
      </div>

      <ol className="path">
        {statuses.map((s, i) => {
          const x = OFFSETS[i % OFFSETS.length];
          const nextX = OFFSETS[(i + 1) % OFFSETS.length];
          return (
            <li key={s.unit.id} className={`path-node is-${s.state}`}>
              <button
                type="button"
                className="path-btn"
                style={{ ['--x' as string]: x }}
                onClick={() => {
                  haptic('tap');
                  setOpen(s);
                }}
              >
                <span className="path-circle">
                  {s.state === 'current' && <Ring value={s.clearProgress} />}
                  <span className="path-icon">{s.state === 'locked' ? '🔒' : s.state === 'soon' ? '🌫️' : s.unit.icon}</span>
                  {s.state === 'mastered' && <span className="path-crown">👑</span>}
                  {s.state === 'cleared' && <span className="path-check">✓</span>}
                </span>
                <span className="path-label">
                  <small>Unit {s.unit.order}</small>
                  <b>{s.unit.title}</b>
                </span>
              </button>
              {i < statuses.length - 1 && (
                <span className="path-dots" style={{ ['--x' as string]: (x + nextX) / 2 }} aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {open && !lesson && (
        <Sheet onClose={() => setOpen(null)}>
          <div className="unit-sheet-icon">{open.unit.icon}</div>
          <h2>
            Unit {open.unit.order}: {open.unit.title}
          </h2>
          <p>{open.unit.subtitle}</p>
          <span className={`chip state-${open.state}`}>{STATE_LABEL[open.state]}</span>

          {open.state === 'soon' && <p className="fine">This unit is on the roadmap. Questions are coming in a future update.</p>}
          {open.state === 'locked' && <p className="fine">Clear the previous unit to unlock this one.</p>}

          {(open.state === 'current' || open.state === 'cleared' || open.state === 'mastered') && (
            <>
              <div className="unit-stats">
                <div>
                  <b>
                    {open.seen}/{open.total}
                  </b>
                  <small>questions seen</small>
                </div>
                <div>
                  <b>
                    {open.correctNow}/{open.needed}
                  </b>
                  <small>right to clear</small>
                </div>
                <div>
                  <b>
                    {open.strong}/{open.total}
                  </b>
                  <small>strong (for 👑)</small>
                </div>
              </div>
              <p className="fine">
                Clear a unit by seeing every question and getting at least 80% right on your latest try. Reviews keep it fresh.
              </p>
              <div className="lesson-list">
                {open.unit.concepts.map((c) => {
                  const l = content.lessons[c];
                  const seen = p.lessonsSeen.includes(c);
                  return (
                    <button key={c} type="button" className="list-row" disabled={!seen} onClick={() => setLesson(l)}>
                      <span>
                        {seen ? '📜' : '🔒'} {l.title}
                      </span>
                      <span className="tile-arrow">{seen ? '›' : ''}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Sheet>
      )}

      {lesson && (
        <Sheet onClose={() => setLesson(null)} wide>
          <LessonCard lesson={lesson} />
          <button type="button" className="btn btn-ghost" onClick={() => setLesson(null)}>
            Close
          </button>
        </Sheet>
      )}

      {showData && (
        <Sheet onClose={() => setShowData(false)} wide>
          <h2>The Rift dataset</h2>
          <p>{content.dataset.description}</p>
          <div className="dataset">
            {content.dataset.tables.map((t) => (
              <div key={t.name}>
                <p className="fine">
                  <b>{t.name}</b>: {t.about}
                </p>
                <ResultTable table={t} compact />
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => setShowData(false)}>
            Close
          </button>
        </Sheet>
      )}
    </section>
  );
}
