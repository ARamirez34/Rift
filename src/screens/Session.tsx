import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { content } from '../content';
import type { Question } from '../content/types';
import { LessonCard } from '../components/LessonCard';
import { ResultTable } from '../components/ResultTable';
import { Sheet } from '../components/Sheet';
import { SqlBlock, type LineState } from '../components/SqlBlock';
import type { AnswerLog, SessionSummary } from '../engine/apply';
import { toDay } from '../engine/date';
import { buildSession, insertAfterMiss, itemsAfterMiss, type QueueItem } from '../engine/session';
import { answerXp } from '../engine/xp';
import { haptic } from '../lib/haptics';
import { sfx } from '../lib/sound';
import { useProgress } from '../store/progress';

type Phase = 'lesson' | 'question' | 'feedback';

const COMBO_NAMES: Record<number, string> = { 2: 'Double', 3: 'Killing spree', 4: 'Rampage', 5: 'PENTAKILL' };
const comboName = (n: number) => (n >= 6 ? 'Legendary' : COMBO_NAMES[n]);

function shuffledOrder(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const choiceCount = (q: Question) => (q.type === 'bug' ? (q.sql?.length ?? 0) : (q.choices?.length ?? 0));

interface Props {
  onExit: () => void;
  onDone: (s: SessionSummary) => void;
}

export function Session({ onExit, onDone }: Props) {
  const p0 = useMemo(() => useProgress.getState().p, []);
  const completeSession = useProgress((s) => s.completeSession);

  const [queue, setQueue] = useState<QueueItem[]>(() => buildSession(content, p0, toDay()));
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>(() => (queue[0]?.lessonBefore ? 'lesson' : 'question'));
  const [picked, setPicked] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [xp, setXp] = useState(0);
  const [lastXp, setLastXp] = useState(0);
  const [added, setAdded] = useState(0);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const log = useRef<AnswerLog[]>([]);
  const lessonsRead = useRef<string[]>([]);
  const best = useRef(0);

  const item = queue[idx];
  const q = item ? content.byId[item.qid] : undefined;

  // Display order of choices: shuffled for mcq/predict (new shuffle for retries), fixed for bug lines.
  const order = useMemo(
    () => (q ? (q.type === 'bug' ? Array.from({ length: choiceCount(q) }, (_, i) => i) : shuffledOrder(choiceCount(q))) : []),
    [item?.key],
  );
  const correctIdx = q ? order.indexOf(q.answer) : -1;
  const isCorrect = picked !== null && picked === correctIdx;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [idx, phase === 'lesson']);

  // After answering, make sure the correct answer is visible above the feedback panel.
  useEffect(() => {
    if (phase !== 'feedback') return;
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector('.choice.is-correct, .sql-line--btn.is-correct');
      const foot = document.querySelector<HTMLElement>('.session-foot');
      if (!el || !foot) return;
      const limit = window.innerHeight - foot.offsetHeight - 12;
      const r = el.getBoundingClientRect();
      if (r.bottom > limit) window.scrollBy({ top: r.bottom - limit, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const pick = useCallback(
    (i: number) => {
      if (!q || !item || phase !== 'question') return;
      const correct = i === correctIdx;
      const nextCombo = correct ? combo + 1 : 0;
      const gained = correct ? answerXp(nextCombo, item.kind === 'retry') : 0;
      setPicked(i);
      setCombo(nextCombo);
      best.current = Math.max(best.current, nextCombo);
      setLastXp(gained);
      setXp((x) => x + gained);
      log.current.push({ qid: q.id, kind: item.kind, correct, xp: gained });
      if (correct) {
        haptic('success');
        sfx.correct(nextCombo);
        setAdded(0);
      } else {
        haptic('error');
        sfx.wrong();
        const pNow = { ...p0, lessonsSeen: [...p0.lessonsSeen, ...lessonsRead.current] };
        const extra = itemsAfterMiss(content, pNow, queue, q.id);
        setQueue(insertAfterMiss(queue, idx, extra));
        setAdded(extra.length);
      }
      setPhase('feedback');
    },
    [q, item, phase, correctIdx, combo, p0, queue, idx],
  );

  const next = useCallback(() => {
    if (phase === 'lesson') {
      if (item?.lessonBefore && !lessonsRead.current.includes(item.lessonBefore)) lessonsRead.current.push(item.lessonBefore);
      haptic('tap');
      setPhase('question');
      return;
    }
    if (phase !== 'feedback') return;
    haptic('tap');
    if (idx + 1 >= queue.length) {
      sfx.finish();
      const summary = completeSession({ answers: log.current, lessonsRead: lessonsRead.current, bestCombo: best.current });
      onDone(summary);
      return;
    }
    const n = queue[idx + 1];
    setIdx(idx + 1);
    setPicked(null);
    setAdded(0);
    setPhase(n.lessonBefore && !lessonsRead.current.includes(n.lessonBefore) ? 'lesson' : 'question');
  }, [phase, item, idx, queue, completeSession, onDone]);

  // Desktop keyboard: 1–9 pick, Enter/Space continue, Esc quit.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmQuit) return;
      if (e.key === 'Escape') return setConfirmQuit(true);
      if ((e.key === 'Enter' || e.key === ' ') && phase !== 'question') {
        e.preventDefault();
        next();
      } else if (/^[1-9]$/.test(e.key) && phase === 'question' && q) {
        const i = Number(e.key) - 1;
        if (i < choiceCount(q)) pick(i);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, q, pick, next, confirmQuit]);

  if (!item || !q) {
    return (
      <div className="session">
        <div className="session-body">
          <p>No questions available yet.</p>
          <button className="btn btn-primary" onClick={onExit}>
            Back
          </button>
        </div>
      </div>
    );
  }

  const answered = idx + (phase === 'feedback' ? 1 : 0);
  const choiceState = (i: number): 'idle' | 'correct' | 'wrong' | 'dim' => {
    if (phase !== 'feedback') return 'idle';
    if (i === correctIdx) return 'correct';
    if (i === picked) return 'wrong';
    return 'dim';
  };

  return (
    <div className="session">
      <header className="session-top">
        <button type="button" className="icon-btn" onClick={() => setConfirmQuit(true)} aria-label="Quit session">
          ✕
        </button>
        <div className="session-progress" aria-label={`${answered} of ${queue.length}`}>
          <div className="session-progress-fill" style={{ width: `${(answered / queue.length) * 100}%` }} />
          {added > 0 && <span className="session-added">+{added}</span>}
        </div>
        <div className={`session-combo${combo >= 2 ? ' on' : ''}`} aria-label={`Combo ${combo}`}>
          🔥<b>{combo}</b>
        </div>
        <div className="session-xp">
          ⚡<b>{xp}</b>
        </div>
      </header>

      <div className="session-body">
        {phase === 'lesson' && item.lessonBefore ? (
          <LessonCard lesson={content.lessons[item.lessonBefore]} fresh />
        ) : (
          <div className="question" key={item.key}>
            <div className="q-meta">
              {item.kind === 'retry' && <span className="tag tag-retry">🔁 Redemption</span>}
              {item.kind === 'review' && <span className="tag">Review</span>}
              {item.kind === 'extra' && <span className="tag tag-extra">Bonus practice</span>}
              <span className="tag tag-type">{q.type === 'mcq' ? 'Multiple choice' : q.type === 'predict' ? 'Predict the output' : 'Spot the bug'}</span>
            </div>
            <h2 className="q-prompt">{q.prompt}</h2>

            {q.type === 'predict' && (
              <>
                {q.tables?.map((t, i) => <ResultTable key={i} table={t} />)}
                {q.sql && <SqlBlock lines={q.sql} />}
                <p className="q-hint">Pick the result:</p>
              </>
            )}

            {q.type === 'bug' && q.sql && (
              <SqlBlock
                lines={q.sql}
                numbered
                onPickLine={pick}
                disabled={phase !== 'question'}
                lineStates={q.sql.map((_, i) => choiceState(i) as LineState)}
              />
            )}

            {q.type !== 'bug' && (
              <div className={`choices${q.type === 'predict' ? ' choices--tables' : ''}`}>
                {order.map((ci, i) => {
                  const c = q.choices![ci];
                  const st = choiceState(i);
                  return (
                    <button
                      key={ci}
                      type="button"
                      className={`choice is-${st}`}
                      onClick={() => pick(i)}
                      disabled={phase !== 'question'}
                    >
                      <span className="choice-key" aria-hidden>
                        {i + 1}
                      </span>
                      <span className="choice-body">
                        {c.text && <span>{c.text}</span>}
                        {c.sql && <SqlBlock lines={c.sql} compact numbered={false} />}
                        {c.result && <ResultTable table={c.result} compact label="" />}
                      </span>
                      {st === 'correct' && <span className="choice-mark">✓</span>}
                      {st === 'wrong' && <span className="choice-mark">✗</span>}
                      {st === 'correct' && i === picked && lastXp > 0 && <span className="xp-float">+{lastXp}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <div className="session-spacer" />
      </div>

      {phase === 'lesson' && (
        <footer className="session-foot">
          <button type="button" className="btn btn-primary" onClick={next}>
            Got it, let's practice
          </button>
        </footer>
      )}

      {phase === 'feedback' && (
        <footer className={`session-foot feedback ${isCorrect ? 'is-good' : 'is-bad'}`}>
          <div className="fb-head">
            <span className="fb-title">
              {isCorrect ? (comboName(combo) ? `${comboName(combo)}!` : 'Correct!') : 'Not quite'}
            </span>
            {isCorrect && <span className="fb-xp">+{lastXp} XP</span>}
            {!isCorrect && added > 0 && <span className="fb-added">+{added} questions added</span>}
          </div>
          {!isCorrect && q.type === 'mcq' && q.choices?.[q.answer]?.text && (
            <p className="fb-answer">
              Answer: <b>{q.choices[q.answer].text}</b>
            </p>
          )}
          {!isCorrect && q.type === 'bug' && q.fix && (
            <div className="fb-fix">
              <span>Line {q.answer + 1} should be:</span>
              <SqlBlock lines={[q.fix]} compact numbered={false} />
            </div>
          )}
          <p className="fb-expl">{q.explanation}</p>
          <button type="button" className={`btn ${isCorrect ? 'btn-good' : 'btn-bad'}`} onClick={next}>
            {idx + 1 >= queue.length ? 'Finish' : 'Continue'}
          </button>
        </footer>
      )}

      {confirmQuit && (
        <Sheet onClose={() => setConfirmQuit(false)}>
          <h2>Leave this session?</h2>
          <p>You'll lose the XP from this session. Sessions only count when finished.</p>
          <button type="button" className="btn btn-primary" onClick={() => setConfirmQuit(false)}>
            Keep going
          </button>
          <button type="button" className="btn btn-ghost" onClick={onExit}>
            Quit
          </button>
        </Sheet>
      )}
    </div>
  );
}
