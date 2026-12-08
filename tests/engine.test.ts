import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { addDays, daysBetween } from '../src/engine/date';
import { review } from '../src/engine/leitner';
import { rankFor } from '../src/engine/ranks';
import { recordSession, rollover, emptyStreak } from '../src/engine/streak';
import { answerXp } from '../src/engine/xp';
import { defaultProgress, type Progress } from '../src/engine/progress';
import { buildSession, insertAfterMiss, itemsAfterMiss, SESSION_CAP } from '../src/engine/session';
import { applySession, type SessionLog } from '../src/engine/apply';
import { computeUnlocks } from '../src/engine/unlock';
import { buyFreeze, redeem } from '../src/engine/shop';

const T = '2026-12-03';
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('dates', () => {
  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-11-30', '2026-12-03')).toBe(3);
  });
});

describe('XP', () => {
  it('combo bonus grows by 2 and caps at +10', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((c) => answerXp(c, false))).toEqual([10, 12, 14, 16, 18, 20, 20]);
    expect(answerXp(9, true)).toBe(5);
  });
});

describe('ranks', () => {
  it('walks through divisions and tiers', () => {
    expect(rankFor(0).label).toBe('Iron IV');
    expect(rankFor(99).label).toBe('Iron IV');
    expect(rankFor(100).label).toBe('Iron III');
    expect(rankFor(399).label).toBe('Iron I');
    expect(rankFor(400).label).toBe('Bronze IV');
    expect(rankFor(14999).label).toBe('Diamond I');
    expect(rankFor(15000).label).toBe('Master');
    expect(rankFor(30000).label).toBe('Challenger');
    expect(rankFor(1e9).next).toBeNull();
  });
  it('ordinal increases at every boundary', () => {
    let last = -1;
    for (let xp = 0; xp <= 31000; xp += 50) {
      const o = rankFor(xp).ordinal;
      expect(o).toBeGreaterThanOrEqual(last);
      last = o;
    }
    expect(rankFor(30000).ordinal).toBe(30);
  });
  it('progress is a fraction toward next division', () => {
    expect(rankFor(50).progress).toBeCloseTo(0.5);
    expect(rankFor(50).nextLabel).toBe('Iron III');
    expect(rankFor(350).nextLabel).toBe('Bronze IV');
  });
});

describe('Leitner', () => {
  it('first-try correct starts in box 2, wrong resets to box 1 due today', () => {
    const c = review(undefined, true, T);
    expect(c.box).toBe(2);
    expect(c.due).toBe('2026-12-04');
    const up = review(review(c, true, T), true, T);
    expect(up.box).toBe(4);
    expect(up.due).toBe(addDays(T, 7));
    const down = review(up, false, T);
    expect(down.box).toBe(1);
    expect(down.due).toBe(T);
  });
});

describe('streaks', () => {
  it('extends on consecutive days and earns a freeze every 7', () => {
    let s = emptyStreak();
    for (let i = 0; i < 7; i++) s = recordSession(rollover(s, addDays(T, i)).streak, addDays(T, i)).streak;
    expect(s.current).toBe(7);
    expect(s.freezes).toBe(1);
  });
  it('a second session the same day does not extend', () => {
    const s1 = recordSession(emptyStreak(), T).streak;
    const r = recordSession(s1, T);
    expect(r.extended).toBe(false);
    expect(r.streak.current).toBe(1);
  });
  it('a freeze covers one missed day', () => {
    const s = { ...emptyStreak(), current: 10, longest: 10, lastActiveDay: T, freezes: 1 };
    const r = rollover(s, addDays(T, 2));
    expect(r.used).toBe(1);
    expect(r.streak.current).toBe(10);
    expect(r.streak.frozenDays).toEqual([addDays(T, 1)]);
    expect(recordSession(r.streak, addDays(T, 2)).streak.current).toBe(11);
  });
  it('without enough freezes the streak resets but longest survives', () => {
    const s = { ...emptyStreak(), current: 10, longest: 12, lastActiveDay: T, freezes: 1 };
    const r = rollover(s, addDays(T, 3));
    expect(r.lost).toBe(10);
    expect(r.streak.current).toBe(0);
    expect(r.streak.freezes).toBe(1);
    expect(r.streak.longest).toBe(12);
  });
});

describe('session builder', () => {
  it('first session: 5 new questions from unit 1, starting with the first lesson', () => {
    const q = buildSession(content, defaultProgress(), T, seeded());
    expect(q).toHaveLength(5);
    expect(q.every((i) => i.kind === 'new')).toBe(true);
    expect(q[0].lessonBefore).toBe('select-basics');
    expect(q.filter((i) => i.lessonBefore)).toHaveLength(1);
    expect(new Set(q.map((i) => content.byId[i.qid].concept))).toEqual(new Set(['select-basics']));
  });

  it('introduces at most one unseen-lesson concept per session', () => {
    const p = defaultProgress();
    for (const q of content.questionsByUnit.select.filter((x) => x.concept === 'select-basics'))
      p.cards[q.id] = review(undefined, true, addDays(T, -10));
    p.lessonsSeen = ['select-basics'];
    const queue = buildSession(content, p, addDays(T, -9), seeded());
    const lessons = queue.filter((i) => i.lessonBefore).map((i) => i.lessonBefore);
    expect(lessons).toEqual(['select-alias']);
  });

  it('includes up to 3 due reviews, weakest first', () => {
    const p = defaultProgress();
    const qs = content.questionsByUnit.select;
    qs.slice(0, 4).forEach((q) => (p.cards[q.id] = review(undefined, false, T)));
    p.lessonsSeen = ['select-basics'];
    const queue = buildSession(content, p, T, seeded());
    expect(queue.filter((i) => i.kind === 'review')).toHaveLength(3);
    expect(queue).toHaveLength(5);
  });

  it('each miss adds a retry and a same-concept extra, capped at 15', () => {
    const p = defaultProgress();
    let queue = buildSession(content, p, T, seeded());
    const added = itemsAfterMiss(content, p, queue, queue[0].qid, seeded());
    expect(added.map((i) => i.kind)).toEqual(['retry', 'extra']);
    expect(content.byId[added[1].qid].concept).toBe(content.byId[queue[0].qid].concept);
    queue = insertAfterMiss(queue, 0, added);
    expect(queue).toHaveLength(7);
    expect(queue[queue.length - 1].kind).toBe('retry');
    for (let i = 0; i < 10; i++) queue = insertAfterMiss(queue, i, itemsAfterMiss(content, p, queue, queue[i].qid, seeded(i + 2)));
    expect(queue.length).toBeLessThanOrEqual(SESSION_CAP);
  });
});

function playPerfect(p: Progress, day: string) {
  const queue = buildSession(content, p, day, seeded());
  const log: SessionLog = {
    answers: queue.map((i, n) => ({ qid: i.qid, kind: i.kind, correct: true, xp: answerXp(n + 1, false) })),
    lessonsRead: queue.flatMap((i) => (i.lessonBefore ? [i.lessonBefore] : [])),
    bestCombo: queue.length,
  };
  return applySession(p, content, log, day, `${day}T12:00:00Z`);
}

describe('applying a session', () => {
  it('perfect first session: XP lines, streak 1, achievements', () => {
    const { progress, summary } = playPerfect(defaultProgress(), T);
    const sessionXp = 10 + 12 + 14 + 16 + 18 + 5 + 10 + 25 + 20; // answers + lesson + complete + flawless + daily
    const achXp = 25 + 25 + 50 + 25 + 50; // first blood, arrival, flawless, spree, penta
    expect(summary.total).toBe(sessionXp + achXp);
    expect(progress.xp.lifetime).toBe(sessionXp + achXp);
    expect(progress.xp.spendable).toBe(progress.xp.lifetime);
    expect(progress.streak.current).toBe(1);
    expect(summary.achievements.map((a) => a.id).sort()).toEqual(
      ['first-blood', 'flawless', 'killing-spree', 'pentakill', 'rift-arrival'].sort(),
    );
    expect(summary.rankAfter.ordinal).toBeGreaterThan(summary.rankBefore.ordinal);
  });

  it('daily bonus only once per day', () => {
    const a = playPerfect(defaultProgress(), T).progress;
    const b = playPerfect(a, T).summary;
    expect(b.lines.some((l) => l.label === 'First session today')).toBe(false);
  });

  it('playing a unit well unlocks the next one', () => {
    let p = defaultProgress();
    for (let d = 0; d < 15 && !p.unlockedUnits.includes('where'); d++) p = playPerfect(p, addDays(T, d)).progress;
    expect(p.unlockedUnits).toContain('where');
    expect(p.clearedUnits).toContain('select');
    expect(p.achievements['clear-select']).toBeTruthy();
  });

  it('unlocks are sticky: failing reviews later does not relock', () => {
    const p = defaultProgress();
    for (const q of content.questionsByUnit.select) p.cards[q.id] = review(undefined, true, T);
    const u = computeUnlocks(content, p.cards, p.unlockedUnits, p.clearedUnits);
    for (const q of content.questionsByUnit.select) p.cards[q.id] = review(p.cards[q.id], false, T);
    const again = computeUnlocks(content, p.cards, u.unlocked, u.cleared);
    expect(again.unlocked).toContain('where');
  });
});

describe('full curriculum', () => {
  it('has all 9 units live, each with lessons and typed questions', () => {
    expect(content.units.filter((u) => !u.comingSoon)).toHaveLength(9);
    for (const u of content.units) {
      const qs = content.questionsByUnit[u.id] ?? [];
      expect(qs.length, u.id).toBeGreaterThanOrEqual(12);
      expect(qs.filter((q) => q.type === 'write' || q.type === 'fill').length, u.id).toBeGreaterThanOrEqual(5);
    }
  });

  it('a unit cleared while the next was "coming soon" unlocks the next once it ships', () => {
    const p = defaultProgress();
    const u = computeUnlocks(content, p.cards, ['select', 'where', 'order-limit'], ['select', 'where', 'order-limit']);
    expect(u.newlyUnlocked).toEqual(['aggregates']);
  });

  it('a strong player works through every unit', () => {
    let p = defaultProgress();
    for (let d = 0; d < 400 && !p.unlockedUnits.includes('window'); d++) {
      for (let s = 0; s < 3; s++) p = playPerfect(p, addDays(T, d)).progress;
    }
    expect(p.unlockedUnits).toContain('window');
  });
});

describe('shop', () => {
  it('spending lowers spendable XP only', () => {
    const p = { ...defaultProgress(), xp: { lifetime: 500, spendable: 500 } };
    const after = redeem(p, 'r-insta', 'now') as Progress;
    expect(after.xp).toEqual({ lifetime: 500, spendable: 350 });
    expect(typeof redeem({ ...p, xp: { lifetime: 9, spendable: 9 } }, 'r-insta', 'now')).toBe('string');
    const frozen = buyFreeze(p) as Progress;
    expect(frozen.streak.freezes).toBe(1);
    expect(frozen.xp.lifetime).toBe(500);
  });
});

describe('typed questions', () => {
  it('typed answers earn a +5 bonus', () => {
    expect(answerXp(1, false, true)).toBe(15);
    expect(answerXp(3, false, true)).toBe(19);
    expect(answerXp(1, true, true)).toBe(10);
  });

  it('every session includes a typed question once its concept is taught', () => {
    const isTypedQ = (qid: string) => ['write', 'fill'].includes(content.byId[qid].type);
    // Fresh start: the first lesson is introduced in this session, so a typed question for it is included.
    const first = buildSession(content, defaultProgress(), T, seeded());
    expect(first.some((i) => isTypedQ(i.qid))).toBe(true);
    expect(first).toHaveLength(5);
    const typedIdx = first.findIndex((i) => isTypedQ(i.qid));
    const lessonIdx = first.findIndex((i) => i.lessonBefore);
    expect(typedIdx).toBeGreaterThan(lessonIdx);
    // Over many simulated days, sessions keep containing typed questions.
    let p = defaultProgress();
    for (let d = 0; d < 8; d++) {
      const day = addDays(T, d);
      const q = buildSession(content, p, day, seeded(d + 1));
      expect(q.some((i) => isTypedQ(i.qid))).toBe(true);
      p = playPerfect(p, day).progress;
    }
  });

  it('typed correct answers count toward Query Writer', () => {
    const p = defaultProgress();
    const log: SessionLog = {
      answers: [{ qid: 'select-13', kind: 'new', correct: true, xp: 15, typed: true }],
      lessonsRead: [],
      bestCombo: 1,
    };
    const { progress, summary } = applySession(p, content, log, T, 'now');
    expect(progress.totals.typedCorrect).toBe(1);
    expect(summary.achievements.map((a) => a.id)).toContain('first-query');
  });
});
