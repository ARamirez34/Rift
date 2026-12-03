import { addDays, daysBetween, type Day } from './date';

export const MAX_FREEZES = 3;
export const FREEZE_EVERY = 7;

export interface StreakState {
  current: number;
  longest: number;
  lastActiveDay: Day | null;
  freezes: number;
  frozenDays: Day[];
}

export const emptyStreak = (): StreakState => ({ current: 0, longest: 0, lastActiveDay: null, freezes: 0, frozenDays: [] });

export interface RolloverResult {
  streak: StreakState;
  /** Freezes spent covering missed days. */
  used: number;
  /** Streak length that was lost (0 if none). */
  lost: number;
}

/** Call on app open / before a session: covers missed days with freezes or resets the streak. */
export function rollover(s: StreakState, today: Day): RolloverResult {
  if (!s.lastActiveDay || s.current === 0) return { streak: s, used: 0, lost: 0 };
  const gap = daysBetween(s.lastActiveDay, today);
  if (gap <= 1) return { streak: s, used: 0, lost: 0 };
  const missed = gap - 1;
  if (s.freezes >= missed) {
    const frozen = Array.from({ length: missed }, (_, i) => addDays(s.lastActiveDay!, i + 1));
    return {
      streak: {
        ...s,
        freezes: s.freezes - missed,
        frozenDays: [...s.frozenDays, ...frozen].slice(-60),
        lastActiveDay: addDays(today, -1),
      },
      used: missed,
      lost: 0,
    };
  }
  return { streak: { ...s, current: 0 }, used: 0, lost: s.current };
}

export interface SessionStreakResult {
  streak: StreakState;
  /** First session today → streak went up. */
  extended: boolean;
  earnedFreeze: boolean;
}

/** Call after a completed session (after rollover). */
export function recordSession(s: StreakState, today: Day): SessionStreakResult {
  if (s.lastActiveDay === today) return { streak: s, extended: false, earnedFreeze: false };
  const continues = s.lastActiveDay !== null && daysBetween(s.lastActiveDay, today) === 1 && s.current > 0;
  const current = continues ? s.current + 1 : 1;
  const earnedFreeze = current % FREEZE_EVERY === 0 && s.freezes < MAX_FREEZES;
  return {
    streak: {
      ...s,
      current,
      longest: Math.max(s.longest, current),
      lastActiveDay: today,
      freezes: s.freezes + (earnedFreeze ? 1 : 0),
    },
    extended: true,
    earnedFreeze,
  };
}
