/** Synthesized sound effects (no audio files). Off by default. */
let ctx: AudioContext | null = null;
let enabled = false;

export const setSoundEnabled = (on: boolean) => {
  enabled = on;
};

function audio(): AudioContext | null {
  if (!enabled) return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.12) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  tap: () => tone(520, 0, 0.04, 'triangle', 0.05),
  correct(combo = 1) {
    const lift = Math.min(combo - 1, 6) * 40;
    tone(660 + lift, 0, 0.09);
    tone(990 + lift, 0.07, 0.16);
  },
  wrong() {
    tone(220, 0, 0.16, 'triangle', 0.14);
    tone(165, 0.11, 0.24, 'triangle', 0.14);
  },
  lesson: () => tone(784, 0, 0.12, 'sine', 0.08),
  finish() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22));
  },
  rankUp() {
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.35, i % 2 ? 'triangle' : 'sine', 0.1));
  },
};
