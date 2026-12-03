/**
 * Rift sync: one Vercel Function, one user.
 *
 * Storage: Upstash Redis over its REST API (add it in Vercel → Storage; it sets the env vars).
 * Without those env vars the app stays local-only: `status` answers { configured: false }.
 *
 * The PIN is the account credential. The server keeps only a salted PBKDF2 hash, in the same
 * format the app uses locally, so every device unlocks with the same PIN, even offline.
 * Wrong PINs are rate-limited server-side with an escalating lockout.
 *
 * Self-contained on purpose (no local imports) so Vercel can run it as-is.
 */

declare const process: { env: Record<string, string | undefined> };

// ---------- storage ----------

export interface SyncStore {
  get(key: string): Promise<string | null>;
  /** SET; `nx` = only if missing (returns false if it existed). `exSeconds` = TTL. */
  set(key: string, value: string, opts?: { nx?: boolean; exSeconds?: number }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  incr(key: string): Promise<number>;
  /** Atomically: if the stored rev equals baseRev, save data and bump rev. Returns the new rev, or -1 on conflict. */
  saveIfRev(baseRev: number, data: string): Promise<number>;
}

export const K = {
  lock: 'rift:lock',
  data: 'rift:data',
  rev: 'rift:rev',
  fails: 'rift:fails',
  lockedUntil: 'rift:lockedUntil',
  token: (h: string) => `rift:tok:${h}`,
};

const SAVE_LUA = `
local rev = tonumber(redis.call('GET', KEYS[1]) or '0')
if rev ~= tonumber(ARGV[1]) then return -1 end
redis.call('SET', KEYS[2], ARGV[2])
return redis.call('INCR', KEYS[1])`;

export function upstashStore(url: string, token: string): SyncStore {
  const cmd = async (...args: (string | number)[]) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args.map(String)),
    });
    const json = (await res.json()) as { result?: unknown; error?: string };
    if (!res.ok || json.error) throw new Error(json.error ?? `Redis HTTP ${res.status}`);
    return json.result;
  };
  return {
    get: async (k) => (await cmd('GET', k)) as string | null,
    set: async (k, v, o = {}) => {
      const args: (string | number)[] = ['SET', k, v];
      if (o.exSeconds) args.push('EX', o.exSeconds);
      if (o.nx) args.push('NX');
      return (await cmd(...args)) === 'OK';
    },
    del: async (...keys) => {
      if (keys.length) await cmd('DEL', ...keys);
    },
    incr: async (k) => Number(await cmd('INCR', k)),
    saveIfRev: async (baseRev, data) => Number(await cmd('EVAL', SAVE_LUA, 2, K.rev, K.data, baseRev, data)),
  };
}

/** In-memory store for tests and local end-to-end runs. */
export function memoryStore(): SyncStore & { dump: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    dump: m,
    get: async (k) => m.get(k) ?? null,
    set: async (k, v, o = {}) => {
      if (o.nx && m.has(k)) return false;
      m.set(k, v);
      return true;
    },
    del: async (...keys) => keys.forEach((k) => m.delete(k)),
    incr: async (k) => {
      const n = Number(m.get(k) ?? 0) + 1;
      m.set(k, String(n));
      return n;
    },
    saveIfRev: async (baseRev, data) => {
      const rev = Number(m.get(K.rev) ?? 0);
      if (rev !== baseRev) return -1;
      m.set(K.data, data);
      m.set(K.rev, String(rev + 1));
      return rev + 1;
    },
  };
}

// ---------- crypto ----------

const ITERATIONS = 150_000;
const TOKEN_DAYS = 180;
const MAX_BODY = 1_000_000;
export const FREE_TRIES = 5;

export interface LockRecord {
  salt: string;
  hash: string;
  iterations: number;
  pinLength: number;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(pin: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return b64(new Uint8Array(bits));
}

export async function makeLockRecord(pin: string): Promise<LockRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: b64(salt), hash: await pbkdf2(pin, salt, ITERATIONS), iterations: ITERATIONS, pinLength: pin.length };
}

async function pinMatches(pin: string, rec: LockRecord) {
  const h = await pbkdf2(pin, unb64(rec.salt), rec.iterations);
  let diff = h.length ^ rec.hash.length;
  for (let i = 0; i < Math.min(h.length, rec.hash.length); i++) diff |= h.charCodeAt(i) ^ rec.hash.charCodeAt(i);
  return diff === 0;
}

async function sha256(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

function newToken() {
  return b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Lockout after FREE_TRIES wrong PINs: 1 min, doubling each further miss, max 24 h. */
export const lockoutMs = (fails: number) => (fails < FREE_TRIES ? 0 : Math.min(60_000 * 2 ** (fails - FREE_TRIES), 86_400_000));

// ---------- handler ----------

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

const ok = (body: Record<string, unknown>): Reply => ({ status: 200, body });
const err = (status: number, error: string, extra: Record<string, unknown> = {}): Reply => ({ status, body: { error, ...extra } });

const isPin = (p: unknown): p is string => typeof p === 'string' && /^\d{4,6}$/.test(p);
const isProgress = (p: unknown) =>
  !!p && typeof p === 'object' && typeof (p as { xp?: { lifetime?: unknown } }).xp?.lifetime === 'number';

async function issueToken(store: SyncStore) {
  const t = newToken();
  await store.set(K.token(await sha256(t)), '1', { exSeconds: TOKEN_DAYS * 86400 });
  return t;
}

async function checkToken(store: SyncStore, token: unknown) {
  if (typeof token !== 'string' || token.length < 20) return false;
  const key = K.token(await sha256(token));
  if (!(await store.get(key))) return false;
  await store.set(key, '1', { exSeconds: TOKEN_DAYS * 86400 }); // sliding expiry
  return true;
}

async function readData(store: SyncStore) {
  const [raw, rev, lock] = await Promise.all([store.get(K.data), store.get(K.rev), store.get(K.lock)]);
  return { progress: raw ? JSON.parse(raw) : null, rev: Number(rev ?? 0), lock: lock ? (JSON.parse(lock) as LockRecord) : null };
}

export async function handle(store: SyncStore, body: Record<string, unknown>, now = Date.now()): Promise<Reply> {
  switch (body.op) {
    case 'status':
      return ok({ configured: true, hasAccount: (await store.get(K.lock)) !== null });

    case 'setup': {
      if (!isPin(body.pin)) return err(400, 'bad_pin');
      if (!isProgress(body.progress)) return err(400, 'bad_progress');
      const rec = await makeLockRecord(body.pin);
      if (!(await store.set(K.lock, JSON.stringify(rec), { nx: true }))) return err(409, 'exists');
      const rev = await store.saveIfRev(Number((await store.get(K.rev)) ?? 0), JSON.stringify(body.progress));
      return ok({ token: await issueToken(store), rev, lock: rec });
    }

    case 'login': {
      if (!isPin(body.pin)) return err(400, 'bad_pin');
      const lockedUntil = Number((await store.get(K.lockedUntil)) ?? 0);
      if (lockedUntil > now) return err(429, 'locked', { retryAfterMs: lockedUntil - now });
      const raw = await store.get(K.lock);
      if (!raw) return err(404, 'no_account');
      if (!(await pinMatches(body.pin, JSON.parse(raw) as LockRecord))) {
        const fails = await store.incr(K.fails);
        const wait = lockoutMs(fails);
        if (wait) await store.set(K.lockedUntil, String(now + wait));
        return err(401, 'wrong_pin', { triesLeft: Math.max(0, FREE_TRIES - fails), retryAfterMs: wait });
      }
      await store.del(K.fails, K.lockedUntil);
      return ok({ token: await issueToken(store), ...(await readData(store)) });
    }

    case 'pull': {
      if (!(await checkToken(store, body.token))) return err(401, 'bad_token');
      return ok(await readData(store));
    }

    case 'push': {
      if (!(await checkToken(store, body.token))) return err(401, 'bad_token');
      if (!isProgress(body.progress) || typeof body.baseRev !== 'number') return err(400, 'bad_progress');
      const rev = await store.saveIfRev(body.baseRev, JSON.stringify(body.progress));
      if (rev < 0) return err(409, 'conflict', await readData(store));
      return ok({ rev });
    }

    case 'changePin': {
      if (!(await checkToken(store, body.token))) return err(401, 'bad_token');
      if (!isPin(body.pin)) return err(400, 'bad_pin');
      const rec = await makeLockRecord(body.pin);
      await store.set(K.lock, JSON.stringify(rec));
      return ok({ lock: rec });
    }

    case 'logout': {
      if (typeof body.token === 'string') await store.del(K.token(await sha256(body.token)));
      return ok({});
    }

    default:
      return err(400, 'bad_op');
  }
}

export async function respond(store: SyncStore | null, req: Request): Promise<Response> {
  const json = (r: Reply) =>
    new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  if (req.method !== 'POST') return json(err(405, 'method'));
  const text = await req.text();
  if (text.length > MAX_BODY) return json(err(413, 'too_big'));
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return json(err(400, 'bad_json'));
  }
  if (!store) return json(body.op === 'status' ? ok({ configured: false }) : err(503, 'not_configured'));
  try {
    return json(await handle(store, body));
  } catch (e) {
    console.error(e);
    return json(err(500, 'server'));
  }
}

function envStore(): SyncStore | null {
  const e = process.env;
  const url = e.KV_REST_API_URL ?? e.UPSTASH_REDIS_REST_URL;
  const token = e.KV_REST_API_TOKEN ?? e.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? upstashStore(url, token) : null;
}

export function POST(req: Request) {
  return respond(envStore(), req);
}
