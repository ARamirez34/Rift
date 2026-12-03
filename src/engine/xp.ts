/** All XP values in one place. See PLAN.md §7. */
export const XP = {
  correct: 10,
  comboStep: 2,
  comboMax: 10,
  retry: 5,
  lesson: 5,
  session: 10,
  perfect: 25,
  daily: 20,
  /** Bonus for answers you typed yourself (write / fill). */
  typed: 5,
} as const;

/** XP for one correct answer. `combo` counts this answer (1 = first in a row). */
export function answerXp(combo: number, retry: boolean, typed = false): number {
  if (retry) return XP.retry + (typed ? XP.typed : 0);
  return XP.correct + Math.min(XP.comboMax, XP.comboStep * Math.max(0, combo - 1)) + (typed ? XP.typed : 0);
}
