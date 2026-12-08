import { beforeEach, describe, expect, it } from 'vitest';
import { handle, lockoutMs, memoryStore, respond, type SyncStore } from '../api/sync';
import { defaultProgress, type Progress } from '../src/engine/progress';
import type { LockRecord } from '../src/lib/lock';
import { createSync, pickWinner } from '../src/lib/sync';

const PIN = '482915';

class MemKV {
  m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
  removeItem = (k: string) => void this.m.delete(k);
}

const withXp = (p: Progress, n: number): Progress => ({ ...p, xp: { lifetime: p.xp.lifetime + n, spendable: p.xp.spendable + n } });

describe('sync server', () => {
  let store: SyncStore;
  beforeEach(() => {
    store = memoryStore();
  });

  it('creates one account and refuses a second', async () => {
    expect((await handle(store, { op: 'status' })).body).toEqual({ configured: true, hasAccount: false });
    const r = await handle(store, { op: 'setup', pin: PIN, progress: defaultProgress() });
    expect(r.status).toBe(200);
    expect(r.body.rev).toBe(1);
    expect(JSON.stringify(r.body)).not.toContain(PIN);
    expect((await handle(store, { op: 'status' })).body.hasAccount).toBe(true);
    expect((await handle(store, { op: 'setup', pin: '1111', progress: defaultProgress() })).status).toBe(409);
  });

  it('rejects bad input', async () => {
    expect((await handle(store, { op: 'setup', pin: '12', progress: defaultProgress() })).status).toBe(400);
    expect((await handle(store, { op: 'setup', pin: PIN, progress: { nope: 1 } })).status).toBe(400);
    expect((await handle(store, { op: 'pull', token: 'x'.repeat(40) })).status).toBe(401);
    expect((await handle(store, { op: 'wat' })).status).toBe(400);
  });

  it('logs in with the right PIN and locks out guessing', async () => {
    await handle(store, { op: 'setup', pin: PIN, progress: withXp(defaultProgress(), 42) });
    const t0 = 1_000_000;
    for (let i = 1; i <= 4; i++) {
      const r = await handle(store, { op: 'login', pin: '0000' }, t0);
      expect(r.status).toBe(401);
      expect(r.body.triesLeft).toBe(5 - i);
    }
    const fifth = await handle(store, { op: 'login', pin: '0000' }, t0);
    expect(fifth.body.retryAfterMs).toBe(60_000);
    // Even the right PIN waits out the lockout.
    expect((await handle(store, { op: 'login', pin: PIN }, t0 + 1000)).status).toBe(429);
    const ok = await handle(store, { op: 'login', pin: PIN }, t0 + 61_000);
    expect(ok.status).toBe(200);
    expect((ok.body.progress as Progress).xp.lifetime).toBe(42);
    expect(ok.body.rev).toBe(1);
    expect((ok.body.lock as LockRecord).pinLength).toBe(6);
  });

  it('escalates lockouts and caps them at a day', () => {
    expect(lockoutMs(4)).toBe(0);
    expect(lockoutMs(5)).toBe(60_000);
    expect(lockoutMs(7)).toBe(240_000);
    expect(lockoutMs(40)).toBe(86_400_000);
  });

  it('pushes with optimistic concurrency', async () => {
    const s = await handle(store, { op: 'setup', pin: PIN, progress: defaultProgress() });
    const token = s.body.token;
    const p1 = await handle(store, { op: 'push', token, baseRev: 1, progress: withXp(defaultProgress(), 10) });
    expect(p1.body.rev).toBe(2);
    const stale = await handle(store, { op: 'push', token, baseRev: 1, progress: withXp(defaultProgress(), 5) });
    expect(stale.status).toBe(409);
    expect((stale.body.progress as Progress).xp.lifetime).toBe(10);
    expect(stale.body.rev).toBe(2);
  });

  it('changes the PIN for everyone', async () => {
    const s = await handle(store, { op: 'setup', pin: PIN, progress: defaultProgress() });
    expect((await handle(store, { op: 'changePin', token: s.body.token, pin: '2468' })).status).toBe(200);
    expect((await handle(store, { op: 'login', pin: PIN })).status).toBe(401);
    expect((await handle(store, { op: 'login', pin: '2468' })).status).toBe(200);
  });

  it('answers "not configured" without a database', async () => {
    const req = (op: string) => new Request('http://x/api/sync', { method: 'POST', body: JSON.stringify({ op }) });
    expect(await (await respond(null, req('status'))).json()).toEqual({ configured: false });
    expect((await respond(null, req('pull'))).status).toBe(503);
  });
});

describe('sync client (two devices)', () => {
  let store: ReturnType<typeof memoryStore>;
  let offline = false;

  beforeEach(() => {
    store = memoryStore();
    offline = false;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (offline) throw new TypeError('Failed to fetch');
      return respond(store, new Request('http://x/api/sync', init));
    }) as typeof fetch;
  });

  function device(start: Progress = defaultProgress()) {
    let p = start;
    let lock: LockRecord | null = null;
    const subs = new Set<() => void>();
    const kv = new MemKV();
    const s = createSync(
      {
        getProgress: () => p,
        applyRemote: (np) => {
          p = np;
          subs.forEach((f) => f());
        },
        applyLock: (rec) => (lock = rec),
        subscribe: (f) => (subs.add(f), () => subs.delete(f)),
      },
      kv,
    );
    return {
      s,
      kv,
      get p() {
        return p;
      },
      get lock() {
        return lock;
      },
      /** A local change, e.g. finishing a session. */
      play(xp: number) {
        p = withXp(p, xp);
        subs.forEach((f) => f());
      },
    };
  }

  it('phone sets up, computer joins and gets the same progress and PIN', async () => {
    const phone = device(withXp(defaultProgress(), 300));
    expect((await phone.s.setup(PIN)).status).toBe(200);

    const computer = device();
    const r = await computer.s.login(PIN);
    expect(r.status).toBe(200);
    expect(r.kept).toBe('remote');
    expect(computer.p.xp.lifetime).toBe(300);
    expect(computer.lock?.pinLength).toBe(6);
    expect(computer.s.status).toBe('synced');
  });

  it('changes made on one device show up on the other', async () => {
    const phone = device();
    await phone.s.setup(PIN);
    const computer = device();
    await computer.s.login(PIN);

    computer.play(50);
    await computer.s.syncNow();
    await phone.s.syncNow();
    expect(phone.p.xp.lifetime).toBe(50);

    phone.play(25);
    await phone.s.syncNow();
    await computer.s.syncNow();
    expect(computer.p.xp.lifetime).toBe(75);
  });

  it('keeps offline progress and pushes it later', async () => {
    const phone = device();
    await phone.s.setup(PIN);
    offline = true;
    phone.play(40);
    await phone.s.syncNow();
    expect(phone.s.status).toBe('offline');
    expect(phone.s.state?.dirty).toBe(true);
    offline = false;
    await phone.s.syncNow();
    expect(phone.s.state?.dirty).toBe(false);
    const computer = device();
    await computer.s.login(PIN);
    expect(computer.p.xp.lifetime).toBe(40);
  });

  it('on a conflict the copy with more XP wins on both devices', async () => {
    const phone = device();
    await phone.s.setup(PIN);
    const computer = device();
    await computer.s.login(PIN);

    offline = true;
    phone.play(30); // offline session on the phone
    offline = false;
    computer.play(80); // meanwhile, more practice on the computer
    await computer.s.syncNow();
    await phone.s.syncNow(); // phone is dirty and behind: 30 < 80 → takes the computer's copy
    expect(phone.p.xp.lifetime).toBe(80);
    expect(phone.s.state?.dirty).toBe(false);

    offline = true;
    phone.play(100);
    offline = false;
    computer.play(5);
    await computer.s.syncNow();
    await phone.s.syncNow(); // 180 > 85 → phone's copy wins and is uploaded
    await computer.s.syncNow();
    expect(computer.p.xp.lifetime).toBe(180);
  });

  it('joining from a device with more progress keeps that progress', async () => {
    const phone = device(withXp(defaultProgress(), 10));
    await phone.s.setup(PIN);
    const computer = device(withXp(defaultProgress(), 500));
    const r = await computer.s.login(PIN);
    expect(r.kept).toBe('local');
    await phone.s.syncNow();
    expect(phone.p.xp.lifetime).toBe(500);
  });

  it('a PIN change reaches the other device', async () => {
    const phone = device();
    await phone.s.setup(PIN);
    const computer = device();
    await computer.s.login(PIN);
    const before = computer.lock?.hash;
    expect((await phone.s.changePin('1357')).status).toBe(200);
    await computer.s.syncNow();
    expect(computer.lock?.hash).not.toBe(before);
    expect(computer.lock?.pinLength).toBe(4);
  });

  it('a revoked token turns sync off instead of looping', async () => {
    const phone = device();
    await phone.s.setup(PIN);
    for (const k of [...store.dump.keys()].filter((k) => k.startsWith('rift:tok:'))) store.dump.delete(k);
    await phone.s.syncNow();
    expect(phone.s.status).toBe('off');
    expect(phone.s.state).toBeNull();
  });

  it('pickWinner prefers more lifetime XP, server on ties', () => {
    const a = withXp(defaultProgress(), 10);
    expect(pickWinner(a, defaultProgress())).toBe('local');
    expect(pickWinner(a, a)).toBe('remote');
  });
});

describe('isOrdered', () => {
  it('only counts a top-level ORDER BY', async () => {
    const { isOrdered } = await import('../src/lib/sqlCore');
    expect(isOrdered('SELECT a FROM t ORDER BY a')).toBe(true);
    expect(isOrdered('SELECT RANK() OVER (ORDER BY a) FROM t')).toBe(false);
    expect(isOrdered('WITH x AS (SELECT a FROM t ORDER BY a) SELECT * FROM x')).toBe(false);
    expect(isOrdered("SELECT 'order by' FROM t")).toBe(false);
  });
});
