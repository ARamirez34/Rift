import { useRef, useState } from 'react';
import { PinPad } from '../components/PinPad';
import { Sheet } from '../components/Sheet';
import { Toggle } from '../components/Toggle';
import { exportBackup, makeBackup, parseBackup } from '../lib/backup';
import { createLockRecord, isValidPin, lockStore, verifyPin, type LockRecord } from '../lib/lock';
import { serverStatus, SYNC_OPT_OUT } from '../lib/sync';
import { sync, useSyncStatus } from '../store/sync';
import { haptic } from '../lib/haptics';
import { sfx } from '../lib/sound';
import type { Progress } from '../engine/progress';
import { useProgress } from '../store/progress';
import { toast } from '../store/ui';

type PinFlow = null | 'current' | 'new' | 'confirm' | 'disable';

function PrivacySection() {
  const [hasLock, setHasLock] = useState(() => lockStore.getRecord() !== null);
  const [flow, setFlow] = useState<PinFlow>(null);
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const [errorKey, setErrorKey] = useState(0);

  const fail = (m: string) => {
    haptic('error');
    setMsg(m);
    setErrorKey((k) => k + 1);
  };
  const close = () => {
    setFlow(null);
    setMsg('');
    setNewPin('');
  };
  const done = (m: string) => {
    haptic('success');
    toast({ icon: '🔒', title: m });
  };

  const onPin = async (pin: string) => {
    const rec = lockStore.getRecord();
    if (flow === 'current' || flow === 'disable') {
      if (!rec || !(await verifyPin(pin, rec))) return fail('Wrong PIN');
      if (flow === 'disable') {
        lockStore.clearRecord();
        localStorage.setItem('rift.lockDisabled', '1');
        setHasLock(false);
        close();
        return done('PIN lock turned off');
      }
      setMsg('');
      return setFlow('new');
    }
    if (flow === 'new') {
      if (!isValidPin(pin)) return fail('Use 4–6 digits');
      setNewPin(pin);
      setMsg('');
      return setFlow('confirm');
    }
    if (flow === 'confirm') {
      if (pin !== newPin) {
        setFlow('new');
        return fail("Didn't match. Enter the new PIN again");
      }
      if (sync.state) {
        // Synced: the PIN is shared by every device, so it changes online first.
        const r = await sync.changePin(pin);
        if (r.status !== 200 || !r.body.lock) {
          setFlow('new');
          return fail(r.status === 0 ? 'You’re offline. Changing the PIN needs internet' : 'Couldn’t change it. Try again');
        }
        lockStore.setRecord(r.body.lock as LockRecord);
      } else lockStore.setRecord(await createLockRecord(pin));
      localStorage.removeItem('rift.lockDisabled');
      lockStore.markUnlocked(localStorage.getItem('rift.rememberPref') !== '0');
      setHasLock(true);
      close();
      done(hasLock ? (sync.state ? 'PIN changed on all devices' : 'PIN changed') : 'PIN lock turned on');
    }
  };

  const rec = lockStore.getRecord();
  const flowTitle = {
    current: 'Enter current PIN',
    disable: 'Enter PIN to turn off lock',
    new: 'Enter a new PIN (4–6 digits)',
    confirm: 'Confirm new PIN',
  };

  return (
    <>
      <h2 className="section-label">Privacy</h2>
      <div className="card list">
        {hasLock ? (
          <>
            <button
              type="button"
              className="list-row"
              onClick={() => {
                lockStore.lockNow();
                window.dispatchEvent(new Event('rift:lock'));
              }}
            >
              <span>🔒 Lock now</span>
              <span className="tile-arrow">›</span>
            </button>
            <button type="button" className="list-row" onClick={() => setFlow('current')}>
              <span>🔢 Change PIN</span>
              <span className="tile-arrow">›</span>
            </button>
            <button type="button" className="list-row" onClick={() => setFlow('disable')}>
              <span>🔓 Turn off PIN lock</span>
              <span className="tile-arrow">›</span>
            </button>
          </>
        ) : (
          <button type="button" className="list-row" onClick={() => setFlow('new')}>
            <span>🔒 Turn on PIN lock</span>
            <span className="tile-arrow">›</span>
          </button>
        )}
      </div>
      <p className="fine">
        The PIN is a privacy curtain. Only a salted hash is stored, and backups never include it.
        {sync.state ? ' With sync on, it’s the same PIN on every device.' : ''}
      </p>

      {flow && (
        <Sheet onClose={close}>
          <h2>{flowTitle[flow]}</h2>
          <p className="lock-sub" role="status">
            {msg || ' '}
          </p>
          <PinPad
            key={flow}
            length={flow === 'current' || flow === 'disable' ? rec?.pinLength : flow === 'confirm' ? newPin.length : undefined}
            onSubmit={onPin}
            errorKey={errorKey}
          />
          <button type="button" className="btn btn-ghost" onClick={close}>
            Cancel
          </button>
        </Sheet>
      )}
    </>
  );
}

const SYNC_TEXT = {
  off: 'Off on this device',
  syncing: 'Syncing…',
  synced: 'Up to date',
  offline: 'Offline. Will sync when you’re back',
  error: 'Couldn’t sync. Will retry',
} as const;

function ago(iso: string | null | undefined) {
  if (!iso) return '';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function SyncSection() {
  const status = useSyncStatus();
  const [confirmOff, setConfirmOff] = useState(false);
  const on = status !== 'off';

  const turnOn = async () => {
    const st = await serverStatus();
    if (!st) return toast({ icon: '📶', title: 'You’re offline', sub: 'Connect to turn on sync' });
    if (!st.configured) return toast({ icon: '☁️', title: 'Sync isn’t set up yet', sub: 'Connect a database in Vercel first' });
    localStorage.removeItem(SYNC_OPT_OUT);
    lockStore.lockNow();
    window.dispatchEvent(new Event('rift:lock'));
  };

  return (
    <>
      <h2 className="section-label">Sync</h2>
      <div className="card list">
        <div className="list-row">
          <span>
            {on ? '☁️' : '📱'} {SYNC_TEXT[status]}
          </span>
          {on && sync.state?.lastSyncAt && <span className="muted">{ago(sync.state.lastSyncAt)}</span>}
        </div>
        {on ? (
          <>
            <button
              type="button"
              className="list-row"
              disabled={status === 'syncing'}
              onClick={() => {
                haptic('tap');
                void sync.syncNow();
              }}
            >
              <span>🔄 Sync now</span>
              <span className="tile-arrow">›</span>
            </button>
            <button type="button" className="list-row" onClick={() => setConfirmOff(true)}>
              <span>⏏️ Stop syncing on this device</span>
              <span className="tile-arrow">›</span>
            </button>
          </>
        ) : (
          <button type="button" className="list-row" onClick={() => void turnOn()}>
            <span>☁️ Turn on sync</span>
            <span className="tile-arrow">›</span>
          </button>
        )}
      </div>
      <p className="fine">
        Sync keeps the same progress and PIN on your phone and computer. Open Rift on another device and enter your PIN
        to load it.
      </p>

      {confirmOff && (
        <Sheet onClose={() => setConfirmOff(false)}>
          <h2>Stop syncing here?</h2>
          <p>Your progress stays on this device and online, but changes here won’t reach your other devices.</p>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              void sync.signOut();
              localStorage.setItem(SYNC_OPT_OUT, '1');
              setConfirmOff(false);
              toast({ icon: '📱', title: 'Sync turned off on this device' });
            }}
          >
            Stop syncing
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setConfirmOff(false)}>
            Cancel
          </button>
        </Sheet>
      )}
    </>
  );
}

function BackupSection() {
  const p = useProgress((s) => s.p);
  const { markBackedUp, replaceProgress } = useProgress.getState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [pending, setPending] = useState<Progress | null>(null);

  const load = (text: string) => {
    const r = parseBackup(text);
    if (typeof r === 'string') return toast({ icon: '⚠️', title: r });
    setPaste(null);
    setPending(r);
  };

  return (
    <>
      <h2 className="section-label">Backup</h2>
      <div className="card list">
        <button
          type="button"
          className="list-row"
          onClick={async () => {
            if (await exportBackup(p)) {
              markBackedUp();
              toast({ icon: '💾', title: 'Backup exported', sub: 'Keep it in Files or iCloud Drive' });
            }
          }}
        >
          <span>💾 Export backup file</span>
          <span className="tile-arrow">›</span>
        </button>
        <button
          type="button"
          className="list-row"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(makeBackup(p));
              markBackedUp();
              toast({ icon: '📋', title: 'Backup copied', sub: 'Paste it into Notes to keep it safe' });
            } catch {
              toast({ icon: '⚠️', title: "Couldn't access the clipboard" });
            }
          }}
        >
          <span>📋 Copy backup as text</span>
          <span className="tile-arrow">›</span>
        </button>
        <button type="button" className="list-row" onClick={() => fileRef.current?.click()}>
          <span>📂 Import from file</span>
          <span className="tile-arrow">›</span>
        </button>
        <button type="button" className="list-row" onClick={() => setPaste('')}>
          <span>📝 Import from pasted text</span>
          <span className="tile-arrow">›</span>
        </button>
      </div>
      <p className="fine">
        {p.lastBackupAt ? `Last backup: ${new Date(p.lastBackupAt).toLocaleString()}` : 'No backup yet.'} Use backups to move progress
        between your iPhone and computer.
      </p>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json,text/plain"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) load(await f.text());
        }}
      />

      {paste !== null && (
        <Sheet onClose={() => setPaste(null)}>
          <h2>Paste your backup</h2>
          <textarea className="paste" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"app":"rift",…}' rows={6} />
          <button type="button" className="btn btn-primary" disabled={!paste.trim()} onClick={() => load(paste)}>
            Check backup
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPaste(null)}>
            Cancel
          </button>
        </Sheet>
      )}

      {pending && (
        <Sheet onClose={() => setPending(null)}>
          <h2>Replace progress on this device?</h2>
          <p>
            The backup has <b>{pending.xp.lifetime} XP</b>, a <b>{pending.streak.current}-day streak</b> and{' '}
            <b>{pending.totals.answered} answers</b>. This device has {p.xp.lifetime} XP.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              replaceProgress(pending);
              useProgress.getState().startOfDay();
              setPending(null);
              haptic('success');
              toast({ icon: '✅', title: 'Progress restored' });
            }}
          >
            Replace with backup
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPending(null)}>
            Cancel
          </button>
        </Sheet>
      )}
    </>
  );
}

export function Settings() {
  const settings = useProgress((s) => s.p.settings);
  const { setSetting, reset, debugNextDay, debugAddXp } = useProgress.getState();
  const [taps, setTaps] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetText, setResetText] = useState('');

  return (
    <section className="screen">
      <h1 className="screen-title">Settings</h1>

      <h2 className="section-label">Feel</h2>
      <div className="card list">
        <Toggle
          icon="🔊"
          label="Sound effects"
          checked={settings.sound}
          onChange={(v) => {
            setSetting('sound', v);
            if (v) setTimeout(() => sfx.correct(), 30);
          }}
        />
        <Toggle icon="📳" label="Haptics" hint="iPhone needs iOS 18+" checked={settings.haptics} onChange={(v) => setSetting('haptics', v)} />
      </div>

      <SyncSection />
      <BackupSection />
      <PrivacySection />

      <h2 className="section-label">Danger zone</h2>
      <div className="card list">
        <button type="button" className="list-row danger-text" onClick={() => setConfirmReset(true)}>
          <span>🗑️ Reset all progress</span>
          <span className="tile-arrow">›</span>
        </button>
      </div>

      <button type="button" className="fine center version" onClick={() => setTaps((t) => t + 1)}>
        Rift v1.0
      </button>

      {taps >= 5 && (
        <>
          <h2 className="section-label">Developer</h2>
          <div className="card list">
            <button type="button" className="list-row" onClick={() => (debugNextDay(), toast({ icon: '⏭️', title: 'A day passed' }))}>
              <span>⏭️ Simulate next day</span>
            </button>
            <button type="button" className="list-row" onClick={() => (debugAddXp(500), toast({ icon: '⚡', title: '+500 XP' }))}>
              <span>⚡ Add 500 XP</span>
            </button>
          </div>
        </>
      )}

      {confirmReset && (
        <Sheet onClose={() => setConfirmReset(false)}>
          <h2>Reset everything?</h2>
          <p>XP, rank, streak, achievements and question history on this device will be erased. Type RESET to confirm.</p>
          <input className="field-input" value={resetText} onChange={(e) => setResetText(e.target.value)} placeholder="RESET" autoCapitalize="characters" />
          <button
            type="button"
            className="btn btn-danger"
            disabled={resetText !== 'RESET'}
            onClick={() => {
              reset();
              setConfirmReset(false);
              setResetText('');
              toast({ icon: '🧹', title: 'Progress reset' });
            }}
          >
            Erase progress
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
            Cancel
          </button>
        </Sheet>
      )}
    </section>
  );
}
