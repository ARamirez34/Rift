import { addDays, type Day } from './date';

export type Box = 1 | 2 | 3 | 4 | 5;

/** Days until a card in each box comes back. Box 1 = next session (same day ok). */
export const INTERVAL_DAYS: Record<Box, number> = { 1: 0, 2: 1, 3: 3, 4: 7, 5: 21 };

export interface Card {
  box: Box;
  due: Day;
  seen: number;
  correct: number;
  last: 'right' | 'wrong';
  lastDay: Day;
}

/** Update a card after a (non-retry) answer. */
export function review(card: Card | undefined, correct: boolean, today: Day): Card {
  let box: Box;
  if (!card) box = correct ? 2 : 1; // nailed it first try → skip box 1
  else box = correct ? (Math.min(5, card.box + 1) as Box) : 1;
  return {
    box,
    due: addDays(today, INTERVAL_DAYS[box]),
    seen: (card?.seen ?? 0) + 1,
    correct: (card?.correct ?? 0) + (correct ? 1 : 0),
    last: correct ? 'right' : 'wrong',
    lastDay: today,
  };
}

export const isDue = (card: Card, today: Day) => card.due <= today;
