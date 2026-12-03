import type { Card } from './leitner';
import { emptyStreak, type StreakState } from './streak';
import type { Day } from './date';

export interface Reward {
  id: string;
  name: string;
  emoji: string;
  cost: number;
}

export interface Redemption {
  rewardId: string;
  name: string;
  emoji: string;
  cost: number;
  at: string;
}

export interface DayStats {
  sessions: number;
  xp: number;
  answered: number;
  correct: number;
}

export type Notice =
  | { kind: 'frozen'; days: number; streak: number }
  | { kind: 'lost'; streak: number };

export interface Progress {
  schemaVersion: 1;
  createdAt: string;
  xp: { lifetime: number; spendable: number };
  streak: StreakState;
  cards: Record<string, Card>;
  lessonsSeen: string[];
  /** Sticky: once unlocked a unit never relocks. */
  unlockedUnits: string[];
  /** Sticky: units that met the clear rule at least once. */
  clearedUnits: string[];
  unitStats: Record<string, { answered: number; correct: number }>;
  achievements: Record<string, string>;
  rewards: Reward[];
  redemptions: Redemption[];
  totals: {
    sessions: number;
    perfectSessions: number;
    answered: number;
    correct: number;
    bestCombo: number;
    redemptionsFixed: number;
    /** Correct answers you typed (write / fill). */
    typedCorrect: number;
  };
  days: Record<Day, DayStats>;
  settings: { sound: boolean; haptics: boolean };
  lastBackupAt: string | null;
  notice: Notice | null;
}

export const DEFAULT_REWARDS: Reward[] = [
  { id: 'r-insta', name: '30 min guilt-free Instagram', emoji: '📱', cost: 150 },
  { id: 'r-snack', name: 'A snack', emoji: '🍫', cost: 100 },
  { id: 'r-boba', name: 'Boba run', emoji: '🧋', cost: 250 },
  { id: 'r-game', name: 'Gaming session', emoji: '🎮', cost: 300 },
];

export function defaultProgress(firstUnit = 'select'): Progress {
  return {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    xp: { lifetime: 0, spendable: 0 },
    streak: emptyStreak(),
    cards: {},
    lessonsSeen: [],
    unlockedUnits: [firstUnit],
    clearedUnits: [],
    unitStats: {},
    achievements: {},
    rewards: DEFAULT_REWARDS.map((r) => ({ ...r })),
    redemptions: [],
    totals: { sessions: 0, perfectSessions: 0, answered: 0, correct: 0, bestCombo: 0, redemptionsFixed: 0, typedCorrect: 0 },
    days: {},
    settings: { sound: false, haptics: true },
    lastBackupAt: null,
    notice: null,
  };
}

/** Fill any missing fields (older saves / imports) with defaults. */
export function normalizeProgress(raw: unknown): Progress {
  const d = defaultProgress();
  if (!raw || typeof raw !== 'object') return d;
  const p = raw as Partial<Progress>;
  return {
    ...d,
    ...p,
    schemaVersion: 1,
    xp: { ...d.xp, ...p.xp },
    streak: { ...d.streak, ...p.streak },
    totals: { ...d.totals, ...p.totals },
    settings: { ...d.settings, ...p.settings },
    unlockedUnits: p.unlockedUnits?.length ? p.unlockedUnits : d.unlockedUnits,
  };
}
