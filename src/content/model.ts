import type { Dataset, Lesson, Question, Unit } from './types';

/** Content indexed for fast lookup. Built once from the JSON files. */
export interface Content {
  units: Unit[];
  lessons: Record<string, Lesson>;
  questions: Question[];
  byId: Record<string, Question>;
  unitOfConcept: Record<string, string>;
  questionsByUnit: Record<string, Question[]>;
  dataset: Dataset;
}

export function buildContent(units: Unit[], lessons: Lesson[], questions: Question[], dataset: Dataset): Content {
  const sorted = [...units].sort((a, b) => a.order - b.order);
  const unitOfConcept: Record<string, string> = {};
  for (const u of sorted) for (const c of u.concepts) unitOfConcept[c] = u.id;
  const questionsByUnit: Record<string, Question[]> = Object.fromEntries(sorted.map((u) => [u.id, []]));
  for (const q of questions) questionsByUnit[unitOfConcept[q.concept]]?.push(q);
  return {
    units: sorted,
    lessons: Object.fromEntries(lessons.map((l) => [l.id, l])),
    questions,
    byId: Object.fromEntries(questions.map((q) => [q.id, q])),
    unitOfConcept,
    questionsByUnit,
    dataset,
  };
}
