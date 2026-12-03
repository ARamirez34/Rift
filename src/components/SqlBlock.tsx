import { tokenize } from '../lib/sqlHighlight';

export type LineState = 'idle' | 'correct' | 'wrong' | 'dim';

interface Props {
  lines: string[];
  /** Show line numbers (default: when more than one line). */
  numbered?: boolean;
  compact?: boolean;
  /** Makes each line a tappable button (spot-the-bug). */
  onPickLine?: (i: number) => void;
  lineStates?: LineState[];
  disabled?: boolean;
}

function Line({ text }: { text: string }) {
  return (
    <>
      {tokenize(text).map((tok, i) =>
        tok.t === 'space' || tok.t === 'ident' || tok.t === 'punct' ? (
          tok.v
        ) : (
          <span key={i} className={`tk-${tok.t}`}>
            {tok.v}
          </span>
        ),
      )}
    </>
  );
}

export function SqlBlock({ lines, numbered, compact, onPickLine, lineStates, disabled }: Props) {
  const showNums = numbered ?? lines.length > 1;
  const cls = `sql${compact ? ' sql--compact' : ''}${onPickLine ? ' sql--pick' : ''}`;
  return (
    <div className={cls} translate="no">
      {lines.map((l, i) => {
        const state = lineStates?.[i] ?? 'idle';
        const inner = (
          <>
            {showNums && <span className="sql-num">{i + 1}</span>}
            <code className="sql-code">
              <Line text={l} />
            </code>
          </>
        );
        return onPickLine ? (
          <button
            key={i}
            type="button"
            className={`sql-line sql-line--btn is-${state}`}
            onClick={() => onPickLine(i)}
            disabled={disabled}
            aria-label={`Line ${i + 1}: ${l}`}
          >
            {inner}
            {state === 'correct' && <span className="sql-mark">✓</span>}
            {state === 'wrong' && <span className="sql-mark">✗</span>}
          </button>
        ) : (
          <div key={i} className="sql-line">
            {inner}
          </div>
        );
      })}
    </div>
  );
}
