import { useCallback, useEffect, useState } from 'react';
import { haptic } from '../lib/haptics';

interface Props {
  /** Fixed length → auto-submits when reached. Omit to allow 4–6 with a ✓ key. */
  length?: number;
  onSubmit: (pin: string) => void;
  disabled?: boolean;
  /** Changes to this value clear the entered digits and shake the dots. */
  errorKey?: number;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ok', '0', 'del'] as const;

export function PinPad({ length, onSubmit, disabled, errorKey = 0 }: Props) {
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(false);
  const max = length ?? 6;

  useEffect(() => {
    if (!errorKey) return;
    setPin('');
    setShake(true);
    const t = setTimeout(() => setShake(false), 450);
    return () => clearTimeout(t);
  }, [errorKey]);

  const press = useCallback(
    (k: (typeof KEYS)[number]) => {
      if (disabled) return;
      haptic('tap');
      if (k === 'del') return setPin((p) => p.slice(0, -1));
      if (k === 'ok') {
        if (!length && pin.length >= 4) onSubmit(pin);
        return;
      }
      setPin((p) => {
        if (p.length >= max) return p;
        const next = p + k;
        if (length && next.length === length) setTimeout(() => onSubmit(next), 120);
        return next;
      });
    },
    [disabled, length, max, onSubmit, pin],
  );

  // Physical keyboard support (desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key as (typeof KEYS)[number]);
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter') press('ok');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  const dots = length ?? Math.max(4, pin.length);
  return (
    <div className="pinpad">
      <div className={`pin-dots${shake ? ' shake' : ''}`} aria-label={`${pin.length} digits entered`}>
        {Array.from({ length: dots }, (_, i) => (
          <span key={i} className={`pin-dot${i < pin.length ? ' filled' : ''}`} />
        ))}
      </div>
      <div className="pin-keys">
        {KEYS.map((k) =>
          k === 'ok' && length ? (
            <span key={k} />
          ) : (
            <button
              key={k}
              type="button"
              className={`pin-key${k === 'ok' || k === 'del' ? ' pin-key--fn' : ''}`}
              onClick={() => press(k)}
              disabled={disabled || (k === 'ok' && pin.length < 4)}
              aria-label={k === 'del' ? 'Delete' : k === 'ok' ? 'Confirm' : k}
            >
              {k === 'del' ? '⌫' : k === 'ok' ? '✓' : k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
