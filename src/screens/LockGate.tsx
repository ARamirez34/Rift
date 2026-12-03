import { useEffect, useState, type ReactNode } from 'react';
import { PinPad } from '../components/PinPad';
import { Brand } from '../components/Brand';
import { createLockRecord, isValidPin, lockStore, verifyPin, type LockRecord } from '../lib/lock';
import { readSync, serverStatus, SYNC_OPT_OUT } from '../lib/sync';
import { haptic } from '../lib/haptics';
import { sync } from '../store/sync';
import { toast } from '../store/ui';

/**
 * loading: asking the server whether an account exists (first launch on a device only)
 * join:    an account exists online, this device has no PIN yet: "enter your Rift PIN"
 */
type Mode = 'loading' | 'unlocked' | 'unlock' | 'create' | 'confirm' | 'join';

const REMEMBER_PREF = 'rift.rememberPref';
const lockDisabled = () => localStorage.getItem('rift.lockDisabled') === '1';

function localMode(): Mode {
  const rec = lockStore.getRecord();
  if (rec === null) return lockDisabled() ? 'unlocked' : 'create';
  return lockStore.isUnlocked() ? 'unlocked' : 'unlock';
}

interface Server {
  configured: boolean;
  hasAccount: boolean;
}

/** Wraps the app: PIN setup on first launch, PIN entry later, and linking to the synced account. */
export function LockGate({ children }: { children: ReactNode }) {
  // Devices already linked to sync never wait on the network here.
  const [mode, setMode] = useState<Mode>(() =>
    readSync() || localStorage.getItem(SYNC_OPT_OUT) === '1' ? localMode() : 'loading',
  );
  /** Set when this device still needs to link to the online account. */
  const [server, setServer] = useState<Server | null>(null);
  const [firstPin, setFirstPin] = useState('');
  const [remember, setRemember] = useState(() => localStorage.getItem(REMEMBER_PREF) !== '0');
  const [message, setMessage] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [waitUntil, setWaitUntil] = useState(() => Date.now() + lockStore.cooldownLeft());
  const [now, setNow] = useState(Date.now);
  const [showForgot, setShowForgot] = useState(false);

  useEffect(() => {
    if (mode !== 'loading') return;
    void serverStatus().then((st) => {
      if (!st?.configured) return setMode(localMode());
      setServer(st);
      const rec = lockStore.getRecord();
      if (st.hasAccount) setMode(rec ? 'unlock' : 'join');
      else if (rec) setMode('unlock'); // one PIN entry to create the online account
      else setMode(lockDisabled() ? 'unlocked' : 'create');
    });
  }, [mode]);

  // "Lock now" from Settings dispatches this event.
  useEffect(() => {
    const relock = () => {
      // "Turn on sync" in Settings: re-check the server so this device can link.
      if (!readSync() && localStorage.getItem(SYNC_OPT_OUT) !== '1') return setMode('loading');
      setMode(lockStore.getRecord() ? 'unlock' : 'create');
    };
    window.addEventListener('rift:lock', relock);
    return () => window.removeEventListener('rift:lock', relock);
  }, []);

  const waiting = waitUntil > now;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [waiting]);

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
    setServer(null);
    setMode('unlocked');
  };

  const waitFor = (ms: number) => {
    setWaitUntil(Date.now() + ms);
    setNow(Date.now());
  };

  /** Join the online account with this PIN. Returns true when handled (success or error shown). */
  const joinAccount = async (pin: string): Promise<boolean> => {
    const r = await sync.login(pin);
    if (r.status === 200) {
      if (!lockStore.getRecord() && !lockDisabled()) lockStore.setRecord((r.body.lock as LockRecord) ?? (await createLockRecord(pin)));
      if (r.kept === 'remote') toast({ icon: '☁️', title: 'Progress loaded', sub: 'Synced from your other device' });
      else toast({ icon: '☁️', title: 'Sync is on', sub: 'This device now shares your progress' });
      finishUnlock();
      return true;
    }
    if (r.status === 429) {
      waitFor(Number(r.body.retryAfterMs) || 60_000);
      fail('Too many tries');
      return true;
    }
    if (r.status === 401) {
      const rec = lockStore.getRecord();
      const wait = Number(r.body.retryAfterMs) || 0;
      if (wait) waitFor(wait);
      if (rec && (await verifyPin(pin, rec)))
        fail("That's this device's old PIN. Enter the PIN from your other device.");
      else {
        const left = Number(r.body.triesLeft ?? 0);
        fail(left > 0 ? `Wrong PIN · ${left} ${left === 1 ? 'try' : 'tries'} left` : 'Wrong PIN');
      }
      return true;
    }
    return false; // offline / server trouble: caller decides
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

    setBusy(true);
    try {
      if (mode === 'confirm') {
        if (pin !== firstPin) {
          setFirstPin('');
          setMode('create');
          return fail("PINs didn't match. Try again");
        }
        if (server && !server.hasAccount) {
          const r = await sync.setup(pin);
          if (r.status === 409) {
            setServer({ configured: true, hasAccount: true });
            setMode('join');
            return fail('An account already exists. Enter its PIN.');
          }
          if (r.status === 200 && r.body.lock) {
            lockStore.setRecord(r.body.lock as LockRecord);
            toast({ icon: '☁️', title: 'Sync is on', sub: 'Use this PIN on your other devices' });
            return finishUnlock();
          }
        }
        lockStore.setRecord(await createLockRecord(pin));
        return finishUnlock();
      }

      if (mode === 'join') {
        if (await joinAccount(pin)) return;
        return fail("Can't reach the server. Check your connection.");
      }

      // unlock
      const rec = lockStore.getRecord();
      if (server?.hasAccount) {
        if (await joinAccount(pin)) return;
        // Offline: fall through to a local unlock; linking happens on a later launch.
      }
      if (!rec) return setMode('create');
      const ok = await verifyPin(pin, rec);
      if (ok) {
        if (server && !server.hasAccount) {
          const r = await sync.setup(pin);
          if (r.status === 200) toast({ icon: '☁️', title: 'Sync is on', sub: 'Use this PIN on your other devices' });
        }
        return finishUnlock();
      }
      const left = lockStore.recordFailure();
      if (left === 0) {
        waitFor(lockStore.cooldownLeft());
        fail('Too many tries');
      } else fail(`Wrong PIN · ${left} ${left === 1 ? 'try' : 'tries'} left`);
    } finally {
      setBusy(false);
    }
  };

  const eraseEverything = () => {
    void sync.signOut();
    localStorage.clear();
    sessionStorage.clear();
    location.reload();
  };

  if (mode === 'loading') {
    return (
      <div className="lock">
        <div className="lock-card">
          <Brand size={64} />
          <p className="lock-sub" role="status">
            Connecting…
          </p>
        </div>
      </div>
    );
  }

  const rec = lockStore.getRecord();
  const linking = !!server?.configured;
  const title =
    mode === 'create'
      ? 'Create a PIN'
      : mode === 'confirm'
        ? 'Confirm your PIN'
        : 'Welcome back, summoner';
  const subtitle =
    mode === 'create'
      ? linking
        ? '4–6 digits. You’ll use it on every device.'
        : '4–6 digits. Keeps your progress private.'
      : mode === 'confirm'
        ? 'Enter it once more.'
        : mode === 'join'
          ? 'Enter your Rift PIN to load your progress'
          : linking
            ? 'Enter your PIN to turn on sync'
            : 'Enter your PIN to continue';
  const waitSecs = Math.ceil((waitUntil - now) / 1000);
  const waitText = waitSecs > 90 ? `${Math.ceil(waitSecs / 60)} min` : `${waitSecs}s`;
  // Linking to an account whose PIN length we don't know yet: free-length pad with ✓.
  const padLength =
    mode === 'unlock' && !server?.hasAccount ? rec?.pinLength : mode === 'confirm' ? firstPin.length : undefined;

  return (
    <div className="lock">
      <div className="lock-card">
        <Brand size={64} />
        <h1 className="lock-title">{title}</h1>
        <p className="lock-sub" role="status">
          {waiting ? `Too many tries. Wait ${waitText}` : busy && mode !== 'create' ? 'Checking…' : message || subtitle}
        </p>

        <PinPad key={mode} length={padLength} onSubmit={onSubmit} disabled={busy || waiting} errorKey={errorKey} />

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
        {mode === 'join' && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              localStorage.setItem(SYNC_OPT_OUT, '1');
              setServer(null);
              setMessage('');
              setMode('create');
            }}
          >
            Use without sync on this device
          </button>
        )}
      </div>

      {showForgot && (
        <div className="sheet-backdrop" onClick={() => setShowForgot(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2>Forgot your PIN?</h2>
            <p>
              The PIN can't be recovered, because only a scrambled version of it is stored. The only way in on this device
              is to <b>erase this device's data</b>.
            </p>
            <p>
              If sync is on, your progress is still saved online, but you'll need the PIN to load it again. If you have
              an export file, you can import it afterwards.
            </p>
            <button type="button" className="btn btn-danger" onClick={eraseEverything}>
              Erase this device & start over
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
