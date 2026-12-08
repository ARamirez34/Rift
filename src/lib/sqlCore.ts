/**
 * SQL helpers shared by the app (in the browser) and scripts/validate-content.ts (in Node).
 * Keep this file free of browser/Vite-only imports.
 */
import type { Database, SqlJsStatic } from 'sql.js';
import type { Cell, DataTable } from '../content/types.ts';

export function makeDb(SQL: SqlJsStatic, tables: DataTable[]): Database {
  const db = new SQL.Database();
  for (const t of tables) {
    if (!t.name) throw new Error('table without name');
    const types = t.columns.map((_, i) => {
      const v = t.rows.find((r) => r[i] !== null)?.[i];
      return typeof v === 'number' ? (Number.isInteger(v) ? 'INTEGER' : 'REAL') : 'TEXT';
    });
    db.run(`CREATE TABLE ${t.name} (${t.columns.map((c, i) => `${c} ${types[i]}`).join(', ')})`);
    const stmt = db.prepare(`INSERT INTO ${t.name} VALUES (${t.columns.map(() => '?').join(', ')})`);
    for (const r of t.rows) stmt.run(r as (string | number | null)[]);
    stmt.free();
  }
  return db;
}

/** Runs SQL against fresh copies of the tables. Returns the last statement's result, or the error. */
export function runSql(SQL: SqlJsStatic, tables: DataTable[], sql: string): DataTable | Error {
  const db = makeDb(SQL, tables);
  try {
    const res = db.exec(sql);
    if (res.length === 0) return { columns: [], rows: [] };
    const last = res[res.length - 1];
    return { columns: last.columns, rows: last.values as Cell[][] };
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  } finally {
    db.close();
  }
}

/** Exact match: same column names, same rows, same order. */
export const sameExact = (a: DataTable, b: DataTable) =>
  JSON.stringify(a.columns) === JSON.stringify(b.columns) && JSON.stringify(a.rows) === JSON.stringify(b.rows);

const cellKey = (v: Cell) => (typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : v === null ? '∅' : `s:${v}`);
const rowKey = (r: Cell[]) => r.map(cellKey).join('|');

/**
 * Lenient match for typed answers: column names are ignored (aliases are fine),
 * but the number of columns and the values must match. Row order only matters
 * when the reference query sorts.
 */
export function sameResult(got: DataTable, expected: DataTable, ordered: boolean): boolean {
  if (got.columns.length !== expected.columns.length || got.rows.length !== expected.rows.length) return false;
  const a = got.rows.map(rowKey);
  const b = expected.rows.map(rowKey);
  if (!ordered) {
    a.sort();
    b.sort();
  }
  return a.every((k, i) => k === b[i]);
}

/** Does the final result have a defined order? Only a top-level ORDER BY counts (not one inside OVER (...) or a subquery). */
export function isOrdered(sql: string): boolean {
  let flat = sql.replace(/'[^']*'/g, "''");
  for (let prev = ''; prev !== flat; ) {
    prev = flat;
    flat = flat.replace(/\([^()]*\)/g, ' ');
  }
  return /\border\s+by\b/i.test(flat);
}

export const fillBlank = (lines: string[], answer: string) => lines.map((l) => l.replace('___', answer)).join('\n');

/** The reference SQL for a typed question. */
export function referenceSql(q: { type: string; sql?: string[]; solution?: string[]; blank?: string }): string {
  if (q.type === 'fill') return fillBlank(q.sql ?? [], q.blank ?? '');
  return (q.solution ?? []).join('\n');
}

/** Make SQLite's error messages friendlier for beginners. */
export function friendlyError(e: Error): string {
  const m = e.message.replace(/^Error:\s*/, '');
  const col = m.match(/no such column: (.+)/);
  if (col) return `There's no column called "${col[1]}". Text values need 'single quotes', and check the spelling.`;
  const tbl = m.match(/no such table: (.+)/);
  if (tbl) return `There's no table called "${tbl[1]}".`;
  const near = m.match(/near "(.+?)": syntax error/);
  if (near) return `Syntax error near "${near[1]}". Check spelling, commas and the order of clauses.`;
  if (/incomplete input/.test(m)) return 'The query looks unfinished.';
  return m;
}
