// Device lock: one owner username + password, stored only as a salted PBKDF2 hash.
// This stops casual access on a shared phone. It is NOT server security: real
// protection for synced data is Firebase Auth + Firestore rules.
//
// Hardening (2026-12-21):
// - Optional biometric unlock via a WebAuthn platform authenticator
//   (fingerprint / Face ID). Only the credential ID is stored; a
//   successful user-verified assertion opens the local gate. This is
//   a device gate, not server authentication.
// - The lock can be bound to the owner's Firebase account; recovery
//   then only accepts that account (a stranger's sign-in is signed
//   back out and the lock stays).
const KEY = 'mizan-lock-v1';
const SESSION = 'mizan-unlocked';
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const derive = async (pw, salt) => {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, k, 256));
};
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const write = (r) => localStorage.setItem(KEY, JSON.stringify(r));
const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');

export const lockEnabled = () => !!read()?.hash;
export const isUnlocked = () => !lockEnabled() || sessionStorage.getItem(SESSION) === '1';
/** Public view of the lock record (never the hash/salt). */
export const lockInfo = () => {
  const r = read();
  if (!r?.hash) return null;
  return { user: r.user || '', ownerEmail: r.ownerEmail || null, ownerUid: r.ownerUid || null, biometric: !!r.bioCredId };
};
export const setupLock = async (user, pw, owner) => {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const r = { user: user.trim().toLowerCase(), salt, hash: await derive(pw, salt) };
  if (owner?.email) { r.ownerEmail = normEmail(owner.email); if (owner.uid) r.ownerUid = owner.uid; }
  write(r);
  sessionStorage.setItem(SESSION, '1');
};
/** Bind an existing (legacy, unbound) lock to the signed-in account. */
export const bindLockOwner = (owner) => {
  const r = read();
  if (!r?.hash || !owner?.email) return false;
  r.ownerEmail = normEmail(owner.email);
  if (owner.uid) r.ownerUid = owner.uid;
  write(r);
  return true;
};
export const verifyLock = async (user, pw) => {
  const r = read();
  if (!r) return true;
  const ok = r.user === user.trim().toLowerCase() && (await derive(pw, r.salt)) === r.hash;
  if (ok) sessionStorage.setItem(SESSION, '1');
  return ok;
};
export const relock = () => sessionStorage.removeItem(SESSION);
export const removeLock = () => { localStorage.removeItem(KEY); sessionStorage.removeItem(SESSION); };

// ---- biometric unlock (WebAuthn platform authenticator) --------------
export const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const b64urlDecode = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer;
};

export async function biometricsAvailable() {
  try {
    return typeof window !== 'undefined'
      && !!window.PublicKeyCredential
      && !!(navigator.credentials?.create && navigator.credentials?.get)
      && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

export const biometricRegistered = () => !!read()?.bioCredId;

/** Register this device's fingerprint/Face ID as a lock opener.
 *  Requires an existing lock. Stores only the credential ID. */
export async function registerBiometric(label = 'ميزان') {
  const r = read();
  if (!r?.hash) throw new Error('lock-required');
  if (!(await biometricsAvailable())) throw new Error('biometrics-unavailable');
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'ميزان' },
      user: {
        id: crypto.getRandomValues(new Uint8Array(16)),
        name: r.ownerEmail || r.user || 'mizan-owner',
        displayName: label,
      },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60000,
      attestation: 'none',
    },
  });
  if (!cred?.rawId) throw new Error('biometrics-failed');
  const cur = read();
  if (!cur?.hash) throw new Error('lock-required');
  cur.bioCredId = b64url(cred.rawId);
  write(cur);
  return true;
}

export const removeBiometric = () => {
  const r = read();
  if (!r) return;
  delete r.bioCredId;
  write(r);
};

/** Prompt fingerprint/Face ID; a user-verified assertion unlocks. */
export async function unlockWithBiometric() {
  const r = read();
  if (!r?.bioCredId) return false;
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: b64urlDecode(r.bioCredId) }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  if (!assertion) return false;
  sessionStorage.setItem(SESSION, '1');
  return true;
}

// ---- recovery ---------------------------------------------------------
// Recovery for a forgotten lock password: prove ownership by signing
// in to the Firebase account; the lock is removed only after that
// sign-in succeeds, so a failed attempt leaves the lock in place.
// When the lock is bound to an owner account, ONLY that account may
// recover: a different account is signed back out immediately (so
// local data can never sync/merge into a stranger's account) and the
// lock stays. Legacy locks with no owner recorded accept any
// successful sign-in, as before; the next lock setup binds the owner.
export const recoverLock = async (signInFn, signOutFn) => {
  const user = await signInFn();
  const r = read();
  if (r?.ownerEmail && normEmail(user?.email) !== r.ownerEmail) {
    try { await signOutFn?.(); } catch { /* lock stays either way */ }
    const e = new Error('lock owner mismatch');
    e.code = 'lock/owner-mismatch';
    throw e;
  }
  removeLock();
  return user;
};

// ---- sync gating --------------------------------------------------------
/** Cloud sync + trial auto-start run only when the app is unlocked. */
export const syncGateOpen = ({ locked, canSync, uid }) => !!uid && !!canSync && !locked;
