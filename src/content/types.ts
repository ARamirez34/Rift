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

/** mcq/predict/bug are tap-to-answer; write/fill make you type SQL. */
export type QuestionType = 'mcq' | 'predict' | 'bug' | 'write' | 'fill';

export const TYPED: QuestionType[] = ['write', 'fill'];
export const isTyped = (q: { type: QuestionType }) => q.type === 'write' || q.type === 'fill';

export interface Question {
  id: string;
  concept: string;
  type: QuestionType;
  difficulty: 1 | 2 | 3;
  prompt: string;
  /** Query shown with the question (predict, bug, fill). One string per line. Fill: put ___ where the blank is. */
  sql?: string[];
  /** Tiny tables the query runs against (predict, write, fill). Omit to use the full dataset. */
  tables?: DataTable[];
  /** mcq / predict only. Bug questions use the lines of `sql` as choices. */
  choices?: Choice[];
  /** Index of the correct choice, or of the broken line for bug questions. Unused for write/fill. */
  answer?: number;
  /** write: a reference query. Any query giving the same result is accepted. */
  solution?: string[];
  /** fill: what goes in the blank (any input giving the same result is accepted). */
  blank?: string;
  /** write/fill: a nudge shown on request. */
  hint?: string;
  /** Bug questions: the corrected line, shown after answering. */
  fix?: string;
  /** Bug questions: 'logic' = runs but gives the wrong answer (default: 'syntax' = errors). */
  bugKind?: 'syntax' | 'logic';
  /** Optional: for "which query" mcqs, the result only the correct query produces. */
  expect?: DataTable;
  explanation: string;
}

/** Input tables of a lesson example. */
export const exampleTables = (l: Lesson): DataTable[] => l.example.tables ?? (l.example.table ? [l.example.table] : []);

export interface Lesson {
  id: string;
  unit: string;
  title: string;
  body: string[];
  /** `table` for one input table, `tables` when the example needs several (JOINs). */
  example: { table?: DataTable; tables?: DataTable[]; sql: string[]; result: DataTable };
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
