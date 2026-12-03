/** Shapes of the JSON files in /content. Keep in sync with scripts/validate-content.ts. */

export type Cell = string | number | null;

export interface DataTable {
  name?: string;
  about?: string;
  columns: string[];
  rows: Cell[][];
}

export interface Choice {
  text?: string;
  sql?: string[];
  result?: DataTable;
}

export type QuestionType = 'mcq' | 'predict' | 'bug';

export interface Question {
  id: string;
  concept: string;
  type: QuestionType;
  difficulty: 1 | 2 | 3;
  prompt: string;
  /** Query shown with the question (predict, bug). One string per line. */
  sql?: string[];
  /** Tiny tables the query runs against (predict). */
  tables?: DataTable[];
  /** mcq / predict only. Bug questions use the lines of `sql` as choices. */
  choices?: Choice[];
  /** Index of the correct choice, or of the broken line for bug questions. */
  answer: number;
  /** Bug questions: the corrected line, shown after answering. */
  fix?: string;
  /** Bug questions: 'logic' = runs but gives the wrong answer (default: 'syntax' = errors). */
  bugKind?: 'syntax' | 'logic';
  /** Optional: for "which query" mcqs, the result only the correct query produces. */
  expect?: DataTable;
  explanation: string;
}

export interface Lesson {
  id: string;
  unit: string;
  title: string;
  body: string[];
  example: { table: DataTable; sql: string[]; result: DataTable };
  tip?: string;
}

export interface Unit {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  icon: string;
  concepts: string[];
  comingSoon?: boolean;
}

export interface Dataset {
  description: string;
  tables: DataTable[];
}
