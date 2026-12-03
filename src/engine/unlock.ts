import type { Content } from '../content/model';
import type { Unit } from '../content/types';
import type { Card } from './leitner';

export const CLEAR_RATIO = 0.8;

export type UnitState = 'locked' | 'current' | 'cleared' | 'mastered' | 'soon';

export interface UnitStatus {
  unit: Unit;
  state: UnitState;
  total: number;
  seen: number;
  /** Questions whose latest answer was right (box ≥ 2). */
  correctNow: number;
  /** Questions in box ≥ 4. */
  strong: number;
  /** Needed correctNow to clear. */
  needed: number;
  /** 0..1 toward clearing. */
  clearProgress: number;
  meetsClearRule: boolean;
}

export function unitStatus(unit: Unit, content: Content, cards: Record<string, Card>, unlocked: boolean): UnitStatus {
  const qs = content.questionsByUnit[unit.id] ?? [];
  const total = qs.length;
  let seen = 0;
  let correctNow = 0;
  let strong = 0;
  for (const q of qs) {
    const c = cards[q.id];
    if (!c) continue;
    seen++;
    if (c.box >= 2) correctNow++;
    if (c.box >= 4) strong++;
  }
  const needed = Math.ceil(total * CLEAR_RATIO);
  const meetsClearRule = total > 0 && seen === total && correctNow >= needed;
  const clearProgress = total === 0 ? 0 : (seen / total + Math.min(1, correctNow / needed)) / 2;
  let state: UnitState;
  if (unit.comingSoon) state = 'soon';
  else if (!unlocked) state = 'locked';
  else if (meetsClearRule && strong === total) state = 'mastered';
  else if (meetsClearRule) state = 'cleared';
  else state = 'current';
  return { unit, state, total, seen, correctNow, strong, needed, clearProgress, meetsClearRule };
}

export function unitStatuses(content: Content, cards: Record<string, Card>, unlockedUnits: string[]): UnitStatus[] {
  return content.units.map((u) => unitStatus(u, content, cards, unlockedUnits.includes(u.id)));
}

/** After answers change, unlock every unit whose predecessor meets the clear rule. Returns newly unlocked + newly cleared ids. */
export function computeUnlocks(content: Content, cards: Record<string, Card>, unlocked: string[], cleared: string[]) {
  const nextUnlocked = [...unlocked];
  const nextCleared = [...cleared];
  const newlyUnlocked: string[] = [];
  const newlyCleared: string[] = [];
  content.units.forEach((u, i) => {
    if (u.comingSoon || !nextUnlocked.includes(u.id)) return;
    const s = unitStatus(u, content, cards, true);
    if (s.meetsClearRule && !nextCleared.includes(u.id)) {
      nextCleared.push(u.id);
      newlyCleared.push(u.id);
    }
    const next = content.units[i + 1];
    if (next && !next.comingSoon && nextCleared.includes(u.id) && !nextUnlocked.includes(next.id)) {
      nextUnlocked.push(next.id);
      newlyUnlocked.push(next.id);
    }
  });
  return { unlocked: nextUnlocked, cleared: nextCleared, newlyUnlocked, newlyCleared };
}
