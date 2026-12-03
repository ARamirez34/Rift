import { describe, expect, it } from 'vitest';
import { COOLDOWN_MS, createLockRecord, isValidPin, makeLockStore, REMEMBER_DAYS, verifyPin } from '../src/lib/lock';

function memKV() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('PIN hashing', () => {
  it('verifies the right PIN and rejects a wrong one', async () => {
    const rec = await createLockRecord('1234');
    expect(rec.hash).not.toContain('1234');
    expect(rec.pinLength).toBe(4);
    expect(await verifyPin('1234', rec)).toBe(true);
    expect(await verifyPin('1235', rec)).toBe(false);
  });

  it('uses a fresh salt each time', async () => {
    const a = await createLockRecord('999999');
    const b = await createLockRecord('999999');
    expect(a.hash).not.toBe(b.hash);
  });

  it('accepts only 4–6 digit PINs', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
  });
});

describe('lock store', () => {
  it('remember me keeps you unlocked for 30 days only', () => {
    let t = 1_000_000;
    const local = memKV();
    const store = makeLockStore(local, memKV(), () => t);
    store.markUnlocked(true);
    // new "app launch" = fresh session storage
    const relaunch = makeLockStore(local, memKV(), () => t);
    expect(relaunch.isUnlocked()).toBe(true);
    t += REMEMBER_DAYS * 86_400_000 + 1;
    expect(relaunch.isUnlocked()).toBe(false);
  });

  it('without remember me, a relaunch is locked', () => {
    const local = memKV();
    makeLockStore(local, memKV()).markUnlocked(false);
    expect(makeLockStore(local, memKV()).isUnlocked()).toBe(false);
  });

  it('lock now clears both session and remember', () => {
    const store = makeLockStore(memKV(), memKV());
    store.markUnlocked(true);
    store.lockNow();
    expect(store.isUnlocked()).toBe(false);
  });

  it('5 wrong PINs trigger a 30 s cool-down', () => {
    let t = 0;
    const store = makeLockStore(memKV(), memKV(), () => t);
    expect([1, 2, 3, 4].map(() => store.recordFailure())).toEqual([4, 3, 2, 1]);
    expect(store.recordFailure()).toBe(0);
    expect(store.cooldownLeft()).toBe(COOLDOWN_MS);
    t += COOLDOWN_MS;
    expect(store.cooldownLeft()).toBe(0);
  });
});
