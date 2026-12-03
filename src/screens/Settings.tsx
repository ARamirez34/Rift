import { useState } from 'react';
import { PinPad } from '../components/PinPad';
import { createLockRecord, isValidPin, lockStore, verifyPin } from '../lib/lock';
import { haptic } from '../lib/haptics';

type PinFlow = null | 'current' | 'new' | 'confirm' | 'disable';

export function Settings() {
  const [hasLock, setHasLock] = useState(() => lockStore.getRecord() !== null);
  const [flow, setFlow] = useState<PinFlow>(null);
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const [done, setDone] = useState('');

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
  const flash = (m: string) => {
    haptic('success');
    setDone(m);
    setTimeout(() => setDone(''), 2200);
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
        return flash('PIN lock turned off');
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
        return fail("Didn't match — enter the new PIN again");
      }
      lockStore.setRecord(await createLockRecord(pin));
      localStorage.removeItem('rift.lockDisabled');
      lockStore.markUnlocked(localStorage.getItem('rift.rememberPref') !== '0');
      setHasLock(true);
      close();
      flash(hasLock ? 'PIN changed' : 'PIN lock turned on');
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
    <section className="screen">
      <h1 className="screen-title">Settings</h1>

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
        The PIN is a privacy curtain for this device. It's stored only as a salted hash, and your progress never leaves
        your device.
      </p>

      <h2 className="section-label">Coming soon</h2>
      <div className="card list">
        <div className="list-row muted">
          <span>🔊 Sound effects</span>
          <span className="chip">step 8</span>
        </div>
        <div className="list-row muted">
          <span>💾 Export / import progress</span>
          <span className="chip">step 8</span>
        </div>
      </div>

      <p className="fine center">Rift v0.1 · step 1</p>

      {flow && (
        <div className="sheet-backdrop" onClick={close}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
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
          </div>
        </div>
      )}
      {done && (
        <div className="toast" role="status">
          {done}
        </div>
      )}
    </section>
  );
}
