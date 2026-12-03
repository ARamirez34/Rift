/**
 * Cloud sync: the same progress (and PIN) on every device.
 *
 * - One account per deployment; the PIN is the credential (see api/sync.ts).
 * - Each device keeps a long-lived token after entering the PIN once.
 * - Changes push ~1.5 s after they happen; the app pulls on open, on focus and when back online.
 * - Offline changes are kept ("dirty") and pushed later.
 * - Conflicts (two devices changed since the last sync): the copy with more lifetime XP wins,
 *   because XP only ever grows with real practice.
 */
import { normalizeProgress, type Progress } from '../engine/progress';
import type { LockRecord } from './lock';

const KEY = 'rift.sync.v1';
/** Set when you chose "use without sync" on this device; Settings can turn sync back on. */
export const SYNC_OPT_OUT = 'rift.syncOptOut';
const PUSH_DELAY = 1500;
const TIMEOUT = 8000;

export interface SyncState {
  token: string;
  rev: number;
  dirty: boolean;
  lastSyncAt: string | null;
}

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

export interface ApiResult {
  status: number; // 0 = network error / timeout
  body: Record<string, unknown>;
}

// ---------- persistence ----------

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readSync(kv: KV = localStorage): SyncState | null {
  try {
    const s = JSON.parse(kv.getItem(KEY) ?? 'null') as SyncState | null;
    return s && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}


// ---------- transport ----------

export async function api(op: string, body: Record<string, unknown> = {}): Promise<ApiResult> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, ...body }),
      signal: ctl.signal,
      cache: 'no-store',
    });
    const type = res.headers.get('content-type') ?? '';
    // A static host without the function answers with HTML (or 404): treat as "not configured".
    if (!type.includes('application/json')) return { status: res.status === 200 ? 404 : res.status, body: {} };
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  } catch {
    return { status: 0, body: {} };
  } finally {
    clearTimeout(t);
  }
}

/** null = can't tell (offline). */
export async function serverStatus(): Promise<{ configured: boolean; hasAccount: boolean } | null> {
  const r = await api('status');
  if (r.status === 0) return null;
  if (r.status !== 200) return { configured: false, hasAccount: false };
  return { configured: !!r.body.configured, hasAccount: !!r.body.hasAccount };
}

// ---------- conflict rule ----------

/** Which copy to keep when both changed. Ties go to the server so every device converges. */
export function pickWinner(local: Progress, remote: Progress): 'local' | 'remote' {
  return local.xp.lifetime > remote.xp.lifetime ? 'local' : 'remote';
}

// ---------- engine ----------

export interface SyncHost {
  getProgress(): Progress;
  /** Replace progress with the synced copy. Must not count as a local change. */
  applyRemote(p: Progress): void;
  /** A synced PIN record arrived (PIN changed on another device). */
  applyLock(rec: LockRecord): void;
  subscribe(onLocalChange: () => void): () => void;
}

type Listener = (s: SyncStatus) => void;

export function createSync(host: SyncHost, kv: KV = localStorage) {
  const writeSync = (s: SyncState | null) => (s ? kv.setItem(KEY, JSON.stringify(s)) : kv.removeItem(KEY));
  let state = readSync(kv);
  let status: SyncStatus = state ? 'synced' : 'off';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  let paused = false;
  let applying = false;
  const listeners = new Set<Listener>();

  const setStatus = (s: SyncStatus) => {
    status = s;
    listeners.forEach((l) => l(s));
  };
  const save = (patch: Partial<SyncState>) => {
    if (!state) return;
    state = { ...state, ...patch };
    writeSync(state);
  };

  const applyRemote = (p: unknown, rev: number) => {
    applying = true;
    try {
      host.applyRemote(normalizeProgress(p));
    } finally {
      applying = false;
    }
    save({ rev, dirty: false, lastSyncAt: new Date().toISOString() });
  };

  const onFail = (r: ApiResult) => {
    if (r.status === 401) {
      // Token revoked or expired: sign this device out of sync; it will ask for the PIN next launch.
      writeSync((state = null));
      setStatus('off');
    } else setStatus(r.status === 0 ? 'offline' : 'error');
  };

  /** Resolve a server copy that differs from ours. Returns true if ours should be pushed. */
  const reconcile = (remote: unknown, rev: number, lock: unknown): boolean => {
    if (lock) host.applyLock(lock as LockRecord);
    if (!state) return false;
    if (rev === state.rev) return state.dirty;
    if (!state.dirty || !remote) {
      if (remote) applyRemote(remote, rev);
      else save({ rev });
      return state.dirty;
    }
    if (pickWinner(host.getProgress(), normalizeProgress(remote)) === 'local') {
      save({ rev });
      return true;
    }
    applyRemote(remote, rev);
    return false;
  };

  async function push(): Promise<void> {
    if (!state) return;
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await api('push', { token: state.token, baseRev: state.rev, progress: host.getProgress() });
      if (r.status === 200) {
        save({ rev: Number(r.body.rev), dirty: false, lastSyncAt: new Date().toISOString() });
        setStatus('synced');
        return;
      }
      if (r.status === 409) {
        if (!reconcile(r.body.progress, Number(r.body.rev), r.body.lock)) return setStatus('synced');
        continue;
      }
      return onFail(r);
    }
  }

  async function pull(): Promise<void> {
    if (!state) return;
    const r = await api('pull', { token: state.token });
    if (r.status !== 200) return onFail(r);
    if (reconcile(r.body.progress, Number(r.body.rev), r.body.lock)) return push();
    save({ lastSyncAt: new Date().toISOString() });
    setStatus('synced');
  }

  /** Serialize runs so a pull and a push never overlap. */
  const run = (fn: () => Promise<void>) =>
    (chain = chain
      .then(async () => {
        if (!state) return;
        setStatus('syncing');
        await fn();
      })
      .catch(() => setStatus('error')));

  const schedulePush = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(push), PUSH_DELAY);
  };

  host.subscribe(() => {
    if (applying || !state) return;
    save({ dirty: true });
    if (!paused) schedulePush();
  });

  return {
    get status() {
      return status;
    },
    get state() {
      return state;
    },
    onStatus(l: Listener) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** Pull, then push anything left over. Skipped while paused (mid-session). */
    syncNow() {
      if (!state || paused) return Promise.resolve();
      clearTimeout(timer);
      return run(async () => {
        await pull();
        if (state?.dirty) await push();
      });
    },
    /** Don't swap progress underneath a running quiz. Unpausing syncs right away. */
    setPaused(p: boolean) {
      paused = p;
      if (!p) void this.syncNow();
    },
    /** First PIN on a fresh account: upload this device's progress. */
    async setup(pin: string): Promise<ApiResult> {
      const r = await api('setup', { pin, progress: host.getProgress() });
      if (r.status === 200) {
        writeSync((state = { token: String(r.body.token), rev: Number(r.body.rev), dirty: false, lastSyncAt: new Date().toISOString() }));
        setStatus('synced');
      }
      return r;
    },
    /** Join an existing account. Keeps whichever copy has more lifetime XP. */
    async login(pin: string): Promise<ApiResult & { kept?: 'local' | 'remote' }> {
      const r = await api('login', { pin });
      if (r.status !== 200) return r;
      const rev = Number(r.body.rev);
      writeSync((state = { token: String(r.body.token), rev, dirty: false, lastSyncAt: null }));
      if (r.body.lock) host.applyLock(r.body.lock as LockRecord);
      const remote = r.body.progress ? normalizeProgress(r.body.progress) : null;
      const kept = remote && pickWinner(host.getProgress(), remote) === 'remote' ? 'remote' : 'local';
      if (kept === 'remote') applyRemote(remote, rev);
      else {
        save({ dirty: true });
        await run(push);
      }
      setStatus('synced');
      return { ...r, kept };
    },
    async changePin(pin: string): Promise<ApiResult> {
      if (!state) return { status: 0, body: {} };
      const r = await api('changePin', { token: state.token, pin });
      if (r.status === 401) onFail(r);
      return r;
    },
    /** Stop syncing on this device (progress stays here and online). */
    async signOut() {
      if (state) void api('logout', { token: state.token });
      writeSync((state = null));
      setStatus('off');
    },
  };
}

export type Sync = ReturnType<typeof createSync>;
