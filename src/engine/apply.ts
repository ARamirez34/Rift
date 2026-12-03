import type { Content } from '../content/model';
import type { Unit } from '../content/types';
import { grantAchievements, type Achievement } from './achievements';
import type { Day } from './date';
import { review } from './leitner';
import type { Progress } from './progress';
import { rankFor, type Rank } from './ranks';
import type { ItemKind } from './session';
import { recordSession, rollover } from './streak';
import { computeUnlocks } from './unlock';
import { XP } from './xp';

export interface AnswerLog {
  qid: string;
  kind: ItemKind;
  correct: boolean;
  xp: number;
  typed?: boolean;
}

export interface SessionLog {
  answers: AnswerLog[];
  lessonsRead: string[];
  bestCombo: number;
}

export interface XpLine {
  label: string;
  xp: number;
}

export interface SessionSummary {
  lines: XpLine[];
  total: number;
  answered: number;
  correct: number;
  perfect: boolean;
  bestCombo: number;
  xpBefore: number;
  xpAfter: number;
  rankBefore: Rank;
  rankAfter: Rank;
  streak: { current: number; extended: boolean; earnedFreeze: boolean; freezes: number };
  achievements: Achievement[];
  unlockedUnits: Unit[];
  clearedUnits: Unit[];
}

/** Apply a finished session to progress. Pure: returns the new progress + a summary for the UI. */
export function applySession(
  p0: Progress,
  content: Content,
  log: SessionLog,
  today: Day,
  nowIso: string,
): { progress: Progress; summary: SessionSummary } {
  const xpBefore = p0.xp.lifetime;
  const roll = rollover(p0.streak, today);
  let p: Progress = { ...p0, streak: roll.streak };

  // --- XP lines ---
  const correct = log.answers.filter((a) => a.correct).length;
  const perfect = log.answers.length > 0 && log.answers.every((a) => a.correct);
  const firstToday = !(p.days[today]?.sessions > 0);
  const answerXp = log.answers.reduce((s, a) => s + a.xp, 0);
  const lines: XpLine[] = [{ label: `${correct} correct answer${correct === 1 ? '' : 's'} + combos`, xp: answerXp }];
  if (log.lessonsRead.length) lines.push({ label: `${log.lessonsRead.length} new lesson${log.lessonsRead.length > 1 ? 's' : ''}`, xp: XP.lesson * log.lessonsRead.length });
  lines.push({ label: 'Session complete', xp: XP.session });
  if (perfect) lines.push({ label: 'Flawless bonus', xp: XP.perfect });
  if (firstToday) lines.push({ label: 'First session today', xp: XP.daily });
  const sessionXp = lines.reduce((s, l) => s + l.xp, 0);

  // --- Cards & stats ---
  const cards = { ...p.cards };
  const unitStats = { ...p.unitStats };
  for (const a of log.answers) {
    if (a.kind !== 'retry') cards[a.qid] = review(cards[a.qid], a.correct, today);
    const unit = content.unitOfConcept[content.byId[a.qid]?.concept];
    if (unit) {
      const u = unitStats[unit] ?? { answered: 0, correct: 0 };
      unitStats[unit] = { answered: u.answered + 1, correct: u.correct + (a.correct ? 1 : 0) };
    }
  }
  const fixed = log.answers.filter((a) => a.kind === 'retry' && a.correct).length;
  const day = p.days[today] ?? { sessions: 0, xp: 0, answered: 0, correct: 0 };

  const st = recordSession(p.streak, today);
  const unlocks = computeUnlocks(content, cards, p.unlockedUnits, p.clearedUnits);

  p = {
    ...p,
    cards,
    unitStats,
    streak: st.streak,
    unlockedUnits: unlocks.unlocked,
    clearedUnits: unlocks.cleared,
    lessonsSeen: [...new Set([...p.lessonsSeen, ...log.lessonsRead])],
    xp: { lifetime: p.xp.lifetime + sessionXp, spendable: p.xp.spendable + sessionXp },
    totals: {
      sessions: p.totals.sessions + 1,
      perfectSessions: p.totals.perfectSessions + (perfect ? 1 : 0),
      answered: p.totals.answered + log.answers.length,
      correct: p.totals.correct + correct,
      bestCombo: Math.max(p.totals.bestCombo, log.bestCombo),
      redemptionsFixed: p.totals.redemptionsFixed + fixed,
      typedCorrect: p.totals.typedCorrect + log.answers.filter((a) => a.typed && a.correct).length,
    },
    days: {
      ...p.days,
      [today]: {
        sessions: day.sessions + 1,
        xp: day.xp + sessionXp,
        answered: day.answered + log.answers.length,
        correct: day.correct + correct,
      },
    },
  };

  const ach = grantAchievements(p, content, nowIso);
  p = ach.progress;
  if (ach.unlocked.length) {
    const achXp = ach.unlocked.reduce((s, a) => s + a.xp, 0);
    lines.push({ label: `Achievement${ach.unlocked.length > 1 ? 's' : ''}`, xp: achXp });
    p.days[today] = { ...p.days[today], xp: p.days[today].xp + achXp };
  }

  const byId = (id: string) => content.units.find((u) => u.id === id)!;
  return {
    progress: p,
    summary: {
      lines,
      total: lines.reduce((s, l) => s + l.xp, 0),
      answered: log.answers.length,
      correct,
      perfect,
      bestCombo: log.bestCombo,
      xpBefore,
      xpAfter: p.xp.lifetime,
      rankBefore: rankFor(xpBefore),
      rankAfter: rankFor(p.xp.lifetime),
      streak: { current: p.streak.current, extended: st.extended, earnedFreeze: st.earnedFreeze, freezes: p.streak.freezes },
      achievements: ach.unlocked,
      unlockedUnits: unlocks.newlyUnlocked.map(byId),
      clearedUnits: unlocks.newlyCleared.map(byId),
    },
  };
}
