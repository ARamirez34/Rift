/**
 * Validates everything in /content.
 *   npm run check
 * - structure: ids unique, concepts have lessons, answers in range…
 * - truth: runs every query in a real SQL engine (SQLite via sql.js) and checks
 *   that the answer marked correct really is correct.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import initSqlJs from 'sql.js';
import type { Cell, DataTable, Dataset, Lesson, Question, Unit } from '../src/content/types.ts';

const ROOT = join(import.meta.dirname, '..', 'content');
const read = <T,>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;

const errors: string[] = [];
const err = (where: string, msg: string) => errors.push(`✗ ${where}: ${msg}`);

const SQL = await initSqlJs();
const units = read<Unit[]>(join(ROOT, 'units.json'));
const dataset = read<Dataset>(join(ROOT, 'dataset.json'));

const lessons: Lesson[] = [];
const questions: Question[] = [];
for (const dir of readdirSync(join(ROOT, 'units')).sort()) {
  const l = join(ROOT, 'units', dir, 'lessons.json');
  const q = join(ROOT, 'units', dir, 'questions.json');
  if (existsSync(l)) lessons.push(...read<Lesson[]>(l));
  if (existsSync(q)) questions.push(...read<Question[]>(q));
}

// ---------- SQL helpers ----------
function makeDb(tables: DataTable[]) {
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

function run(tables: DataTable[], sql: string[]): DataTable | Error {
  const db = makeDb(tables);
  try {
    const res = db.exec(sql.join('\n'));
    if (res.length === 0) return { columns: [], rows: [] };
    return { columns: res[0].columns, rows: res[0].values as Cell[][] };
  } catch (e) {
    return e as Error;
  } finally {
    db.close();
  }
}

const same = (a: DataTable, b: DataTable) =>
  JSON.stringify(a.columns) === JSON.stringify(b.columns) && JSON.stringify(a.rows) === JSON.stringify(b.rows);
const show = (t: DataTable | Error) => (t instanceof Error ? `ERROR ${t.message}` : JSON.stringify([t.columns, ...t.rows]));
const tablesFor = (q: { tables?: DataTable[] }) => (q.tables?.length ? q.tables : dataset.tables);

// ---------- Units ----------
const unitIds = new Set<string>();
for (const u of units) {
  if (unitIds.has(u.id)) err(`unit ${u.id}`, 'duplicate id');
  unitIds.add(u.id);
  if (!u.comingSoon && u.concepts.length === 0) err(`unit ${u.id}`, 'no concepts');
}

// ---------- Lessons ----------
const lessonIds = new Set<string>();
for (const l of lessons) {
  const at = `lesson ${l.id}`;
  if (lessonIds.has(l.id)) err(at, 'duplicate id');
  lessonIds.add(l.id);
  if (!unitIds.has(l.unit)) err(at, `unknown unit "${l.unit}"`);
  else if (!units.find((u) => u.id === l.unit)!.concepts.includes(l.id)) err(at, `not listed in units.json concepts of ${l.unit}`);
  const words = [...l.body, l.tip ?? ''].join(' ').split(/\s+/).length;
  if (words > 110) err(at, `${words} words: keep lessons under ~60 seconds (≈110 words)`);
  const got = run([l.example.table], l.example.sql);
  if (got instanceof Error || !same(got, l.example.result)) err(at, `example result is wrong. SQLite says ${show(got)}`);
}
for (const u of units) for (const c of u.concepts) if (!lessonIds.has(c)) err(`unit ${u.id}`, `concept "${c}" has no lesson`);

// ---------- Questions ----------
const qIds = new Set<string>();
const perConcept = new Map<string, number>();
for (const q of questions) {
  const at = `question ${q.id}`;
  if (qIds.has(q.id)) err(at, 'duplicate id');
  qIds.add(q.id);
  if (!lessonIds.has(q.concept)) err(at, `unknown concept "${q.concept}"`);
  perConcept.set(q.concept, (perConcept.get(q.concept) ?? 0) + 1);
  if (![1, 2, 3].includes(q.difficulty)) err(at, 'difficulty must be 1, 2 or 3');
  if (!q.explanation?.trim()) err(at, 'missing explanation');

  if (q.type === 'mcq' || q.type === 'predict') {
    const n = q.choices?.length ?? 0;
    if (n < 2 || n > 4) err(at, 'needs 2–4 choices');
    if (q.answer < 0 || q.answer >= n) err(at, `answer ${q.answer} out of range`);
    const keys = (q.choices ?? []).map((c) => JSON.stringify(c));
    if (new Set(keys).size !== keys.length) err(at, 'two choices are identical');
  }

  if (q.type === 'predict') {
    if (!q.sql || !q.tables?.length) err(at, 'predict needs sql and tables');
    else {
      const got = run(q.tables, q.sql);
      const correct = q.choices?.[q.answer]?.result;
      if (!correct) err(at, 'correct choice has no result table');
      else if (got instanceof Error || !same(got, correct)) err(at, `marked answer is wrong. SQLite says ${show(got)}`);
      q.choices?.forEach((c, i) => {
        if (i !== q.answer && c.result && !(got instanceof Error) && same(got, c.result)) err(at, `choice ${i} is also correct`);
      });
    }
  }

  if (q.type === 'mcq' && q.expect) {
    q.choices?.forEach((c, i) => {
      if (!c.sql) return err(at, `choice ${i} has no sql but question has "expect"`);
      const got = run(tablesFor(q), c.sql);
      const ok = !(got instanceof Error) && same(got, q.expect!);
      if (i === q.answer && !ok) err(at, `correct choice doesn't produce "expect". SQLite says ${show(got)}`);
      if (i !== q.answer && ok) err(at, `choice ${i} also produces "expect"`);
    });
  }

  if (q.type === 'bug') {
    if (!q.sql?.length) err(at, 'bug needs sql');
    else {
      if (q.answer < 0 || q.answer >= q.sql.length) err(at, `answer line ${q.answer} out of range`);
      if (!q.fix) err(at, 'bug needs "fix" (the corrected line)');
      const broken = run(tablesFor(q), q.sql);
      if ((q.bugKind ?? 'syntax') === 'syntax' && !(broken instanceof Error))
        err(at, 'query runs fine. Set "bugKind": "logic" if the bug is a wrong result');
      if (q.fix) {
        const fixed = [...q.sql];
        fixed[q.answer] = q.fix;
        const res = run(tablesFor(q), fixed);
        if (res instanceof Error) err(at, `fixed query still fails: ${res.message}`);
        else if (!(broken instanceof Error) && same(res, broken)) err(at, 'fix gives the same result as the bug');
      }
    }
  }
}

// ---------- Report ----------
const live = units.filter((u) => !u.comingSoon);
console.log(`Units: ${live.length} live, ${units.length - live.length} coming soon`);
for (const u of live) {
  const n = u.concepts.reduce((s, c) => s + (perConcept.get(c) ?? 0), 0);
  console.log(`  ${u.icon} ${u.title}: ${u.concepts.length} lessons, ${n} questions`);
}
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('\n✓ All content valid: every query checked against SQLite.');
