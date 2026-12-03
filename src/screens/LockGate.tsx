import { useEffect, useState, type ReactNode } from 'react';
import { PinPad } from '../components/PinPad';
import { Brand } from '../components/Brand';
import { createLockRecord, isValidPin, lockStore, verifyPin } from '../lib/lock';
import { haptic } from '../lib/haptics';

type Mode = 'unlocked' | 'unlock' | 'create' | 'confirm';

const REMEMBER_PREF = 'rift.rememberPref';

function initialMode(): Mode {
  const rec = lockStore.getRecord();
  if (rec === null) return localStorage.getItem('rift.lockDisabled') === '1' ? 'unlocked' : 'create';
  return lockStore.isUnlocked() ? 'unlocked' : 'unlock';
}

/** Wraps the app: shows PIN setup on first launch, PIN entry on later launches. */
export function LockGate({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [firstPin, setFirstPin] = useState('');
  const [remember, setRemember] = useState(() => localStorage.getItem(REMEMBER_PREF) !== '0');
  const [message, setMessage] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(() => lockStore.cooldownLeft());
  const [showForgot, setShowForgot] = useState(false);

  // "Lock now" from Settings dispatches this event.
  useEffect(() => {
    const relock = () => setMode(lockStore.getRecord() ? 'unlock' : 'create');
    window.addEventListener('rift:lock', relock);
    return () => window.removeEventListener('rift:lock', relock);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown(lockStore.cooldownLeft()), 250);
    return () => clearInterval(t);
  }, [cooldown]);

  const fail = (msg: string) => {
    haptic('error');
    setMessage(msg);
    setErrorKey((k) => k + 1);
  };

  const finishUnlock = () => {
    localStorage.setItem(REMEMBER_PREF, remember ? '1' : '0');
    lockStore.markUnlocked(remember);
    haptic('success');
    setMessage('');
    setMode('unlocked');
  };

  if (mode === 'unlocked') return <>{children}</>;

  const onSubmit = async (pin: string) => {
    if (mode === 'create') {
      if (!isValidPin(pin)) return fail('Use 4–6 digits');
      setFirstPin(pin);
      setMessage('');
      setMode('confirm');
      return;
    }
    if (mode === 'confirm') {
      if (pin !== firstPin) {
        setFirstPin('');
        setMode('create');
        return fail("PINs didn't match — try again");
      }
      setBusy(true);
      lockStore.setRecord(await createLockRecord(pin));
      setBusy(false);
      return finishUnlock();
    }
    // unlock
    const rec = lockStore.getRecord();
    if (!rec) return setMode('create');
    setBusy(true);
    const ok = await verifyPin(pin, rec);
    setBusy(false);
    if (ok) return finishUnlock();
    const left = lockStore.recordFailure();
    if (left === 0) {
      setCooldown(lockStore.cooldownLeft());
      fail('Too many tries');
    } else fail(`Wrong PIN · ${left} ${left === 1 ? 'try' : 'tries'} left`);
  };

  const eraseEverything = () => {
    localStorage.clear();
    sessionStorage.clear();
    location.reload();
  };

  const rec = lockStore.getRecord();
  const title =
    mode === 'create' ? 'Create a PIN' : mode === 'confirm' ? 'Confirm your PIN' : 'Welcome back, summoner';
  const subtitle =
    mode === 'create'
      ? '4–6 digits. Keeps your progress private on this device.'
      : mode === 'confirm'
        ? 'Enter it once more.'
        : 'Enter your PIN to continue';
  const coolSecs = Math.ceil(cooldown / 1000);

  return (
    <div className="lock">
      <div className="lock-card">
        <Brand size={64} />
        <h1 className="lock-title">{title}</h1>
        <p className="lock-sub" role="status">
          {cooldown > 0 ? `Too many tries — wait ${coolSecs}s` : message || subtitle}
        </p>

        <PinPad
          key={mode}
          length={mode === 'unlock' ? rec?.pinLength : mode === 'confirm' ? firstPin.length : undefined}
          onSubmit={onSubmit}
          disabled={busy || cooldown > 0}
          errorKey={errorKey}
        />

        {mode !== 'create' && (
          <label className="remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span className="remember-box" aria-hidden />
            Remember me for 30 days
          </label>
        )}

        {mode === 'unlock' && (
          <button type="button" className="link-btn" onClick={() => setShowForgot(true)}>
            Forgot PIN?
          </button>
        )}
      </div>

      {showForgot && (
        <div className="sheet-backdrop" onClick={() => setShowForgot(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2>Forgot your PIN?</h2>
            <p>
              Rift has no server, so the PIN can't be recovered. The only way in is to <b>erase all data on this
              device</b> — streak, XP and rank included.
            </p>
            <p>If you have an export file, you can import it afterwards to get everything back.</p>
            <button type="button" className="btn btn-danger" onClick={eraseEverything}>
              Erase everything & start over
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setShowForgot(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
