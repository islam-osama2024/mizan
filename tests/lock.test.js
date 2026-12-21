import { describe, it, expect, beforeEach, vi } from 'vitest';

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

const { setupLock, verifyLock, lockEnabled, isUnlocked, relock, recoverLock,
  lockInfo, bindLockOwner, biometricsAvailable, biometricRegistered,
  registerBiometric, removeBiometric, unlockWithBiometric, removeLock,
  b64url, b64urlDecode, syncGateOpen } =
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

describe('owner-bound recovery', () => {
  beforeEach(async () => {
    localStorage.removeItem('mizan-lock-v1');
    sessionStorage.removeItem('mizan-unlocked');
    await setupLock('Eslam', 'secret-123', { email: 'Owner@Example.com', uid: 'uid-1' });
    relock();
  });

  it('setup while signed in binds the owner account', () => {
    expect(lockInfo()).toMatchObject({ ownerEmail: 'owner@example.com', ownerUid: 'uid-1', biometric: false });
  });

  it('owner sign-in recovers and removes the lock', async () => {
    const signOut = vi.fn(async () => {});
    await recoverLock(async () => ({ email: 'owner@example.com', uid: 'uid-1' }), signOut);
    expect(lockEnabled()).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('a different account cannot recover: lock stays and it is signed back out', async () => {
    const signOut = vi.fn(async () => {});
    await expect(recoverLock(async () => ({ email: 'stranger@example.com', uid: 'uid-2' }), signOut))
      .rejects.toMatchObject({ code: 'lock/owner-mismatch' });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(lockEnabled()).toBe(true);
    expect(isUnlocked()).toBe(false);
  });

  it('legacy unbound lock can be bound later, then recovery is owner-only', async () => {
    removeLock();
    await setupLock('Eslam', 'secret-123');
    relock();
    expect(lockInfo().ownerEmail).toBeNull();
    expect(bindLockOwner({ email: 'owner@example.com', uid: 'uid-1' })).toBe(true);
    const signOut = vi.fn(async () => {});
    await expect(recoverLock(async () => ({ email: 'stranger@example.com' }), signOut))
      .rejects.toMatchObject({ code: 'lock/owner-mismatch' });
    expect(lockEnabled()).toBe(true);
  });
});

describe('biometric unlock (mocked WebAuthn)', () => {
  const credId = new Uint8Array([1, 2, 3, 250, 251, 252]).buffer;
  beforeEach(async () => {
    localStorage.removeItem('mizan-lock-v1');
    sessionStorage.removeItem('mizan-unlocked');
    await setupLock('Eslam', 'secret-123', { email: 'owner@example.com', uid: 'uid-1' });
    relock();
    globalThis.window = globalThis;
    globalThis.PublicKeyCredential = {
      isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        credentials: {
          create: vi.fn(async () => ({ rawId: credId })),
          get: vi.fn(async () => ({ id: 'assertion' })),
        },
      },
    });
  });

  it('base64url round-trips credential ids', () => {
    expect(new Uint8Array(b64urlDecode(b64url(credId)))).toEqual(new Uint8Array(credId));
  });

  it('registers, stores only the credential id, and unlocks', async () => {
    expect(await biometricsAvailable()).toBe(true);
    expect(biometricRegistered()).toBe(false);
    await registerBiometric();
    expect(biometricRegistered()).toBe(true);
    expect(lockInfo().biometric).toBe(true);
    const opts = navigator.credentials.create.mock.calls[0][0].publicKey;
    expect(opts.authenticatorSelection).toMatchObject({ authenticatorAttachment: 'platform', userVerification: 'required' });
    expect(isUnlocked()).toBe(false);
    expect(await unlockWithBiometric()).toBe(true);
    expect(isUnlocked()).toBe(true);
    const getOpts = navigator.credentials.get.mock.calls[0][0].publicKey;
    expect(getOpts.userVerification).toBe('required');
    expect(new Uint8Array(getOpts.allowCredentials[0].id)).toEqual(new Uint8Array(credId));
  });

  it('removing biometrics keeps the password lock; removing the lock clears both', async () => {
    await registerBiometric();
    removeBiometric();
    expect(biometricRegistered()).toBe(false);
    expect(lockEnabled()).toBe(true);
    await registerBiometric();
    removeLock();
    expect(lockEnabled()).toBe(false);
    expect(biometricRegistered()).toBe(false);
    expect(localStorage.getItem('mizan-lock-v1')).toBeNull();
  });

  it('unavailable biometrics degrade gracefully', async () => {
    globalThis.PublicKeyCredential = {
      isUserVerifyingPlatformAuthenticatorAvailable: async () => false,
    };
    expect(await biometricsAvailable()).toBe(false);
    await expect(registerBiometric()).rejects.toThrow('biometrics-unavailable');
    expect(await unlockWithBiometric()).toBe(false);
  });
});

describe('sync gating while locked', () => {
  it('sync/trial gate is closed while locked, open when unlocked on a sync plan', () => {
    expect(syncGateOpen({ locked: true, canSync: true, uid: 'u1' })).toBe(false);
    expect(syncGateOpen({ locked: false, canSync: true, uid: 'u1' })).toBe(true);
    expect(syncGateOpen({ locked: false, canSync: false, uid: 'u1' })).toBe(false);
    expect(syncGateOpen({ locked: false, canSync: true, uid: null })).toBe(false);
  });
});
