import confetti from 'canvas-confetti';

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Our own canvas, animated in a Web Worker so confetti never blocks the UI thread.
let fire: confetti.CreateTypes | null = null;
function getFire() {
  if (fire) return fire;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:200';
  document.body.append(canvas);
  fire = confetti.create(canvas, { resize: true, useWorker: true, disableForReducedMotion: true });
  return fire;
}

export function burst(colors: string[] = ['#e3c27a', '#2ee6d6', '#ffffff'], power = 1) {
  if (reduced()) return;
  const f = getFire();
  const base = { colors, scalar: 0.9 };
  void f({ ...base, particleCount: Math.round(70 * power), spread: 70, startVelocity: 45, origin: { y: 0.7 } });
  if (power > 1) {
    setTimeout(() => void f({ ...base, particleCount: 50, angle: 60, spread: 60, origin: { x: 0, y: 0.75 } }), 150);
    setTimeout(() => void f({ ...base, particleCount: 50, angle: 120, spread: 60, origin: { x: 1, y: 0.75 } }), 300);
  }
}
