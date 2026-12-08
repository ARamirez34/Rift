import { useEffect, useState } from 'react';
import { lockStore } from '../lib/lock';
import { createSync, type SyncStatus } from '../lib/sync';
import { useProgress } from './progress';

/** App-wide sync instance, wired to the progress store and the PIN lock. */
export const sync = createSync({
  getProgress: () => useProgress.getState().p,
  applyRemote: (p) => {
    useProgress.getState().replaceProgress(p);
    useProgress.getState().startOfDay();
  },
  applyLock(rec) {
    // A device with the lock turned off keeps it off; otherwise follow the account PIN.
    if (localStorage.getItem('rift.lockDisabled') === '1') return;
    const cur = lockStore.getRecord();
    if (!cur || cur.hash !== rec.hash || cur.salt !== rec.salt) lockStore.setRecord(rec);
  },
  subscribe: (fn) => useProgress.subscribe((s, prev) => s.p !== prev.p && fn()),
});

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState(sync.status);
  useEffect(() => {
    setS(sync.status);
    return sync.onStatus(setS);
  }, []);
  return s;
}
