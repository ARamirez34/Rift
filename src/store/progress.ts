import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { content } from '../content';
import { grantAchievements } from '../engine/achievements';
import { applySession, type SessionLog, type SessionSummary } from '../engine/apply';
import { addDays, toDay } from '../engine/date';
import { defaultProgress, normalizeProgress, type Progress, type Reward } from '../engine/progress';
import { buyFreeze, deleteReward, redeem, upsertReward } from '../engine/shop';
import { rollover } from '../engine/streak';
import { pushAchievementToasts, toast } from './ui';
import { computeUnlocks } from '../engine/unlock';

interface State {
  p: Progress;
  /** Run on launch / when the app comes back to the foreground. */
  startOfDay: () => void;
  completeSession: (log: SessionLog) => SessionSummary;
  redeem: (rewardId: string) => string | null;
  buyFreeze: () => string | null;
  saveReward: (r: Reward) => void;
  deleteReward: (id: string) => void;
  setSetting: <K extends keyof Progress['settings']>(k: K, v: Progress['settings'][K]) => void;
  replaceProgress: (p: Progress) => void;
  reset: () => void;
  markBackedUp: () => void;
  dismissNotice: () => void;
  debugNextDay: () => void;
  debugAddXp: (n: number) => void;
}

const now = () => new Date().toISOString();

/** Grants any achievements the new state earns and toasts them. */
function withAchievements(p: Progress): Progress {
  const r = grantAchievements(p, content, now());
  if (r.unlocked.length) pushAchievementToasts(r.unlocked);
  return r.progress;
}

/** Shift every stored date back one day = "pretend a day passed" (debug). */
function shiftBack(p: Progress): Progress {
  const back = (d: string) => addDays(d, -1);
  return {
    ...p,
    streak: {
      ...p.streak,
      lastActiveDay: p.streak.lastActiveDay && back(p.streak.lastActiveDay),
      frozenDays: p.streak.frozenDays.map(back),
    },
    cards: Object.fromEntries(Object.entries(p.cards).map(([k, c]) => [k, { ...c, due: back(c.due), lastDay: back(c.lastDay) }])),
    days: Object.fromEntries(Object.entries(p.days).map(([k, v]) => [back(k), v])),
  };
}

export const useProgress = create<State>()(
  persist(
    (set, get) => ({
      p: defaultProgress(content.units[0].id),

      startOfDay() {
        let p = get().p;
        // New units may have shipped since the last session: unlock them right away.
        const u = computeUnlocks(content, p.cards, p.unlockedUnits, p.clearedUnits);
        if (u.newlyUnlocked.length || u.newlyCleared.length) {
          p = { ...p, unlockedUnits: u.unlocked, clearedUnits: u.cleared };
          set({ p });
          for (const id of u.newlyUnlocked) {
            const unit = content.units.find((x) => x.id === id);
            if (unit) toast({ icon: unit.icon, title: `Unit unlocked: ${unit.title}`, sub: unit.subtitle });
          }
        }
        const r = rollover(p.streak, toDay());
        if (r.streak === p.streak) return;
        let next: Progress = { ...p, streak: r.streak };
        if (r.used) next.notice = { kind: 'frozen', days: r.used, streak: r.streak.current };
        if (r.lost) next.notice = { kind: 'lost', streak: r.lost };
        next = withAchievements(next);
        set({ p: next });
      },

      completeSession(log) {
        const { progress, summary } = applySession(get().p, content, log, toDay(), now());
        set({ p: progress });
        return summary;
      },

      redeem(rewardId) {
        const r = redeem(get().p, rewardId, now());
        if (typeof r === 'string') return r;
        set({ p: withAchievements(r) });
        return null;
      },

      buyFreeze() {
        const r = buyFreeze(get().p);
        if (typeof r === 'string') return r;
        set({ p: r });
        return null;
      },

      saveReward: (r) => set({ p: upsertReward(get().p, r) }),
      deleteReward: (id) => set({ p: deleteReward(get().p, id) }),
      setSetting: (k, v) => set({ p: { ...get().p, settings: { ...get().p.settings, [k]: v } } }),
      replaceProgress: (p) => set({ p: normalizeProgress(p) }),
      reset: () => set({ p: defaultProgress(content.units[0].id) }),
      markBackedUp: () => set({ p: { ...get().p, lastBackupAt: now() } }),
      dismissNotice: () => set({ p: { ...get().p, notice: null } }),
      debugNextDay() {
        set({ p: shiftBack(get().p) });
        get().startOfDay();
      },
      debugAddXp: (n) => set({ p: { ...get().p, xp: { lifetime: get().p.xp.lifetime + n, spendable: get().p.xp.spendable + n } } }),
    }),
    {
      name: 'rift.progress.v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ p: s.p }),
      merge: (persisted, current) => ({ ...current, p: normalizeProgress((persisted as { p?: unknown } | undefined)?.p) }),
    },
  ),
);
