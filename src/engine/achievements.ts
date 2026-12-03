import type { Content } from '../content/model';
import type { Progress } from './progress';

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  icon: string;
  xp: number;
  check: (p: Progress, content: Content) => boolean;
  /** Hidden until unlocked (e.g. for units not built yet). */
  hidden?: boolean;
}

const base: Achievement[] = [
  { id: 'first-blood', name: 'First Blood', desc: 'Answer your first question correctly', icon: '🩸', xp: 25, check: (p) => p.totals.correct >= 1 },
  { id: 'rift-arrival', name: 'Welcome to the Rift', desc: 'Complete your first session', icon: '🌀', xp: 25, check: (p) => p.totals.sessions >= 1 },
  { id: 'flawless', name: 'Flawless', desc: 'Finish a session with no mistakes', icon: '💎', xp: 50, check: (p) => p.totals.perfectSessions >= 1 },
  { id: 'killing-spree', name: 'Killing Spree', desc: '3 correct in a row', icon: '⚔️', xp: 25, check: (p) => p.totals.bestCombo >= 3 },
  { id: 'pentakill', name: 'PENTAKILL', desc: '5 correct in a row', icon: '🖐️', xp: 50, check: (p) => p.totals.bestCombo >= 5 },
  { id: 'legendary', name: 'Legendary', desc: '10 correct in a row', icon: '👑', xp: 100, check: (p) => p.totals.bestCombo >= 10 },
  { id: 'redemption-arc', name: 'Redemption Arc', desc: 'Fix a missed question in the same session', icon: '🔁', xp: 25, check: (p) => p.totals.redemptionsFixed >= 1 },
  { id: 'on-fire', name: 'On Fire', desc: 'Reach a 3-day streak', icon: '🔥', xp: 25, check: (p) => p.streak.longest >= 3 },
  { id: 'week-warrior', name: 'Week Warrior', desc: 'Reach a 7-day streak', icon: '📅', xp: 75, check: (p) => p.streak.longest >= 7 },
  { id: 'unkillable', name: 'Unkillable', desc: 'Reach a 30-day streak', icon: '🛡️', xp: 100, check: (p) => p.streak.longest >= 30 },
  { id: 'centurion', name: 'Centurion', desc: 'Answer 100 questions', icon: '💯', xp: 50, check: (p) => p.totals.answered >= 100 },
  { id: 'veteran', name: 'Veteran', desc: 'Answer 500 questions', icon: '🎖️', xp: 100, check: (p) => p.totals.answered >= 500 },
  { id: 'first-query', name: 'Hello, World', desc: 'Type your first correct query', icon: '⌨️', xp: 25, check: (p) => p.totals.typedCorrect >= 1 },
  { id: 'query-writer', name: 'Query Writer', desc: 'Type 10 correct answers', icon: '✍️', xp: 50, check: (p) => p.totals.typedCorrect >= 10 },
  { id: 'scholar', name: 'Scholar', desc: 'Read 5 lessons', icon: '📜', xp: 25, check: (p) => p.lessonsSeen.length >= 5 },
  { id: 'treat-yourself', name: 'Treat Yourself', desc: 'Redeem your first reward', icon: '🎁', xp: 25, check: (p) => p.redemptions.length >= 1 },
  { id: 'iced', name: 'Iced', desc: 'A streak freeze saved your streak', icon: '🧊', xp: 25, check: (p) => p.streak.frozenDays.length >= 1 },
  {
    id: 'first-join',
    name: 'Linked Up',
    desc: 'Answer your first JOIN question correctly',
    icon: '🔗',
    xp: 50,
    hidden: true,
    check: (p) => (p.unitStats['joins']?.correct ?? 0) >= 1,
  },
];

/** Full list: base badges plus one "Unit Cleared" badge per live unit. */
export function allAchievements(content: Content): Achievement[] {
  const unitBadges = content.units
    .filter((u) => !u.comingSoon)
    .map<Achievement>((u) => ({
      id: `clear-${u.id}`,
      name: `${u.title} cleared`,
      desc: `Clear unit ${u.order}`,
      icon: u.icon,
      xp: 50,
      check: (p) => p.clearedUnits.includes(u.id),
    }));
  return [...base, ...unitBadges];
}

/** Award any newly earned achievements (with their XP). */
export function grantAchievements(p: Progress, content: Content, nowIso: string): { progress: Progress; unlocked: Achievement[] } {
  const unlocked = allAchievements(content).filter((a) => !p.achievements[a.id] && a.check(p, content));
  if (!unlocked.length) return { progress: p, unlocked };
  const xp = unlocked.reduce((s, a) => s + a.xp, 0);
  return {
    progress: {
      ...p,
      achievements: { ...p.achievements, ...Object.fromEntries(unlocked.map((a) => [a.id, nowIso])) },
      xp: { lifetime: p.xp.lifetime + xp, spendable: p.xp.spendable + xp },
    },
    unlocked,
  };
}
