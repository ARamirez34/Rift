import units from '../../content/units.json';
import dataset from '../../content/dataset.json';
import { buildContent } from './model';
import type { Dataset, Lesson, Question, Unit } from './types';

const lessonFiles = import.meta.glob<Lesson[]>('../../content/units/*/lessons.json', { eager: true, import: 'default' });
const questionFiles = import.meta.glob<Question[]>('../../content/units/*/questions.json', { eager: true, import: 'default' });

export const content = buildContent(
  units as Unit[],
  Object.values(lessonFiles).flat(),
  Object.values(questionFiles).flat(),
  dataset as Dataset,
);
