import type { Content } from '../content/model';
import type { Question } from '../content/types';
import { isDue } from './leitner';
import type { Day } from './date';
import type { Progress } from './progress';

export const SESSION_SIZE = 5;
export const MAX_REVIEWS = 3;
export const EXTRA_PER_MISS = 2;
export const SESSION_CAP = 15;

export type ItemKind = 'review' | 'new' | 'retry' | 'extra';

export interface QueueItem {
  key: string;
  qid: string;
  kind: ItemKind;
  /** Show this lesson card before the question (first time a concept appears). */
  lessonBefore?: string;
}

type Rng = () => number;

let keySeq = 0;
const mkKey = (qid: string) => `${qid}#${++keySeq}`;

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function liveUnlockedUnits(content: Content, p: Progress) {
  return content.units.filter((u) => !u.comingSoon && p.unlockedUnits.includes(u.id));
}

/**
 * Builds a 5-question session:
 * up to 3 due reviews (weakest first), then new questions from the earliest
 * unfinished concept, with at most ONE concept whose lesson hasn't been seen.
 */
export function buildSession(content: Content, p: Progress, today: Day, rng: Rng = Math.random): QueueItem[] {
  const units = liveUnlockedUnits(content, p);
  const pool: Question[] = units.flatMap((u) => content.questionsByUnit[u.id] ?? []);
  const used = new Set<string>();

  // 1. Due reviews: lowest box, then most overdue. Shuffle first so ties vary.
  const due = shuffle(
    pool.filter((q) => p.cards[q.id] && isDue(p.cards[q.id], today)),
    rng,
  ).sort((a, b) => p.cards[a.id].box - p.cards[b.id].box || p.cards[a.id].due.localeCompare(p.cards[b.id].due));
  const reviews = due.slice(0, MAX_REVIEWS);
  reviews.forEach((q) => used.add(q.id));

  // 2. New material.
  const fresh: QueueItem[] = [];
  let slots = SESSION_SIZE - reviews.length;
  let introduced: string | null = null;
  outer: for (const u of units) {
    for (const concept of u.concepts) {
      if (slots <= 0) break outer;
      const unseen = (content.questionsByUnit[u.id] ?? [])
        .filter((q) => q.concept === concept && !p.cards[q.id] && !used.has(q.id))
        .sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
      if (!unseen.length) continue;
      const needsLesson = !p.lessonsSeen.includes(concept);
      if (needsLesson) {
        if (introduced) break outer;
        introduced = concept;
      }
      unseen.slice(0, slots).forEach((q, i) => {
        used.add(q.id);
        fresh.push({ key: mkKey(q.id), qid: q.id, kind: 'new', lessonBefore: needsLesson && i === 0 ? concept : undefined });
        slots--;
      });
    }
  }

  // 3. Still short? More due reviews, then practice the earliest-due cards.
  const extraReviews: Question[] = [];
  if (slots > 0) {
    const more = due.filter((q) => !used.has(q.id)).slice(0, slots);
    more.forEach((q) => used.add(q.id));
    extraReviews.push(...more);
    slots -= more.length;
  }
  if (slots > 0) {
    const practice = pool
      .filter((q) => p.cards[q.id] && !used.has(q.id))
      .sort((a, b) => p.cards[a.id].due.localeCompare(p.cards[b.id].due))
      .slice(0, slots);
    practice.forEach((q) => used.add(q.id));
    extraReviews.push(...practice);
  }

  const reviewItems = [...reviews, ...extraReviews].map<QueueItem>((q) => ({ key: mkKey(q.id), qid: q.id, kind: 'review' }));
  // Warm up with one review, then new material, then remaining reviews.
  return [...reviewItems.slice(0, 1), ...fresh, ...reviewItems.slice(1)];
}

/**
 * After a miss: re-ask the same question near the end ("Redemption"), plus one
 * more question on the same concept. Never exceeds SESSION_CAP.
 */
export function itemsAfterMiss(
  content: Content,
  p: Progress,
  queue: QueueItem[],
  missedQid: string,
  rng: Rng = Math.random,
): QueueItem[] {
  const room = Math.min(EXTRA_PER_MISS, SESSION_CAP - queue.length);
  if (room <= 0) return [];
  const out: QueueItem[] = [{ key: mkKey(missedQid), qid: missedQid, kind: 'retry' }];
  if (room < 2) return out;

  const inSession = new Set(queue.map((i) => i.qid));
  const missed = content.byId[missedQid];
  const unitId = content.unitOfConcept[missed.concept];
  const unlocked = new Set(p.unlockedUnits);
  const candidates = (filter: (q: Question) => boolean) =>
    shuffle(content.questions.filter((q) => !inSession.has(q.id) && filter(q)), rng).sort(
      (a, b) => (p.cards[a.id]?.box ?? 0) - (p.cards[b.id]?.box ?? 0),
    );
  const extra =
    candidates((q) => q.concept === missed.concept)[0] ??
    candidates((q) => content.unitOfConcept[q.concept] === unitId && (p.lessonsSeen.includes(q.concept) || !!p.cards[q.id]))[0] ??
    candidates((q) => unlocked.has(content.unitOfConcept[q.concept]) && !!p.cards[q.id])[0];
  if (extra) out.push({ key: mkKey(extra.id), qid: extra.id, kind: 'extra' });
  return out;
}

/** Where to insert new items: the extra soon-ish, the retry near the end. */
export function insertAfterMiss(queue: QueueItem[], currentIndex: number, added: QueueItem[]): QueueItem[] {
  const q = [...queue];
  const retry = added.find((i) => i.kind === 'retry');
  const extra = added.find((i) => i.kind === 'extra');
  if (extra) q.splice(Math.min(q.length, currentIndex + 2), 0, extra);
  if (retry) q.push(retry);
  return q;
}
