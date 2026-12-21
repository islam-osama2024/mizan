import { describe, it, expect, beforeEach } from 'vitest';

// lock.js touches localStorage/sessionStorage at call time (not import
// time), so plain in-memory stubs are enough under the node test env.
const store = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};
globalThis.localStorage = store();
globalThis.sessionStorage = store();

const { setupLock, verifyLock, lockEnabled, isUnlocked, relock, recoverLock } =
  await import('../src/lib/lock.js');

describe('device lock recovery', () => {
  beforeEach(async () => {
    localStorage.removeItem('mizan-lock-v1');
    sessionStorage.removeItem('mizan-unlocked');
    await setupLock('Eslam', 'secret-123');
    relock();
  });

  it('lock blocks entry until the right password', async () => {
    expect(lockEnabled()).toBe(true);
    expect(isUnlocked()).toBe(false);
    expect(await verifyLock('eslam', 'wrong')).toBe(false);
    expect(isUnlocked()).toBe(false);
    expect(await verifyLock('eslam', 'secret-123')).toBe(true);
    expect(isUnlocked()).toBe(true);
  });

  it('failed account sign-in leaves the lock in place', async () => {
    await expect(recoverLock(async () => { throw { code: 'auth/invalid-credential' }; }))
      .rejects.toMatchObject({ code: 'auth/invalid-credential' });
    expect(lockEnabled()).toBe(true);
    expect(isUnlocked()).toBe(false);
  });

  it('successful account sign-in removes the lock', async () => {
    await recoverLock(async () => {});
    expect(lockEnabled()).toBe(false);
    expect(isUnlocked()).toBe(true);
    expect(localStorage.getItem('mizan-lock-v1')).toBeNull();
  });
});
