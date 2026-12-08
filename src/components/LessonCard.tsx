import { exampleTables, type Lesson } from '../content/types';
import { ResultTable } from './ResultTable';
import { SqlBlock } from './SqlBlock';

export function LessonCard({ lesson, fresh }: { lesson: Lesson; fresh?: boolean }) {
  return (
    <article className="lesson">
      {fresh && <p className="eyebrow">✨ New concept</p>}
      <h2 className="lesson-title">{lesson.title}</h2>
      {lesson.body.map((b, i) => (
        <p key={i} className="lesson-p">
          {b}
        </p>
      ))}
      <div className="lesson-example">
        {exampleTables(lesson).map((t, i) => (
          <ResultTable key={i} table={t} />
        ))}
        <SqlBlock lines={lesson.example.sql} />
        <div className="lesson-arrow" aria-hidden>
          ↓ result
        </div>
        <ResultTable table={lesson.example.result} label="result" />
      </div>
      {lesson.tip && <p className="lesson-tip">💡 {lesson.tip}</p>}
    </article>
  );
}
