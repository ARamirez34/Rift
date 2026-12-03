import type { Progress, Reward } from './progress';
import { MAX_FREEZES } from './streak';

export const FREEZE_COST = 150;

export function redeem(p: Progress, rewardId: string, nowIso: string): Progress | string {
  const r = p.rewards.find((x) => x.id === rewardId);
  if (!r) return 'Reward not found';
  if (p.xp.spendable < r.cost) return `You need ${r.cost - p.xp.spendable} more XP`;
  return {
    ...p,
    xp: { ...p.xp, spendable: p.xp.spendable - r.cost },
    redemptions: [{ rewardId: r.id, name: r.name, emoji: r.emoji, cost: r.cost, at: nowIso }, ...p.redemptions].slice(0, 200),
  };
}

export function buyFreeze(p: Progress): Progress | string {
  if (p.streak.freezes >= MAX_FREEZES) return `You can hold at most ${MAX_FREEZES} freezes`;
  if (p.xp.spendable < FREEZE_COST) return `You need ${FREEZE_COST - p.xp.spendable} more XP`;
  return { ...p, xp: { ...p.xp, spendable: p.xp.spendable - FREEZE_COST }, streak: { ...p.streak, freezes: p.streak.freezes + 1 } };
}

export function upsertReward(p: Progress, r: Reward): Progress {
  const exists = p.rewards.some((x) => x.id === r.id);
  return { ...p, rewards: exists ? p.rewards.map((x) => (x.id === r.id ? r : x)) : [...p.rewards, r] };
}

export const deleteReward = (p: Progress, id: string): Progress => ({ ...p, rewards: p.rewards.filter((x) => x.id !== id) });
