/**
 * PIN lock — a privacy curtain, not real security (see PLAN.md §15).
 * The PIN is never stored: only a salted PBKDF2-SHA256 hash.
 */

const LOCK_KEY = 'rift.lock.v1';
const REMEMBER_KEY = 'rift.remember.v1';
const SESSION_KEY = 'rift.unlocked';
const ATTEMPTS_KEY = 'rift.lockAttempts.v1';

export const REMEMBER_DAYS = 30;
export const MAX_ATTEMPTS = 5;
export const COOLDOWN_MS = 30_000;
const ITERATIONS = 150_000;
const DAY_MS = 86_400_000;

export interface LockRecord {
  salt: string; // base64
  hash: string; // base64
  iterations: number;
  pinLength: number;
}

interface Attempts {
  failed: number;
  lockedUntil: number;
}

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPin(pin: string, salt: Uint8Array, iterations = ITERATIONS): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return b64(new Uint8Array(bits));
}

export async function createLockRecord(pin: string): Promise<LockRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: b64(salt), hash: await hashPin(pin, salt), iterations: ITERATIONS, pinLength: pin.length };
}

export async function verifyPin(pin: string, rec: LockRecord): Promise<boolean> {
  const hash = await hashPin(pin, unb64(rec.salt), rec.iterations);
  // constant-time-ish compare
  let diff = hash.length ^ rec.hash.length;
  for (let i = 0; i < Math.min(hash.length, rec.hash.length); i++) diff |= hash.charCodeAt(i) ^ rec.hash.charCodeAt(i);
  return diff === 0;
}

export const isValidPin = (pin: string) => /^\d{4,6}$/.test(pin);

/** Storage-backed helpers. `local`/`session` are injectable for tests. */
export function makeLockStore(local: KV, session: KV, now: () => number = Date.now) {
  const read = <T,>(kv: KV, key: string): T | null => {
    try {
      const raw = kv.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };

  return {
    getRecord: () => read<LockRecord>(local, LOCK_KEY),
    setRecord: (rec: LockRecord) => local.setItem(LOCK_KEY, JSON.stringify(rec)),
    clearRecord: () => {
      local.removeItem(LOCK_KEY);
      local.removeItem(REMEMBER_KEY);
      local.removeItem(ATTEMPTS_KEY);
      session.removeItem(SESSION_KEY);
    },

    /** Is the app currently unlocked (remembered, or unlocked this session)? */
    isUnlocked(): boolean {
      if (session.getItem(SESSION_KEY) === '1') return true;
      const r = read<{ until: number }>(local, REMEMBER_KEY);
      return !!r && r.until > now();
    },
    markUnlocked(remember: boolean) {
      session.setItem(SESSION_KEY, '1');
      if (remember) local.setItem(REMEMBER_KEY, JSON.stringify({ until: now() + REMEMBER_DAYS * DAY_MS }));
      else local.removeItem(REMEMBER_KEY);
      local.removeItem(ATTEMPTS_KEY);
    },
    lockNow() {
      session.removeItem(SESSION_KEY);
      local.removeItem(REMEMBER_KEY);
    },

    /** ms remaining in cool-down, 0 if none. */
    cooldownLeft(): number {
      const a = read<Attempts>(local, ATTEMPTS_KEY);
      return a ? Math.max(0, a.lockedUntil - now()) : 0;
    },
    /** Record a wrong PIN; returns attempts left before cool-down (0 = cool-down started). */
    recordFailure(): number {
      const a = read<Attempts>(local, ATTEMPTS_KEY) ?? { failed: 0, lockedUntil: 0 };
      a.failed += 1;
      if (a.failed >= MAX_ATTEMPTS) {
        a.failed = 0;
        a.lockedUntil = now() + COOLDOWN_MS;
        local.setItem(ATTEMPTS_KEY, JSON.stringify(a));
        return 0;
      }
      local.setItem(ATTEMPTS_KEY, JSON.stringify(a));
      return MAX_ATTEMPTS - a.failed;
    },
  };
}

export type LockStore = ReturnType<typeof makeLockStore>;

export const lockStore: LockStore =
  typeof window !== 'undefined'
    ? makeLockStore(window.localStorage, window.sessionStorage)
    : (null as unknown as LockStore);
