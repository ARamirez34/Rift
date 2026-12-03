/**
 * Haptic taps.
 * - Android/desktop Chrome: navigator.vibrate.
 * - iPhone (iOS 18+): Safari has no vibrate API, but toggling a native
 *   <input type="checkbox" switch> plays the system haptic. We click a hidden one.
 * Must be called from a user gesture (tap/click handler).
 */
let label: HTMLLabelElement | null = null;
let enabled = true;

export function setHapticsEnabled(on: boolean) {
  enabled = on;
}

function iosSwitch(): HTMLLabelElement {
  if (label) return label;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.id = 'rift-haptic';
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.style.cssText = 'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;left:-9px';
  label = document.createElement('label');
  label.htmlFor = input.id;
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = input.style.cssText;
  document.body.append(input, label);
  return label;
}

export function haptic(kind: 'tap' | 'success' | 'error' = 'tap') {
  if (!enabled) return;
  if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
    navigator.vibrate(kind === 'tap' ? 8 : kind === 'success' ? [12, 40, 12] : [30, 50, 30]);
    return;
  }
  const el = iosSwitch();
  el.click();
  if (kind !== 'tap') setTimeout(() => el.click(), 90);
}
