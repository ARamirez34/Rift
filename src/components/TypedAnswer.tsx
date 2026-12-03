import { useEffect, useRef } from 'react';
import { tokenize } from '../lib/sqlHighlight';
import { haptic } from '../lib/haptics';

/** Symbols that are slow to reach on a phone keyboard. Keywords you type yourself: that's the point. */
const SYMBOLS = ['*', ',', "'", '=', ';', '%', '>', '<', '(', ')', '+', '-', '_', '↵'];

const commonInputProps = {
  autoCapitalize: 'none',
  autoCorrect: 'off',
  autoComplete: 'off',
  spellCheck: false,
} as const;

/** Full-query editor: monospace textarea with a symbol bar. */
export function WriteBox({
  value,
  onChange,
  onSubmit,
  disabled,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Desktop: focus right away. Phones: wait for a tap so the keyboard doesn't cover the question.
    if (autoFocus && window.matchMedia('(pointer: fine)').matches) ref.current?.focus();
  }, [autoFocus]);

  const insert = (sym: string) => {
    const el = ref.current;
    if (!el) return;
    const text = sym === '↵' ? '\n' : sym;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    haptic('tap');
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <div className={`writebox${disabled ? ' is-disabled' : ''}`}>
      <textarea
        ref={ref}
        className="writebox-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={'SELECT …\nFROM …'}
        rows={4}
        disabled={disabled}
        aria-label="Your SQL query"
        {...commonInputProps}
      />
      {!disabled && (
        <div className="symbar" role="toolbar" aria-label="Insert symbol">
          {SYMBOLS.map((s) => (
            <button
              key={s}
              type="button"
              className="symbar-key"
              // Keep focus (and the phone keyboard) in the editor.
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(s)}
              aria-label={s === '↵' ? 'New line' : `Insert ${s}`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Highlighted({ text }: { text: string }) {
  return (
    <>
      {tokenize(text).map((t, i) =>
        t.t === 'space' || t.t === 'ident' || t.t === 'punct' ? (
          t.v
        ) : (
          <span key={i} className={`tk-${t.t}`}>
            {t.v}
          </span>
        ),
      )}
    </>
  );
}

/** SQL with one inline blank to type into. */
export function FillBlock({
  lines,
  value,
  onChange,
  onSubmit,
  disabled,
  state,
  autoFocus,
}: {
  lines: string[];
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  state?: 'idle' | 'correct' | 'wrong';
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus && window.matchMedia('(pointer: fine)').matches) ref.current?.focus();
  }, [autoFocus]);

  return (
    <div className="sql fill" translate="no">
      {lines.map((l, i) => {
        const at = l.indexOf('___');
        return (
          <div key={i} className="sql-line">
            <span className="sql-num">{i + 1}</span>
            <code className="sql-code">
              {at < 0 ? (
                <Highlighted text={l} />
              ) : (
                <>
                  <Highlighted text={l.slice(0, at)} />
                  <input
                    ref={ref}
                    className={`fill-input is-${state ?? 'idle'}`}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onSubmit();
                      }
                    }}
                    disabled={disabled}
                    style={{ width: `${Math.max(5, value.length + 1.5)}ch` }}
                    enterKeyHint="go"
                    aria-label="Fill in the blank"
                    {...commonInputProps}
                  />
                  <Highlighted text={l.slice(at + 3)} />
                </>
              )}
            </code>
          </div>
        );
      })}
    </div>
  );
}
