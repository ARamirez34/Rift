import type { SqlJsStatic } from 'sql.js';
import type { DataTable, Dataset, Question } from '../content/types';
import { fillBlank, friendlyError, isOrdered, referenceSql, runSql, sameResult } from './sqlCore';

export interface Grade {
  status: 'correct' | 'wrong' | 'error';
  /** Friendly SQL error (status = error). */
  error?: string;
  /** What the user's query returned. */
  got?: DataTable;
  expected: DataTable;
}

export const tablesFor = (q: Question, dataset: Dataset) => (q.tables?.length ? q.tables : dataset.tables);

export function expectedResult(SQL: SqlJsStatic, q: Question, dataset: Dataset): DataTable {
  const r = runSql(SQL, tablesFor(q, dataset), referenceSql(q));
  if (r instanceof Error) throw new Error(`Reference query for ${q.id} fails: ${r.message}`);
  return r;
}

export function gradeTyped(SQL: SqlJsStatic, q: Question, input: string, dataset: Dataset): Grade {
  const expected = expectedResult(SQL, q, dataset);
  const text = input.trim();
  if (!text) return { status: 'error', error: 'Type your answer first.', expected };
  const userSql = q.type === 'fill' ? fillBlank(q.sql ?? [], text) : text;
  const got = runSql(SQL, tablesFor(q, dataset), userSql);
  if (got instanceof Error) return { status: 'error', error: friendlyError(got), expected };
  if (got.columns.length === 0) return { status: 'error', error: "That didn't return any table. Start with SELECT.", expected };
  return { status: sameResult(got, expected, isOrdered(referenceSql(q))) ? 'correct' : 'wrong', got, expected };
}
