import { useEffect, useState } from 'react';

/** Animated progress bar. Starts at `from` (0..1) and animates to `to`. */
export function XpBar({ to, from, delay = 0 }: { to: number; from?: number; delay?: number }) {
  const [w, setW] = useState(from ?? to);
  useEffect(() => {
    const t = setTimeout(() => setW(to), delay);
    return () => clearTimeout(t);
  }, [to, delay]);
  return (
    <div className="xpbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(to * 100)}>
      <div className="xpbar-fill" style={{ width: `${Math.max(0, Math.min(1, w)) * 100}%` }} />
    </div>
  );
}
